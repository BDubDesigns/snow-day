import { describe, expect, it } from 'vitest';
import { atDoor, behind, besideCar, carOff, parkedAt, standing } from '../src/core/drive';
import { atHouse } from '../src/core/house';
import { cross, crossing, letOut, ready, townOf } from '../src/core/roam';
import { CarSnow } from '../src/core/carSnow';
import { SnowField } from '../src/core/snowField';
import { type GameState, IDLE, type Input, newGame } from '../src/core/state';
import { step } from '../src/core/step';
import { stormOf } from '../src/core/storm';
import { placeOf, toTown, toYard } from '../src/core/town';
import { data } from './play';

const town = townOf(data);
const TICK = data.timing.tickS + 1e-6;
/** One mile an hour, in m/s. */
const MPS = 0.44704;

/** A morning in the town with their car somewhere in it, and them at the wheel. */
class Trip {
  readonly state: GameState;
  at = atHouse(data, 'hall');

  constructor(x: number, z: number, yawDeg: number, storm = 'fresh') {
    const field = new SnowField(this.at, stormOf(this.at, storm));
    this.state = newGame(this.at, 'drive', field);
    letOut(this.state, this.at, town);
    this.state.motor = standing({ x, z }, (yawDeg * Math.PI) / 180);
    this.state.motor.on = true;
  }

  get car(): NonNullable<GameState['motor']> {
    if (!this.state.motor) throw new Error('No car');
    return this.state.motor;
  }

  get speed(): number {
    return Math.hypot(this.car.vx, this.car.vz);
  }

  go(s: number, input: Partial<Input>, each?: () => void): this {
    for (let t = 0; t < s; t += data.timing.tickS) {
      step(this.state, { ...IDLE, ...input }, TICK, this.at);
      each?.();
    }
    return this;
  }

  /** Drives by looking down the road, the way a person does. Returns how long it took (s). */
  follow(stops: readonly (readonly [number, number])[], mps: number): number {
    let s = 0;
    for (const [x, z] of stops) {
      while (Math.hypot(x - this.car.x, z - this.car.z) > 7) {
        const to = Math.atan2(x - this.car.x, -(z - this.car.z));
        const off = Math.atan2(Math.sin(to - this.car.yaw), Math.cos(to - this.car.yaw));
        const want = Math.abs(off) > 0.5 ? 6 : mps;
        const near = Math.hypot(x - this.car.x, z - this.car.z);
        const gas = this.speed > Math.min(want, 5 + near * 0.4) ? -0.7 : 1;
        this.go(0.05, { gas, moveX: Math.max(-1, Math.min(1, off * 2.5)) });
        s += 0.05;
        if (s > 240) throw new Error(`Never got to ${String(x)}, ${String(z)}`);
      }
    }
    return s;
  }
}

describe('getting in and out', () => {
  it('leaves it with the house on its right', () => {
    for (const { house } of data.town.homes) {
      const m = parkedAt(data, house);
      const { x, z } = placeOf(data, house);
      const right = (x - m.x) * Math.cos(m.yaw) + (z - m.z) * Math.sin(m.yaw);
      expect(right, house).toBeGreaterThan(5);
    }
  });

  it('leaves the car by the road at every house, clear of everything', () => {
    for (const { house } of data.town.homes) {
      const m = parkedAt(data, house);
      for (const along of [-1.7, 0, 1.7]) {
        const [x, z] = [m.x + Math.sin(m.yaw) * along, m.z - Math.cos(m.yaw) * along];
        const kept = town.solids.keepOut(x, z, 0.85);
        expect(Math.hypot(kept.x - x, kept.z - z), house).toBeLessThan(0.01);
      }
      expect(town.snow.at(data.snow, m.x, m.z).road, house).toBeGreaterThan(0.6);
    }
  });

  it('opens for someone beside it with their hands free, and lets them out beside it', () => {
    const t = new Trip(0, -60, 0);
    const { state: s, car } = t;
    car.on = false;
    const place = s.town?.place;
    if (!place) throw new Error('No town');
    Object.assign(s.player, toYard(place, { x: 1.7, z: -60 }));
    expect(atDoor(s, t.at)).toBe('in');
    Object.assign(s.player, toYard(place, { x: 6, z: -60 }));
    expect(atDoor(s, t.at)).toBeNull();
    Object.assign(s.player, toYard(place, { x: 1.7, z: -60 }));
    t.go(0.05, {}).go(0.3, { grab: true });
    // One press is one door, however long it's held.
    expect(car.on).toBe(true);
    t.go(0.3, {});
    t.go(2, { gas: 1 });
    expect(atDoor(s, t.at)).toBeNull();
    t.go(3, { gas: -1 }, () => {
      if (t.speed < 0.5) t.car.vx = t.car.vz = 0;
    });
    car.vx = car.vz = 0;
    t.go(0.2, { grab: true });
    expect(car.on).toBe(false);
    const off = carOff(car, t.at, toTown(place, s.player));
    expect(off).toBeGreaterThan(0.2);
    expect(off).toBeLessThan(1);
  });

  it('stands in the way of someone on foot', () => {
    const m = standing({ x: 3, z: 4 }, 0.7);
    for (let a = 0; a < 6; a += 0.4) {
      const at = besideCar(m, data, { x: 3 + Math.cos(a) * 0.6, z: 4 + Math.sin(a) * 0.6 }, 0.3);
      expect(carOff(m, data, at)).toBeGreaterThan(0.29);
    }
  });
});

describe('the car on the road', () => {
  it('takes its time pulling away, and does about 40 mph flat out', () => {
    const t = new Trip(-300, -535, 90).go(3, { gas: 1 });
    expect(t.speed / MPS).toBeGreaterThan(18);
    expect(t.speed / MPS).toBeLessThan(26);
    t.go(20, { gas: 1 });
    expect(t.speed / MPS).toBeGreaterThan(37);
    expect(t.speed / MPS).toBeLessThan(42);
    expect(Math.abs(t.car.z + 535)).toBeLessThan(0.5);
  });

  it('stops, and then backs up', () => {
    const t = new Trip(-150, -535, 90).go(3, { gas: 1 });
    const from = t.car.x;
    t.go(3.2, { gas: -1 });
    expect(t.car.x - from).toBeLessThan(45);
    t.go(2, { gas: -1 });
    expect(t.car.vx).toBeLessThan(-3);
    expect(t.speed).toBeLessThan(data.drive.backMps + 0.5);
  });

  it('slides further round with the hand brake on, and comes straight again when let go', () => {
    const turn = (slide: boolean): Trip => {
      const t = new Trip(-100, -535, 90);
      t.car.vx = 15;
      return t.go(0.9, { gas: 0.6, moveX: 1, slide });
    };
    const [plain, slid] = [turn(false), turn(true)];
    expect(slid.car.yaw).toBeGreaterThan(plain.car.yaw + 0.15);
    expect(Math.abs(slid.car.aside)).toBeGreaterThan(5);
    slid.go(4, {});
    expect(Math.abs(slid.car.aside)).toBeLessThan(1);
    expect(Math.abs(slid.car.spin)).toBeLessThan(0.3);
  });

  it('lets go at the back at any speed, and holds it with the gas down and the stick left where it is', () => {
    const slip = ({ vx, vz, yaw }: Trip['car']): number => {
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
      return (Math.atan2(-(vx * c + vz * s), vx * s - vz * c) * 180) / Math.PI;
    };
    for (const mph of [18, 25, 33]) {
      const t = new Trip(-100, -372, 90);
      // The middle of a car park the size of the county: only the car's own numbers.
      const around = t.state.town;
      if (!around) throw new Error('No town');
      const flat = { at: () => ({ deep: 0, road: 1, swept: false }) };
      const empty = { keepOut: (x: number, z: number) => ({ x, z }) };
      t.state.town = Object.assign({}, around, {
        snow: Object.assign(Object.create(around.snow) as typeof around.snow, flat),
        solids: Object.assign(Object.create(around.solids) as typeof around.solids, empty),
      });
      t.state.snow.heightAt = () => 0;
      t.car.vx = mph * MPS;
      t.go(0.7, { gas: 1, moveX: 1, slide: true });
      expect(slip(t.car), String(mph)).toBeGreaterThan(15);
      t.go(3, { gas: 1, moveX: 1 }, () => {
        expect(slip(t.car), String(mph)).toBeGreaterThan(9);
        expect(slip(t.car), String(mph)).toBeLessThan(75);
      });
      expect(t.speed / MPS).toBeGreaterThan(12);
      t.go(2, {});
      expect(Math.abs(slip(t.car)), String(mph)).toBeLessThan(5);
    }
  });

  it('turns right with the stick to the right, and left with it to the left', () => {
    for (const way of [-1, 1]) {
      const t = new Trip(-100, -535, 90);
      t.car.vx = 8;
      const from = t.car.yaw;
      t.go(0.7, { gas: 0.4, moveX: way });
      expect((t.car.yaw - from) * way).toBeGreaterThan(0.2);
    }
  });

  it('gets round the block, and out to the store and back', () => {
    const t = new Trip(1.6, -60, 0);
    const block: [number, number][] = [
      [0, -124],
      [126, -124],
      [126, 88],
      [0, 88],
      [0, -100],
    ];
    expect(t.follow(block, 14)).toBeLessThan(110);
    const out: [number, number][] = [
      [0, -210],
      [-80, -210],
      [-80, -535],
      [-263, -537],
      [-263, -550],
    ];
    expect(t.follow(out, 20)).toBeLessThan(110);
  });
});

describe('off the road', () => {
  it('can always get itself out, however deep it is', () => {
    for (const storm of data.storms) {
      const t = new Trip(60, -400, 0, storm.id).go(6, { gas: 1 });
      expect(t.car.z, storm.id).toBeLessThan(-404);
    }
  });

  it('is held back by deep snow', () => {
    const mph = (storm: string): number =>
      new Trip(60, -260, 0, storm).go(12, { gas: 1 }).speed / MPS;
    const [powder, fresh, deep] = [mph('powder'), mph('fresh'), mph('deep')];
    expect(powder).toBeLessThan(31);
    expect(fresh).toBeLessThan(25);
    expect(fresh).toBeGreaterThan(14);
    expect(deep).toBeLessThan(8);
    expect(deep).toBeGreaterThan(3);
  });

  it('never goes through anything, or past the piles where the roads are shut', () => {
    const shut: [number, number, number][] = [
      [340, -225, 180],
      [-308, -210, 270],
      [390, -210, 90],
      [-308, -535, 270],
      [390, -535, 90],
    ];
    for (const [x, z, yaw] of shut) {
      const t = new Trip(x, z, yaw).go(8, { gas: 1 });
      const { car } = t;
      expect(Math.hypot(car.x - x, car.z - z)).toBeLessThan(36);
      expect(t.speed).toBeLessThan(4);
    }
    // Flat out at the houses along the street, from every side.
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const t = new Trip(0, -160 + i * 9, 0);
      Object.assign(t.car, { yaw: a, vx: Math.sin(a) * 30, vz: -Math.cos(a) * 30 });
      t.go(3, { gas: 1 }, () => {
        const { x, z } = t.car;
        const kept = town.solids.keepOut(x, z, 0.8);
        expect(Math.hypot(kept.x - x, kept.z - z)).toBeLessThan(0.45);
      });
      expect(Number.isFinite(t.car.x + t.car.yaw)).toBe(true);
    }
  });

  it('presses the snow down behind it in a yard', () => {
    const t = new Trip(0, 0, 0);
    const place = t.state.town?.place;
    if (!place) throw new Error('No town');
    const { car } = t;
    Object.assign(car, toTown(place, { x: -4, z: 9 }));
    car.yaw = behind(car, place) + Math.PI / 2 - 2 * Math.atan2(place.faces.x, place.faces.z);
    const packed = (): number => t.state.snow.pack.reduce((sum, v) => sum + v, 0);
    const before = packed();
    t.go(1.5, { gas: 1 });
    expect(packed()).toBeGreaterThan(before + 20);
  });
});

describe('from yard to yard', () => {
  it('takes them along into the next yard without moving the car', () => {
    const t = new Trip(1.6, 10, 0);
    const { state: s } = t;
    for (const { house } of data.town.homes) {
      if (house === 'hall') continue;
      const at = atHouse(data, house);
      const storm = stormOf(at, 'fresh');
      ready(s, at, new SnowField(at, storm), new CarSnow(at, storm), true);
    }
    const been: string[] = [];
    t.go(4, { gas: 1 }, () => {
      const { x, z, yaw } = t.car;
      const to = crossing(s, t.at);
      const over = to === null ? null : cross(s, to);
      if (!over) return;
      t.at = over.data;
      been.push(over.to);
      expect([t.car.x, t.car.z, t.car.yaw]).toEqual([x, z, yaw]);
      const here = toTown(s.town?.place ?? { x: 0, z: 0, faces: { x: 0, z: 1 } }, s.player);
      expect(Math.hypot(here.x - x, here.z - z)).toBeLessThan(0.01);
    });
    expect(been.length).toBeGreaterThan(0);
  });
});
