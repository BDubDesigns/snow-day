import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flatOut, standing } from '../src/core/drive';
import { atHouse } from '../src/core/house';
import { letOut, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { IDLE, newGame } from '../src/core/state';
import { step } from '../src/core/step';
import { stormOf } from '../src/core/storm';
import { loadGameData, parseGameData, rawGameData } from '../src/data';
import { dialProblems, readAt, tidy, writeAt } from '../src/tuning/dials';
import { type Database, tuningEndpoint } from '../src/tuning/endpoint';
import { type Answer, Listener, obey, type Sent, siteSource } from '../src/tuning/remote';
import { type Move, Tuner } from '../src/tuning/tuner';

const fresh = (): { data: ReturnType<typeof loadGameData>; tuner: Tuner; moves: Move[][] } => {
  const data = loadGameData();
  const tuner = new Tuner(data, data.tuning.groups, data.tuning.keep);
  tuner.on = true;
  const moves: Move[][] = [];
  tuner.onChange = (m) => moves.push([...m]);
  return { data, tuner, moves };
};
const SPEED = 'drive.steer.perS';
const TOP = 'drive.topMps';
const MIN = 60_000;

describe('the dials', () => {
  it('leaves the game working at either end of every one', () => {
    for (const dial of loadGameData().tuning.groups.flatMap((g) => g.dials))
      for (const end of [dial.min, dial.max]) {
        const raw = structuredClone(rawGameData);
        writeAt(raw, dial.id, end / dial.times);
        expect(() => parseGameData(raw), dial.id).not.toThrow();
      }
  });

  it('says what is wrong with a list', () => {
    const data = loadGameData();
    const [group] = data.tuning.groups;
    const [dial] = group?.dials ?? [];
    if (!dial) throw new Error('No dials');
    const says = (change: object): string[] =>
      dialProblems(data, [{ name: 'x', dials: [{ ...dial, ...change }] }]);
    expect(says({})).toEqual([]);
    expect(says({ id: 'drive.nothing' })).toEqual(['drive.nothing is not a number in the data']);
    expect(says({ id: 'drive.steer' })).toEqual(['drive.steer is not a number in the data']);
    expect(says({ max: 20 })[0]).toMatch(/outside its own range/);
    expect(dialProblems(data, [{ name: 'x', dials: [dial, dial] }])).toHaveLength(1);
  });

  it('keeps as many places as its steps have', () => {
    expect(tidy({ step: 5 }, 315.13)).toBe(315);
    expect(tidy({ step: 0.05 }, 0.30000000000000004)).toBe(0.3);
    expect(tidy({ step: 1 }, -0.2)).toBe(0);
  });
});

describe('turning them', () => {
  it("changes the data the game's reading, in the units on the screen", () => {
    const { data, tuner } = fresh();
    tuner.set({ [TOP]: 60 }, 'here');
    expect(data.drive.topMps * 2.23694).toBeCloseTo(60, 6);
    // Every house's copy of the data has the same car in it.
    expect(atHouse(data, 'hall').drive.topMps).toBe(data.drive.topMps);
    tuner.set({ [TOP]: null }, 'here');
    expect(data.drive).toEqual(rawGameData.drive);
  });

  it('is just as it shipped while it is off, and as it was left once it is on again', () => {
    const { data, tuner } = fresh();
    tuner.set({ [TOP]: 60 }, 'here');
    tuner.on = false;
    expect(data.drive).toEqual(rawGameData.drive);
    tuner.on = true;
    expect(data.drive.topMps * 2.23694).toBeCloseTo(60, 6);
  });

  it("leaves out what it doesn't know and what's out of range", () => {
    const { data, tuner, moves } = fresh();
    const bad = {
      [TOP]: 6000,
      'drive.paint': 5,
      'look.fov': 5,
      __proto__x: 1,
      [SPEED]: Number.NaN,
      'drive.twist': 3,
    };
    expect(tuner.set(bad, 'away')).toEqual([TOP, 'drive.paint', 'look.fov', '__proto__x', SPEED]);
    expect(moves.map((m) => m.map(({ dial }) => dial.id))).toEqual([['drive.twist']]);
    expect(data.drive.topMps).toBe(rawGameData.drive.topMps);
    expect([...tuner.fresh]).toEqual(['drive.twist']);
  });

  it('takes a drag back in one go, and never the change before it', () => {
    const { tuner } = fresh();
    const dial = tuner.dial(TOP);
    if (!dial) throw new Error('No dial');
    tuner.set({ [SPEED]: 500 }, 'away', 1000);
    // The first touch of a slider can be right where it already is.
    [48, 45, 50, 60].forEach((v, i) => {
      tuner.set({ [TOP]: v }, 'here', 1100 + i * 50);
    });
    expect(tuner.line).toHaveLength(3);
    tuner.undo('here', 3000);
    expect(tuner.turned).toEqual({ [SPEED]: 500 });
    tuner.undo('here', 3100);
    expect(tuner.turned).toEqual({});
    expect(tuner.canUndo).toBe(false);
    expect(tuner.now(dial)).toBe(48);
  });

  it('goes back to how it was at some time, and that can be undone', () => {
    const { tuner } = fresh();
    tuner.set({ [TOP]: 60 }, 'away', 10 * MIN);
    tuner.set({ [TOP]: 50 }, 'here', 14 * MIN);
    tuner.undo('here', 15 * MIN);
    tuner.set({ [TOP]: 40 }, 'away', 16 * MIN);
    tuner.back(14.5 * MIN, 'away', 19 * MIN);
    expect(tuner.turned).toEqual({ [TOP]: 50 });
    tuner.undo('away', 20 * MIN);
    expect(tuner.turned).toEqual({ [TOP]: 40 });
    tuner.back(0, 'away', 21 * MIN);
    expect(tuner.turned).toEqual({});
    tuner.reset('away', 22 * MIN);
    expect(tuner.line.at(-1)?.atMs).toBe(21 * MIN);
  });

  it('carries on from last time, without anything that no longer fits', () => {
    const { data, tuner } = fresh();
    tuner.set({ [TOP]: 60 }, 'here', 1);
    tuner.set({ [SPEED]: 500 }, 'here', 2);
    const line = JSON.parse(JSON.stringify(tuner.line)) as { turned: Record<string, number> }[];
    Object.assign(line[2]?.turned ?? {}, { 'drive.gone': 4, 'drive.twist': 900 });
    const next = new Tuner(loadGameData(), data.tuning.groups, 150, line);
    expect(next.turned).toEqual({ [TOP]: 60, [SPEED]: 500 });
    next.undo('here');
    expect(next.turned).toEqual({ [TOP]: 60 });
    for (const junk of [null, 'x', [], [null, 3], [{ n: 'a' }]])
      expect(new Tuner(loadGameData(), data.tuning.groups, 150, junk).turned).toEqual({});
  });

  it('only remembers so much, and still undoes what it does remember', () => {
    const data = loadGameData();
    const tuner = new Tuner(data, data.tuning.groups, 4);
    for (let i = 0; i < 10; i++) tuner.set({ [TOP]: 50 + i }, 'away', i);
    expect(tuner.line).toHaveLength(4);
    for (let i = 0; i < 9; i++) if (tuner.canUndo) tuner.undo('here', 20 + i);
    expect(tuner.canUndo).toBe(false);
  });

  it('writes out what changed, ready for the data', () => {
    const { tuner } = fresh();
    tuner.set({ [SPEED]: 400 }, 'here');
    expect(tuner.words()).toBe(
      'Steering speed: 315\u00b0/s to 400\u00b0/s (drive.steer.perS: 5.5 to 6.981)',
    );
  });
});

/** The site with a real database behind it, standing in for Cloudflare's. */
class Site {
  readonly db = new DatabaseSync(':memory:');
  bound = true;
  asked = 0;
  readonly #run = tuningEndpoint('snow-day');

  constructor() {
    this.db.exec(readFileSync('src/tuning/tuning.sql', 'utf8'));
  }

  readonly fetch = async (url: RequestInfo | URL): Promise<Response> => {
    this.asked++;
    const TUNING: Database = {
      prepare: (sql) => ({
        bind: (...values) => ({
          all: () => Promise.resolve({ results: this.db.prepare(sql).all(...values) }),
        }),
      }),
    };
    const request = new Request(new URL(url as string, 'https://game.test/'));
    return this.#run({ request, env: this.bound ? { TUNING } : {} });
  };

  /** What Claude runs, as the README has it. */
  send(what: string, value: number | null = null, game = 'snow-day', code = 'moose-42'): void {
    this.db
      .prepare('INSERT INTO tuning (game,code,what,value) VALUES (?,?,?,?)')
      .run(game, code, what, value);
  }
}

describe('changes from away', () => {
  it('only ever come from the site to the device they are for', async () => {
    const site = new Site();
    const ask = siteSource('/api/tuning', 'moose-42', site.fetch);
    expect(await ask(0)).toEqual({ ok: true, sent: [] });
    site.send(TOP, 60);
    site.send(TOP, 70, 'snow-day', 'otter-11');
    site.send(TOP, 80, 'other-game');
    site.send(SPEED);
    const answer = (await ask(0)) as { sent: Sent[] };
    expect(answer.sent.map(({ n, what, value }) => [n, what, value])).toEqual([
      [1, TOP, 60],
      [4, SPEED, null],
    ]);
    expect(await ask(4)).toEqual({ ok: true, sent: [] });
  });

  it('takes nothing but a code and a number, and nothing but a look', async () => {
    const run = tuningEndpoint('snow-day');
    const status = async (query: string, init?: RequestInit): Promise<number> =>
      (await run({ request: new Request(`https://game.test/api/tuning${query}`, init), env: {} }))
        .status;
    expect(await status('?code=moose-42&after=0')).toBe(501);
    expect(await status('?code=moose-42&after=0', { method: 'POST' })).toBe(405);
    for (const bad of ['', '?code=moose', "?code=moose-42'--", '?code=moose-42&after=-1'])
      expect(await status(bad), bad).toBe(400);
  });

  it('says when there is nowhere to ask, and when there is no answer', async () => {
    const ask = (get: () => Promise<Response>): Promise<Answer> =>
      siteSource('/api/tuning', 'moose-42', get)(0);
    const site = new Site();
    site.bound = false;
    expect(await siteSource('/api/tuning', 'moose-42', site.fetch)(0)).toEqual({
      ok: false,
      why: 'unset',
    });
    // A site with no endpoint answers with its page.
    const page = new Response('<html>', { headers: { 'content-type': 'text/html' } });
    expect(await ask(() => Promise.resolve(page))).toEqual({ ok: false, why: 'unset' });
    expect(await ask(() => Promise.reject(new Error('no signal')))).toEqual({
      ok: false,
      why: 'offline',
    });
    const odd = Response.json({ sent: [{ n: 1, what: 5 }, { n: 2 }, null] });
    expect(await ask(() => Promise.resolve(odd))).toEqual({ ok: true, sent: [] });
  });

  it('are done in order, and those sent together are undone together', () => {
    const { tuner } = fresh();
    const now = 100 * MIN;
    const sent = (...all: [string, number | null, number][]): Sent[] =>
      all.map(([what, value, ago], i) => ({ n: i + 1, what, value, ago }));
    expect(
      obey(tuner, sent([TOP, 60, 600], [SPEED, 500, 600], [TOP, 50, 60], ['nope', 1, 60]), now),
    ).toEqual(['nope']);
    expect(tuner.turned).toEqual({ [TOP]: 50, [SPEED]: 500 });
    obey(tuner, sent(['undo', null, 2]), now);
    expect(tuner.turned).toEqual({ [TOP]: 60, [SPEED]: 500 });
    obey(tuner, sent(['undo', null, 1]), now);
    expect(tuner.turned).toEqual({});
    obey(tuner, sent(['back', 5, 0]), now);
    expect(tuner.turned).toEqual({ [TOP]: 60, [SPEED]: 500 });
    obey(tuner, sent(['reset', null, 0]), now);
    expect(tuner.turned).toEqual({});
  });
});

describe('listening', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const rules = { everyS: 5, slowestS: 60 };

  const listen = (
    site: Site,
  ): { listener: Listener; heard: Sent[]; page: { hide: (hidden: boolean) => void } } => {
    const heard: Sent[] = [];
    let hidden = false;
    let tell = (): void => undefined;
    const listener = new Listener(
      siteSource('/api/tuning', 'moose-42', site.fetch),
      rules,
      {
        after: () => heard.at(-1)?.n ?? 0,
        heard: (sent) => heard.push(...sent),
        hearing: () => undefined,
      },
      {
        hidden: () => hidden,
        changed: (t) => {
          tell = t;
        },
      },
    );
    const hide = (now: boolean): void => {
      hidden = now;
      tell();
    };
    return { listener, heard, page: { hide } };
  };

  it('has a change within five seconds, once, and asks for nothing while it is off', async () => {
    const site = new Site();
    const { listener, heard } = listen(site);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(site.asked).toBe(0);
    listener.start();
    await vi.advanceTimersByTimeAsync(100);
    expect(listener.hearing).toBe('listening');
    site.send(TOP, 60);
    await vi.advanceTimersByTimeAsync(5000);
    expect(heard.map((s) => s.value)).toEqual([60]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(heard).toHaveLength(1);
    listener.stop();
    const { asked } = site;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(site.asked).toBe(asked);
    expect(await listener.ask()).toBeNull();
  });

  it('asks right away when told to, and then waits its five seconds again', async () => {
    const site = new Site();
    const { listener } = listen(site);
    listener.start();
    await vi.advanceTimersByTimeAsync(4000);
    site.send(TOP, 60);
    expect(await listener.ask()).toBe(1);
    expect(site.asked).toBe(2);
    await vi.advanceTimersByTimeAsync(4900);
    expect(site.asked).toBe(2);
    await vi.advanceTimersByTimeAsync(200);
    expect(site.asked).toBe(3);
  });

  it('stops while the page is out of sight, and asks as soon as it is back', async () => {
    const site = new Site();
    const { listener, page } = listen(site);
    listener.start();
    await vi.advanceTimersByTimeAsync(100);
    page.hide(true);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(site.asked).toBe(1);
    page.hide(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(site.asked).toBe(2);
  });

  it('hardly asks at all with nowhere to ask', async () => {
    const site = new Site();
    site.bound = false;
    const { listener } = listen(site);
    listener.start();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(listener.hearing).toBe('unset');
    expect(site.asked).toBeLessThanOrEqual(11);
    site.bound = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(listener.hearing).toBe('listening');
  });
});

describe('the car, tuned', () => {
  /** Down the middle of the long road out of town, flat out from a stop, then hard over. */
  const drive = (turned: Record<string, number>): { mph: number; turnsInS: number } => {
    const data = loadGameData();
    const tuner = new Tuner(data, data.tuning.groups, 10);
    tuner.on = true;
    tuner.set(turned, 'here');
    const at = atHouse(data, 'hall');
    const state = newGame(at, 'drive', new SnowField(at, stormOf(at, 'fresh')));
    letOut(state, at, townOf(data));
    // Nothing to run into, and no edge to the town: only the car's own numbers.
    const { town } = state;
    if (!town) throw new Error('No town');
    town.solids.keepOut = (x, z) => ({ x, z });
    town.fences.through = () => 0;
    town.snow.at = () => ({ road: 1, swept: false }) as ReturnType<typeof town.snow.at>;
    state.snow.heightAt = () => 0;
    const { walk } = at.town;
    Object.assign(walk, { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 });
    const m = (state.motor = standing({ x: 0, z: 0 }, 0));
    m.on = true;
    const tick = data.timing.tickS + 1e-6;
    for (let s = 0; s < 40; s += tick) step(state, { ...IDLE, gas: 1 }, tick, at);
    const mph = Math.hypot(m.vx, m.vz) * 2.23694;
    // From 40 mph, how long till it's turning as fast as 15 degrees a second.
    m.vz = -40 / 2.23694;
    m.vx = m.spin = m.steer = 0;
    m.yaw = 0;
    let turnsInS = 0;
    while (m.spin < 0.26 && turnsInS < 3) {
      step(state, { ...IDLE, gas: 0.4, moveX: 0.35 }, tick, at);
      turnsInS += tick;
    }
    return { mph, turnsInS };
  };

  it('really tops out where the panel says it does', () => {
    for (const turned of [{}, { [TOP]: 40 }, { 'drive.pullMps2': 20 }, { 'drive.windPerM': 8 }]) {
      const data = loadGameData();
      const tuner = new Tuner(data, data.tuning.groups, 10);
      tuner.on = true;
      tuner.set(turned, 'here');
      const said = flatOut(data.drive) * 2.23694;
      expect(Math.abs(drive(turned).mph - said), JSON.stringify(turned)).toBeLessThan(1);
    }
  });

  it('turns in sooner with the dials that say so', () => {
    const now = drive({}).turnsInS;
    const with_ = (turned: Record<string, number>): number => drive(turned).turnsInS;
    const found = {
      now,
      steeringSpeed: with_({ [SPEED]: 900 }),
      slowSteering: with_({ [SPEED]: 60 }),
      smallPushes: with_({ 'drive.steer.nudge': 2 }),
      swingWeight: with_({ 'drive.twist': 0.4 }),
      tireBite: with_({ 'drive.grip.stiff': 14 }),
      frontGrip: with_({ 'drive.grip.front': 9 }),
      atSpeed: with_({ 'drive.steer.halfAtMps': 70 }),
    };
    if (process.env['SHOW']) writeFileSync('/tmp/found.json', JSON.stringify(found));
    expect(found.slowSteering).toBeGreaterThan(now);
    expect(found.smallPushes).toBeLessThan(now);
    expect(found.swingWeight).toBeLessThan(now);
    expect(found.atSpeed).toBeLessThan(now);
  });

  it('reads its own numbers, wherever they are', () => {
    const data = loadGameData();
    expect(readAt(data, SPEED)).toBe(5.5);
    expect(readAt(data, 'drive.steer.nothing.here')).toBeUndefined();
  });
});
