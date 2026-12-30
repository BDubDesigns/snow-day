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
