import * as THREE from 'three';
import { expect, test } from 'vitest';
import { Taker } from '../src/quality/taker';

/** A renderer that only writes down what it's asked to draw: which side of which layer, and with what. */
function notes(): { renderer: THREE.WebGLRenderer; drawn: string[] } {
  const drawn: string[] = [];
  let at: [THREE.WebGLCubeRenderTarget | null, number, number] = [null, 0, 0];
  const ids = new Map<unknown, number>();
  const id = (o: unknown): number => {
    const n = ids.get(o) ?? ids.size;
    ids.set(o, n);
    return n;
  };
  const renderer = {
    coordinateSystem: THREE.WebGLCoordinateSystem,
    xr: { enabled: false },
    state: { buffers: { depth: { getReversed: () => false } } },
    isWebGLRenderer: true,
    getClearColor: (c: THREE.Color) => c,
    getRenderTarget: () => at[0],
    getActiveCubeFace: () => at[1],
    getActiveMipmapLevel: () => at[2],
    setRenderTarget: (target: THREE.WebGLCubeRenderTarget | null, side = 0, lod = 0) => {
      at = [target, side, lod];
    },
    render: (what: THREE.Object3D, from: THREE.Camera) => {
      const [target, side, lod] = at;
      if (!target) throw new Error('That was drawn on the screen');
      const mat = Reflect.get(what, 'material') as THREE.ShaderMaterial | undefined;
      const values = Object.entries(mat?.uniforms ?? {}).map(
        ([name, { value }]) => `${name}=${typeof value === 'number' ? value : id(value)}`,
      );
      const way = from.getWorldDirection(new THREE.Vector3()).toArray().map(Math.round).join();
      const { x, z } = target.viewport;
      const small = target.texture.mipmapsAutoUpdate;
      drawn.push([id(target), side, lod, mat?.name ?? '', ...values, way, x, z, small].join(' '));
    },
  };
  return { renderer: renderer as unknown as THREE.WebGLRenderer, drawn };
}

const scene = (): THREE.Scene => new THREE.Scene();

test('a picture taken a little at a time is drawn exactly as three.js would draw it all at once', () => {
  for (const sigma of [0, 0.004]) {
    const [once, slowly] = [notes(), notes()];
    new Taker(once.renderer).now((own) => own.fromScene(scene(), sigma, 0.1, 500));
    const taker = new Taker(slowly.renderer);
    taker.begin((own) => own.fromScene(scene(), sigma, 0.1, 500));
    let frames = 0;
    while (taker.busy) {
      const before = slowly.drawn.length;
      taker.work();
      expect(slowly.drawn.length).toBeGreaterThan(before);
      frames++;
    }
    expect(slowly.drawn).toEqual(once.drawn);
    // Spread over a good few frames, and still done in well under half a second.
    expect(frames).toBeGreaterThan(8);
    expect(frames).toBeLessThan(25);
    expect(slowly.renderer.getRenderTarget()).toBeNull();
  }
});

test("another one can't start in the middle of it", () => {
  const { renderer, drawn } = notes();
  const taker = new Taker(renderer);
  taker.begin((own) => own.fromScene(scene(), 0.004));
  taker.work();
  const all = notes();
  new Taker(all.renderer).now((own) => own.fromScene(scene(), 0.004));
  const first = all.drawn.length;
  taker.now((own) => own.fromScene(scene()));
  expect(taker.busy).toBe(false);
  expect(drawn.slice(0, first)).toEqual(all.drawn);
});
