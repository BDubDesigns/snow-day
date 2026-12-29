import { Door } from '../../coop/door';
import type { Friend } from '../../coop/friend';
import { LETTERS, newToken } from '../../coop/room';
import { Session, type Status } from '../../coop/session';
import type { Done } from '../../coop/talk';
import type { Plan } from '../../coop/together';
import type { GameEvent } from '../../core/events';
import type { GameState } from '../../core/state';
import type { GameData } from '../../data';
import type { Playtest } from '../playtest';
import { canLay, lineLayer } from './line';
import { CoopPanel } from './panel';

export interface CompanyHooks {
  /** They're off to pick the snow for a yard that a friend can come to. */
  pick: () => void;
  /** Lays a friend's yard, and stands them in it. */
  visit: (plan: Plan) => { state: GameState; data: GameData };
  /** It's just them again. `trouble`: it wasn't their own doing. */
  alone: (was: 'host' | 'friend', trouble: boolean) => void;
  say: (text: string) => void;
}

const TOKENS = 'snow-day-coop';

/** The number this page goes by at one friend's door, so it can come back to the same yard after a drop or a reload. */
function tokenFor(code: string): string {
  const fresh = newToken();
  try {
    const [had, token] = (sessionStorage.getItem(TOKENS) ?? '').split(' ');
    if (had === code && token) return token;
    sessionStorage.setItem(TOKENS, `${code} ${fresh}`);
  } catch {
    // No storage here. It still works, only without a way back after a reload.
  }
  return fresh;
}

const LINK = /^#join=(.+)$/i;

/**
 * Two players, as the page sees it: the session, its panel, the link, and what goes in the playtest log.
 * Until somebody starts a yard or joins one, it connects to nothing.
 */
export class Company {
  readonly panel: CoopPanel;
  readonly #data: GameData;
  readonly #notes: Playtest;
  readonly #hooks: CompanyHooks;
  readonly #session: Session;
  #deeds: Done[] = [];
  /** Since when they've been together (s), and the bytes there had been by then. */
  #since: { at: number; out: number; in: number } | null = null;

  constructor(data: GameData, notes: Playtest, hooks: CompanyHooks) {
    this.#data = data;
    this.#notes = notes;
    this.#hooks = hooks;
    const { coop } = data;
    this.#session = new Session(
      data,
      import.meta.env.VITE_COMMIT,
      new Door(coop.url),
      canLay() ? lineLayer(coop) : () => Promise.reject(new Error('No WebRTC here')),
      {
        lay: hooks.visit,
        changed: (status, was) => {
          this.#changed(status, was);
        },
        deeds: (all) => this.#deeds.push(...all),
      },
      { token: tokenFor },
    );
    this.panel = new CoopPanel(coop.rooms, LETTERS, {
      start: hooks.pick,
      join: (code) => {
        // A reload comes back to the same place, ready to join again.
        history.replaceState(null, '', `#join=${code}`);
        void this.#session.join(code);
      },
      leave: () => {
        this.leave();
      },
    });
    document.addEventListener('visibilitychange', () => {
      this.#session.away(document.hidden);
    });
    window.addEventListener('pagehide', () => {
      this.#session.leave();
    });
  }

  /** Looks for a friend's link in the address, now and whenever it changes. */
  watch(): void {
    const look = (): void => {
      const code = LINK.exec(location.hash)?.[1];
      if (code && !this.#session.status.role) this.panel.ask(code);
    };
    window.addEventListener('hashchange', look);
    look();
  }

  /** The yard's shared, whether or not anybody else is in it right now. */
  get on(): boolean {
    return this.#session.on;
  }
  get role(): Status['role'] {
    return this.#session.status.role;
  }
  /** Both in the yard, so it can't stand still for one of them. */
  get together(): boolean {
    return this.#session.status.how === 'together';
  }
  get friend(): Friend | null {
    return this.#session.friend;
  }

  /** The yard they've just had laid is one a friend can come to. */
  open(state: GameState, data: GameData, plan: Plan): void {
    void this.#session.host(state, data, plan);
  }
  /** The host has laid another. */
  next(state: GameState, data: GameData, plan: Plan): void {
    this.#session.begin(state, data, plan);
  }
  leave(): void {
    this.#session.leave();
  }

  before(): void {
    this.#session.before();
  }
  /**
   * Test hook, like the ones for the view, for a page that asks by sending the body a `coop-look`: how much
   * snow there is in each part of the yard (litres), and whereabouts the other player is.
   */
  tellTests(state: () => GameState): void {
    document.body.addEventListener('coop-look', () => {
      const { snow } = state();
      const [across, down, parts] = [snow.cols / 8, snow.rows / 8, new Array<number>(64).fill(0)];
      snow.amount.forEach((m, k) => {
        const i = Math.floor(Math.floor(k / snow.cols) / down) * 8;
        const part = i + Math.floor((k % snow.cols) / across);
        parts[part] = (parts[part] as number) + m * snow.cell ** 2 * 1000;
      });
      document.body.dataset['snow'] = parts.map((l) => l.toFixed(2)).join(' ');
      const { x, z } = this.friend?.player ?? { x: NaN, z: NaN };
      document.body.dataset['friend'] = `${x.toFixed(1)} ${z.toFixed(1)}`;
    });
  }

  /** Tells the other phone what's just happened, and returns what the other player's done since last time. */
  after(events: readonly GameEvent[]): Done[] {
    this.#session.after([...events]);
    this.panel.update(this.#session.status, this.#session.quiet);
    const deeds = this.#deeds;
    if (deeds.length) this.#deeds = [];
    return deeds;
  }

  /** How loud the other player's work is from here (0 to 1). */
  loudness({ player: p }: GameState): number {
    const { friend } = this;
    if (!friend) return 0;
    const { near, halfM } = this.#data.coop.loud;
    const m = Math.hypot(friend.player.x - p.x, friend.player.z - p.z);
    return near / (1 + (m / halfM) ** 2);
  }

  #changed(status: Status, was: Status): void {
    this.panel.update(status, this.#session.quiet);
    const { role, how, trouble } = status;
    const { say } = this.#hooks;
    if (how !== was.how || trouble !== was.trouble)
      this.#notes.log(`coop.${how}`, {
        role: role ?? was.role,
        ...(trouble && { trouble }),
        ...this.#used(how === 'together'),
      });
    if (how === 'together') say(role === 'host' ? "Your friend's here!" : "You're in!");
    else if (role === 'host' && was.how === 'together')
      say(trouble === 'left' ? 'Your friend went in' : 'Lost your friend. They can come back');
    else if (role === 'friend' && how === 'back') say('Lost the connection. Getting back in\u2026');
    if (!role && was.role) {
      if (was.role === 'friend' && LINK.test(location.hash) && trouble !== 'lost')
        history.replaceState(null, '', location.pathname + location.search);
      this.#hooks.alone(was.role, trouble !== null);
    }
  }

  /** How long they were together, and how much went between them, once they're not. */
  #used(together: boolean): Record<string, number> {
    const { bytes } = this.#session;
    const at = performance.now() / 1000;
    const since = this.#since;
    if (together) {
      this.#since ??= { at, ...bytes };
      return {};
    }
    this.#since = null;
    if (!since) return {};
    const kb = (n: number): number => Math.round(n / 1000);
    return {
      s: Math.round(at - since.at),
      sentKb: kb(bytes.out - since.out),
      gotKb: kb(bytes.in - since.in),
    };
  }
}
