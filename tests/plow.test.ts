import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { CarSnow } from '../src/core/carSnow';
import { carOff, parkedOut, standing, takeOver } from '../src/core/drive';
import type { GameEvent } from '../src/core/events';
import { atHouse } from '../src/core/house';
import { besideFront, bladeAt, newPlow, type Plow, wearsPlow } from '../src/core/plow';
import { arcadeJob } from '../src/core/recipe';
import { RoadSnow } from '../src/core/roadSnow';
import { cross, crossing, letOut, ready, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { type GameState, IDLE, type Input, newGame } from '../src/core/state';
import { step } from '../src/core/step';
import { stormOf } from '../src/core/storm';
import { game as data } from './play';

const snowedIn = townOf(data, true);
const TICK = data.timing.tickS + 1e-6;
const MPS = 0.44704;
/** Down a side road with no yards on it. */
const LINK = { x: -78.5, z: -230 };
/** Down the main street, up to the town hall's yard. */
const MAIN = { x: 2.3, z: 24 };

/** A morning with last night's snow still on the roads, and a blade on the front of the truck. */
class Shift {
  readonly state: GameState;
  at = atHouse(data, 'hall');
  readonly events: GameEvent[] = [];

  constructor({ x, z }: { x: number; z: number }, storm = 'fresh', way: Plow['way'] = 1) {
    const field = new SnowField(this.at, stormOf(this.at, storm));
    field.snowedIn = true;
    field.fall(stormOf(this.at, storm));
    this.state = newGame(this.at, 'plow', field);
    letOut(this.state, this.at, snowedIn);
    this.state.motor = standing({ x, z }, 0, 'truck');
    this.state.motor.on = true;
    const plow = newPlow(data, 'truck');
    plow.way = way;
    plow.angle *= way;
    this.state.plow = plow;
    this.go(0.1, {});
  }

  get car(): NonNullable<GameState['motor']> {
    if (!this.state.motor) throw new Error('No car');
    return this.state.motor;
  }

  get plow(): Plow {
    if (!this.state.plow) throw new Error('No plow');
    return this.state.plow;
  }

  get mph(): number {
    return Math.hypot(this.car.vx, this.car.vz) / MPS;
  }

  go(s: number, input: Partial<Input>): this {
    for (let t = 0; t < s; t += data.timing.tickS) {
      step(this.state, { ...IDLE, ...input }, TICK, this.at);
      this.events.push(...this.state.events.splice(0));
      const to = crossing(this.state, this.at);
      const over = to === null ? null : cross(this.state, to);
      if (over) this.at = over.data;
    }
    return this;
  }

  /** Straight up the road with the gas down. */
  drive(s: number, x: number, input: Partial<Input> = {}): this {
    for (let t = 0; t < s; t += data.timing.tickS) {
      const turn = (x - this.car.x) * 0.5 - this.car.yaw * 3;
      this.go(data.timing.tickS, { gas: 1, moveX: Math.max(-1, Math.min(1, turn)), ...input });
    }
    return this;
  }

  tap(change: Partial<Input>): this {
    return this.go(TICK, change).go(0.1, {});
  }

  /** How deep it is at a spot in the town (m), a yard's own snow included. */
  deep(x: number, z: number): number {
    const { snow } = snowedIn;
    return snow.yards(x, z) ?? snow.at(this.state.snow.under, x, z).deep;
  }

  /** The most there is on a line across the road. */
  most(from: number, to: number, z: number): number {
    let most = 0;
    for (let x = from; x <= to; x += 0.1) most = Math.max(most, this.deep(x, z));
    return most;
  }
}

describe('plowing a road', () => {
  it('leaves a clean lane, with what was on it in a bank down the right', () => {
    const s = new Shift(LINK);
    const z = LINK.z - 12;
    const before = s.deep(LINK.x, z);
    expect(before).toBeGreaterThan(0.1);
    s.tap({ blade: true }).drive(5, LINK.x);
    expect(s.car.z).toBeLessThan(z - 5);
    expect(s.most(LINK.x - 0.7, LINK.x + 0.7, z)).toBeLessThan(0.03);
    expect(s.most(LINK.x + 0.9, LINK.x + 2.2, z)).toBeGreaterThan(before * 1.8);
    // Nothing went out to the left.
    expect(s.most(LINK.x - 2, LINK.x - 1.4, z)).toBeLessThan(before * 1.25);
  });

  it('throws to the left once it is swung round', () => {
    const s = new Shift(LINK);
    s.tap({ bladeLeft: true }).tap({ bladeLeft: true });
    expect(s.plow.way).toBe(-1);
    s.go(1, {}).tap({ blade: true }).drive(5, LINK.x);
    const z = LINK.z - 12;
    expect(s.most(LINK.x - 2.2, LINK.x - 0.9, z)).toBeGreaterThan(s.deep(LINK.x + 2, z) * 1.7);
  });

  it("only moves the snow, and doesn't make or lose any", () => {
    const s = new Shift(LINK);
    const roads = snowedIn.snow.roads as RoadSnow;
    for (let a = -8; a <= -2; a++) for (let b = -20; b <= -12; b++) roads.make(a, b);
    const before = roads.total();
    s.tap({ blade: true }).drive(4, LINK.x);
    const { plow } = s;
    const load = plow.load.reduce((sum, v) => sum + v, 0);
    expect(plow.moved).toBeGreaterThan(1);
    // Fresh snow packs down as it's rolled along, so there's less of it, but never by more than that.
    const gone = before - roads.total() - load;
    expect(gone).toBeGreaterThan(0);
    expect(gone).toBeLessThan(plow.moved * (1 / data.plow.packs - 1) * 1.05);
  });

  it('stays plowed where a yard along it is only ready after they have been by', () => {
    const lane = -2.6;
    const s = new Shift({ ...MAIN, x: lane });
    s.tap({ blade: true }).drive(7, lane);
    const z = -60;
    while (s.car.z > z - 12) s.drive(0.5, lane);
    const across = (): number[] =>
      Array.from({ length: 40 }, (_, i) => s.deep(lane - 2 + i * 0.1, -53.5));
    const before = across();
    expect(Math.min(...before)).toBeLessThan(0.03);
    const at = atHouse(data, 'short');
    const field = new SnowField(at, stormOf(at, 'fresh'));
    field.snowedIn = true;
    field.fall(stormOf(at, 'fresh'));
    ready(s.state, at, field, new CarSnow(at, stormOf(at, 'fresh')), false);
    across().forEach((high, i) => {
      expect(Math.abs(high - (before[i] ?? 0))).toBeLessThan(0.09);
    });
    // The lane itself is as clean as it was.
    expect(s.most(lane - 0.7, lane + 0.7, -53.5)).toBeLessThan(0.05);
  });

  it('stays plowed while they drive off and come back, until the next morning', () => {
    const s = new Shift(LINK);
    const z = LINK.z - 12;
    s.tap({ blade: true }).drive(5, LINK.x).tap({ blade: true }).drive(4, LINK.x);
    const [lane, bank] = [s.deep(LINK.x, z), s.most(LINK.x + 0.9, LINK.x + 2.2, z)];
    s.car.x = 2.3;
    s.car.z = 60;
    s.go(3, { gas: 0.4 });
    expect(s.deep(LINK.x, z)).toBe(lane);
    expect(s.most(LINK.x + 0.9, LINK.x + 2.2, z)).toBeCloseTo(bank, 2);
    letOut(s.state, s.at, snowedIn);
    expect(s.deep(LINK.x, z)).toBeGreaterThan(0.1);
  });

  it('goes straight on through a yard with snow of its own, with no line left where they meet', () => {
    const s = new Shift(MAIN);
    s.tap({ blade: true }).drive(9, MAIN.x);
    expect(s.car.z).toBeLessThan(-14);
    let most = 0;
    for (let z = -6; z > -11; z -= 0.05) most = Math.max(most, s.deep(MAIN.x, z));
    expect(most).toBeLessThan(0.03);
  });
});

describe('pushing the same bank over again', () => {
  /** How much further over they are each time (m). */
  const OVER_M = 0.9;
  const HALL = { x: 0.2, z: -4 };

  /** The yard across the street from the town hall has snow of its own too. */
  const across = (s: Shift, id: string): Shift => {
    const brick = atHouse(data, 'brick');
    const storm = stormOf(brick, id);
    const snow = new SnowField(brick, storm, true);
    snow.snowedIn = true;
    snow.fall(storm);
    ready(s.state, brick, snow, new CarSnow(brick), true);
    return s;
  };
  const shoves = (from: { x: number; z: number }, times: number): Shift => {
    const s = across(new Shift(from, 'deep'), 'deep');
    for (let n = 0; n < times; n++) {
      Object.assign(s.car, { x: from.x + n * OVER_M, z: from.z, vx: 0, vz: 0, yaw: 0 });
      s.plow.was = null;
      s.go(0.1, {});
      if (!s.plow.down) s.tap({ blade: true });
      s.go(0.6, {}).drive(11, from.x + n * OVER_M);
    }
    return s;
  };
  /** The top of the bank beside the lane they were in last, every 10 cm of a stretch. */
  const crest = (s: Shift, x: number, from: number, to: number): number[] => {
    const tops: number[] = [];
    for (let z = from; z > to; z -= 0.1) tops.push(s.most(x + 0.9, x + 2.4, z));
    return tops;
  };
  const mean = (all: readonly number[]): number => all.reduce((sum, v) => sum + v, 0) / all.length;

  it('makes one even bank in front of the town hall, that grows, with no spikes', () => {
    const [once, thrice] = [1, 3].map((n) =>
      crest(shoves(HALL, n), HALL.x + (n - 1) * OVER_M, -10, -16),
    ) as [number[], number[]];
    // Some of it goes over the top and makes it wider instead.
    expect(mean(thrice)).toBeGreaterThan(mean(once) * 1.12);
    const steps = thrice.slice(1).map((v, i) => Math.abs(v - (thrice[i] as number)));
    expect(mean(steps)).toBeLessThan(0.012);
    expect(Math.max(...thrice) - Math.min(...thrice)).toBeLessThan(0.3);
  });

  it('leaves a clean lane behind the blade, on the road and in a yard', () => {
    for (const from of [LINK, HALL]) {
      const s = shoves(from, 2);
      const x = from.x + OVER_M;
      expect(s.most(x - 0.9, x, s.car.z + 4)).toBeLessThan(0.03);
      expect(s.most(x + 0.9, x + 2.4, s.car.z + 4)).toBeGreaterThan(0.6);
    }
  });

  it('keeps the bank off the lane once they have gone by', () => {
    const s = shoves(LINK, 3);
    const x = LINK.x + 2 * OVER_M;
    const z = s.car.z + 9;
    expect(s.most(x - 0.9, x + 0.6, z)).toBeLessThan(0.04);
    s.go(4, {});
    expect(s.most(x - 0.9, x + 0.6, z)).toBeLessThan(0.04);
  });

  /**
   * Goes along the lane once more, and says how much comes back on it (m), wherever along the blade that is, once the
   * bumper has gone by a spot. `way` is 1 for down the street and -1 for up it.
   */
  const comesBack = (s: Shift, x: number, z: number, way: 1 | -1): number => {
    const aim = way > 0 ? Math.PI : 0;
    Object.assign(s.car, { x, z, vx: 0, vz: 0, yaw: aim });
    s.plow.was = null;
    s.go(0.1, {});
    if (!s.plow.down) s.tap({ blade: true });
    s.go(0.6, {});
    const spots = Array.from({ length: 24 }, (_, n) => z + way * (6 + n / 2));
    const line = (at: number): number[] =>
      Array.from({ length: 27 }, (_, n) => s.deep(x - 1.3 + n / 10, at));
    const gone = new Map<number, number[]>();
    for (let t = 0; t < 11; t += data.timing.tickS) {
      const off = aim - Math.atan2((x - s.car.x) * way, 7) - s.car.yaw;
      const turn = Math.atan2(Math.sin(off), Math.cos(off)) * 3;
      s.go(data.timing.tickS, { gas: 1, moveX: Math.max(-1, Math.min(1, turn)) });
      for (const at of spots)
        if (!gone.has(at) && (s.car.z - at) * way > 0.6) gone.set(at, line(at));
    }
    s.go(1, {});
    expect(gone.size).toBeGreaterThan(12);
    let most = 0;
    for (const [at, was] of gone)
      line(at).forEach((now, n) => {
        // Only on what the blade cleared. The bank itself may do as it likes.
        const lay = was[n] as number;
        if (lay < 0.06) most = Math.max(most, now - lay);
      });
    return most;
  };

  it('has the edge of the lane stay where the blade cut it, row after row, in any snow', () => {
    for (const storm of ['deep', 'fresh', 'wet'])
      for (const way of [1, -1] as const) {
        const s = new Shift(LINK, storm, way);
        for (let n = 0; n < 4; n++)
          expect(
            comesBack(s, LINK.x + n * 1.24 * way, LINK.z, -1),
            `${storm} ${way}, row ${n + 1}`,
          ).toBeLessThan(0.03);
      }
  });

  it('has nothing come back along the middle of the street, where two yards meet', () => {
    for (const [down, way] of [
      [1, 1],
      [1, -1],
      [-1, 1],
    ] as const) {
      const s = across(new Shift({ x: 3, z: -42 }, 'deep', way), 'deep');
      // Over towards the side it's thrown to, until the edge of the lane is past the line.
      const side = down * way > 0 ? -1 : 1;
      for (let n = 3; n >= 0; n--) {
        const which = `${down} ${way}, row ${4 - n}`;
        const x = (0.6 - n * 1.2) * side;
        expect(comesBack(s, x, down > 0 ? -42 : -8, down), which).toBeLessThan(0.03);
        // Nor is any left there in the first place.
        if (n < 2)
          for (let z = -27; z < -20; z += 0.25)
            expect(s.most(-0.05, 0.05, z), `${which}, at ${z}`).toBeLessThan(0.03);
      }
    }
  });

  it("leaves no line of snow where the blade straddles the edge of a yard's snow", () => {
    const s = new Shift({ x: 0.5, z: 12 });
    s.tap({ blade: true }).drive(9, 0.5);
    expect(s.car.z).toBeLessThan(-22);
    for (let z = 4; z > s.car.z + 5; z -= 0.125)
      expect(s.most(-0.1, 1.1, z), `at ${z.toFixed(2)}`).toBeLessThan(0.04);
  });

  it('can go on row after row with the blade angled, however heavy the snow', () => {
    // How fast they get along each row, once they're under way (mph).
    const rows = (storm: string, { x: x0, z: z0 }: { x: number; z: number }): number[] => {
      const s = new Shift({ x: x0, z: z0 }, storm);
      return [0, 1, 2, 3, 4].map((n) => {
        const x = x0 + n * 1.2;
        Object.assign(s.car, { x, z: z0, vx: 0, vz: 0, yaw: 0 });
        s.plow.was = null;
        s.go(0.1, {});
        if (!s.plow.down) s.tap({ blade: true });
        s.go(0.6, {}).drive(3, x);
        const { z } = s.car;
        s.drive(4, x);
        return (z - s.car.z) / 4 / MPS;
      });
    };
    // The last row on Main is as near to the sidewalk as the truck may go.
    for (const from of [LINK, { x: 0.3, z: -4 }]) {
      const [deep, wet] = [rows('deep', from), rows('wet', from)];
      // The bank weighs something: later rows are slower, but nowhere near half as fast.
      expect(deep[4]).toBeLessThan((deep[0] as number) * 0.95);
      expect(deep[4]).toBeGreaterThan((deep[0] as number) * 0.62);
      expect(Math.min(...wet)).toBeGreaterThan(2.5);
    }
  });

  it('stops dead with the blade straight in a bank of heavy snow', () => {
    const s = new Shift(LINK, 'wet');
    s.tap({ blade: true }).drive(6, LINK.x);
    s.tap({ bladeLeft: true }).go(1, {});
    expect(s.plow.way).toBe(0);
    Object.assign(s.car, { x: LINK.x - 4, z: LINK.z - 9, vx: 0, vz: 0, yaw: Math.PI / 2 });
    s.plow.was = null;
    s.go(0.3, {}).go(7, { gas: 1 });
    expect(s.mph).toBeLessThan(0.5);
  });

  it('lies right across the middle of the street, where two yards meet', () => {
    const s = shoves({ x: -1.6, z: -4 }, 1);
    let [steepest, high] = [0, 0];
    for (let z = -10; z > -14; z -= 0.5)
      for (let x = -0.6; x < 0.6; x += 0.05) {
        const [here, next] = [s.deep(x, z), s.deep(x + 0.05, z)];
        steepest = Math.max(steepest, Math.abs(next - here));
        high = Math.max(high, here);
      }
    expect(high).toBeGreaterThan(0.5);
    // No cliff in it anywhere: it's never much steeper than snow stands.
    expect(steepest).toBeLessThan(0.15);

    // And what slides over the line is all still there on the other side.
    s.tap({ blade: true });
    const all = (): number => {
      const { state } = s;
      let sum = 0;
      for (let z = -4; z > -24; z -= 0.05) for (let x = -5; x < 3; x += 0.05) sum += s.deep(x, z);
      return state.town ? sum * 0.05 * 0.05 : 0;
    };
    const before = all();
    s.go(5, {});
    expect(Math.abs(all() - before)).toBeLessThan(before * 0.005);
  });
});

describe('what it does to the driving', () => {
  it('holds them back while it plows, and what they plowed is far quicker to drive on', () => {
    const s = new Shift(LINK).tap({ blade: true }).drive(8, LINK.x);
    const plowing = s.mph;
    expect(plowing).toBeGreaterThan(9);
    expect(plowing).toBeLessThan(20);
    // Back to where they began, and down the same lane with the blade up.
    s.tap({ blade: true });
    s.state.motor = standing(LINK, 0, 'truck');
    s.state.motor.on = true;
    s.go(0.5, {}).drive(4, LINK.x);
    expect(s.mph).toBeGreaterThan(plowing * 1.25);
  });

  it('heaps up in front and gets heavier with the blade straight', () => {
    const angled = new Shift(LINK).tap({ blade: true }).drive(4, LINK.x);
    const straight = new Shift(LINK, 'fresh', 0).tap({ blade: true }).drive(4, LINK.x);
    expect(straight.plow.kg).toBeGreaterThan(angled.plow.kg * 2);
    expect(straight.mph).toBeLessThan(angled.mph);
  });

  it('gets through a deep storm slowly, and gets stuck in heavy wet snow with the blade straight', () => {
    const deep = new Shift(LINK, 'deep').tap({ blade: true }).drive(6, LINK.x);
    expect(deep.mph).toBeGreaterThan(2);
    expect(deep.mph).toBeLessThan(9);
    const wet = new Shift(LINK, 'wet', 0).tap({ blade: true }).drive(8, LINK.x);
    expect(wet.events.some((e) => e.type === 'plowStuck')).toBe(true);
    // Backing off leaves the pile there, and they're free.
    const z = wet.car.z;
    wet.go(2.5, { gas: -1 });
    expect(wet.car.z).toBeGreaterThan(z + 1);
    expect(wet.plow.kg).toBeLessThan(5);
    expect(wet.most(LINK.x - 0.5, LINK.x + 0.5, z - 3.7)).toBeGreaterThan(0.3);
  });

  it('leaves what it was pushing in a pile when it comes up', () => {
    const s = new Shift(LINK, 'fresh', 0).tap({ blade: true }).drive(4, LINK.x);
    expect(s.plow.kg).toBeGreaterThan(100);
    s.tap({ blade: true }).go(1, {});
    expect(s.plow.kg).toBe(0);
    expect(s.events.filter((e) => e.type === 'blade').map((e) => e.down)).toEqual([true, false]);
  });

  it('changes nothing with no plow in town', () => {
    const run = (snowy: boolean): number[] => {
      const at = atHouse(data, 'hall');
      const state = newGame(at, 'plain', new SnowField(at, stormOf(at, 'fresh')));
      letOut(state, at, townOf(data, false, snowedIn.solids));
      state.motor = standing(LINK, 0);
      state.motor.on = true;
      if (snowy) state.plow = null;
      for (let i = 0; i < 240; i++)
        step(state, { ...IDLE, gas: 1, moveX: i > 120 ? 0.4 : 0, blade: i === 60 }, TICK, at);
      expect(state.town?.snow.roads).toBeNull();
      return [state.motor.x, state.motor.z, state.motor.yaw];
    };
    expect(run(true)).toEqual(run(false));
  });
});

describe('what the blade is on', () => {
  const press = (s: Shift): Shift => s.go(0.1, {}).go(TICK, { grab: true }).go(0.1, {});

  it('is the truck, which is out front ahead of the car when there are roads to plow', () => {
    const picked = { house: 'hall', storm: 'fresh', icy: false } as const;
    expect(arcadeJob(data, { ...picked, plow: true }).rides).toEqual(['truck', 'car']);
    expect(arcadeJob(data, { ...picked, plow: true }, ['truck']).rides).toEqual(['truck', 'car']);
    expect(arcadeJob(data, { ...picked, plow: false }).rides).toEqual(['car']);
    expect(() => newPlow(data, 'car')).toThrow();
  });

  it('has room to set off in front of every house, with the car out of its way', () => {
    const { solids } = townOf(data);
    for (const { house } of data.town.homes) {
      const [truck, car] = parkedOut(data, house, ['truck', 'car'], true);
      if (!truck || !car) throw new Error('Nothing out front');
      const ahead = (m: number): { x: number; z: number } => ({
        x: truck.x + Math.sin(truck.yaw) * m,
        z: truck.z - Math.cos(truck.yaw) * m,
      });
      for (let m = 0; m < 12; m += 0.5) {
        const at = ahead(m);
        const kept = solids.keepOut(at.x, at.z, 1);
        expect(Math.hypot(kept.x - at.x, kept.z - at.z), `${house} ${String(m)}`).toBeLessThan(
          0.01,
        );
        expect(carOff(car, data, at)).toBeGreaterThan(2);
      }
    }
  });

  it('stays on the truck when they leave that and take the car', () => {
    const s = new Shift(LINK);
    const truck = s.car;
    const car = standing({ x: LINK.x - 2.6, z: LINK.z }, 0);
    s.state.others = [car];
    expect(buttonsFor(s.state, s.at).tool?.label).toBe('Drop blade');
    press(s);
    expect(truck.on).toBe(false);
    s.go(0.5, {});
    press(s);
    // Whichever they got back into, the blade is still on the front of the truck.
    if (!car.on) {
      takeOver(s.state, car);
      truck.on = false;
      car.on = true;
    }
    expect(wearsPlow(s.state)).toBe(truck);
    expect(buttonsFor(s.state, s.at).tool).toBeNull();
    s.events.length = 0;
    s.tap({ blade: true }).drive(3, LINK.x - 2.6);
    expect(s.plow.down).toBe(false);
    expect(s.plow.moved).toBe(0);
    expect(s.events.some((e) => e.type === 'blade')).toBe(false);
    expect(s.state.others).toContain(truck);
  });

  it("can't be walked through when it's parked", () => {
    const s = new Shift(LINK);
    s.car.on = false;
    const at = bladeAt(s.car, s.plow);
    const kept = besideFront(s.state, data, { x: at.x, z: at.z - 0.1 }, 0.3);
    expect(Math.hypot(kept.x - at.x, kept.z - at.z)).toBeGreaterThan(0.4);
    const clear = { x: at.x, z: at.z - 1.5 };
    expect(besideFront(s.state, data, clear, 0.3)).toEqual(clear);
  });
});

describe('the snow it pushes', () => {
  const flat = (): RoadSnow => new RoadSnow(data.plow, () => 0.2);
  const road = (): 'road' => 'road';

  it('is only kept where a blade has been', () => {
    const snow = flat();
    expect(snow.heightAt(3, 3)).toBeNull();
    snow.scrape({ x: 5, z: 5, yaw: 0 }, { x: 5, z: 4, yaw: 0 }, 2, 0, road, () => undefined);
    expect(snow.heightAt(5, 4.5)).toBeLessThan(0.01);
    expect(snow.heightAt(12, 12)).toBeCloseTo(0.2, 6);
    expect(snow.heightAt(40, 40)).toBeNull();
  });

  it('comes off once, however slowly the blade goes over it', () => {
    const take = (steps: number): number => {
      const snow = flat();
      let all = 0;
      for (let i = 0; i < steps; i++)
        snow.scrape(
          { x: 5, z: 8 - (3 * i) / steps, yaw: 0.5 },
          { x: 5, z: 8 - (3 * (i + 1)) / steps, yaw: 0.5 },
          2,
          0,
          road,
          (v) => (all += v),
        );
      return all;
    };
    expect(take(300)).toBeCloseTo(take(20), 1);
  });

  it('slides down until it is no steeper than snow stands', () => {
    const snow = flat();
    snow.drop(5, 5, 0.3, 1, road);
    const before = snow.total();
    for (let i = 0; i < 600; i++) snow.settle(data.snow, road);
    expect(snow.total()).toBeCloseTo(before, 4);
    const { slopeLoose } = data.snow;
    for (let x = 3; x < 7; x += 0.25) {
      const drop = Math.abs((snow.heightAt(x, 5) ?? 0) - (snow.heightAt(x + 0.25, 5) ?? 0));
      expect(drop).toBeLessThan(slopeLoose * 0.25 * 1.15 + 0.01);
    }
  });
});
