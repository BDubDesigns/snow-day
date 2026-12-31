import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { RoadSnow } from '../src/core/roadSnow';
import { RoadView } from '../src/view/roadView';
import { data } from './play';

describe('the snow on the roads, as it is drawn', () => {
  it('sends all of a square that changed out of sight, however little changed last', () => {
    const snow = new RoadSnow(data.plow, () => 0.3);
    const mat = new THREE.MeshBasicMaterial();
    const view = new RoadView(mat, mat, new THREE.Vector4(), [], () => undefined);
    const show = (): void => {
      view.update(snow, () => null, { x: 8, z: 8 }, 200);
    };
    const small = (x: number): void => void snow.drop(x, 8, 0.3, 0.1, () => 'road');
    small(8);
    show();
    const [mesh] = view.group.children;
    if (!(mesh instanceof THREE.Mesh)) throw new Error('Nothing is drawn');
    const { geometry } = mesh as THREE.Mesh;
    const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
    const lies = geometry.getAttribute('aSnow') as THREE.BufferAttribute;
    /** What three.js does with them once it's in sight. */
    const seen = (): void => {
      pos.clearUpdateRanges();
      lies.clearUpdateRanges();
      lies.onUploadCallback();
    };
    seen();
    // A little at a time only sends that much of it.
    small(5);
    show();
    expect(pos.updateRanges.length).toBeGreaterThan(0);
    // Nearly all of it at once, and then a bit more before anybody has looked: that's all of it.
    snow.wipe({ x: 8, z: 8, w: 15, d: 15 }, 0.01, 2, () => 'road');
    show();
    small(10);
    show();
    expect(pos.updateRanges).toHaveLength(0);
    seen();
    small(6);
    show();
    expect(pos.updateRanges.length).toBeGreaterThan(0);
  });
});
