import { logExportJson } from '@qcfailed/kit/logs';
import { logsEndpoint } from '@qcfailed/kit/logs/endpoint';
import { describe, expect, it } from 'vitest';
import { ABOUT, type About, packAbout } from '../src/report/about';
import { gated } from '../src/server/logGate';
import { whyNot } from '../src/view/playtest';
import { data } from './play';

const { upload, report } = data.logs;
const rules = { ...upload, site: report.site };
const forPeople = upload.perDay - upload.byItselfPerDay;
const URL_ = 'https://game.test/api/logs';
const body = logExportJson([{ type: 'session.start' }], 'main @ abc1234', new Date());

const link = (at: RequestInfo | URL): string => (at instanceof Request ? at.url : at.toString());

/** The game's site with pretend storage and a pretend cache, and a clock the test moves. */
class Site {
  readonly kept = new Map<string, string>();
  readonly beside = new Map<string, Record<string, unknown>>();
  readonly #notes = new Map<string, number>();
  now = Date.UTC(2026, 11, 25, 9);
  bound = true;

  readonly #run = gated(logsEndpoint(upload, { now: () => new Date(this.now) }), rules, {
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

  ask(init: RequestInit = {}, from = '1.2.3.4', about?: About, at = URL_): Promise<Response> {
    const LOGS = {
      put: (key: string, value: string, options: { metadata: Record<string, unknown> }) => {
        this.kept.set(key, value);
        this.beside.set(key, options.metadata);
        return Promise.resolve();
      },
      list: ({ prefix, limit }: { prefix: string; limit: number }) =>
        Promise.resolve({
          keys: [...this.kept.keys()].filter((k) => k.startsWith(prefix)).slice(0, limit),
        }),
    };
    const request = new Request(at, {
      method: 'POST',
      body,
      ...init,
      headers: { 'cf-connecting-ip': from, ...(about && { [ABOUT]: packAbout(about) }) },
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
    for (let i = 0; i < forPeople; i++) expect((await site.ask({}, `a${i}`)).status).toBe(200);
    expect((await site.ask({}, 'one more')).status).toBe(429);
    expect(site.kept.size).toBe(forPeople);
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

describe('sending a report', () => {
  const asked: About = {
    why: 'asked',
    where: 'arcade, brick, yard',
    picture: true,
    note: 'Spiky ❄',
  };
  const stutter: About = { why: 'stutter', where: 'yard', picture: true, fps: 14 };
  const preview = `https://some-branch.${report.site}/api/logs`;
  const live = `https://${report.site}/api/logs`;

  it('keeps a few words beside its name, so the newest can be looked over in a list', async () => {
    const site = new Site();
    expect((await site.ask({}, 'a', asked, live)).status).toBe(200);
    const [[key, words] = ['', {}]] = [...site.beside];
    expect(key).toMatch(/^20261225-090000-main-/);
    expect(words).toMatchObject({ ...asked, build: 'main @ abc1234', events: 1 });
  });

  it('takes one the game sent by itself from a preview and nowhere else', async () => {
    const site = new Site();
    for (const at of [live, URL_, `https://main.${report.site}/api/logs`])
      expect((await site.ask({}, 'a', stutter, at)).status).toBe(403);
    expect(site.kept.size).toBe(0);
    expect((await site.ask({}, 'a', stutter, preview)).status).toBe(200);
    expect([...site.kept.keys()][0]).toMatch(/^auto-20261225-/);
  });

  it('never lets those use up the room, or the turn, of one somebody asked for', async () => {
    const site = new Site();
    for (let i = 0; i < upload.byItselfPerDay; i++)
      expect((await site.ask({}, `a${i}`, stutter, preview)).status).toBe(200);
    expect((await site.ask({}, 'b', stutter, preview)).status).toBe(429);
    // From the very phone that's only just sent one by itself.
    expect((await site.ask({}, 'a0', asked, preview)).status).toBe(200);
    for (let i = 1; i < forPeople; i++)
      expect((await site.ask({}, `c${i}`, asked, preview)).status).toBe(200);
    expect(site.kept.size).toBe(upload.perDay);
    expect((await site.ask({}, 'd', asked, preview)).status).toBe(429);
  });

  it('says when to try again, if it was only too soon', async () => {
    const site = new Site();
    await site.ask({}, 'a', asked);
    expect((await site.ask({}, 'a', asked)).headers.get('retry-after')).toBe(String(upload.waitS));
  });

  it('is only a log if those few words are nonsense', async () => {
    const site = new Site();
    const nonsense = { why: 'because', where: 'x'.repeat(500) } as unknown as About;
    expect((await site.ask({}, 'a', nonsense)).status).toBe(200);
    expect([...site.beside.values()][0]).not.toHaveProperty('why');
  });
});
