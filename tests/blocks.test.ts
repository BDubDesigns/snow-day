import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { atOnce } from '../src/core/atOnce';
import { inBlocks, Pieces } from '../src/view/propKit';

describe('cutting what stands in a yard into blocks', () => {
  const p = new Pieces();
  for (let i = 0; i < 20; i++) p.box(1, 2, 1, { colour: 0xffffff, at: [i * 1.7 - 15, 1, i % 7] });
  const whole = p.geometry();
  const blocks = atOnce(inBlocks(whole, 6));
  const triangles = (geo: THREE.BufferGeometry): string[] => {
    const all = [...(geo.index?.array ?? [])];
    return Array.from({ length: all.length / 3 }, (_, t) => all.slice(t * 3, t * 3 + 3).join());
  };

  it('keeps every triangle, once, on the same corners', () => {
    expect(blocks.length).toBeGreaterThan(3);
    expect(blocks.flatMap(triangles).sort()).toEqual(triangles(whole).sort());
    for (const b of blocks) expect(b.attributes['position']).toBe(whole.attributes['position']);
  });

  it('knows where each of them is', () => {
    const v = new THREE.Vector3();
    for (const b of blocks)
      for (const k of b.index?.array ?? []) {
        v.fromBufferAttribute(b.getAttribute('position'), k);
        expect(b.boundingBox?.distanceToPoint(v)).toBeLessThan(1e-6);
        expect(b.boundingSphere?.distanceToPoint(v)).toBeLessThan(1e-5);
      }
  });
});
