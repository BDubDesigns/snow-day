import { describe, expect, it } from 'vitest';
import { rideOf, standing } from '../src/core/drive';
import { headFor } from '../src/core/gps';
import { atHouse } from '../src/core/house';
import { lawnBy } from '../src/core/lawns';
import { jobColour, parkFor, spotFor, toPark } from '../src/core/parking';
import { newPlow } from '../src/core/plow';
import { stopAt } from '../src/core/places';
import { ask, letOut, townOf } from '../src/core/roam';
import { newRoute, startOut } from '../src/core/route';
import { SnowField } from '../src/core/snowField';
import { type GameState, IDLE, type Input, newGame } from '../src/core/state';
import { step } from '../src/core/step';
import { stormOf } from '../src/core/storm';
import { newThrower } from '../src/core/thrower';
import { toTown, toYard } from '../src/core/town';
import type { RideId } from '../src/data';
import { game as data } from './play';

// A job starts once they've pulled up in the spot for it, and nobody drives on the grass.

const town = townOf(data);
const TICK = data.timing.tickS + 1e-6;
const homes = data.town.homes.map((h) => h.house);
/** Everywhere there's a job that isn't a road to clear, and everywhere there is. */
const houses = [...new Set(data.career.neighbors.filter((n) => !n.route).map((n) => n.house))];
const roads = data.routes.map((r) => r.id);

/** Somebody at the wheel in town, standing in this house's yard as far as the snow goes, and off to a job there. */
class Driver {
  readonly state: GameState;
  at: ReturnType<typeof atHouse>;

  constructor(house: string, is: RideId = 'car', fitted?: 'plow' | 'thrower', storm = 'fresh') {
    this.at = atHouse(data, house);
    this.state = newGame(this.at, 'park', new SnowField(this.at, stormOf(data, storm)));
    letOut(this.state, this.at, town);
    this.state.motor = { ...stopAt(data, 'home', is), on: true };
    if (fitted === 'plow') this.state.plow = newPlow(data, is);
    if (fitted === 'thrower') this.state.thrower = newThrower(data, is);
  }

  take(house: string, mission = false): this {
    ask(this.state, data, house);
    headFor(this.state, house);
    parkFor(this.state, data, house, mission);
    return this;
  }

  get car(): NonNullable<GameState['motor']> {
    return this.state.motor as NonNullable<GameState['motor']>;
  }

  get speed(): number {
    return Math.hypot(this.car.vx, this.car.vz);
  }

  /** Puts the car down somewhere in a yard's own metres, pointing this way (0 is at the house). */
  put(house: string, x: number, z: number, yawDeg = 0, mps = 0): this {
    const place = lot(house);
    const at = toTown(place, { x, z });
    const a = (yawDeg * Math.PI) / 180;
    const nose = toTown(place, { x: x + Math.sin(a), z: z - Math.cos(a) });
    const yaw = Math.atan2(nose.x - at.x, -(nose.z - at.z));
    this.state.motor = { ...standing(at, yaw, this.car.is), on: true, spent: false };
    Object.assign(this.car, { vx: Math.sin(yaw) * mps, vz: -Math.cos(yaw) * mps });
    return this;
  }

  go(s: number, input: Partial<Input> = {}, each?: () => void): this {
    for (let t = 0; t < s; t += data.timing.tickS) {
      step(this.state, { ...IDLE, ...input }, TICK, this.at);
      each?.();
    }
    return this;
  }

  heard(type: string): number {
    return this.state.events.filter((e) => e.type === type).length;
  }
}

const lot = (house: string) => {
  const s = newGame(atHouse(data, house), 'lot');
  letOut(s, atHouse(data, house), town);
  return (s.town as NonNullable<GameState['town']>).place;
};

/** How much room there is between all of something they drive and the nearest lawn (m). */
function roomBy(m: { x: number; z: number; yaw: number }, is: RideId, shut: string | null = null) {
  const { round } = rideOf(data, is).goes;
  const [s, c] = [Math.sin(m.yaw), -Math.cos(m.yaw)];
  return Math.min(
    3,
    ...[-1, 0, 1].flatMap((n) =>
      lawnBy(
        data,
        { x: m.x + s * round.alongM * n, z: m.z + c * round.alongM * n },
        round.r,
        3,
        shut,
      ).map((e) => e.gapM),
    ),
  );
}

describe('the spot for a job', () => {
  it('is on the road with nothing in it, at every house there is a job at and every road', () => {
    for (const to of [...houses, ...roads]) {
      const spot = spotFor(data, to);
      for (const is of ['car', 'truck'] as const) {
        const { round } = rideOf(data, is).goes;
        for (const n of [-1, 0, 1]) {
          const at = {
            x: spot.x + Math.sin(spot.yaw) * round.alongM * n,
            z: spot.z - Math.cos(spot.yaw) * round.alongM * n,
          };
          const kept = town.solids.keepOut(at.x, at.z, round.r);
          expect(Math.hypot(kept.x - at.x, kept.z - at.z), `${to} ${is}`).toBeLessThan(0.01);
        }
        // Even with its own driveway still shut.
        expect(roomBy(spot, is, to), `${to} ${is}`).toBeGreaterThan(0.05);
      }
      // No two lie over each other, so there's no parking for one in another's.
      for (const other of houses.filter((h) => h !== to)) {
        const far = spotFor(data, other);
        expect(Math.hypot(far.x - spot.x, far.z - spot.z), `${to} ${other}`).toBeGreaterThan(8);
      }
    }
  });

  it('starts the job once they have stopped in it, and not before', () => {
    const d = new Driver('brick').take('brick', true);
    const { x, z, yaw } = spotFor(data, 'brick');
    const park = d.state.town?.park;
    expect(park?.mission).toBe(true);
    // Stopped a little way short, right out in front of the house: that used to do.
    const short = { x: x - Math.sin(yaw) * 6, z: z + Math.cos(yaw) * 6, yaw };
    Object.assign(d.car, short, { vx: 0, vz: 0 });
    d.go(2);
    expect(toPark(d.state)).toBe(park);
    expect(d.state.town?.gps.to).toBe('brick');
    // Straight on through it is no good either.
    Object.assign(d.car, short, { vx: Math.sin(yaw) * 9, vz: -Math.cos(yaw) * 9 });
    d.go(1.2);
    expect(toPark(d.state)).toBe(park);
    // Pointing either way will do, and it doesn't have to be dead in the middle.
    Object.assign(d.car, { x: x + 0.7, z: z + 1.5, yaw: yaw + Math.PI, vx: 0, vz: 0, spin: 0 });
    d.go(1);
    expect(toPark(d.state)).toBeNull();
    expect(d.heard('parked')).toBe(1);
    expect(d.state.events.filter((e) => e.type === 'arrived')).toEqual([
      { type: 'arrived', at: 'brick' },
    ]);
    expect(d.state.town?.gps.to).toBeNull();
  });

  it('is where the line takes them, in the car and the truck, at every house and road', () => {
    for (const to of [...houses.filter((h) => h !== 'manor'), ...roads])
      for (const is of roads.includes(to) ? (['truck'] as const) : (['car', 'truck'] as const)) {
        const d = new Driver('single', is);
        headFor(d.state, to);
        parkFor(d.state, data, to);
        const s = drivesTo(d);
        expect(s, `${to} ${is}`).toBeLessThan(150);
        expect(d.heard('knock'), `${to} ${is}`).toBe(0);
      }
  }, 120_000);

  it('starts for somebody on foot who steps into it, wherever the car has got to', () => {
    const d = new Driver('single').take('single');
    d.car.on = false;
    const place = lot('single');
    const spot = toYard(place, spotFor(data, 'single'));
    const p = d.state.player;
    Object.assign(p, { x: spot.x + 8, z: spot.z });
    d.go(0.5);
    expect(toPark(d.state)).not.toBeNull();
    Object.assign(p, { x: spot.x + 0.5, z: spot.z - 1 });
    d.go(0.1);
    expect(toPark(d.state)).toBeNull();
    // A road's another matter: that wants what's on the front of the truck.
    parkFor(d.state, data, 'sides');
    const start = toYard(place, spotFor(data, 'sides'));
    Object.assign(p, { x: start.x, z: start.z });
    d.go(0.1);
    expect(toPark(d.state)).not.toBeNull();
  });

  it('is right where skipping the drive puts them, for a yard and for a road', () => {
    const d = new Driver('hall').take('hall');
    d.car.on = false;
    Object.assign(d.car, stopAt(data, 'hall'), { on: false });
    d.go(0.1);
    expect(toPark(d.state)).toBeNull();
    const t = new Driver('single', 'truck', 'plow');
    t.state.route = newRoute(data, 'sides');
    parkFor(t.state, data, 'sides');
    startOut(t.state, t.state.route);
    t.go(1);
    expect(toPark(t.state)).toBeNull();
  });

  it('has to come before any shoveling there, and says so', () => {
    const d = new Driver('single').take('single');
    d.car.on = false;
    const { spawn } = d.at.yard;
    const p = d.state.player;
    const dig = (): number => {
      Object.assign(p, { x: spawn.x, z: spawn.z - 1, vx: 0, vz: 0 });
      d.state.events.length = 0;
      d.go(0.2, { pitch: -0.9 }).go(1.6, { main: true, pitch: -0.9 }).go(0.5, { pitch: -0.9 });
      return d.heard('lift');
    };
    expect(dig()).toBe(0);
    expect(d.heard('parkFirst')).toBe(1);
    const park = toPark(d.state);
    if (park) park.started = true;
    expect(dig()).toBeGreaterThan(0);
    expect(d.heard('parkFirst')).toBe(0);
    // Nobody's asked for the yard next door, so they can mess about in there as they like.
    parkFor(d.state, data, 'hens');
    expect(dig()).toBeGreaterThan(0);
  });

  it('goes by the same colour all over: one for the story, and another for a regular job', () => {
    const { colour, regular, own } = data.gps.dye;
    expect(jobColour(data, true)).toBe(colour);
    expect(jobColour(data, false)).toBe(regular);
    expect(new Set([colour, regular, own.colour]).size).toBe(3);
  });
});

/** Drives by the line on the road and nothing else, and stops at the end of it. Returns how long it took (s). */
function drivesTo(d: Driver, most = 200): number {
  let s = 0;
  while (toPark(d.state)) {
    const { path, at, leftM } = (d.state.town as NonNullable<GameState['town']>).gps;
    const { x, z } = path[Math.min(path.length - 1, at + 9)] ?? d.car;
    const to = Math.atan2(x - d.car.x, -(z - d.car.z));
    const turn = Math.atan2(Math.sin(to - d.car.yaw), Math.cos(to - d.car.yaw));
    const want = leftM < 1.2 ? 0 : Math.min(Math.abs(turn) > 0.35 ? 5 : 11, 0.6 + leftM * 0.4);
    const gas = !path.length ? 0 : d.speed > want ? -0.7 : 0.8;
    d.go(0.05, { gas, moveX: Math.max(-1, Math.min(1, turn * 2.5)) });
    s += 0.05;
    if (s > most) throw new Error(`Never parked: ${d.car.x}, ${d.car.z}, ${leftM} left`);
  }
  return s;
}

describe('the grass', () => {
  it('stops them gently at the edge, however fast they come, and lets them back away', () => {
    for (const is of ['car', 'truck'] as const)
      for (const mps of [3, 6, 9]) {
        const d = new Driver('single', is);
        // Out on the road, and pointing at the lawn.
        d.put('single', -3, 16.6, 0, mps);
        let [least, hardest, was] = [9, 0, mps];
        d.go(1.5, { gas: 1 }, () => {
          least = Math.min(least, roomBy(d.car, is));
          hardest = Math.max(hardest, (was - d.speed) / data.timing.tickS);
          was = d.speed;
        });
        const name = `${is} at ${mps}`;
        expect(least, name).toBeGreaterThan(-0.01);
        expect(least, name).toBeLessThan(0.1);
        // About what the brakes and a bit of a bank do, and never a wall.
        expect(hardest, name).toBeLessThan(60);
        expect(d.heard('knock'), name).toBe(0);
        const from = { ...d.car };
        d.go(2, { gas: -1 });
        expect(Math.hypot(d.car.x - from.x, d.car.z - from.z), name).toBeGreaterThan(2);
      }
  });

  it('only says so to somebody who keeps at it, and then not again for a good while', () => {
    const d = new Driver('single');
    d.put('single', -3, 13.5, 0);
    d.go(0.4, { gas: 1 });
    expect(d.heard('keepOff')).toBe(0);
    d.go(4, { gas: 1 }).go(0.5, { gas: -1 }).go(4, { gas: 1 });
    expect(d.heard('keepOff')).toBe(1);
    // Going along beside it is no reason to.
    const by = new Driver('single');
    by.put('single', 10, 13.9, -90, 6);
    by.go(2, { gas: 0.5 });
    expect(by.heard('keepOff')).toBe(0);
    expect(by.speed).toBeGreaterThan(5);
  });

  it('is nothing to anybody on foot', () => {
    const d = new Driver('single');
    d.car.on = false;
    const p = d.state.player;
    Object.assign(p, { x: 1, z: 7.5 });
    const from = { x: p.x, z: p.z };
    d.go(2, { moveZ: 1 });
    expect(Math.hypot(p.x - from.x, p.z - from.z)).toBeGreaterThan(1);
  });

  it('never lies over a driveway, a road or a lot, or where anything of theirs is left', () => {
    const { streets, pads, landmarks } = data.town;
    const clear = (x: number, z: number, name: string): void => {
      expect(lawnBy(data, { x, z }, 0.05, 0), name).toEqual([]);
    };
    for (const s of streets)
      for (let v = s.from; v <= s.to; v += 3)
        for (const off of [-s.halfM, 0, s.halfM])
          if (s.runs === 'east') clear(v, s.at + off, s.id);
          else clear(s.at + off, v, s.id);
    for (const p of pads) clear(p.x, p.z, 'pad');
    for (const { id, name } of landmarks)
      if (name) expect(roomBy(stopAt(data, id, 'truck'), 'truck'), id).toBeGreaterThan(0);
    for (const house of homes) {
      const { driveway } = atHouse(data, house).yard;
      if (driveway.z > 30) continue;
      const r = driveway.w / 2 + 0.3;
      for (let z = driveway.z - driveway.d / 2 + r; z < driveway.z + driveway.d / 2; z += 1) {
        const at = toTown(lot(house), { x: driveway.x, z });
        // With room for the truck, and some over.
        expect(lawnBy(data, at, r, 0), house).toEqual([]);
      }
    }
  });
});

describe('a driveway', () => {
  const withDrive = homes.filter((h) => atHouse(data, h).yard.driveway.z < 30);

  it('is shut to anything with wheels till they have parked, and open from then on', () => {
    expect(withDrive.length).toBeGreaterThan(2);
    for (const house of withDrive)
      for (const is of ['car', 'truck'] as const) {
        const d = new Driver(house, is).take(house);
        const { driveway } = d.at.yard;
        const end = driveway.z + driveway.d / 2;
        const inTo = (): number => {
          d.put(house, driveway.x, d.at.street.z, 0);
          d.go(6, { gas: 0.5 });
          return toYard(lot(house), d.car).z;
        };
        expect(inTo(), house).toBeGreaterThan(end + 1);
        expect(d.state.events.find((e) => e.type === 'keepOff')).toEqual({
          type: 'keepOff',
          first: true,
        });
        const park = toPark(d.state);
        if (park) park.started = true;
        expect(inTo(), house).toBeLessThan(end - 3);
        // And back out.
        d.go(10, { gas: -0.7 });
        expect(toYard(lot(house), d.car).z, house).toBeGreaterThan(d.at.street.z - 1);
      }
  });

  it('can be plowed from the truck, and counts, with the plow or the blower', () => {
    for (const fitted of ['plow', 'thrower'] as const) {
      const d = new Driver('drive', 'truck', fitted).take('drive');
      const park = toPark(d.state);
      if (park) park.started = true;
      const { driveway } = d.at.yard;
      d.go(0.1).go(0.1, { blade: true });
      const sidewalk = (x: number): number => d.state.snow.heightAt(x, 9);
      const lawn = sidewalk(-5);
      for (const off of [-0.6, 0.6]) {
        d.put('drive', driveway.x + off, d.at.street.z + 1, 0);
        d.go(9, { gas: 0.7 });
      }
      d.go(1);
      const share = d.state.job.lines.find((l) => l.id === 'driveway')?.share ?? 0;
      // The far end of it, round the car that's parked there, is still one for the shovel.
      expect(share, fitted).toBeGreaterThan(0.3);
      expect(share, fitted).toBeLessThan(0.9);
      expect(sidewalk(-5), fitted).toBeCloseTo(lawn, 3);
    }
  }, 60_000);
});
