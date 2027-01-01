import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PatchShade } from '../src/quality/patchShade';

const PX = 1000;

/** A sun straight overhead that sees 20 m each way, whose map has been drawn once. */
function sunny(): { sun: THREE.DirectionalLight; patches: PatchShade; map: THREE.RenderTarget } {
  const sun = new THREE.DirectionalLight();
  sun.position.set(0, 50, 0.001);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, far: 100 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.updateMatrixWorld();
  const patches = new PatchShade(sun);
  const map = new THREE.RenderTarget(PX, PX);
  patches.ready(true);
  sun.shadow.map = map;
  sun.shadow.updateMatrices(sun);
  return { sun, patches, map };
}

const box = (x: number, z: number, r: number): THREE.Box3 =>
  new THREE.Box3(new THREE.Vector3(x - r, 0, z - r), new THREE.Vector3(x + r, 0.5, z + r));
const sees = (sun: THREE.DirectionalLight, x: number, z: number): boolean =>
  (sun.shadow as unknown as { getFrustum: () => THREE.Frustum })
    .getFrustum()
    .intersectsSphere(new THREE.Sphere(new THREE.Vector3(x, 0.2, z), 0.3));

describe('drawing only the shadows that have changed', () => {
  it('draws a patch round what has, and only what stands in its light', () => {
    const { sun, patches, map } = sunny();
    expect(patches.due).toBe(false);
    patches.part(box(4, 2, 1));
    expect(patches.due).toBe(true);
    patches.ready(false);
    sun.shadow.updateMatrices(sun);
    expect(patches.due).toBe(false);
    expect(map.scissorTest).toBe(true);
    // 2 m of 20, with a little to spare.
    expect(map.scissor.z).toBeGreaterThanOrEqual(PX / 10);
    expect(map.scissor.z).toBeLessThan(PX / 10 + 10);
    expect(map.scissor.x + map.scissor.z / 2).toBeCloseTo(PX * 0.7, -1);
    expect(sees(sun, 4, 2)).toBe(true);
    expect(sees(sun, -4, 2)).toBe(false);
    expect(sees(sun, 4, -4)).toBe(false);
  });

  it('draws all of it when anything else has changed, or there is no map yet', () => {
    const { sun, patches, map } = sunny();
    patches.part(box(4, 2, 1));
    patches.ready(true);
    sun.shadow.updateMatrices(sun);
    expect(map.scissorTest).toBe(false);
    expect(sees(sun, -4, 2)).toBe(true);
    // And so that patch has been seen to.
    expect(patches.due).toBe(false);
  });

  it('draws all of it when the patches are spread over most of it', () => {
    const { patches, map } = sunny();
    patches.part(box(-8, -8, 1));
    patches.part(box(8, 8, 1));
    patches.ready(false);
    expect(map.scissorTest).toBe(false);
  });

  it('draws next to nothing for a patch the map does not reach', () => {
    const { patches, map } = sunny();
    patches.part(box(40, 2, 1));
    patches.ready(false);
    expect(map.scissorTest).toBe(true);
    expect(map.scissor.z * map.scissor.w).toBeLessThanOrEqual(4);
  });
});
