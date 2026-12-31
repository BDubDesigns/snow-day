import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { parkedOut } from '../src/core/drive';
import type { GameEvent } from '../src/core/events';
import { atHouse } from '../src/core/house';
import { jobOn } from '../src/core/job';
import { newPlow } from '../src/core/plow';
import { letOut, townOf } from '../src/core/roam';
import { newRoute, startOut } from '../src/core/route';
import { SnowField } from '../src/core/snowField';
import { Solids } from '../src/core/solids';
import { type GameState, IDLE, type Input, newGame } from '../src/core/state';
import { step } from '../src/core/step';
import { stormOf } from '../src/core/storm';
import { newThrower, type Thrower } from '../src/core/thrower';
import { data } from './play';

const TICK = data.timing.tickS;
const solids = new Solids(data);
const shut = townOf(data, 'loop', solids);
const pile = data.town.closed.find((p) => p.gives);
if (!pile) throw new Error('Nothing shuts it off');
const at = atHouse(data, 'drive');

/** The job as it starts: at the wheel with the blower down, and the drift dead ahead. */
class Dig {
  readonly state: GameState;
  readonly events: GameEvent[] = [];
  s = 0;

  constructor(storm = 'fresh', what: 'thrower' | 'plow' = 'thrower') {
    const field = new SnowField(at, stormOf(at, storm));
    field.fall(stormOf(at, storm), false);
    this.state = newGame(at, 'drift', field);
    letOut(this.state, at, shut);
    this.state.motor = parkedOut(data, 'drive', ['truck', 'car'], true)[0] ?? null;
    if (what === 'thrower') this.state.thrower = newThrower(data, 'truck');
    else this.state.plow = newPlow(data, 'truck');
    this.state.route = newRoute(data, 'drift');
    this.state.job.off = true;
    startOut(this.state, this.state.route);
  }

  get truck(): NonNullable<GameState['motor']> {
    if (!this.state.motor) throw new Error('No truck');
    return this.state.motor;
  }

  get blower(): Thrower {
    if (!this.state.thrower) throw new Error('No blower');
    return this.state.thrower;
  }

  go(s: number, input: Partial<Input>): this {
    for (let t = 0; t < s; t += TICK) {
      step(this.state, { ...IDLE, ...input }, TICK + 1e-6, at);
      this.events.push(...this.state.events.splice(0));
      this.s += TICK;
    }
    return this;
  }

  tap(input: Partial<Input>): this {
    return this.go(TICK, input).go(0.1, {});
  }

  /** Down a lane, forward or back, for a tick. South is ahead. */
  along(x: number, gas: number): this {
    const m = this.truck;
    const back = gas < 0 ? -1 : 1;
    const e = Math.PI - Math.atan2(x - m.x, 6) * back - m.yaw;
    const turn = back * Math.atan2(Math.sin(e), Math.cos(e)) * 3;
    return this.go(TICK, { gas, moveX: Math.max(-1, Math.min(1, turn)) });
  }

  /** On in down a lane as far as here, or till it's been this long (s). Returns how long that took. */
  into(x: number, z: number, mostS = 200): number {
    const from = this.s;
    while (this.truck.z < z && this.s - from < mostS && !jobOn(this.state).ready) this.along(x, 1);
    return this.s - from;
  }

  /** Backs out again with the blower up, and over in front of the next lane. */
  out(x: number, next: number): this {
    this.tap({ blade: true });
    while (this.truck.z > -217) this.along(this.truck.z > -209 ? x : next, -1);
    // Then up to the drift on the line of it.
    while (this.truck.z > -226) this.along(next, -1);
    return this.go(1.2, {}).tap({ blade: true }).go(1, {});
  }

  get percent(): number {
    return jobOn(this.state).lines[0]?.percent ?? 0;
  }

  /** How high it stands at a spot of the town (m). */
  high(x: number, z: number): number {
    return shut.snow.at(this.state.snow.under, x, z).deep;
  }

  /** The most there is anywhere on the road through it (m). */
  get left(): number {
    let most = 0;
    if (!pile) return most;
    for (let x = 337.6; x <= 342.4; x += 0.2)
      for (let z = pile.z - pile.d / 2; z <= pile.z + pile.d / 2; z += 0.5)
        most = Math.max(most, this.high(x, z));
    return most;
  }

  has(type: GameEvent['type']): number {
    return this.events.filter((e) => e.type === type).length;
  }
}

/** The far side of the drift, with all of the truck through it. */
const PAST = pile.z + pile.d / 2 + 7;

describe('the truck blower', () => {
  it('chews a lane through the drift at a creep, whatever fell, and never stops', () => {
    const times: number[] = [];
    for (const { id } of data.storms) {
      const dig = new Dig(id);
      const slow: number[] = [];
      const from = dig.s;
      while (dig.truck.z < PAST && dig.s - from < 200) {
        dig.along(338.9, 1);
        if (Math.abs(dig.truck.z + newThrower(data, 'truck').aheadM - pile.z) < 12)
          slow.push(Math.hypot(dig.truck.vx, dig.truck.vz));
      }
      expect(dig.truck.z, id).toBeGreaterThanOrEqual(PAST);
      expect(Math.min(...slow), id).toBeGreaterThan(0.25);
      expect(Math.max(...slow), id).toBeLessThan(1.4);
      times.push(dig.s);
      // Down to the road behind it, with a wall standing either side.
      const deep = (x: number): number => shut.snow.at(dig.state.snow.under, x, pile.z).deep;
      expect(deep(338.9), id).toBeLessThan(0.06);
      expect(deep(338.9 - 1.8), id).toBeGreaterThan(1.2);
      expect(deep(338.9 + 1.8), id).toBeGreaterThan(1.2);
      expect(dig.has('through'), id).toBe(1);
      expect(dig.has('opened'), id).toBe(0);
    }
    expect(Math.min(...times)).toBeGreaterThan(35);
    expect(Math.max(...times)).toBeLessThan(100);
  }, 60_000);

  it('opens the way in with a second lane beside the first, and that is the job', () => {
    const dig = new Dig('deep');
    dig.into(338.9, PAST);
    expect(jobOn(dig.state).ready).toBe(false);
    dig.tap({ blade: true });
    while (dig.truck.z > -217) dig.along(dig.truck.z > -204 ? 338.9 : 341, -1);
    dig.go(1.2, {}).tap({ blade: true }).go(1, {});
    dig.into(341, PAST);
    expect(dig.has('opened')).toBe(1);
    expect(dig.state.town?.opened).toBe(true);
    const job = jobOn(dig.state);
    expect(job.lines.map((l) => [l.id, l.checked])).toEqual([['gate', true]]);
    expect(job.ready).toBe(true);
    dig.tap({ board: true });
    expect(job.done).toBe(true);
  }, 60_000);

  it('opens it just as well with two tunnels, and what is left between them comes down when they sign', () => {
    for (const storm of ['powder', 'deep']) {
      const dig = new Dig(storm);
      dig.into(337.7, PAST);
      expect(dig.has('through'), storm).toBe(1);
      expect(dig.percent, storm).toBeGreaterThan(55);
      expect(dig.percent, storm).toBeLessThan(75);
      expect(jobOn(dig.state).lines[0]?.thin, storm).toBe(true);
      dig.out(337.7, 342.2);
      // Half of the second one is worth half of what was left.
      dig.into(342.2, pile.z - newThrower(data, 'truck').aheadM);
      dig.go(1, {});
      expect(dig.percent, storm).toBeGreaterThan(75);
      expect(dig.has('opened'), storm).toBe(0);
      dig.into(342.2, PAST);
      expect(dig.has('opened'), storm).toBe(1);
      const job = jobOn(dig.state);
      expect(job.ready, storm).toBe(true);
      expect(job.lines[0]?.thin, storm).toBe(false);
      // There's a wall between them till it's signed for, and the truck's still in there.
      expect(dig.high(340, pile.z), storm).toBeGreaterThan(1.2);
      const was = { ...dig.truck };
      dig.tap({ board: true });
      expect(job.done, storm).toBe(true);
      expect(dig.high(340, pile.z), storm).toBeGreaterThan(1);
      dig.go(data.jobs[0].sweepS + 0.1, {});
      expect(dig.left, storm).toBeLessThan(0.05);
      expect(dig.has('fellIn'), storm).toBe(1);
      expect(dig.events.filter((e) => e.type === 'swept').length, storm).toBeGreaterThan(8);
      // It stood where it was, and drives straight on over where the wall used to be.
      expect(Math.hypot(dig.truck.x - was.x, dig.truck.z - was.z), storm).toBeLessThan(1.5);
      expect(Math.abs(dig.truck.y - was.y), storm).toBeLessThan(0.15);
      dig.tap({ blade: true });
      for (let t = 0; t < 14; t += TICK) dig.along(340, -1);
      expect(dig.truck.z, storm).toBeLessThan(pile.z);
      expect(Math.abs(dig.truck.x - 340), storm).toBeLessThan(0.5);
    }
  }, 60_000);

  it('clears the way in after one wide lane as well, wherever they parked', () => {
    const dig = new Dig('fresh');
    dig.into(338.9, PAST);
    dig.out(338.9, 341).into(341, pile.z);
    // Turned into the side of it, with its nose in what's still standing.
    for (let t = 0; t < 5; t += TICK) dig.go(TICK, { gas: 1, moveX: -1 });
    dig.into(341, PAST);
    expect(jobOn(dig.state).ready).toBe(true);
    dig.go(1, {});
    dig.tap({ board: true }).go(2, {});
    expect(dig.left).toBeLessThan(0.05);
    const { x, z } = dig.truck;
    for (let t = 0; t < 4; t += TICK) dig.along(340, -1);
    expect(Math.hypot(dig.truck.x - x, dig.truck.z - z)).toBeGreaterThan(3);
  }, 60_000);

  it('counts a lane that wanders for what it is, and no slivers', () => {
    const dig = new Dig('fresh');
    const wander = (z: number): number => 340 + 1.1 * Math.sin(z / 7);
    while (dig.truck.z < PAST && dig.s < 200) dig.along(wander(dig.truck.z + 5), 1);
    expect(dig.has('through')).toBe(1);
    expect(dig.has('opened')).toBe(0);
    expect(dig.percent).toBeGreaterThan(55);
    expect(dig.percent).toBeLessThan(80);
    // Ruts half a metre wide, all the way through and as many as there's room for.
    const thin = new Dig('fresh');
    const { roads } = shut.snow;
    if (!roads) throw new Error('No snow on the roads');
    for (const x of [336.5, 337.75, 339, 340.25, 341.5, 342.75])
      roads.wipe({ x, z: pile.z, w: 0.5, d: 60 }, 0.01, 99, () => 'road');
    thin.go(3, {});
    expect(thin.percent).toBeLessThan(25);
  }, 60_000);

  it('throws what it eats off to whichever side they swing the chute, and none of it is lost', () => {
    for (const [input, side] of [
      [{ bladeLeft: true }, 1],
      [{ bladeRight: true }, -1],
    ] as const) {
      const dig = new Dig('fresh');
      dig.go(0.1, {}).tap(input).tap(input).go(1.5, {});
      const { roads } = shut.snow;
      if (!roads) throw new Error('No snow on the roads');
      dig.into(338.9, -190);
      const { moved, held, flying } = dig.blower;
      expect(moved).toBeGreaterThan(20);
      expect(held + flying.reduce((sum, f) => sum + f.volume, 0)).toBeLessThan(3);
      // Facing south, left is east.
      const lies = (off: number): number =>
        shut.snow.at(dig.state.snow.under, 338.9 + side * off, -196).deep;
      const other = shut.snow.at(dig.state.snow.under, 338.9 - side * 11, -196).deep;
      expect(Math.max(...[8, 9, 10, 11, 12, 13].map(lies))).toBeGreaterThan(other + 0.15);
    }
  });

  it('is lifted to get about, and only digs while it is down', () => {
    const dig = new Dig('fresh').go(0.2, {});
    expect(buttonsFor(dig.state, at)).toMatchObject({
      drives: true,
      tool: { label: 'Lift blower' },
    });
    dig.tap({ blade: true }).go(1.2, {});
    expect(buttonsFor(dig.state, at).tool?.label).toBe('Drop blower');
    dig.into(338.9, PAST, 12);
    // It's a wall to a truck with the blower up in the air.
    expect(dig.truck.z).toBeLessThan(pile.z - pile.d / 2);
    expect(dig.blower.moved).toBeLessThan(1);
  });
});

describe('the drift', () => {
  it('is too much for the plow, and they are told so', () => {
    const dig = new Dig('fresh', 'plow');
    // Leaning on it for as long as they like, and trying it a bit to each side.
    for (const x of [338.9, 336, 344, 340]) dig.into(x, PAST, 12);
    expect(dig.truck.z).toBeLessThan(pile.z - pile.d / 2 + 6);
    expect(dig.has('through') + dig.has('opened')).toBe(0);
    expect(dig.has('tooDeep')).toBeGreaterThan(0);
    expect(dig.has('tooDeep')).toBeLessThan(3);
  });

  it('is across the gate, and the hedge has no other way in', () => {
    const [grounds] = data.town.grounds;
    if (!grounds) throw new Error('Nothing is fenced off');
    const { x, z, w, d } = grounds;
    const r = data.player.radiusM;
    // From anywhere outside, walking straight in at the middle of it gets nobody past the hedge.
    const walkIn = (by: Solids, from: { x: number; z: number }, way: { x: number; z: number }) => {
      let on = { ...from };
      for (let i = 0; i < 520; i++) on = by.keepOut(on.x + way.x * 0.08, on.z + way.z * 0.08, r);
      return Math.abs(on.x - x) < w / 2 - 1 && Math.abs(on.z - z) < d / 2 - 1;
    };
    const past = (by: Solids): number => {
      let many = 0;
      for (let t = -0.5; t <= 0.5; t += 0.004) {
        if (walkIn(by, { x: x + t * w, z: z - d / 2 - 33 }, { x: 0, z: 1 })) many++;
        if (walkIn(by, { x: x + t * w, z: z + d / 2 + 3.2 }, { x: 0, z: -1 })) many++;
        if (walkIn(by, { x: x - w / 2 - 3.2, z: z + t * d }, { x: 1, z: 0 })) many++;
        if (walkIn(by, { x: x + w / 2 + 3.2, z: z + t * d }, { x: -1, z: 0 })) many++;
      }
      return many;
    };
    const walls = new Solids(data);
    expect(past(walls)).toBe(0);
    // Nor with somebody about who could clear it, on the snow itself.
    letOut(new Dig('powder').state, at, townOf(data, 'loop', walls));
    expect(walls.gives).not.toBeNull();
    expect(past(walls)).toBe(0);
    // Take the drift away, and there's just the one.
    const open = new Solids({ ...data, town: { ...data.town, closed: [] } });
    const wide = past(open) * 0.004 * w;
    expect(wide).toBeGreaterThan(grounds.gapM - 2 * r - 0.8);
    expect(wide).toBeLessThan(grounds.gapM);
  });
});
