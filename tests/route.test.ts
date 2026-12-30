import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { throughPile } from '../src/core/blockade';
import { parkedOut } from '../src/core/drive';
import type { GameEvent } from '../src/core/events';
import { atHouse } from '../src/core/house';
import { jobOn, toSay } from '../src/core/job';
import { newPlow } from '../src/core/plow';
import { arcadeJob } from '../src/core/recipe';
import { letOut, townOf } from '../src/core/roam';
import { newRoute, routeSpots, startOut } from '../src/core/route';
import { SnowField } from '../src/core/snowField';
import { Solids } from '../src/core/solids';
import { type GameState, IDLE, type Input, newGame } from '../src/core/state';
import { step } from '../src/core/step';
import { stormOf } from '../src/core/storm';
import { parseGameData, rawGameData } from '../src/data';
import { markersAlong } from '../src/view/mainStreet';
import { data } from './play';

const TICK = data.timing.tickS;
const solids = new Solids(data);
const loopOnly = townOf(data, 'loop', solids);
const opened = townOf(data, 'open', solids);
const [route] = data.routes;
if (!route) throw new Error('There is no road to plow');
const pile = data.town.closed.find((p) => p.gives);
if (!pile) throw new Error('Nothing shuts it off');

/** The job as it starts: at the wheel, blade down, with the pile dead ahead. */
class Shift {
  readonly state: GameState;
  readonly #at = atHouse(data, route?.house);
  readonly events: GameEvent[] = [];
  s = 0;
  /** How far they weave to either side, and which way they start (0 is dead straight). */
  weaves = 0;
  whim = 1;

  constructor(storm = 'fresh', open = false) {
    const field = new SnowField(this.#at, stormOf(this.#at, storm));
    field.fall(stormOf(this.#at, storm), false);
    this.state = newGame(this.#at, 'loop', field);
    letOut(this.state, this.#at, open ? opened : loopOnly);
    this.state.motor = parkedOut(data, 'drive', ['truck', 'car'], true)[0] ?? null;
    this.state.plow = newPlow(data, 'truck');
    this.state.route = newRoute(data, 'loop', open);
    this.state.job.off = true;
    startOut(this.state, this.state.route);
  }

  get truck(): NonNullable<GameState['motor']> {
    if (!this.state.motor) throw new Error('No truck');
    return this.state.motor;
  }

  get checked(): string[] {
    return jobOn(this.state).lines.flatMap((l) => (l.checked ? [l.id] : []));
  }

  go(s: number, input: Partial<Input>): this {
    for (let t = 0; t < s; t += TICK) {
      step(this.state, { ...IDLE, ...input }, TICK + 1e-6, this.#at);
      this.events.push(...this.state.events.splice(0));
      this.s += TICK;
    }
    return this;
  }

  tap(input: Partial<Input>): this {
    return this.go(TICK, input).go(0.1, {});
  }

  /** At a spot for one tick, with the gas down as long as it's slower than `most` (m/s). */
  toward(x: number, z: number, most = 9): this {
    const m = this.truck;
    const way = Math.atan2(x - m.x, -(z - m.z));
    const by =
      this.weaves *
      (0.6 * Math.sin(this.s * 0.9 + this.whim) + 0.7 * Math.sin(this.s * 0.37 + 2 * this.whim));
    const off = Math.atan2(x + Math.cos(way) * by - m.x, -(z + Math.sin(way) * by - m.z)) - m.yaw;
    const turn = Math.atan2(Math.sin(off), Math.cos(off)) * 2.5;
    const speed = Math.hypot(m.vx, m.vz);
    const gas = speed < most ? 1 : this.weaves && speed > most + 1 ? -1 : 0;
    return this.go(TICK, { gas, moveX: Math.max(-1, Math.min(1, turn)) });
  }

  /** Once round each way with the blade swung over in between, and back out the way they came. */
  laps(out = 0.8): this {
    this.follow([[339.2, this.truck.z], [339.2, -129], ...lap(out), [330, -128.8]]);
    this.tap({ bladeLeft: true }).tap({ bladeLeft: true });
    return this.follow([[332, -128], ...lap(-out), [340.8, -127.2], [340.8, -196]]);
  }

  /** How much of what counts is really clear. */
  get clear(): number {
    const on = this.state.route;
    return on ? on.many / on.clear.length : 0;
  }

  /** Runs at the pile and backs off, over and over, till there's a way through. Returns how many hits that took. */
  ram(mostS = 60): number {
    let hits = 0;
    const until = this.s + mostS;
    while (!this.checked.includes('gate') && this.s < until) {
      const before = this.events.length;
      for (let t = 0; t < 3 && !this.checked.includes('gate'); t += TICK) {
        this.toward(340, this.truck.z + 8);
        if (this.events.slice(before).some((e) => e.type === 'rammed')) break;
      }
      if (this.events.slice(before).some((e) => e.type === 'rammed')) hits++;
      if (!this.checked.includes('gate')) this.go(1.5, { gas: -1 });
    }
    return hits;
  }

  /** Along a line of corners, looking a little way ahead down it, and slowing for each. */
  follow(points: [number, number][]): this {
    for (let k = 0; k < points.length - 1; k++) {
      const [a, b, c] = [points[k], points[k + 1], points[k + 2]];
      if (!a || !b) break;
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const way = [(b[0] - a[0]) / long, (b[1] - a[1]) / long] as const;
      for (let t = 0; t < 60; t += TICK) {
        const m = this.truck;
        const on = (m.x - a[0]) * way[0] + (m.z - a[1]) * way[1];
        const left = long - on;
        if (left < (c ? 3.5 : 0.5)) break;
        const look = 4 + Math.hypot(m.vx, m.vz) * 0.35;
        const past = look - left;
        if (past > 0 && c) {
          const far = Math.hypot(c[0] - b[0], c[1] - b[1]);
          const [x, z] = [(c[0] - b[0]) / far, (c[1] - b[1]) / far];
          this.toward(b[0] + x * past, b[1] + z * past, 3.5);
        } else
          this.toward(
            a[0] + way[0] * (on + look),
            a[1] + way[1] * (on + look),
            left < 11 ? 3.5 : 7,
          );
      }
    }
    return this;
  }
}

/** The corners of a lap this far out from the middle of the road, from the top left round to the top right. */
const lap = (out: number): [number, number][] => [
  [306 - out, -128 - out],
  [306 - out, -52 + out],
  [374 + out, -52 + out],
  [374 + out, -128 - out],
];

describe('a road to plow as a job', () => {
  it('starts at the wheel with the blade down, and only that road under the snow', () => {
    const shift = new Shift('deep').go(0.2, {});
    const { state } = shift;
    expect(buttonsFor(state, atHouse(data, 'drive'))).toMatchObject({
      drives: true,
      tool: { label: 'Lift blade' },
    });
    const deep = (x: number, z: number): number => loopOnly.snow.at(state.snow.under, x, z).deep;
    expect(deep(0, 60)).toBeLessThan(0.05);
    expect(deep(300, -210)).toBeLessThan(0.05);
    for (const [x, z] of [
      [340, -160],
      [306, -90],
      [374, -90],
      [340, -52],
    ] as const)
      expect(deep(x, z)).toBeGreaterThan(0.25);
    expect(jobOn(state).lines.map((l) => l.label)).toEqual(['Blockade', 'The loop']);
    expect(shift.events.some((e) => e.type === 'shutOff')).toBe(true);
  });

  it('breaks through the pile in a few hits, whatever fell', () => {
    for (const { id } of data.storms) {
      const shift = new Shift(id);
      const hits = shift.ram();
      expect(shift.checked, id).toContain('gate');
      expect(hits, id).toBeGreaterThanOrEqual(2);
      expect(hits, id).toBeLessThanOrEqual(10);
      const roads = loopOnly.snow.roads;
      expect(roads && throughPile(pile, roads, 2, 0.3), id).toBeGreaterThan(0.75);
      // And it's a way through for the truck.
      shift.follow([
        [340, shift.truck.z],
        [340, -180],
      ]);
      expect(shift.truck.z, id).toBeGreaterThan(-184);
    }
  });

  it('has to be hit at a run, with the blade down', () => {
    const up = new Shift().go(0.1, {}).tap({ blade: true });
    for (let t = 0; t < 8; t += TICK) up.toward(340, up.truck.z + 8);
    expect(up.events.some((e) => e.type === 'rammed')).toBe(false);
    expect(up.truck.z).toBeLessThan(pile.z);
    // Only leaning on it does nothing, and they're told what will.
    const leans = new Shift();
    for (let t = 0; t < 10; t += TICK) leans.toward(340, leans.truck.z + 8);
    expect(leans.checked).not.toContain('gate');
    expect(leans.events.filter((e) => e.type === 'needsRun').length).toBe(1);
  });

  it('says so once, the moment there is a way through, whatever they came out for', () => {
    for (const job of [true, false]) {
      const shift = new Shift();
      if (!job) shift.state.route = null;
      for (let n = 0; n < 12 && !shift.state.town?.opened; n++) {
        // Back for a run at it, and in.
        shift.go(1.6, { gas: -1 }).go(0.6, {}).go(2.6, { gas: 1 });
      }
      shift.go(3, {});
      expect(shift.events.filter((e) => e.type === 'opened')).toHaveLength(1);
    }
  });

  it('has no pile once it has been opened, only the road to plow', () => {
    const shift = new Shift('deep', true).go(0.2, {});
    const { state } = shift;
    expect(jobOn(state).lines.map((l) => l.label)).toEqual(['The loop']);
    expect(shift.events.some((e) => e.type === 'shutOff')).toBe(false);
    const deep = (x: number, z: number): number => opened.snow.at(state.snow.under, x, z).deep;
    expect(deep(pile.x, pile.z)).toBeLessThan(0.7);
    expect(deep(340, -160)).toBeGreaterThan(0.25);
    // Straight in, round it both ways, and sign.
    shift.follow([[339, shift.truck.z], [339, -129], ...lap(1), [330, -129]]);
    shift.tap({ bladeLeft: true }).tap({ bladeLeft: true });
    shift.follow([[332, -128], ...lap(-1), [341, -127], [341, -196]]);
    expect(shift.events.some((e) => e.type === 'rammed' || e.type === 'opened')).toBe(false);
    expect(shift.checked).toEqual(['road']);
    shift.tap({ board: true });
    expect(jobOn(state).done).toBe(true);
  }, 30_000);

  it('is still a wall to anybody without a plow', () => {
    const plain = townOf(data, false, solids);
    const state = newGame(atHouse(data, 'drive'), 'walks');
    letOut(state, atHouse(data, 'drive'), plain);
    const at = plain.solids.keepOut(pile.x + 1, pile.z, 0.3);
    expect(Math.abs(at.z - pile.z)).toBeGreaterThan(pile.d / 2);
  });

  it('is cleared in a lap each side, and signed for from the wheel', () => {
    const shift = new Shift('deep');
    shift.ram();
    shift.follow([[339, shift.truck.z], [339, -129], ...lap(1), [330, -129]]);
    expect(jobOn(shift.state).ready).toBe(false);
    // The other way for the way back round, off the inside.
    shift.tap({ bladeLeft: true }).tap({ bladeLeft: true });
    expect(shift.state.plow?.way).toBe(-1);
    shift.follow([[332, -128], ...lap(-1), [341, -127], [341, -196]]);
    const job = jobOn(shift.state);
    expect(shift.checked).toEqual(['gate', 'road']);
    expect(job.ready).toBe(true);
    expect(shift.events.some((e) => e.type === 'ready' && e.wheel)).toBe(true);
    // Nobody's asked for the yards.
    expect(shift.state.job.done).toBe(false);
    shift.tap({ board: true });
    expect(job.done).toBe(true);
    expect(shift.events.some((e) => e.type === 'cleared')).toBe(true);
    expect(job.liftedM3).toBeGreaterThan(100);
  }, 30_000);

  it('is good enough after two laps by somebody who weaves all over it', () => {
    for (const storm of ['fresh', 'deep'])
      for (const whim of [1, 3]) {
        const shift = new Shift(storm, true);
        Object.assign(shift, { weaves: 1, whim });
        shift.laps();
        expect(shift.checked, `${storm} ${String(whim)}`).toEqual(['road']);
        // They've left plenty of it.
        expect(shift.clear).toBeLessThan(0.85);
      }
  }, 60_000);

  it('says the one number everywhere, and never takes a check back', () => {
    const shift = new Shift('fresh', true);
    const { state } = shift;
    const job = jobOn(state);
    const said: number[] = [];
    const look = (): void => {
      const [line] = job.lines;
      const percent = Math.round(toSay(job, data) * 100);
      expect(line?.percent).toBe(percent);
      expect(percent === 100).toBe(job.ready);
      if (percent !== said.at(-1)) said.push(percent);
    };
    const go = shift.go.bind(shift);
    shift.go = (s, input) => {
      go(s, input);
      look();
      return shift;
    };
    shift.laps();
    expect(said.at(-1)).toBe(100);
    expect(said.length).toBeGreaterThan(30);
    // All of it back on there wouldn't undo it, so there's no harm in stacking it up.
    const roads = opened.snow.roads;
    for (let z = -120; z <= -60; z += 1) roads?.drop(306, z, 1.5, 1.2, () => 'road');
    shift.go(3, {});
    expect(shift.clear).toBeLessThan(0.7);
    expect(said.at(-1)).toBe(100);
    expect(shift.events.filter((e) => e.type === 'checked')).toHaveLength(1);
    expect(shift.events.filter((e) => e.type === 'erased')).toHaveLength(0);
    // Not till they sign is there any help with it.
    const high = (x: number, z: number): number => roads?.heightAt(x, z) ?? 9;
    expect(high(306, -90)).toBeGreaterThan(0.3);
    shift.tap({ board: true });
    expect(job.done).toBe(true);
  }, 30_000);

  it('leaves everything as it is till it is signed for, then clears the road and not the banks', () => {
    const shift = new Shift('deep', true);
    shift.weaves = 1;
    shift.laps().go(4, {});
    const roads = opened.snow.roads;
    if (!roads) throw new Error('No snow on the roads');
    const sum = (): number => roads.total();
    const before = sum();
    shift.go(3, {});
    expect(sum()).toBeCloseTo(before, 3);
    const spots = routeSpots(data, route);
    const left = (): number => {
      let n = 0;
      for (let k = 0; k < spots.length; k += 2)
        if (roads.corner(spots[k] ?? 0, spots[k + 1] ?? 0) > 0.03) n++;
      return n;
    };
    expect(left()).toBeGreaterThan(300);
    /** The highest there is beside the west street, all the way down it. */
    const bank = (side: number): number[] =>
      Array.from({ length: 25 }, (_, n) =>
        Math.max(
          ...[2, 2.25, 2.5, 2.75, 3].map((o) => roads.heightAt(306 + side * o, -115 + 2 * n) ?? 0),
        ),
      );
    const banks = [...bank(-1), ...bank(1)];
    expect(Math.max(...banks)).toBeGreaterThan(0.8);
    shift.tap({ board: true }).go(2, {});
    expect(left()).toBe(0);
    [...bank(-1), ...bank(1)].forEach((high, n) => {
      expect(high).toBeGreaterThan((banks[n] ?? 0) - 0.02);
    });
    expect(shift.events.filter((e) => e.type === 'swept').length).toBeGreaterThan(10);
    // Right through where the streets meet, too, and it stays that way.
    shift.go(3, {});
    for (const [x, z] of [
      [306, -128],
      [305, -53],
      [374, -52],
      [340, -128],
      [340, -200],
    ] as const)
      expect(roads.heightAt(x, z), `${String(x)} ${String(z)}`).toBeLessThan(0.03);
    expect(left()).toBe(0);
  }, 30_000);

  it('counts the middle of the road, and nothing the pile leaves lying about', () => {
    const spots = routeSpots(data, route);
    const seen = new Set<string>();
    for (let k = 0; k < spots.length; k += 2) {
      const [x, z] = [(spots[k] ?? 0) * data.plow.cellM, (spots[k + 1] ?? 0) * data.plow.cellM];
      seen.add(`${String(x)} ${String(z)}`);
      const on = data.town.streets.some((s) => {
        const [along, off] = s.runs === 'east' ? [x, z - s.at] : [z, x - s.at];
        return (
          route.streets.includes(s.id) &&
          Math.abs(off) <= route.wideM / 2 + 1e-6 &&
          along >= s.from &&
          along <= s.to
        );
      });
      expect(on).toBe(true);
      expect(z).toBeGreaterThan(pile.z + pile.d / 2);
    }
    expect(seen.size).toBe(spots.length / 2);
    expect(seen.size).toBeGreaterThan(2000);
  });

  it('has markers down both sides, and none of them in a road', () => {
    const marks = markersAlong(data.town);
    expect(marks.length).toBeGreaterThan(40);
    for (const { x, z } of marks)
      for (const s of data.town.streets) {
        const [along, off] = s.runs === 'east' ? [x, z - s.at] : [z, x - s.at];
        const within = along > s.from && along < s.to && Math.abs(off) < s.halfM;
        expect(within, `${String(x)} ${String(z)} ${s.id}`).toBe(false);
      }
  });

  it('comes with the truck, and needs a road that is there', () => {
    const picked = { house: 'hall', storm: 'fresh', icy: false } as const;
    expect(arcadeJob(data, { ...picked, route: 'loop' }).rides).toEqual(['truck', 'car']);
    const bad = (change: object): unknown => ({
      ...rawGameData,
      routes: [{ ...route, ...change }],
    });
    expect(() => parseGameData(bad({ streets: ['nowhere'] }))).toThrow(/no street with this id/);
    expect(() => parseGameData(bad({ house: 'gone' }))).toThrow(/no house with this id/);
  });
});
