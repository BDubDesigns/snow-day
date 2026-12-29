import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { coop } from '../src/data/coop';
import { meetingEndpoint } from '../src/server/meeting';

/** The site with a real database behind it, standing in for Cloudflare's. */
export class Site {
  readonly db = new DatabaseSync(':memory:');
  bound = true;
  /** No signal. */
  down = false;
  asked = 0;
  readonly #run = meetingEndpoint('snow-day', coop.rooms);

  constructor() {
    this.db.exec(readFileSync('src/server/coop.sql', 'utf8'));
  }

  ask(body: unknown, more: RequestInit = {}): Promise<Response> {
    this.asked++;
    const TUNING = {
      prepare: (sql: string) => ({
        bind: (...values: (string | number)[]) => ({
          all: () => Promise.resolve({ results: this.db.prepare(sql).all(...values) }),
          run: () =>
            Promise.resolve({
              meta: { changes: Number(this.db.prepare(sql).run(...values).changes) },
            }),
        }),
      }),
    };
    const request = new Request('https://game.test/api/coop', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      ...more,
    });
    return this.#run({ request, env: this.bound ? { TUNING } : {} });
  }

  readonly fetch = (_: unknown, init?: RequestInit): Promise<Response> =>
    this.down ? Promise.reject(new TypeError('Failed to fetch')) : this.ask(init?.body);

  count(table: string): number {
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  }
  later(s: number): void {
    for (const t of ['coop_rooms', 'coop_knocks'])
      this.db.prepare(`UPDATE ${t} SET until = until - ?`).run(s);
  }
}
