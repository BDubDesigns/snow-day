import { describe, expect, it } from 'vitest';
import { leaversOn } from '../src/core/leaving';
import { Solids } from '../src/core/solids';
import { parkedIn, rowOf } from '../src/core/town';
import { TownSnow } from '../src/core/townSnow';
import { data } from './play';

describe('the cars left out front of the bar', () => {
  const { town } = data;
  const solids = new Solids(data);
  const cars = parkedIn(town);
  const main = town.streets.find((s) => s.id === 'main');
  const bar = town.landmarks.find((l) => l.id === 'bar');
  if (!main || !bar) throw new Error('no bar');
  const free = (x: number, z: number, r: number): boolean => {
    const kept = solids.keepOut(x, z, r);
    return Math.hypot(kept.x - x, kept.z - z) < 1e-6;
  };
  const [from, to] = [Math.min(...cars.map((c) => c.z)) - 3, Math.max(...cars.map((c) => c.z)) + 3];

  it('are on the street, along the front of it, with somebody waiting on each of them', () => {
    expect(cars).toHaveLength(3);
    for (const { x, z } of cars) {
      expect(x).toBeGreaterThan(-main.halfM);
      expect(Math.abs(z - bar.at)).toBeLessThan(bar.w / 2 + 1);
      const stuck = leaversOn(data).find(({ m }) => Math.hypot(m.x - x, m.z - z) < 0.3);
      expect(stuck?.is).toBe('stuck');
      expect(stuck?.who.house).toBe('bar');
    }
  });

  it('leave the road open past them both ways, and the sidewalk clear to the door', () => {
    for (let z = from - 10; z < to + 10; z += 0.5) {
      for (const x of [-2.1, 2.1]) expect(free(x, z, 0.9), `${x}, ${z}`).toBe(true);
      expect(free(-main.halfM - town.sidewalk.offM, z, 0.3), `${z}`).toBe(true);
    }
    for (const row of [town.poles, town.lamps])
      for (const p of rowOf(town, row))
        for (const c of cars)
          expect(Math.abs(p.x - c.x) > 1.6 || Math.abs(p.z - c.z) > 3).toBe(true);
  });

  it("have the plough's bank up against them, and none left between them and the door", () => {
    const snow = new TownSnow(data);
    const deep = (x: number, z: number): number => snow.at(data.snow, x, z).deep;
    for (const { x, z } of cars) {
      expect(deep(x + 0.3, z)).toBeGreaterThan(deep(-main.halfM - 1.1, z - 40) + 0.1);
      expect(deep(-main.halfM - 1.1, z)).toBeLessThan(deep(-main.halfM - 1.1, z - 40) - 0.1);
      expect(snow.at(data.snow, -2.1, z).road).toBeGreaterThan(0.95);
    }
  });

  it('have an empty lot beside them, cleared to its edges and open to the road', () => {
    const snow = new TownSnow(data);
    // Home's driveway has its snow heaped the same way.
    const lot = town.pads.find((p) => p.heapM > 0 && Math.abs(p.z - bar.at) < 30);
    if (!lot) throw new Error('no lot');
    for (let x = lot.x - lot.w / 2 + 0.5; x < 0; x += 0.5)
      for (let z = lot.z - lot.d / 2 + 0.5; z < lot.z + lot.d / 2; z += 0.5)
        expect(free(x, z, 0.3), `${x}, ${z}`).toBe(true);
    for (let x = lot.x - lot.w / 2 + 0.5; x < 0; x += 0.5)
      expect(snow.at(data.snow, x, lot.z).deep).toBeLessThan(0.05);
    expect(snow.at(data.snow, lot.x - lot.w / 2 - 1, lot.z).deep).toBeGreaterThan(0.45);
  });
});
