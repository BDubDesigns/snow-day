import { logExportJson } from '@qcfailed/kit/logs';
import { logsEndpoint } from '@qcfailed/kit/logs/endpoint';
import { describe, expect, it } from 'vitest';
import { gated } from '../src/server/logGate';
import { whyNot } from '../src/view/playtest';
import { data } from './play';

const { upload } = data.logs;
const URL_ = 'https://game.test/api/logs';
const body = logExportJson([{ type: 'session.start' }], 'main @ abc1234', new Date());

const link = (at: RequestInfo | URL): string => (at instanceof Request ? at.url : at.toString());

/** The game's site with pretend storage and a pretend cache, and a clock the test moves. */
class Site {
  readonly kept = new Map<string, string>();
  readonly #notes = new Map<string, number>();
  now = Date.UTC(2026, 11, 25, 9);
  bound = true;

  readonly #run = gated(logsEndpoint(upload, { now: () => new Date(this.now) }), upload, {
    now: () => new Date(this.now),
    notes: {
      match: (at) =>
        Promise.resolve(
          (this.#notes.get(link(at)) ?? 0) > this.now ? new Response('sent') : undefined,
        ),
      put: (at, note) => {
        const s = Number(/max-age=(\d+)/.exec(note.headers.get('cache-control') ?? '')?.[1]);
        this.#notes.set(link(at), this.now + s * 1000);
        return Promise.resolve();
      },
    },
  });

  ask(init: RequestInit = {}, from = '1.2.3.4'): Promise<Response> {
    const LOGS = {
      put: (key: string, value: string) => {
        this.kept.set(key, value);
        return Promise.resolve();
      },
      list: ({ prefix, limit }: { prefix: string; limit: number }) =>
        Promise.resolve({
          keys: [...this.kept.keys()].filter((k) => k.startsWith(prefix)).slice(0, limit),
        }),
    };
    const request = new Request(URL_, {
      method: 'POST',
      body,
      ...init,
      headers: { 'cf-connecting-ip': from },
    });
    return this.#run({ request, env: this.bound ? { LOGS } : {} });
  }
}

describe('sending a log', () => {
  it('keeps it and answers with a code to quote', async () => {
    const site = new Site();
    const answer = await site.ask();
    expect(answer.status).toBe(200);
    const { code } = (await answer.json()) as { code: string };
    expect(code).toHaveLength(upload.codeLength);
    expect([...site.kept.keys()][0]).toMatch(new RegExp(`^20261225-.*-${code}$`));
  });

  it('gives nothing back to anyone who asks to read', async () => {
    const site = new Site();
    await site.ask();
    const answer = await site.ask({ method: 'GET', body: null });
    expect(answer.status).toBe(405);
    expect(await answer.text()).not.toContain('session.start');
  });

  it('takes one at a time from the same place, and others meanwhile', async () => {
    const site = new Site();
    expect((await site.ask()).status).toBe(200);
    expect((await site.ask()).status).toBe(429);
    expect((await site.ask({}, '5.6.7.8')).status).toBe(200);
    site.now += upload.waitS * 1000;
    expect((await site.ask()).status).toBe(200);
    expect(site.kept.size).toBe(3);
  });

  it('stops for the day once enough have come in, and starts again the next', async () => {
    const site = new Site();
    for (let i = 0; i < upload.perDay; i++) expect((await site.ask({}, `a${i}`)).status).toBe(200);
    expect((await site.ask({}, 'one more')).status).toBe(429);
    expect(site.kept.size).toBe(upload.perDay);
    site.now += 24 * 3600 * 1000;
    expect((await site.ask({}, 'one more')).status).toBe(200);
  });

  it('turns away anything too big, or that is not a log', async () => {
    const site = new Site();
    expect((await site.ask({ body: 'x'.repeat(upload.maxBytes + 1) }, 'a')).status).toBe(413);
    expect((await site.ask({ body: 'hello' }, 'b')).status).toBe(400);
    expect(site.kept.size).toBe(0);
  });

  it('can never fill more than a third of the free storage', () => {
    expect(upload.maxBytes * upload.perDay * upload.keepDays).toBeLessThan(1e9 / 3);
  });

  it('says plainly when there is no storage, and when there have been too many', async () => {
    const site = new Site();
    site.bound = false;
    const answer = await site.ask();
    const { error } = (await answer.json()) as { error: string };
    expect(whyNot(`the server said ${answer.status}: ${error}`)).toMatch(/isn't set up yet/);
    expect(whyNot('the server said 429: No more logs today')).toMatch(/Too many/);
    expect(whyNot('no connection (TypeError)')).toMatch(/^No connection/);
    expect(whyNot('the server said 502')).toMatch(/file/);
  });
});
