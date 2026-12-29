import { z } from 'zod';

// Asking the site's own meeting place (src/server/meeting.ts) for things. Only used by somebody who's
// chosen to play with a friend.

/** Somebody at the door: how to reach them, and a number their page made up, so they can come back. */
export interface Knock {
  n: number;
  who: string;
  offer: string;
}

/** Why there's no answer: no such yard, no room for another, a site with no meeting place, or no signal. */
export type NoAnswer = 'none' | 'full' | 'unset' | 'offline';
export type Asked<T> = { ok: true; got: T } | { ok: false; why: NoAnswer };

const WHY: Partial<Record<number, NoAnswer>> = { 404: 'none', 429: 'full', 501: 'unset' };
const nothing = z.object({});
const room = z.object({ room: z.string().max(20), key: z.string().max(64) });
const knock = z.object({ n: z.number().int() });
const knocks = z.object({
  knocks: z.array(z.object({ n: z.number().int(), who: z.string(), offer: z.string() })),
});
const heard = z.object({ answer: z.string().optional() });

export class Door {
  readonly #url: string;
  readonly #get: typeof fetch;

  constructor(url: string, get: typeof fetch = (...a) => fetch(...a)) {
    this.#url = url;
    this.#get = get;
  }

  async #ask<T>(what: object, answer: z.ZodType<T>, last = false): Promise<Asked<T>> {
    try {
      const got = await this.#get(this.#url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(what),
        // The last thing a page asks for has to outlive it.
        ...(last ? { keepalive: true } : { signal: AbortSignal.timeout(8000) }),
      });
      // A site with no endpoint at all sends a page.
      if (!got.headers.get('content-type')?.includes('json')) return { ok: false, why: 'unset' };
      if (!got.ok) return { ok: false, why: WHY[got.status] ?? 'offline' };
      const read = answer.safeParse(await got.json());
      return read.success ? { ok: true, got: read.data } : { ok: false, why: 'offline' };
    } catch {
      return { ok: false, why: 'offline' };
    }
  }

  open(): Promise<Asked<{ room: string; key: string }>> {
    return this.#ask({ do: 'open' }, room);
  }
  look(room: string, key: string): Promise<Asked<{ knocks: Knock[] }>> {
    return this.#ask({ do: 'look', room, key }, knocks);
  }
  answer(room: string, key: string, n: number, answer: string): Promise<Asked<object>> {
    return this.#ask({ do: 'answer', room, key, n, answer }, nothing);
  }
  close(room: string, key: string): Promise<Asked<object>> {
    return this.#ask({ do: 'close', room, key }, nothing, true);
  }
  knock(room: string, who: string, offer: string): Promise<Asked<{ n: number }>> {
    return this.#ask({ do: 'knock', room, who, offer }, knock);
  }
  heard(room: string, who: string, n: number): Promise<Asked<{ answer?: string | undefined }>> {
    return this.#ask({ do: 'heard', room, who, n }, heard);
  }
}
