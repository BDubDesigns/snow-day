import type { GameData } from '../../data';
import { ABOUT, type About, cut, isPreview, packAbout, type Why } from '../../report/about';
import { type Fate, Outbox, type Parcel, type Went } from '../../report/outbox';
import { Pace } from '../../report/pace';
import { pack, type Report } from '../../report/pack';
import type { Where } from '../../report/where';
import type { Playtest } from '../playtest';
import { ReportPanel } from './panel';
import { squeeze } from './picture';

/** What a report needs of the game, once there is one. */
export interface ReportHooks {
  /** What's on the screen, copied. `drawn`: it's only just been drawn, so it needn't be again. */
  look: (drawn: boolean) => HTMLCanvasElement | null;
  at: () => Where;
}

/** Everything about one moment, taken before anything covers it. */
interface Moment {
  picture: HTMLCanvasElement | null;
  takenAt: Date;
  at: Where;
  rate: Report['rate'];
}

const SAYS: Record<Fate, string> = {
  going: 'Sending your report\u2026',
  queued: 'Your report goes in a moment',
  wait: 'Your report goes in a moment',
  sent: 'Report sent. Thanks!',
  offline: "No connection. Your report goes once you're back online",
  full: "That's all the reports for today. Try again tomorrow",
  failed: "That report didn't send",
};
const BY_ITSELF: Record<Exclude<Why, 'asked'>, string> = {
  stutter: 'That stuttered, so a report was sent',
  broke: "Something broke, so a report was sent. If it's stuck, reload the page",
};

const described = (error: unknown): { message: string; stack: string } =>
  error instanceof Error
    ? { message: error.message, stack: (error.stack ?? '').slice(0, 4000) }
    : { message: String(error), stack: '' };

/**
 * Report a problem: a picture, the playtest log, where they were and how it was running, sent with one press.
 * On a preview it also sends one by itself when the game stutters badly or something breaks, and says so. On the
 * live game nothing goes without a press.
 */
export class Reports {
  /** This is a preview, so it can send one by itself. */
  readonly preview: boolean;
  /** What's become of the last one. It's on the page itself, so it shows even if the yard never does. */
  readonly #news = document.createElement('p');
  readonly #data: GameData;
  readonly #notes: Playtest;
  readonly #pace: Pace;
  readonly #outbox: Outbox;
  #hooks: ReportHooks | null = null;
  #panel: ReportPanel | null = null;
  /** What the panel's about, and one kept in case the button that's down turns out to be for this. */
  #moment: Moment | null = null;
  #early: Moment | null = null;
  #pressedAt = -Infinity;
  #ratio = 1;
  /** How many it's sent by itself, when it last did for a stutter, and what's broken so far. */
  #sent = 0;
  #stutterAt = -Infinity;
  readonly #broken = new Set<string>();
  #newsOff: ReturnType<typeof setTimeout> | undefined;

  constructor(data: GameData, notes: Playtest) {
    this.#data = data;
    this.#notes = notes;
    const { report, upload, frames } = data.logs;
    this.preview = isPreview(location.hostname, report.site);
    this.#pace = new Pace(report.stutter, frames.pauseMs);
    this.#outbox = new Outbox(
      (parcel) => this.#post(parcel),
      { waitS: upload.waitS, retryS: report.retryS, waiting: report.waiting },
      (about, fate) => {
        this.#told(about, fate);
      },
    );
    this.#news.className = 'report-news';
    this.#news.setAttribute('role', 'status');
    this.#news.addEventListener('pointerdown', () => {
      this.#news.classList.remove('on');
    });
    document.body.append(this.#news);
    window.addEventListener('online', () => {
      this.#outbox.nudge();
    });
    window.addEventListener('error', (e) => {
      // Browsers call it an error when a resize takes them two goes. Nothing's broken.
      if (e.message.startsWith('ResizeObserver')) return;
      this.broke(e.error ?? e.message);
    });
    window.addEventListener('unhandledrejection', (e) => {
      // The browser said no to something, like full screen.
      if (!(e.reason instanceof DOMException)) this.broke(e.reason);
    });
  }

  /** The game's up, so there's something to report on. */
  meet(hooks: ReportHooks): void {
    this.#hooks = hooks;
  }

  /** Fills in the panel. `close` puts it away again. */
  mount(root: HTMLElement, close: () => void): void {
    const { noteChars } = this.#data.logs.report;
    const { keepDays } = this.#data.logs.upload;
    this.#panel = new ReportPanel(
      root,
      { noteChars, keepDays },
      {
        send: (note) => {
          const moment = this.#moment;
          this.#moment = null;
          close();
          if (!moment) return;
          this.#say(SAYS.going);
          void this.#send(moment, 'asked', { note });
        },
        close,
      },
    );
  }

  /** Keeps this very moment, in case a button that's just gone down turns out to be a report. */
  look(drawn: boolean): void {
    this.#early = this.#take(drawn);
  }
  forget(): void {
    this.#early = null;
  }

  /** They want to report something. False when it's only the second half of a double tap. */
  press(): boolean {
    const now = performance.now();
    const early = this.#early;
    this.#early = null;
    if (now - this.#pressedAt < this.#data.logs.report.againS * 1000) return false;
    this.#pressedAt = now;
    this.#moment = early ?? this.#take(false);
    return true;
  }

  /** The panel's up. Returns the button to have ready. */
  opened(): HTMLElement | null {
    return this.#panel?.open(this.#moment?.picture ?? null) ?? null;
  }

  /** Every frame, straight after it's drawn. */
  frame(ms: number, playing: boolean, pixelRatio: number): void {
    this.#ratio = pixelRatio;
    if (!this.#pace.frame(ms, playing)) return;
    this.#notes.log('perf.stutter', { ...this.#pace.recent() });
    const now = performance.now();
    if (now - this.#stutterAt < this.#data.logs.report.byItself.everyS * 1000) return;
    if (this.#byItself('stutter', true)) this.#stutterAt = now;
  }

  /** Something's gone wrong that nobody caught. The same thing twice is one report. */
  broke(error: unknown): void {
    const what = described(error);
    if (this.#broken.has(what.message)) return;
    this.#broken.add(what.message);
    this.#byItself('broke', false, what);
  }

  #byItself(why: Exclude<Why, 'asked'>, drawn: boolean, error?: Report['error']): boolean {
    if (!this.preview || this.#sent >= this.#data.logs.report.byItself.most) return false;
    this.#sent++;
    void this.#send(this.#take(drawn), why, error && { error });
    return true;
  }

  #take(drawn: boolean): Moment {
    const hooks = this.#hooks;
    // Whatever's broken may well be the drawing, and a report without a picture beats none.
    const attempt = <T>(f: () => T): T | null => {
      try {
        return f();
      } catch {
        return null;
      }
    };
    return {
      picture: hooks && attempt(() => hooks.look(drawn)),
      takenAt: new Date(),
      at: (hooks && attempt(hooks.at)) ?? { screen: 'loading' },
      rate: { ...this.#pace.recent(), pixelRatio: Math.round(this.#ratio * 100) / 100 },
    };
  }

  async #send(
    { picture: canvas, takenAt, at, rate }: Moment,
    why: Why,
    more: { note?: string; error?: Report['error'] } = {},
  ): Promise<void> {
    const { report: rules, upload } = this.#data.logs;
    const asked = why === 'asked';
    try {
      const shrunk = (to: typeof rules.picture): Promise<string | undefined> =>
        canvas ? squeeze(canvas, to).catch(() => undefined) : Promise.resolve(undefined);
      const [picture, small, events] = await Promise.all([
        shrunk(rules.picture),
        shrunk(rules.small),
        // With no log to be had, the rest is still worth sending.
        (asked ? this.#notes.all() : this.#notes.fresh()).catch(() => []),
      ]);
      const note = cut(more.note ?? '', rules.noteChars);
      const report: Report = {
        why,
        ...(note && { note }),
        ...(more.error && { error: more.error }),
        takenAt: takenAt.toISOString(),
        at,
        rate,
        device: {
          userAgent: navigator.userAgent,
          width: innerWidth,
          height: innerHeight,
          dpr: devicePixelRatio,
          touch: navigator.maxTouchPoints > 0,
          online: navigator.onLine,
        },
        ...(picture !== undefined && { picture }),
        ...(small !== undefined && { small }),
      };
      const { build } = this.#notes;
      const { json } = pack(events, build, new Date(), report, upload.maxBytes);
      const fps = rate.fps.at(-1);
      const place = [at.mode, at.house, at.screen].filter(Boolean).join(', ');
      this.#outbox.add({
        about: {
          why,
          where: cut(place, 60),
          ...(fps !== undefined && { fps: Math.min(1000, Math.round(fps)) }),
          ...((note || more.error) && { note: cut(note || (more.error?.message ?? ''), 80) }),
          picture: picture !== undefined,
        },
        json,
      });
    } catch (error) {
      this.#notes.log('report.lost', { why, error: String(error) });
      if (asked) this.#say(SAYS.failed);
    }
  }

  async #post({ about, json }: Parcel): Promise<Went> {
    let went: Went = 'offline';
    let status = 0;
    try {
      const response = await fetch('/api/logs', {
        method: 'POST',
        headers: { 'content-type': 'application/json', [ABOUT]: packAbout(about) },
        body: json,
        signal: AbortSignal.timeout(30_000),
      });
      status = response.status;
      const { code } = (await response.json().catch(() => ({}))) as { code?: unknown };
      went =
        response.ok && typeof code === 'string'
          ? 'sent'
          : status !== 429
            ? 'failed'
            : response.headers.has('retry-after')
              ? 'wait'
              : 'full';
    } catch {
      // It never got there.
    }
    this.#notes.log('report.send', { why: about.why, went, status, chars: json.length });
    return went;
  }

  #told({ why }: About, fate: Fate): void {
    // Test hook, like the one for the view.
    document.body.dataset['report'] = `${why} ${fate}`;
    if (why === 'asked') this.#say(SAYS[fate]);
    else if (fate === 'sent') this.#say(BY_ITSELF[why]);
  }

  #say(text: string): void {
    this.#news.textContent = text;
    this.#news.classList.add('on');
    clearTimeout(this.#newsOff);
    this.#newsOff = setTimeout(() => {
      this.#news.classList.remove('on');
    }, this.#data.logs.report.saysS * 1000);
  }
}
