import { describe, expect, it } from 'vitest';
import { Bumps, crossroads, roadside } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import {
  lanesRound,
  lotAt,
  type Place,
  placeOf,
  powerLines,
  sidewalksRound,
  toTown,
  toYard,
  turned,
} from '../src/core/town';
import { parseGameData, rawGameData } from '../src/data';
import { game as data } from './play';

const { town } = data;
const ids = town.homes.map((h) => h.house);
const landmark = (id: string): (typeof town.landmarks)[number] => {
  const found = town.landmarks.find((l) => l.id === id);
  if (!found) throw new Error(id);
  return found;
};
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
      expect(z).toBeCloseTo(33.8, 5);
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
    // Nobody has plowed past the big house on Rosewater Ln, till that's a job.
    const lanes = lanesRound(town, placeOf(data, id), false, () => false);
    const own = lanes.filter((l) => l.alongX && Math.abs(l.at - here.street.z) < 1e-6);
    expect(own).toHaveLength(1);
    // It goes past the whole yard, and the snow out of the yard carries straight on from what's in it.
    const bumps = new Bumps(here.yard.seed);
    const halfX = ((data.snow.cols - 1) * data.snow.cellM) / 2;
    for (const x of [-halfX, halfX])
      for (let z = 0; z < 19; z += 0.1) {
        const [inside, outside] = [
          roadside(here, bumps, x, z),
          crossroads(here.street, lanes, bumps, x, z),
        ];
        expect(outside.bank).toBeCloseTo(inside.bank, 5);
        expect(outside.road).toBeCloseTo(inside.road, 5);
      }
    const { sidewalk } = here.yard;
    if (!sidewalk) return;
    const walks = sidewalksRound(town, placeOf(data, id));
    expect(
      walks.some(
        (w) => Math.abs(w.x) < w.w / 2 && Math.abs(w.z - sidewalk.z) < 1e-6 && w.d === sidewalk.d,
      ),
    ).toBe(true);
  });

  it('has no snowbank across a corner, and none of the sidewalks go over a road', () => {
    const middle: Place = { x: 0, z: 0, faces: { x: 0, z: 1 } };
    const lanes = lanesRound(town, middle);
    const bumps = new Bumps('test');
    for (let x = -5; x <= 5; x += 0.5)
      for (let z = -5; z <= 5; z += 0.25)
        expect(crossroads(data.street, lanes, bumps, x, z).bank).toBeLessThan(0.01);
    expect(crossroads(data.street, lanes, bumps, 6.1, 20).bank).toBeGreaterThan(0.2);
    for (const w of sidewalksRound(town, middle))
      for (const l of lanes) {
        const [off, half, along] = l.alongX ? [w.z - l.at, w.d, w.x] : [w.x - l.at, w.w, w.z];
        if (along < l.from || along > l.to) continue;
        expect(Math.abs(off) - half / 2).toBeGreaterThan(l.halfM);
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

  it('has the bar and the fire station up the street, and nothing in the way of a road or a yard', () => {
    const { x, z } = toYard(placeOf(data, 'hall'), lotAt(town, landmark('bar')));
    // Across the road and a block up, to the right on the way out of the town hall.
    expect(x).toBeLessThan(-100);
    expect(z).toBeGreaterThan(20);
    expect(Math.abs(landmark('bar').at - landmark('station').at)).toBeLessThan(15);
    const moved = (row: 'poles' | 'lamps', at: number) => (): unknown =>
      parseGameData({
        ...rawGameData,
        town: { ...rawGameData.town, [row]: { ...rawGameData.town[row], at: [at] } },
      });
    expect(moved('lamps', -36)).not.toThrow();
    expect(moved('lamps', -20)).toThrow("somebody's yard");
    expect(moved('lamps', 1)).toThrow('in the way');
    expect(moved('poles', -141)).toThrow('in the way');
  });

  it('has every power pole wired back to the one line that comes in from out of town', () => {
    const { rows, spans } = powerLines(town);
    const live = new Set([rows[1]?.[0]]);
    // Out from there a span at a time, till there's nothing more to reach.
    for (let was = 0; was < live.size;) {
      was = live.size;
      for (const pair of spans)
        if (pair.some((p) => live.has(p))) for (const p of pair) live.add(p);
    }
    expect(rows.flat().filter((p) => !live.has(p))).toEqual([]);
    for (const [a, b] of spans) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(55);
  });

  it('goes left, right and left from the brick porch, and the store is there on the right', () => {
    const street = (id: string): (typeof town.streets)[number] => {
      const found = town.streets.find((s) => s.id === id);
      if (!found) throw new Error(id);
      return found;
    };
    const route = ['main', 'top', 'link', 'highway'].map(street);
    expect(route.every((s) => !s.snowed)).toBe(true);
    const store = lotAt(town, landmark('store'));
    // Out of the gate and north, then along each road as far as the next one, and on to the store.
    const corners = [
      { x: route[0]?.at ?? 0, z: placeOf(data, 'brick').z },
      ...route.slice(1).map((next, i) => {
        const [a, b] = [route[i], next] as [typeof next, typeof next];
        for (const [on, off] of [
          [a, b],
          [b, a],
        ] as const)
          expect(on.at >= off.from && on.at <= off.to, `${a.id} and ${b.id} meet`).toBe(true);
        return a.runs === 'east' ? { x: b.at, z: a.at } : { x: a.at, z: b.at };
      }),
      { x: store.x, z: route[3]?.at ?? 0 },
      store,
    ];
    const turns = corners.slice(2).map((c, i) => {
      const [a, b] = [corners[i], corners[i + 1]] as [typeof c, typeof c];
      const side = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
      return side > 0 ? 'right' : 'left';
    });
    expect((corners[1]?.z ?? 0) < (corners[0]?.z ?? 0)).toBe(true);
    expect(turns).toEqual(['left', 'right', 'left', 'right']);
    // The other road out is on the other side of town, and so is the loop that's snowed in.
    expect(street('farLink').at).toBeGreaterThan(street('back').at);
    expect(street('spur').at).toBeGreaterThan(street('farLink').at);
  });

  it('has a main street wide enough to turn round in, and the same yards beside it', () => {
    for (const id of ['hall', 'brick', 'short', 'steps']) {
      const { street, yard } = atHouse(data, id);
      expect(street.halfM * 2).toBe(10);
      expect(street.z - street.halfM - (yard.sidewalk?.z ?? 0)).toBeCloseTo(3.3, 6);
    }
    expect(atHouse(data, 'drive').street.halfM).toBe(3.4);
  });

  it('has room between everything', () => {
    for (const o of town.others)
      for (const id of ids) {
        const { x, z } = toYard(placeOf(data, id), lotAt(town, o));
        expect(Math.hypot(x, z)).toBeGreaterThan(18);
      }
  });
});
