import { describe, expect, it } from 'vitest';
import { stopAt } from '../src/core/places';
import { canDrive, headFor, pathFor, pullUp, stillDue, stopBy, wayBetween } from '../src/core/gps';
import { Trip } from './trip';
import { data } from './play';
import type { GameState } from '../src/core/state';

const flat = (): number => 1;
const homes = data.town.homes.map((h) => h.house);
const houses = homes.filter((h) => h !== 'manor');

/** A car out on its own driveway, off to somewhere. */
function off(to: string, is?: 'truck'): Trip {
  const { x, z, yaw } = stopAt(data, 'home', is);
  const trip = new Trip(x, z, (yaw * 180) / Math.PI, 'fresh', is);
  headFor(trip.state, to);
  return trip;
}

const gps = (s: GameState) => {
  if (!s.town) throw new Error('No town');
  return s.town.gps;
};

/**
 * Drives by looking a little way down the line and nothing else, the way somebody does who has never been there.
 * Returns how long it took (s).
 */
function obey(trip: Trip, mps = 11, most = 200): number {
  let s = 0;
  while (gps(trip.state).to) {
    const { path, at, leftM } = gps(trip.state);
    const { x, z } = path[Math.min(path.length - 1, at + 9)] ?? trip.car;
    const to = Math.atan2(x - trip.car.x, -(z - trip.car.z));
    const turn = Math.atan2(Math.sin(to - trip.car.yaw), Math.cos(to - trip.car.yaw));
    const want = Math.min(Math.abs(turn) > 0.35 ? 5 : mps, 2 + leftM * 0.4);
    const gas = !path.length ? 0 : trip.speed > want ? -0.7 : 0.8;
    trip.go(0.05, { gas, moveX: Math.max(-1, Math.min(1, turn * 2.5)) });
    s += 0.05;
    if (s > most) throw new Error(`Never got there: ${String(trip.car.x)}, ${String(trip.car.z)}`);
  }
  return s;
}

describe('the GPS', () => {
  it('knows a way by road from home to every house, and to the store and back', () => {
    const from = stopAt(data, 'home');
    for (const to of [...houses, 'store', 'bar', 'station', 'sides', 'loop']) {
      const found = pathFor(data, from, pullUp(data, to), flat);
      expect(found, to).not.toBeNull();
      const { path = [] } = found ?? {};
      // It's one line with no gaps in it, from where they are to where they pull up.
      expect(path[0]).toEqual({ x: from.x, z: from.z });
      const end = pullUp(data, to);
      expect(Math.hypot((path.at(-1)?.x ?? 0) - end.x, (path.at(-1)?.z ?? 0) - end.z)).toBeLessThan(
        0.01,
      );
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1], path[i]] as [
          { x: number; z: number },
          { x: number; z: number },
        ];
        expect(Math.hypot(b.x - a.x, b.z - a.z), to).toBeLessThanOrEqual(data.gps.stepM + 1e-6);
      }
      // All of it's on a road, but for the driveway and wherever they pull in.
      for (const p of path.slice(30, -30))
        expect(
          data.town.streets.some((s) => {
            const [along, aside] = s.runs === 'east' ? [p.x, p.z - s.at] : [p.z, p.x - s.at];
            return along > s.from - 6 && along < s.to + 6 && Math.abs(aside) < s.halfM;
          }),
          to,
        ).toBe(true);
    }
  });

  it('keeps right, and says which way the next corner goes', () => {
    // From home it's left onto the street out front, left again onto the main street, and up that.
    const { path = [], corners = [] } =
      pathFor(data, stopAt(data, 'home'), stopAt(data, 'hall'), flat) ?? {};
    expect(corners.map((c) => c.side)).toEqual([-1, -1]);
    const up = path.filter((p) => p.z < 60 && p.z > 0);
    expect(up.length).toBeGreaterThan(40);
    for (const p of up) expect(p.x).toBeGreaterThan(1);
  });

  it('takes somebody who has never been there all the way to every house', () => {
    const took: Record<string, number> = {};
    for (const to of houses) {
      const trip = off(to);
      took[to] = Math.round(obey(trip));
      const stop = pullUp(data, to);
      expect(Math.hypot(trip.car.x - stop.x, trip.car.z - stop.z)).toBeLessThan(data.gps.thereM);
      expect(trip.state.events.filter((e) => e.type === 'arrived')).toEqual([
        { type: 'arrived', at: to },
      ]);
    }
    console.info('seconds', took);
  }, 60000);

  it('gets them to the store as well', () => {
    const trip = off('store');
    console.info('store', obey(trip, 15));
  }, 60000);

  it('finds another way when they miss a turn', () => {
    const trip = off('hall');
    trip.go(0.3, {});
    // Out of the driveway and along to the corner all right, and then straight over it.
    trip.follow(
      [
        [-40, 88],
        [60, 88],
      ],
      9,
    );
    const { path, leftM } = gps(trip.state);
    expect(leftM).toBeGreaterThan(100);
    const [first] = path;
    expect(Math.abs((first?.x ?? 0) - trip.car.x)).toBeLessThan(25);
    obey(trip);
  });

  it('never sends anybody through the drift, and does once there is a way in', () => {
    const trip = off('manor');
    expect(canDrive(trip.state, data, 'manor')).toBe(false);
    expect(canDrive(trip.state, data, 'drift')).toBe(true);
    expect(canDrive(trip.state, data, 'store')).toBe(true);
    if (trip.state.town) trip.state.town.opened = true;
    expect(canDrive(trip.state, data, 'manor')).toBe(true);
  });

  it('goes round by a plowed road sooner than along one that is not', () => {
    const [a, b] = [stopAt(data, 'drive'), { x: 126, z: 80 }];
    const via = (slow: number): number[] =>
      (wayBetween(data.town, a, b, (s) => (s.id === 'back' ? slow : 1)) ?? []).map((o) => o.at);
    expect(via(1).length).toBeGreaterThan(1);
    expect(via(40)).not.toEqual(via(1));
  });

  it('keeps the way to the job while they go by somewhere they picked, and only that one ends there', () => {
    const trip = off('hall');
    stopBy(trip.state, 'single');
    const { town } = trip.state;
    if (!town) throw new Error('No town');
    trip.go(0.3, {});
    expect(town.gps.path.length).toBeGreaterThan(10);
    expect(town.own.path.length).toBeGreaterThan(10);
    const stop = stopAt(data, 'single');
    Object.assign(trip.car, { ...stop, on: true });
    trip.go(1, {});
    expect(trip.state.events.filter((e) => e.type === 'arrived')).toEqual([
      { type: 'arrived', at: 'single' },
    ]);
    expect(town.own.to).toBeNull();
    expect(town.gps.to).toBe('hall');
    // And from there the job's is worked out again.
    expect(town.gps.leftM).toBeGreaterThan(20);
    stopBy(trip.state, 'store');
    stopBy(trip.state, null);
    expect(town.gps.to).toBe('hall');
  });

  it('puts the way back up when they drive off from a job they never finished', () => {
    const trip = off('hall');
    const at = (id: string): void => {
      Object.assign(trip.car, { ...stopAt(data, id), on: true });
      trip.go(1, {});
      stillDue(trip.state, data, 'hall');
    };
    at('hall');
    expect(gps(trip.state).to).toBeNull();
    at('home');
    expect(gps(trip.state).to).toBe('hall');
    // With no job out there's nothing to put back.
    headFor(trip.state, null);
    stillDue(trip.state, data, null);
    expect(gps(trip.state).to).toBeNull();
  });
});
