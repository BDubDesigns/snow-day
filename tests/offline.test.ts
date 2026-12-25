import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const HOME = 'https://game.test/';
type Handler = (event: object) => void;

/** public/sw.js, run with a pretend browser round it. `site` is what's online, or null with no signal. */
class Device {
  site: Record<string, string> | null;
  readonly box = new Map<string, Response>();
  readonly #on: Record<string, Handler> = {};

  constructor(site: Record<string, string>) {
    this.site = site;
    const url = (r: string | { url: string }): string => (typeof r === 'string' ? r : r.url);
    const fetch = (r: string | { url: string }): Promise<Response> => {
      if (!this.site) return Promise.reject(new TypeError('no signal'));
      const body = this.site[url(r)];
      const type = url(r) === HOME ? 'text/html; charset=utf-8' : 'text/javascript';
      return Promise.resolve(
        new Response(body ?? 'gone', {
          status: body === undefined ? 404 : 200,
          headers: { 'content-type': type },
        }),
      );
    };
    const match = (r: string | { url: string }): Promise<Response | undefined> =>
      Promise.resolve(this.box.get(url(r))?.clone());
    const put = (r: string | { url: string }, page: Response): Promise<void> => {
      this.box.set(url(r), page);
      return Promise.resolve();
    };
    const box = {
      match,
      put,
      add: async (r: string) => put(r, await fetch(r)),
      delete: (r: string) => Promise.resolve(this.box.delete(r)),
      keys: () => Promise.resolve([...this.box.keys()].map((k) => ({ url: k }))),
    };
    const self = {
      registration: { scope: HOME },
      clients: { claim: () => Promise.resolve() },
      skipWaiting: () => Promise.resolve(),
      addEventListener: (type: string, f: Handler) => (this.#on[type] = f),
    };
    const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call
    new Function('self', 'caches', 'fetch', code)(
      self,
      { open: () => Promise.resolve(box), match },
      fetch,
    );
  }

  /** Sends it an event and waits for everything it starts. The answer's text, if it gave one. */
  async tell(type: string, request: object = {}): Promise<string | undefined> {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    this.#on[type]?.({
      request: { method: 'GET', ...request },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
      respondWith: (p: Promise<Response>) => (answer = p),
    });
    const text = await (await answer)?.text();
    await Promise.all(waits);
    return text;
  }

  open(): Promise<string | undefined> {
    return this.tell('fetch', { mode: 'navigate', url: HOME });
  }
}

const build = (n: number): Record<string, string> => ({
  [HOME]: `<script src="./assets/index-${n}.js"></script>`,
  [`${HOME}assets/index-${n}.js`]: `build ${n}`,
});
const script = (n: number): object => ({ mode: 'cors', url: `${HOME}assets/index-${n}.js` });

describe('the installed copy', () => {
  it('opens with no signal, right after the first visit', async () => {
    const d = new Device(build(1));
    await d.tell('install');
    d.site = null;
    expect(await d.open()).toContain('index-1.js');
    expect(await d.tell('fetch', script(1))).toBe('build 1');
  });

  it('gets a new build the first time it opens with a signal, and drops the old one', async () => {
    const d = new Device(build(1));
    await d.tell('install');
    d.site = build(2);
    expect(await d.open()).toContain('index-2.js');
    d.site = null;
    expect(await d.open()).toContain('index-2.js');
    expect(await d.tell('fetch', script(2))).toBe('build 2');
    expect([...d.box.keys()].some((k) => k.includes('index-1'))).toBe(false);
  });

  it("keeps the good copy when the site answers with something that isn't the game", async () => {
    const d = new Device(build(1));
    await d.tell('install');
    d.site = { [HOME]: '<h1>Back soon</h1>' };
    await d.open();
    d.site = null;
    expect(await d.open()).toContain('index-1.js');
  });
});
