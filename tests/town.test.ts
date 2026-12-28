import { describe, expect, it } from 'vitest';
import { Bumps, crossroads, roadside } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import {
  lanesRound,
  lotAt,
  type Place,
  placeOf,
  sidewalksRound,
  toTown,
  toYard,
  turned,
} from '../src/core/town';
import { parseGameData, rawGameData } from '../src/data';
import { data } from './play';

const { town } = data;
const ids = town.homes.map((h) => h.house);
/** Where one house stands, seen from another's yard. */
const from = (id: string, other: string): { x: number; z: number } =>
  toYard(placeOf(data, id), placeOf(data, other));

describe('the town', () => {
  it('has the town hall and the brick porch across the street from each other, both ways', () => {
    for (const [a, b] of [
      ['brick', 'hall'],
      ['hall', 'brick'],
    ] as const) {
      const { x, z } = from(a, b);
      // Straight over the road, and a few steps to the right as they look out at it.
      expect(z).toBeCloseTo(29, 5);
      expect(x).toBeCloseTo(-6, 5);
      const { faces } = placeOf(data, b);
      expect(turned(placeOf(data, a), faces).z).toBeCloseTo(-1, 5);
    }
  });

  it('is the same town from every yard', () => {
    for (const a of ids)
      for (const b of ids) {
        const [there, back] = [from(a, b), from(b, a)];
        expect(Math.hypot(there.x, there.z)).toBeCloseTo(Math.hypot(back.x, back.z), 5);
        const spot = { x: 3, z: -7 };
        const { x, z } = toYard(placeOf(data, a), toTown(placeOf(data, a), spot));
        expect(x).toBeCloseTo(spot.x, 9);
        expect(z).toBeCloseTo(spot.z, 9);
      }
  });

  it.each(ids)('%s has its street right where its yard says it is', (id) => {
    const here = atHouse(data, id);
    const lanes = lanesRound(town, placeOf(data, id));
    const own = lanes.filter((l) => l.alongX && Math.abs(l.at - here.street.z) < 1e-6);
    expect(own).toHaveLength(1);
    // It goes past the whole yard, and the snow out of the yard carries straight on from what's in it.
    const bumps = new Bumps(here.yard.seed);
    const halfX = ((data.snow.cols - 1) * data.snow.cellM) / 2;
    for (const x of [-halfX, halfX])
      for (let z = 0; z < 12; z += 0.1) {
        const [inside, outside] = [
          roadside(here, bumps, x, z),
          crossroads(here.street, lanes, bumps, x, z),
        ];
        expect(outside.bank).toBeCloseTo(inside.bank, 5);
        expect(outside.road).toBeCloseTo(inside.road, 5);
      }
    const { sidewalk } = here.yard;
    const walks = sidewalksRound(data, placeOf(data, id));
    expect(
      walks.some(
        (w) =>
          Math.abs(w.x) < w.w / 2 &&
          Math.abs(w.z - (sidewalk?.z ?? 0)) < 1e-6 &&
          w.d === sidewalk?.d,
      ),
    ).toBe(true);
  });

  it('has no snowbank across a corner, and none of the sidewalks go over a road', () => {
    const middle: Place = { x: 0, z: 0, faces: { x: 0, z: 1 } };
    const lanes = lanesRound(town, middle);
    const bumps = new Bumps('test');
    for (let x = -2.5; x <= 2.5; x += 0.5)
      for (let z = -5; z <= 5; z += 0.25)
        expect(crossroads(data.street, lanes, bumps, x, z).bank).toBeLessThan(0.01);
    expect(crossroads(data.street, lanes, bumps, 3.7, 20).bank).toBeGreaterThan(0.2);
    for (const w of sidewalksRound(data, middle))
      for (const l of lanes) {
        const [off, half, along] = l.alongX ? [w.z - l.at, w.d, w.x] : [w.x - l.at, w.w, w.z];
        if (along < l.from || along > l.to) continue;
        expect(Math.abs(off) - half / 2).toBeGreaterThan(data.street.halfM);
      }
  });

  it('says so when something is put in the wrong place', () => {
    const at = (house: string, change: object): (() => unknown) => {
      const homes = rawGameData.town.homes.map((h) =>
        h.house === house ? { ...h, ...change } : h,
      );
      return () => parseGameData({ ...rawGameData, town: { ...rawGameData.town, homes } });
    };
    expect(at('hall', {})).not.toThrow();
    expect(at('short', { at: -40 })).toThrow('already stands there');
    expect(at('steps', { at: 10 })).toThrow('stands in the road');
    expect(at('hall', { side: 'north' })).toThrow('no such side');
    expect(at('hall', { house: 'brick' })).toThrow('one place');
    expect(at('hall', { frontM: 16 })).toThrow('out of line');
  });

  it('has room between everything', () => {
    for (const o of town.others)
      for (const id of ids) {
        const { x, z } = toYard(placeOf(data, id), lotAt(town, o));
        expect(Math.hypot(x, z)).toBeGreaterThan(18);
      }
  });
});
