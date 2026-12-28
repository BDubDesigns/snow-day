import type { Log } from '@qcfailed/kit/logs';
import { flatOut } from '../core/drive';
import type { GameData } from '../data';
import { say } from '../tuning/dials';
import { TunePanel } from '../tuning/panel';
import { type Hearing, Listener, obey, type Sent, siteSource } from '../tuning/remote';
import { type Hand, type How, type Move, Tuner } from '../tuning/tuner';

const KEPT = 'snow-day-tuning';
const MPH = 2.23694;

const SAYS: Record<Hearing, string> = {
  off: 'Off',
  asking: 'Connecting',
  listening: 'Listening for changes',
  unset: 'Not connected yet. The sliders still work',
  offline: 'No answer. Still trying',
};

const DID: Record<Exclude<How, 'set'>, string> = {
  undo: 'Undone',
  back: 'Gone back',
  reset: 'All back to normal',
};

/** What's kept on this device: the code it goes by, the last change it had, and every change so far. */
interface Kept {
  code: string;
  after: number;
  line: unknown;
}

function kept(words: readonly string[]): Kept {
  let old: Partial<Record<keyof Kept, unknown>> = {};
  try {
    old = (JSON.parse(localStorage.getItem(KEPT) ?? '{}') ?? {}) as typeof old;
  } catch {
    // No storage here, or it's garbled. It gets a new code.
  }
  if (typeof old.code === 'string' && Number.isSafeInteger(old.after))
    return { code: old.code, after: old.after as number, line: old.line };
  const word = words[Math.floor(Math.random() * words.length)] ?? 'moose';
  return { code: `${word}-${String(10 + Math.floor(Math.random() * 90))}`, after: 0, line: null };
}

export interface TuningHooks {
  /** They want it up, or they've finished with it. */
  open: () => void;
  close: () => void;
  /** Sends the playtest log, which has every change in it, and says how that went. */
  send: () => Promise<string>;
}

/**
 * Live tuning for the car: the panel, the little sign that it's on, and word of each change from away.
 * All it knows of the game is its data, the log, and what `flatOut` says. src/tuning does the work.
 */
export class Tuning {
  /** This device's code, as it's said: Moose 42. */
  readonly name: string;
  /** On the screen while it's on. A press brings the panel up. */
  readonly sign = document.createElement('button');
  readonly news = document.createElement('p');
  readonly #data: GameData;
  readonly #log: Log;
  readonly #kept: Kept;
  readonly #tuner: Tuner;
  readonly #listener: Listener;
  #panel: TunePanel | null = null;
  #hooks: TuningHooks | null = null;
  /** What there is to say about the changes that came in together. */
  #saying: string[] = [];
  #newsOff: ReturnType<typeof setTimeout> | undefined;

  constructor(data: GameData, log: Log) {
    const { tuning } = data;
    this.#data = data;
    this.#log = log;
    this.#kept = kept(tuning.words);
    const { code } = this.#kept;
    this.name = code.charAt(0).toUpperCase() + code.slice(1).replace('-', ' ');
    this.#tuner = new Tuner(data, tuning.groups, tuning.keep, this.#kept.line);
    this.#tuner.onChange = (moves, how, by) => {
      this.#changed(moves, how, by);
    };
    this.#listener = new Listener(siteSource(tuning.url, code), tuning, {
      after: () => this.#kept.after,
      heard: (sent) => {
        this.#heard(sent);
      },
      hearing: (how) => {
        this.#hearing(how);
      },
    });
    this.sign.className = 'pill tune-sign';
    this.sign.type = 'button';
    this.sign.hidden = true;
    this.sign.setAttribute('aria-label', `Tuning, ${this.name}`);
    this.sign.innerHTML = `<i class="lamp"></i><span>${this.name}</span><kbd>G</kbd>`;
    this.sign.addEventListener('click', () => this.#hooks?.open());
    this.news.className = 'tune-news';
    this.news.setAttribute('role', 'status');
    this.news.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.#hush();
    });
  }

  /** Fills in the panel, once there's a page to put it on. */
  mount(root: HTMLElement, hooks: TuningHooks): void {
    this.#hooks = hooks;
    this.#panel = new TunePanel(root, this.#tuner, this.#data.tuning.title, this.name, {
      note: (group) =>
        group === 'Speed'
          ? `Set like this, flat out on a plowed road is about ${String(Math.round(flatOut(this.#data.drive) * MPH))} mph.`
          : '',
      load: () => {
        void this.load();
      },
      copy: () => {
        void this.#copy();
      },
      send: () => {
        this.#panel?.tell('Sending\u2026', 60);
        void hooks.send().then((how) => this.#panel?.tell(how, 60));
      },
      close: hooks.close,
    });
    this.#hearing(this.#listener.hearing);
  }

  get on(): boolean {
    return this.#tuner.on;
  }

  /** Off, the car's just as it shipped and nothing's asked of anybody. */
  set on(on: boolean) {
    if (on === this.#tuner.on) return;
    this.#tuner.on = on;
    this.sign.hidden = !on;
    this.#log.log(on ? 'tune.on' : 'tune.off', { code: this.#kept.code, ...this.#set() });
    if (on) this.#listener.start();
    else {
      this.#listener.stop();
      this.#hush();
    }
    this.#panel?.draw();
  }

  /** The panel's going up. Returns what a controller should have picked. */
  opened(): HTMLElement | null {
    this.#hush();
    return this.#panel?.open() ?? null;
  }

  closed(): void {
    this.#panel?.closed();
  }

  /** Asks for the newest right now, and says what came. */
  async load(): Promise<void> {
    if (!this.on) return;
    this.#panel?.tell('Asking\u2026', 10);
    const n = await this.#listener.ask();
    const { hearing } = this.#listener;
    const how =
      n === null
        ? hearing === 'unset' || hearing === 'offline'
          ? SAYS[hearing]
          : ''
        : n === 0
          ? 'You have the latest'
          : `${String(n)} new ${n === 1 ? 'change' : 'changes'} loaded`;
    if (!how) return;
    this.#panel?.tell(how);
    // Changes say so for themselves.
    if (!n) this.#say([how]);
  }

  /** They've got in, so the log says how the car was set for the drive. */
  drove(): void {
    if (this.on) this.#log.log('tune.drive', this.#set());
  }

  #set(): Record<string, unknown> {
    return { turned: { ...this.#tuner.turned } };
  }

  #heard(sent: Sent[]): void {
    this.#saying = [];
    const refused = obey(this.#tuner, sent);
    this.#kept.after = Math.max(this.#kept.after, ...sent.map((s) => s.n));
    this.#keep();
    if (refused.length > 0) {
      this.#log.log('tune.refused', { dials: refused.map((r) => r.slice(0, 40)) });
      this.#saying.push(`${String(refused.length)} it couldn't use`);
    }
    const more = this.#saying.length - 4;
    this.#say(more > 0 ? [...this.#saying.slice(0, 4), `And ${String(more)} more`] : this.#saying);
  }

  #changed(moves: readonly Move[], how: How, by: Hand): void {
    this.#keep();
    this.#panel?.draw();
    this.#log.log('tune.change', {
      by,
      how,
      moves: Object.fromEntries(moves.map(({ dial, from, to }) => [dial.id, [from, to]])),
    });
    if (by === 'here') return;
    if (how !== 'set') this.#saying.push(DID[how]);
    for (const { dial, from, to } of moves)
      this.#saying.push(`${dial.name}: ${say(dial, to)}, was ${say(dial, from)}`);
  }

  #hearing(how: Hearing): void {
    const lamp = this.sign.querySelector<HTMLElement>('.lamp');
    if (lamp) lamp.dataset['is'] = how;
    // Test hook, like the ones for the view.
    document.body.dataset['tuning'] = how;
    this.#panel?.status(SAYS[how], how);
  }

  #say(lines: readonly string[]): void {
    if (lines.length === 0) return;
    this.news.replaceChildren(
      ...lines.map((l) => {
        const el = document.createElement('span');
        el.textContent = l;
        return el;
      }),
    );
    this.news.classList.add('on');
    clearTimeout(this.#newsOff);
    this.#newsOff = setTimeout(() => {
      this.#hush();
    }, this.#data.tuning.newsS * 1000);
  }

  #hush(): void {
    clearTimeout(this.#newsOff);
    this.news.classList.remove('on');
  }

  async #copy(): Promise<void> {
    const words = this.#tuner.words();
    if (!words) {
      this.#panel?.tell('Nothing has been changed yet');
      return;
    }
    try {
      await navigator.clipboard.writeText(`${this.#data.tuning.title}, ${this.name}\n${words}`);
      this.#panel?.tell('Copied. Paste it to Claude to keep these');
    } catch {
      this.#panel?.tell("Couldn't copy here. Send it works too");
    }
  }

  #keep(): void {
    try {
      localStorage.setItem(KEPT, JSON.stringify({ ...this.#kept, line: this.#tuner.line }));
    } catch {
      // Private browsing: it lasts until the page closes.
    }
  }
}
