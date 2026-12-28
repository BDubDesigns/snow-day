import type { Tuner } from './tuner';

/**
 * One change made from away. Every change is a record of its own, numbered as it's made, and none is
 * ever altered. The game asks for whatever's come since the last one it had.
 */
export interface Sent {
  n: number;
  /** A dial's id, or `undo`, `back` or `reset`. */
  what: string;
  /** What to turn it to, in the units on the screen (null: the game's own). For `back`, how many minutes. */
  value: number | null;
  /** How long ago it was sent (s), by the clock where it's kept. */
  ago: number;
}

export type Answer = { ok: true; sent: Sent[] } | { ok: false; why: 'unset' | 'offline' };

/** Where changes from away come from. Another way of getting them here is another one of these. */
export type Source = (after: number) => Promise<Answer>;

const isSent = (v: unknown): v is Sent => {
  if (typeof v !== 'object' || v === null) return false;
  const { n, what, value, ago } = v as Partial<Record<keyof Sent, unknown>>;
  return (
    Number.isInteger(n) &&
    typeof what === 'string' &&
    (value === null || Number.isFinite(value)) &&
    typeof ago === 'number'
  );
};

/** Asks the game's own site (src/tuning/endpoint.ts). */
export function siteSource(url: string, code: string, get: typeof fetch = fetch): Source {
  return async (after) => {
    try {
      const answer = await get(`${url}?${new URLSearchParams({ code, after: String(after) })}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      // A site with nowhere to keep changes says so, and one with no endpoint at all sends a page.
      if (!answer.headers.get('content-type')?.includes('json'))
        return { ok: false, why: answer.status < 500 ? 'unset' : 'offline' };
      if (answer.status === 501) return { ok: false, why: 'unset' };
      const { sent } = (await answer.json()) as { sent?: unknown };
      if (!answer.ok || !Array.isArray(sent)) return { ok: false, why: 'offline' };
      return { ok: true, sent: sent.filter(isSent) };
    } catch {
      return { ok: false, why: 'offline' };
    }
  };
}

/** Does what was sent, in order. Returns what it couldn't do: a dial it doesn't know, or a wild number. */
export function obey(tuner: Tuner, sent: readonly Sent[], nowMs = Date.now()): string[] {
  const refused: string[] = [];
  for (let i = 0; i < sent.length; i++) {
    const { what, value, ago } = sent[i] as Sent;
    const atMs = nowMs - ago * 1000;
    if (what === 'undo') tuner.undo('away', atMs);
    else if (what === 'reset') tuner.reset('away', atMs);
    else if (what === 'back') tuner.back(atMs - (value ?? 0) * 60_000, 'away', atMs);
    else {
      // Dials sent in one go are turned in one go, so one undo takes them all back.
      const to: Record<string, number | null> = { [what]: value };
      for (let next = sent[i + 1]; next && next.ago === ago; next = sent[i + 1]) {
        if (['undo', 'reset', 'back'].includes(next.what) || next.what in to) break;
        to[next.what] = next.value;
        i++;
      }
      refused.push(...tuner.set(to, 'away', atMs));
    }
  }
  return refused;
}

/** How it's going: not listening, asking for the first time, up to date, nowhere to ask, or no answer. */
export type Hearing = 'off' | 'asking' | 'listening' | 'unset' | 'offline';

/** The page, as far as this cares: whether anybody can see it, and when that changes. */
export interface Watched {
  hidden: () => boolean;
  changed: (tell: () => void) => void;
}

export const thisPage: Watched = {
  hidden: () => document.hidden,
  changed: (tell) => {
    document.addEventListener('visibilitychange', tell);
  },
};

export interface ListenerHooks {
  /** The last change it's had. */
  after: () => number;
  heard: (sent: Sent[]) => void;
  hearing: (how: Hearing) => void;
}

/**
 * Asks for changes every so often, but only while it's switched on and the page is showing. With no
 * answer it asks less and less often, so a game with nowhere to ask hardly tries.
 */
export class Listener {
  readonly #source: Source;
  readonly #rules: { everyS: number; slowestS: number };
  readonly #hooks: ListenerHooks;
  readonly #page: Watched;
  #on = false;
  #waitS: number;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** Goes up whenever it starts over, so a late answer to an old question is dropped. */
  #turn = 0;
  #hearing: Hearing = 'off';

  constructor(
    source: Source,
    rules: { everyS: number; slowestS: number },
    hooks: ListenerHooks,
    page = thisPage,
  ) {
    this.#source = source;
    this.#rules = rules;
    this.#hooks = hooks;
    this.#page = page;
    this.#waitS = rules.everyS;
    page.changed(() => {
      if (!this.#on) return;
      if (page.hidden()) this.#hush();
      else void this.ask();
    });
  }

  get hearing(): Hearing {
    return this.#hearing;
  }

  start(): void {
    if (this.#on) return;
    this.#on = true;
    this.#tell('asking');
    if (!this.#page.hidden()) void this.ask();
  }

  stop(): void {
    this.#on = false;
    this.#hush();
    this.#tell('off');
  }

  /** Asks right now, instead of waiting for the next turn. Returns how many changes there were. */
  async ask(): Promise<number | null> {
    if (!this.#on) return null;
    this.#hush();
    const turn = this.#turn;
    const answer = await this.#source(this.#hooks.after());
    if (turn !== this.#turn) return null;
    const { everyS, slowestS } = this.#rules;
    if (answer.ok) this.#waitS = everyS;
    else this.#waitS = answer.why === 'unset' ? slowestS : Math.min(slowestS, this.#waitS * 2);
    this.#timer = setTimeout(() => void this.ask(), this.#waitS * 1000);
    this.#tell(answer.ok ? 'listening' : answer.why);
    if (!answer.ok) return null;
    if (answer.sent.length > 0) this.#hooks.heard(answer.sent);
    return answer.sent.length;
  }

  #hush(): void {
    clearTimeout(this.#timer);
    this.#turn++;
  }

  #tell(how: Hearing): void {
    if (how === this.#hearing) return;
    this.#hearing = how;
    this.#hooks.hearing(how);
  }
}
