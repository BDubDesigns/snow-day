import { describe, expect, it } from 'vitest';
import { atDoor, carOff, forSaleAt, parkedAt } from '../src/core/drive';
import { stopAt } from '../src/core/places';
import { toTown, toYard } from '../src/core/town';
import { parseGameData, rawGameData } from '../src/data';
import { game as data } from './play';
import { MPS, town, Trip } from './trip';

const truck = (x: number, z: number, yawDeg: number, storm = 'fresh'): Trip =>
  new Trip(x, z, yawDeg, storm, 'truck');

describe('driving the truck', () => {
  it('is slower to get going than the car, and tops out lower', () => {
    const [car, old] = [new Trip(-300, -535, 90), truck(-300, -535, 90)];
    car.go(3, { gas: 1 });
    old.go(3, { gas: 1 });
    expect(old.speed).toBeLessThan(car.speed - 0.5);
    expect(old.speed / MPS).toBeGreaterThan(14);
    old.go(20, { gas: 1 });
    expect(old.speed / MPS).toBeGreaterThan(33);
    expect(old.speed / MPS).toBeLessThan(40);
    expect(Math.abs(old.car.z + 535)).toBeLessThan(0.5);
  });

  it('goes through snow better than the car, and still wants it plowed', () => {
    const mph = (trip: Trip): number => trip.go(12, { gas: 1 }).speed / MPS;
    for (const storm of ['fresh', 'deep']) {
      const [car, old] = [new Trip(60, -260, 0, storm), truck(60, -260, 0, storm)].map(mph);
      expect(old, storm).toBeGreaterThan((car ?? 0) * 1.2);
      expect(old, storm).toBeLessThan(storm === 'deep' ? 12 : 30);
    }
  });

  it('can always get itself out, however deep it is', () => {
    for (const storm of data.storms) {
      const t = truck(60, -400, 0, storm.id).go(6, { gas: 1 });
      expect(t.car.z, storm.id).toBeLessThan(-404);
    }
  });

  it('slides with the hand brake on, comes straight again, and leans more than the car', () => {
    const lean = (t: Trip): number => {
      t.car.vx = 14;
      let most = 0;
      t.go(1.2, { gas: 0.6, moveX: 1, slide: true }, () => {
        most = Math.max(most, Math.abs(t.car.roll));
      });
      return most;
    };
    const old = truck(-100, -535, 90);
    expect(lean(old)).toBeGreaterThan(lean(new Trip(-100, -535, 90)));
    expect(Math.abs(old.car.aside)).toBeGreaterThan(3);
    old.go(4, {});
    expect(Math.abs(old.car.aside)).toBeLessThan(1);
    expect(Math.abs(old.car.spin)).toBeLessThan(0.3);
  });

  it('gets round the block, and out to the store and back', () => {
    const block: [number, number][] = [
      [0, -124],
      [126, -124],
      [126, 88],
      [0, 88],
      [0, -100],
      [0, -210],
      [-80, -210],
      [-80, -535],
      [-263, -537],
      [-263, -550],
    ];
    expect(truck(1.6, -60, 0).follow(block, 14)).toBeLessThan(200);
  });
});

describe('two of them in one town', () => {
  it('fit one behind the other at every house, clear of everything', () => {
    for (const { house } of data.town.homes) {
      for (const [first, second] of [
        ['truck', 'car'],
        ['car', 'truck'],
      ] as const) {
        const [a, b] = [parkedAt(data, house, first, 0), parkedAt(data, house, second, 1)];
        expect(carOff(a, data, b), house).toBeGreaterThan(2.7);
        for (const m of [a, b])
          for (const along of [-1.7, 0, 1.7]) {
            const [x, z] = [m.x + Math.sin(m.yaw) * along, m.z - Math.cos(m.yaw) * along];
            const kept = town.solids.keepOut(x, z, 0.98);
            expect(Math.hypot(kept.x - x, kept.z - z), house).toBeLessThan(0.01);
          }
      }
    }
  });

  it('get into whichever is nearer, and leave the other where it was', () => {
    const t = new Trip(0, -60, 0);
    const { state: s, car } = t;
    const place = s.town?.place;
    if (!place) throw new Error('No town');
    const other = { ...truck(4.4, -60, 0).car, on: false };
    s.others = [other];
    car.on = false;
    Object.assign(s.player, toYard(place, { x: 1.7, z: -60 }));
    expect(atDoor(s, t.at)?.motor).toBe(car);
    Object.assign(s.player, toYard(place, { x: 2.7, z: -60 }));
    t.go(0.05, {}).go(0.1, { grab: true });
    expect(s.motor).toBe(other);
    expect(other.on).toBe(true);
    expect(s.others).toEqual([car]);
    expect(car).toMatchObject({ on: false, x: 0, z: -60 });
  });

  it('are solid to each other, and to somebody on foot', () => {
    const t = new Trip(0, -60, 0);
    const other = { ...truck(0, -90, 0).car, on: false };
    t.state.others = [other];
    t.go(4, { gas: 1 }, () => {
      expect(carOff(other, data, t.car)).toBeGreaterThan(0.6);
    });
    expect(other).toMatchObject({ x: 0, z: -90 });
  });
});

describe('the truck for sale', () => {
  const sold = forSaleAt(data, 'truck', 'sale');

  it("stands on the lot in nobody's way", () => {
    for (const along of [-2, 0, 2]) {
      const [x, z] = [sold.x + Math.sin(sold.yaw) * along, sold.z - Math.cos(sold.yaw) * along];
      const kept = town.solids.keepOut(x, z, 1.4);
      expect(Math.hypot(kept.x - x, kept.z - z)).toBeLessThan(0.01);
      expect(town.snow.at(data.snow, x, z).swept).toBe(true);
    }
    expect(carOff(sold, data, stopAt(data, 'store'))).toBeGreaterThan(5);
  });

  it('has its price from the data, and fails loudly put somewhere it would not fit', () => {
    for (const change of [{ x: 0, z: 0 }, { x: 5.6, z: 17 }, { at: 'moon' }]) {
      const raw = structuredClone(rawGameData);
      Object.assign(raw.vehicles.truck.stands, change);
      expect(() => parseGameData(raw)).toThrow(/vehicles/);
    }
  });

  it('is theirs to take in Arcade, with nothing to pay', () => {
    const t = new Trip(0, -60, 0);
    const { state: s } = t;
    const place = s.town?.place;
    if (!place) throw new Error('No town');
    t.car.on = false;
    const free = forSaleAt(data, 'truck', 'try');
    s.others = [free];
    const side = { x: free.x + Math.cos(free.yaw) * 1.6, z: free.z + Math.sin(free.yaw) * 1.6 };
    Object.assign(s.player, toYard(place, side));
    expect(atDoor(s, t.at)?.way).toBe('in');
    t.go(0.05, {}).go(0.1, { grab: true });
    expect(s.motor).toBe(free);
    expect(free).toMatchObject({ on: true, sign: null });
    expect(toTown(place, s.player).x).toBeCloseTo(free.x, 1);
  });
});
