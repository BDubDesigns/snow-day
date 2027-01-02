import { describe, expect, it } from 'vitest';
import { rideOf } from '../src/core/drive';
import { BOARDS, buildingsOf, farmland, Fences, POST } from '../src/core/farms';
import { lawnsOf } from '../src/core/lawns';
import { newPlow } from '../src/core/plow';
import { letOut } from '../src/core/roam';
import { toTown, toYard } from '../src/core/town';
import { plant } from '../src/core/woods';
import type { RideId } from '../src/data';
import { must } from './play';
import { MPS, town, Trip } from './trip';

// The fields between the roads are there to drive in: a board fence gives way to anything with an engine, and to nobody on foot.

const at = new Trip(0, 0, 0).at;
const farms = must(at.town.farms);
const { panels, gates, bales } = farmland(at.town);

/** At the wheel in a field south of a fence that runs east, 15 m off it and facing it, going this fast. */
function facing(mph: number, is: RideId = 'car'): { trip: Trip; fence: number } {
  const long = must(farms.lines.find((l) => l.runs === 'east' && l.to - l.from > 100));
  // At the middle of its boards, and not at a post.
  const board = must(
    panels.find((p) => p.alongX && p.z === long.at && p.x > long.from + 30 && p.long > 0),
  );
  const [x, fence] = [board.x + board.long / 2, board.z];
  expect(bales.every((b) => Math.hypot(b.x - x, b.z - fence) > 4)).toBe(true);
  const trip = new Trip(x, fence + 15, 0, 'fresh', is);
  trip.car.vz = -mph * MPS;
  return { trip, fence };
}

const fencesOf = (trip: Trip): Fences => must(trip.state.town).fences;

describe('the fence round a field', () => {
  for (const is of ['car', 'truck'] as const)
    it(`gives way to the ${is}, and takes next to nothing off it`, () => {
      const { trip, fence } = facing(25, is);
      let [before, after] = [0, 0];
      trip.go(3, { gas: 1 }, () => {
        if (!fencesOf(trip).broke.length) before = trip.speed;
        else after ||= trip.speed;
      });
      expect(trip.car.z).toBeLessThan(fence - 8);
      expect(fencesOf(trip).broke.length).toBeGreaterThan(0);
      expect(after).toBeLessThan(before);
      expect(after).toBeGreaterThan(before * 0.8);
      expect(trip.state.events.some((e) => e.type === 'fence')).toBe(true);
    });

  it('gives way to the plow ahead of the truck that is pushing it', () => {
    const { trip, fence } = facing(12, 'truck');
    trip.state.plow = newPlow(trip.at, 'truck');
    const half = rideOf(trip.at, 'truck').goes.round;
    trip.go(4, { gas: 1 }, () => {
      const nose = trip.car.z - half.alongM - half.r;
      // It's the blade that gets there first.
      if (nose < fence) expect(fencesOf(trip).broke.length).toBeGreaterThan(0);
    });
    expect(trip.car.z).toBeLessThan(fence - 4);
  });

  it('breaks the once, and leaves the way open', () => {
    const { trip, fence } = facing(25);
    trip.go(3, { gas: 1 });
    const many = fencesOf(trip).broke.length;
    Object.assign(trip.car, { ...facing(25).trip.car, on: true });
    trip.go(3, { gas: 1 });
    expect(trip.car.z).toBeLessThan(fence - 8);
    expect(fencesOf(trip).broke).toHaveLength(many);
  });

  it('is up again the next morning', () => {
    const { trip } = facing(25);
    trip.go(3, { gas: 1 });
    letOut(trip.state, trip.at, town);
    expect(fencesOf(trip).broke).toHaveLength(0);
  });

  it('takes its boards down along with the post they were on', () => {
    const fences = new Fences(at);
    const i = panels.findIndex((p, n) => p.long > 0 && must(panels[n + 1]).long > 0);
    const on = must(panels[i + 1]);
    expect(fences.through(on, 0.3, 5, 5)).toBeGreaterThan(2);
    expect(fences.down(i) & BOARDS).toBe(BOARDS);
    expect(fences.down(i + 1)).toBe(BOARDS | POST);
  });

  it('stands up to somebody on foot, but for at a gate', () => {
    const fences = new Fences(at);
    const r = at.player.radiusM;
    for (const p of panels.filter((p) => p.long)) {
      const mid = p.alongX ? { x: p.x + p.long / 2, z: p.z } : { x: p.x, z: p.z + p.long / 2 };
      const kept = fences.keepOut({ x: mid.x + 0.02, z: mid.z + 0.02 }, r);
      expect(Math.hypot(kept.x - mid.x, kept.z - mid.z)).toBeGreaterThan(r * 0.9);
    }
    for (const g of gates) expect(fences.keepOut(g, r)).toEqual({ x: g.x, z: g.z });
  });

  it('stops somebody who walks up to it, and lets them through where it has been knocked down', () => {
    const { trip, fence } = facing(0);
    const { state } = trip;
    const place = must(state.town).place;
    const x = trip.car.x;
    state.motor = null;
    const walk = (): number => {
      Object.assign(state.player, toYard(place, { x, z: fence + 2 }), { vx: 0, vz: 0 });
      // Whichever way north is in the yard they're out from.
      const to = toYard(place, { x, z: fence - 2 });
      const [dx, dz] = [to.x - state.player.x, to.z - state.player.z];
      trip.go(5, { yaw: Math.atan2(dx, -dz), moveZ: 1 });
      return toTown(place, state.player).z;
    };
    expect(walk()).toBeGreaterThan(fence);
    must(state.town).fences.through({ x, z: fence }, 1, 0, -5);
    expect(walk()).toBeLessThan(fence - 0.5);
  });
});

describe('the land a farm has', () => {
  it('has no lawn on it, nobody to keep off one, and no trees in it', () => {
    const { lawns } = lawnsOf(at);
    const trees = plant(at.town);
    for (const f of farms.fields) {
      const over = (x0: number, x1: number, z0: number, z1: number): boolean =>
        x1 > f.x - f.w / 2 && x0 < f.x + f.w / 2 && z1 > f.z - f.d / 2 && z0 < f.z + f.d / 2;
      expect(lawns.some((l) => over(l.x0, l.x1, l.z0, l.z1))).toBe(false);
      expect(trees.some((t) => over(t.x, t.x, t.z, t.z))).toBe(false);
    }
  });

  it('has its fences, bales and barns clear of every street, and off every lawn', () => {
    const { lawns } = lawnsOf(at);
    const spots = [
      ...panels.map((p) => ({ x: p.x, z: p.z, r: 0.2 })),
      ...bales.map((b) => ({ x: b.x, z: b.z, r: 1 })),
      ...buildingsOf(at.town).map(({ place, w, d }) => ({ ...place, r: Math.max(w, d) / 2 })),
    ];
    for (const { x, z, r } of spots) {
      for (const s of at.town.streets) {
        const [along, off] = s.runs === 'east' ? [x, z - s.at] : [z, x - s.at];
        if (along > s.from - r && along < s.to + r) expect(Math.abs(off)).toBeGreaterThan(s.halfM + r); // prettier-ignore
      }
      expect(lawns.some((l) => x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1)).toBe(false);
    }
  });

  it('has a bale bring a car to a stop without hurting it', () => {
    const bale = must(
      bales.find(
        (b) => !b.y && bales.every((o) => o === b || Math.abs(o.x - b.x) > 4 || o.z < b.z || o.z > b.z + 25), // prettier-ignore
      ),
    );
    const trip = new Trip(bale.x, bale.z + 9, 0);
    trip.car.vz = -15 * MPS;
    trip.go(2, {});
    expect(trip.car.z).toBeGreaterThan(bale.z);
    expect(trip.speed).toBeLessThan(5 * MPS);
  });
});
