import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { type High, Ruts } from '../src/view/ruts';
import { Tracks } from '../src/view/tracks';

/** Every corner of the ruts that can be seen. */
function corners(ruts: Ruts): THREE.Vector3[] {
  const { geometry } = ruts.mesh;
  const pos = geometry.getAttribute('position');
  const look = geometry.getAttribute('aLook');
  return Array.from({ length: pos.count }, (_, k) => k)
    .filter((k) => look.getY(k) > 0)
    .map((k) => new THREE.Vector3().fromBufferAttribute(pos, k));
}

/** How far over the snow the highest of them is (m). */
const hangs = (ruts: Ruts, lies: High): number =>
  Math.max(...corners(ruts).map(({ x, y, z }) => y - lies(x, z)));

/** One wheel, up over a bank that starts at 4 m and is 1.2 m high from 6 m on. */
const bank: High = (x) => 0.1 + 1.1 * Math.min(1, Math.max(0, (x - 4) / 2));
function drive(lies: High = bank): Ruts {
  const ruts = new Ruts(new THREE.Texture());
  for (let x = 0; x < 12; x += 0.1) ruts.roll(0, x, x / 3, lies, 0.5);
  return ruts;
}
const settle = (ruts: Ruts | Tracks, lies: High): void => {
  for (let i = 0; i < 80; i++) ruts.settle(lies);
};

describe('what the wheels leave on the snow in town', () => {
  it('lies on it, on the flat and along the side of a bank', () => {
    const ruts = drive();
    expect(corners(ruts).length).toBeGreaterThan(60);
    expect(hangs(ruts, bank)).toBeLessThan(0.03);
  });

  it('is gone with the snow it was in, and stays wherever that still lies', () => {
    const ruts = drive();
    const before = corners(ruts).length;
    // A lane's been blown through the bank, from 7 m to 10 m.
    const cut: High = (x, z) => (x > 7 && x < 10 ? 0.01 : bank(x, z));
    expect(hangs(ruts, cut)).toBeGreaterThan(1);
    settle(ruts, cut);
    expect(hangs(ruts, cut)).toBeLessThan(0.03);
    const left = corners(ruts);
    expect(left.some(({ x }) => x > 7.6 && x < 9.4)).toBe(false);
    expect(left.filter(({ x }) => x < 6.4 || x > 10.6).length).toBeGreaterThan(before / 2);
  });

  it('goes down with snow that only settles, a bit at a time', () => {
    const ruts = drive();
    const before = corners(ruts).length;
    let by = 0;
    const lower: High = (x, z) => bank(x, z) - by;
    for (; by < 0.09; by += 0.02) settle(ruts, lower);
    by -= 0.02;
    expect(corners(ruts)).toHaveLength(before);
    expect(hangs(ruts, lower)).toBeLessThan(0.03);
  });

  it('is buried where more snow lands on it, and not lifted', () => {
    const ruts = drive();
    const more: High = (x, z) => bank(x, z) + 0.3;
    settle(ruts, more);
    expect(hangs(ruts, more)).toBeLessThan(0);
  });

  it('does the same for boots', () => {
    const tracks = new Tracks();
    for (let x = 0; x < 12; x++) tracks.add({ x, y: bank(x, 0), z: 0 }, 0);
    settle(tracks, bank);
    const cut: High = (x) => (x > 7 && x < 10 ? 0.01 : bank(x, 0));
    settle(tracks, cut);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 12; i++) {
      tracks.mesh.getMatrixAt(i, m);
      const { x, y } = new THREE.Vector3().setFromMatrixPosition(m);
      expect(y - cut(x, 0)).toBeLessThan(0.03);
      if (x <= 7 || x >= 10) expect(y).toBeCloseTo(bank(x, 0), 1);
    }
  });
});
