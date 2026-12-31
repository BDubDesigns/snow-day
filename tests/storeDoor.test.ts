import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { atDoor, forSaleAt, standing, takeOver } from '../src/core/drive';
import { atHouse } from '../src/core/house';
import { goTo, stopAt } from '../src/core/places';
import { letOut, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { type GameState, IDLE, type Input, newGame } from '../src/core/state';
import { tick } from '../src/core/step';
import { comeOut, leaveStore } from '../src/core/storeDoor';
import { type Around } from '../src/core/roam';
import { hillAt, lotAt, toTown, toYard } from '../src/core/town';
import { data } from './play';

const town = townOf(data);
const mark = data.town.landmarks.find((m) => m.id === 'store');
if (!mark) throw new Error('No store');
const store = lotAt(data.town, mark);
const { way } = data.store;

/** Somebody out at the store, at a spot in the store's own metres, facing it. */
class Caller {
  readonly at = atHouse(data, 'hall');
  readonly state: GameState = newGame(this.at, 'store', new SnowField(this.at));
  events: string[] = [];

  constructor(x: number, out: number) {
    letOut(this.state, this.at, town);
    this.put(x, out);
  }

  get town(): Around {
    if (!this.state.town) throw new Error('No town');
    return this.state.town;
  }

  put(x: number, out: number): void {
    const z = (mark?.d ?? 0) / 2 + out;
    Object.assign(this.state.player, toYard(this.town.place, toTown(store, { x, z })));
  }

  /** Where they are, from the middle of the doors: to the side of it, and out in front. */
  get spot(): { x: number; out: number } {
    const at = toYard(store, toTown(this.town.place, this.state.player));
    return { x: at.x - way.x, out: at.z - (mark?.d ?? 0) / 2 };
  }

  /** The way that's straight at the front of the store, or away from it. */
  yaw(away = false): number {
    const [a, b] = [0, away ? 1 : -1].map((z) =>
      toYard(this.town.place, toTown(store, { x: 0, z })),
    ) as [{ x: number; z: number }, { x: number; z: number }];
    return Math.atan2(b.x - a.x, a.z - b.z);
  }

  go(seconds: number, change: Partial<Input> = {}): this {
    const input = { ...IDLE, yaw: this.yaw(), pitch: 0, ...change };
    for (let i = 0; i < seconds / data.timing.tickS; i++) {
      tick(this.state, input, this.at);
      this.events.push(...this.state.events.splice(0).map((e) => e.type));
    }
    return this;
  }
}

describe("the store's doors", () => {
  it('open for somebody walking up, let them in, and only then', () => {
    const c = new Caller(way.x, 5).go(0.5);
    expect(c.town.door.open).toBe(0);
    c.go(3, { moveZ: 1 });
    expect(c.events.filter((e) => e === 'storeDoor')).toHaveLength(1);
    expect(c.events.filter((e) => e === 'wentIn')).toHaveLength(1);
    expect(c.town.door.inside).toBe(true);
  });

  it('let in somebody running too', () => {
    const c = new Caller(way.x + 0.3, 6).go(3, { moveZ: 1, run: true });
    expect(c.town.door.inside).toBe(true);
  });

  it('shut again behind somebody who thinks better of it', () => {
    const c = new Caller(way.x, 2).go(1.2);
    expect(c.town.door.open).toBe(1);
    c.go(3, { moveZ: -1 });
    expect(c.town.door.open).toBe(0);
    expect(c.events).not.toContain('wentIn');
  });

  it('are the only way in', () => {
    for (const x of [way.x - 2, way.x + 2, -5]) {
      const c = new Caller(x, 3).go(4, { moveZ: 1 });
      expect(c.town.door.inside, String(x)).toBe(false);
      expect(c.spot.out).toBeGreaterThan(0);
    }
  });

  it('take no notice of a car', () => {
    const c = new Caller(way.x, 2);
    c.state.motor = { ...standing(toTown(store, { x: way.x, z: 13 }), 0), on: true };
    c.go(1);
    expect(c.town.door.open).toBe(0);
  });

  it('let them back out facing the lot, and not straight in again', () => {
    const c = new Caller(way.x, 3).go(3, { moveZ: 1 });
    const car = stopAt(data, 'store');
    c.state.motor = car;
    leaveStore(c.state, data);
    expect(c.town.door.inside).toBe(false);
    expect(c.spot.x).toBeCloseTo(0, 5);
    expect(c.spot.out).toBeCloseTo(way.outM, 5);
    const { yaw } = c.state.player;
    expect(Math.cos(yaw - c.yaw(true))).toBeCloseTo(1, 5);
    // They backed out of it, and they're still holding the stick back.
    c.go(2, { yaw, moveZ: -1 });
    expect(c.town.door.inside).toBe(false);
    // Letting go and trying again is another matter.
    c.go(0.2, { yaw }).go(2, { moveZ: 1 });
    expect(c.town.door.inside).toBe(true);
    // And the car's where it was.
    expect(c.state.motor).toMatchObject({ x: car.x, z: car.z });
  });

  it('let somebody in again who turns round out front, without having to stop first', () => {
    const c = new Caller(way.x, 3).go(3, { moveZ: 1 });
    leaveStore(c.state, data);
    c.go(0.1, { yaw: c.yaw(true), moveZ: 1 });
    expect(c.town.door.inside).toBe(false);
    c.go(3, { moveZ: 1 });
    expect(c.town.door.inside).toBe(true);
  });

  it('let somebody out into the lot who went in from the job board', () => {
    // They were never out here at all.
    const c = new Caller(-40, 200);
    leaveStore(c.state, data);
    expect(c.spot.out).toBeCloseTo(200, 5);
    comeOut(c.state, data);
    expect(c.spot.x).toBeCloseTo(0, 5);
    expect(c.spot.out).toBeCloseTo(way.outM, 5);
    expect(c.town.door.inside).toBe(false);
  });

  it('are a short walk from the truck, and it has room round it', () => {
    const c = new Caller(way.x, 1.5);
    c.state.motor = stopAt(data, 'store');
    const truck = forSaleAt(data, 'truck', 'sale');
    c.state.others = [truck];
    const place = c.town.place;
    const to = toYard(place, truck);
    const { x, z } = c.state.player;
    expect(Math.hypot(to.x - x, to.z - z)).toBeLessThan(16);
    const yaw = Math.atan2(to.x - x, -(to.z - z));
    for (let s = 0; s < 8 && !atDoor(c.state, c.at); s += 0.1) c.go(0.1, { yaw, moveZ: 1 });
    expect(atDoor(c.state, c.at)).toMatchObject({ way: 'ask', motor: { is: 'truck' } });
    expect(buttonsFor(c.state, c.at).grab).toBe('For sale: old pickup');
    // Asking about it isn't getting in.
    c.go(0.1, { grab: true });
    expect(c.events.filter((e) => e === 'forSale')).toHaveLength(1);
    expect(truck.on).toBe(false);
    // Paid for, the sign's gone and it's theirs to get into. The car stays where it was.
    const car = c.state.motor;
    takeOver(c.state, truck);
    expect(truck.sign).toBeNull();
    c.go(0.2).go(0.1, { grab: true });
    expect(truck.on).toBe(true);
    expect(c.state.motor).toBe(truck);
    expect(c.state.others).toEqual([car]);
    expect(c.events).toContain('gotIn');
  });

  it('are a short walk from where the car stops', () => {
    const c = new Caller(0, 20);
    c.state.motor = stopAt(data, 'store');
    goTo(c.state, data, 'store');
    c.go(0.3).go(0.05, { grab: true }).go(0.2);
    expect(c.state.motor.on).toBe(false);
    const { x, out } = c.spot;
    expect(Math.hypot(x, out)).toBeLessThan(11);
  });
});

describe('the ground round the store', () => {
  it('is flat as far as anybody can walk, with a hill straight behind', () => {
    const { minX, maxX, minZ, maxZ } = data.town.walk;
    for (let x = minX; x <= maxX; x += 6)
      for (let z = minZ; z <= maxZ; z += 6) expect(hillAt(data.town, x, z)).toBeLessThan(0.05);
    expect(hillAt(data.town, store.x, -640)).toBeGreaterThan(15);
  });
});
