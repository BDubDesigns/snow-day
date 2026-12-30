import { checkLogExport, type LogEvent } from '@qcfailed/kit/logs';
import { describe, expect, it } from 'vitest';
import { type About, cut, isPreview, packAbout, readAbout } from '../src/report/about';
import { type Clock, type Fate, Outbox, type Went } from '../src/report/outbox';
import { pack, type Report } from '../src/report/pack';
import { Pace } from '../src/report/pace';
import { where } from '../src/report/where';
import { data, Script } from './play';

const { report: rules, upload, frames } = data.logs;
const asked: About = { why: 'asked', where: 'yard', picture: true };
const itself: About = { why: 'stutter', where: 'yard', picture: true };

/** Lets promises that are ready run. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('a few words about a report', () => {
  it('come through a header whole, whatever they say', () => {
    const about = { ...asked, note: 'Spiky ❄ "banks", 100%\n' };
    expect(packAbout(about)).toMatch(/^[\x21-\x7e]+$/);
    expect(readAbout(packAbout(about))).toEqual(about);
  });

  it('are nothing at all when they are missing, garbled or too long', () => {
    for (const bad of [null, '', '%', 'hello', packAbout({ ...asked, note: 'x'.repeat(3000) })])
      expect(readAbout(bad)).toBeNull();
  });

  it('are cut between characters', () => {
    expect(cut('❄️ab🚗🚗', 5)).toBe('❄️ab🚗');
    expect(() => encodeURIComponent(cut('🚗🚗', 1))).not.toThrow();
  });
});

describe('a preview', () => {
  it('is a branch of the site, and never the live one or a copy somewhere else', () => {
    const { site } = rules;
    expect(isPreview(`claude-report-button.${site}`, site)).toBe(true);
    for (const host of [site, `main.${site}`, 'localhost', `x${site}`, `${site}.example.com`])
      expect(isPreview(host, site)).toBe(false);
  });
});

describe('telling a stutter', () => {
  const pace = (): Pace => new Pace(rules.stutter, frames.pauseMs);
  /** Plays `s` seconds of frames, `ms` long, with `late` of them a second taking `lateMs`. Returns how many it told. */
  const play = (p: Pace, s: number, ms: number, late = 0, lateMs = 60): number => {
    let told = 0;
    for (let i = 0; i < s; i++) {
      let left = 1000.01;
      for (let k = 0; left > 0; k++) {
        const took = k < late ? lateMs : ms;
        left -= took;
        if (p.frame(took, true)) told++;
      }
    }
    return told;
  };

  it('is one report for late frames that keep coming, like the plowed bank on Dec 28', () => {
    const p = pace();
    expect(play(p, 30, 8.33)).toBe(0);
    expect(play(p, 20, 12, 5)).toBe(1);
    expect(p.recent().usual).toBeGreaterThan(80);
    // Only once it's been fine for a while is the next one news.
    expect(play(p, 4, 8.33) + play(p, 10, 12, 5)).toBe(0);
    expect(play(p, 15, 8.33) + play(p, 10, 12, 5)).toBe(1);
  });

  it('is not a hitch or two, a slower phone, or a screen that changes its rate', () => {
    const p = pace();
    expect(play(p, 30, 8.33) + play(p, 3, 8.33, 6) + play(p, 30, 8.33)).toBe(0);
    expect(play(p, 60, 16.7)).toBe(0);
    expect(play(pace(), 120, 33.4)).toBe(0);
  });

  it('is a game that hardly moves, however long it has been that way', () => {
    expect(play(pace(), 60, 80)).toBe(1);
  });

  it('never counts the first seconds, a menu, or a page that was away', () => {
    const p = pace();
    expect(play(p, rules.stutter.settleS, 80)).toBe(0);
    p.frame(16, false);
    expect(play(p, rules.stutter.settleS, 80)).toBe(0);
    p.frame(5000, true);
    expect(play(p, rules.stutter.settleS, 80)).toBe(0);
  });
});

describe('reports on their way out', () => {
  /** An outbox with answers lined up, and a clock the test moves. */
  class Post {
    now = 0;
    readonly sent: { at: number; json: string }[] = [];
    readonly fates: Fate[] = [];
    readonly answers: Went[] = [];
    #timers: { at: number; f: () => void }[] = [];
    readonly #clock: Clock = {
      now: () => this.now,
      later: (f, ms) => {
        const timer = { at: this.now + ms, f };
        this.#timers.push(timer);
        return () => {
          this.#timers = this.#timers.filter((t) => t !== timer);
        };
      },
    };
    readonly box = new Outbox(
      ({ json }) => {
        this.sent.push({ at: this.now, json });
        return Promise.resolve(this.answers.shift() ?? 'sent');
      },
      { waitS: upload.waitS, retryS: rules.retryS, waiting: rules.waiting },
      (_, fate) => this.fates.push(fate),
      this.#clock,
    );
    async pass(s: number): Promise<void> {
      const until = this.now + s * 1000;
      for (;;) {
        await settle();
        const [next] = this.#timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at);
        if (!next) break;
        this.#timers = this.#timers.filter((t) => t !== next);
        this.now = Math.max(this.now, next.at);
        next.f();
      }
      this.now = until;
    }
  }

  it('go one after another, the second by itself once the site takes another', async () => {
    const post = new Post();
    post.box.add({ about: asked, json: 'one' });
    await post.pass(5);
    post.box.add({ about: asked, json: 'two' });
    expect(post.fates).toEqual(['going', 'sent', 'queued']);
    await post.pass(60);
    expect(post.sent).toEqual([
      { at: 0, json: 'one' },
      { at: upload.waitS * 1000, json: 'two' },
    ]);
    expect(post.fates.at(-1)).toBe('sent');
  });

  it('wait for a connection, and go as soon as there is one', async () => {
    const post = new Post();
    post.answers.push('offline', 'offline');
    post.box.add({ about: asked, json: 'one' });
    await post.pass(rules.retryS + 1);
    expect(post.sent).toHaveLength(2);
    expect(post.fates.at(-1)).toBe('offline');
    post.box.nudge();
    await post.pass(0);
    expect(post.fates.at(-1)).toBe('sent');
    await post.pass(300);
    expect(post.sent).toHaveLength(3);
  });

  it('try again when the site has only just had one from somebody else here', async () => {
    const post = new Post();
    post.answers.push('wait');
    post.box.add({ about: asked, json: 'one' });
    await post.pass(upload.waitS + 1);
    expect(post.sent).toHaveLength(2);
    expect(post.fates.at(-1)).toBe('sent');
  });

  it('that nobody asked for get one go, and hold nobody up', async () => {
    const post = new Post();
    post.answers.push('offline');
    post.box.add({ about: itself, json: 'auto' });
    post.box.add({ about: asked, json: 'one' });
    await post.pass(1);
    expect(post.sent.map((s) => s.json)).toEqual(['auto', 'one']);
  });

  it('stop piling up when nothing gets out', async () => {
    const post = new Post();
    post.answers.push('offline');
    for (let i = 0; i <= rules.waiting; i++) post.box.add({ about: asked, json: `${i}` });
    await post.pass(0);
    expect(post.fates.filter((f) => f === 'failed')).toHaveLength(1);
  });
});

describe('what goes in one', () => {
  const report = (picture: string): Report => ({
    why: 'asked',
    note: 'Spiky ❄',
    takenAt: '2026-12-29T15:00:00.000Z',
    at: { screen: 'yard' },
    rate: { fps: [120], worstMs: [9], usual: 120 },
    device: {},
    picture,
  });
  const events: LogEvent[] = Array.from({ length: 9000 }, (_, seq) => ({
    seq,
    t: seq,
    session: 's',
    type: 'snow.scoop',
    data: { tool: 'red', litres: 12.5 },
  }));

  it('is a log that anything reading logs can read, and the oldest lines make room for the picture', () => {
    const picture = `data:image/jpeg;base64,${'A'.repeat((rules.picture.maxBytes * 4) / 3)}`;
    const { json, dropped } = pack(events, 'x @ 1', new Date(), report(picture), upload.maxBytes);
    const read = checkLogExport(json, upload.maxBytes);
    expect(read.ok).toBe(true);
    const all = JSON.parse(json) as { events: LogEvent[]; report: Report };
    expect(all.report).toEqual(report(picture));
    expect(dropped).toBeGreaterThan(0);
    expect(all.events[0]?.seq).toBe(dropped);
    expect(all.events.at(-1)?.seq).toBe(8999);
    // Still a good long stretch of play with the biggest picture there is.
    expect(all.events.length).toBeGreaterThan(1500);
  });

  it('works with no log and no picture at all', () => {
    const { json } = pack([], 'x @ 1', new Date(), report(''), upload.maxBytes);
    expect(checkLogExport(json, upload.maxBytes).ok).toBe(true);
  });
});

describe('where they are', () => {
  it('is plain numbers, for standing somebody else in the same spot', () => {
    const { state } = new Script().put(1.5, 3, Math.PI / 2, -0.5).give('pusher');
    const at = where(state, { screen: 'yard', mode: 'arcade', house: 'brick', words: [] });
    expect(at).toMatchObject({
      screen: 'yard',
      house: 'brick',
      yard: { x: 1.5, z: 3, yaw: 90, pitch: -29 },
      tool: 'pusher',
      doing: 'none',
      storm: state.snow.storm.id,
    });
    expect(at).not.toHaveProperty('ride');
    expect(JSON.parse(JSON.stringify(at))).toEqual(at);
  });

  it('is the store as well, from in there', () => {
    const { state } = new Script();
    const shopper = { x: 2, z: 4, yaw: 0, pitch: 0, at: 'pusher' };
    expect(where(state, { screen: 'store', shopper })).toMatchObject({
      store: { x: 2, z: 4, at: 'pusher' },
    });
  });
});
