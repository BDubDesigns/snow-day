import { describe, expect, it } from 'vitest';
import { type Patch, SnowField } from '../src/core/snowField';
import { data } from './play';

const blade = { x: 0, z: 2.5, yaw: 0.4, w: 0.3, l: 0.3 };

function settle(snow: SnowField, ticks = 400): void {
  for (let i = 0; i < ticks; i++) snow.settle();
}

/** How much ground some patches cover (m²). */
const m2Of = ({ cell }: SnowField, patches: readonly Patch[]): number =>
  patches.reduce((sum, p) => sum + (p.i1 - p.i0 + 1) * (p.j1 - p.j0 + 1), 0) * cell * cell;

describe('the snow', () => {
  it('digging takes exactly what it says it took', () => {
    const snow = new SnowField(data);
    const before = snow.total();
    const took = snow.cut(blade, 0.1, 1);
    expect(took).toBeGreaterThan(0.004);
    expect(before - snow.total()).toBeCloseTo(took, 3);
  });

  it('never lifts more than the tool holds', () => {
    const snow = new SnowField(data);
    expect(snow.cut(blade, 0.3, 0.005)).toBeCloseTo(0.005, 6);
  });

  it('a blade takes what is above its floor, once', () => {
    const snow = new SnowField(data);
    const before = snow.total();
    const a = { x: 0, z: 3 };
    const b = { x: 0, z: 2.6 };
    const took = snow.shave(a, b, 0, 0.4, 0.08, 1);
    expect(before - snow.total()).toBeCloseTo(took, 3);
    expect(snow.heightAt(0, 2.8)).toBeCloseTo(0.08, 3);
    expect(snow.shave(a, b, 0, 0.4, 0.08, 1)).toBeLessThan(took * 0.01);
    expect(snow.heightAt(0.5, 2.8)).toBeGreaterThan(0.11);
    expect(snow.shave(a, b, 0, 0.4, 0, 0.004)).toBeCloseTo(0.004, 6);
  });

  it('stops at the ground', () => {
    const snow = new SnowField(data);
    for (let i = 0; i < 20; i++) snow.cut(blade, 0.2, 1);
    expect(snow.heightAt(0, 2.5)).toBe(0);
    expect(snow.cut({ ...blade, w: 0.1, l: 0.1 }, 0.2, 1)).toBeLessThan(0.001);
    expect(snow.amount.reduce((a, b) => Math.min(a, b))).toBeGreaterThanOrEqual(0);
  });

  it('dumping puts it all back somewhere', () => {
    const snow = new SnowField(data);
    const before = snow.total();
    snow.add(1, 2, 0.17, 0.04);
    settle(snow);
    expect(snow.total() - before).toBeCloseTo(0.04, 3);
  });

  it('snow moving in two far places never makes work of the ground between them', () => {
    const snow = new SnowField(data);
    snow.takeChanged();
    const [here, there] = [
      { x: -8, z: -6 },
      { x: 8, z: 6 },
    ];
    for (let i = 0; i < 90; i++) {
      snow.add(here.x, here.z, 0.1, 0.004);
      snow.add(there.x, there.z, 0.1, 0.004);
      snow.settle();
      const changed = snow.takeChanged();
      expect(m2Of(snow, changed)).toBeLessThan(8);
    }
  });

  it("a long bank that slides at both ends isn't gone over from end to end", () => {
    const snow = new SnowField(data);
    for (let z = -5; z <= 7; z += 0.1) snow.add(8, z, 0.3, 0.02, 0, 0.8);
    settle(snow);
    snow.takeChanged();
    let most = 0;
    for (let i = 0; i < 40; i++) {
      snow.add(8, -4.5, 0.2, 0.004);
      snow.add(8, 6.5, 0.2, 0.004);
      snow.settle();
      most = Math.max(most, m2Of(snow, snow.takeChanged()));
    }
    // A patch round both ends would be more than 15 m².
    expect(most).toBeLessThan(8);
  });

  it('says everywhere it has slid by the time it stops', () => {
    const snow = new SnowField(data);
    const seen = Float32Array.from(snow.amount);
    snow.add(1, 2, 0.15, 0.12);
    for (let i = 0; i < 600; i++) {
      snow.settle();
      for (const { i0, i1, j0, j1 } of snow.takeChanged())
        for (let j = j0; j <= j1; j++)
          for (let k = j * snow.cols + i0; k <= j * snow.cols + i1; k++)
            seen[k] = snow.amount[k] as number;
    }
    expect(seen).toEqual(snow.amount);
  });

  it('a tall pile slumps until it holds, then stops', () => {
    const snow = new SnowField(data);
    snow.add(1, 2, 0.1, 0.1);
    const peak = snow.heightAt(1, 2);
    settle(snow);
    const settled = snow.heightAt(1, 2);
    expect(settled).toBeLessThan(peak);
    snow.takeChanged();
    snow.settle();
    expect(snow.takeChanged()).toEqual([]);
    let steepest = 0;
    for (let i = 0; i < 20; i++) {
      const x = 1 + i * snow.cell;
      steepest = Math.max(
        steepest,
        Math.abs(snow.heightAt(x, 2) - snow.heightAt(x + snow.cell, 2)) / snow.cell,
      );
    }
    expect(steepest).toBeLessThan(data.snow.slopeFresh);
  });

  it('untouched snow stays put', () => {
    const snow = new SnowField(data);
    const before = Float32Array.from(snow.amount);
    snow.press(0, 0, 0.15, 0.8);
    settle(snow, 50);
    expect(snow.amount).toEqual(before);
  });

  it('falls fresh again on a restart', () => {
    const snow = new SnowField(data);
    const before = Float32Array.from(snow.amount);
    snow.cut(blade, 0.3, 1);
    snow.press(0, 0, 0.2, 1);
    snow.fall();
    expect(snow.amount).toEqual(before);
    expect(snow.heightAt(0, 0)).toBeGreaterThan(data.snow.depthM * 0.7);
  });

  it('a boot packs snow down without removing any', () => {
    const snow = new SnowField(data);
    const total = snow.total();
    const high = snow.heightAt(0, 2);
    snow.press(0, 2, 0.15, 1);
    expect(snow.heightAt(0, 2)).toBeLessThan(high * 0.7);
    expect(snow.total()).toBe(total);
  });
});
