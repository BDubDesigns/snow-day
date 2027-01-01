import * as THREE from 'three';
import type { Tempo } from './tempo';

/** This much goes to the graphics chip in a quick frame (bytes), or one piece of it if that's more. */
const ROOM = 400_000;

/**
 * Sends the shapes of things to the graphics chip before they're seen, a little every frame. three.js sends each the
 * first time it's drawn, and a whole house with its yard is several megabytes: that's a stop, right as they drive up.
 */
export class Sender {
  readonly #renderer: THREE.WebGLRenderer;
  readonly #tempo: Tempo;
  /** One dot to draw on, and something to draw there that has each list in turn for its corners. */
  readonly #dot = new THREE.WebGLRenderTarget(1, 1);
  readonly #scene = new THREE.Scene();
  readonly #camera = new THREE.Camera();
  readonly #shape = new THREE.BufferGeometry();
  readonly #none = new THREE.BufferAttribute(new Float32Array(9), 3);
  readonly #sent = new WeakSet();

  constructor(renderer: THREE.WebGLRenderer, tempo: Tempo) {
    this.#renderer = renderer;
    this.#tempo = tempo;
    const mesh = new THREE.Mesh(this.#shape, new THREE.MeshBasicMaterial());
    mesh.frustumCulled = false;
    this.#shape.setDrawRange(0, 3);
    this.#scene.add(mesh);
  }

  /** Everything in this, seen or not. Waits for the next frame whenever it's sent enough. */
  *send(group: THREE.Object3D): Generator<'wait' | undefined> {
    const shapes = new Set<THREE.BufferGeometry>();
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      const shape = o.geometry as THREE.BufferGeometry;
      shapes.add(shape);
    });
    let sent = 0;
    for (const shape of shapes) {
      const corners = shape.getAttribute('position');
      if (!(corners instanceof THREE.BufferAttribute) || corners.count < 3) continue;
      // three.js would measure it the first time it might be in view.
      if (!shape.boundingSphere) {
        shape.computeBoundingSphere();
        yield;
      }
      for (const list of [...Object.values(shape.attributes), shape.index]) {
        if (!(list instanceof THREE.BufferAttribute) || this.#sent.has(list)) continue;
        if (list.gpuType === THREE.IntType || list.count < 3) continue;
        if (sent > 0 && sent + list.array.byteLength > ROOM * this.#tempo.shares) {
          sent = 0;
          yield 'wait';
        }
        sent += list.array.byteLength;
        this.#one(list === shape.index ? corners : list, list === shape.index ? list : null);
        this.#sent.add(list);
      }
    }
    this.#shape.setIndex(null);
    this.#shape.setAttribute('position', this.#none);
    if (sent > 0) yield 'wait';
  }

  #one(corners: THREE.BufferAttribute, index: THREE.BufferAttribute | null): void {
    const r = this.#renderer;
    this.#shape.setAttribute('position', corners);
    this.#shape.setIndex(index);
    const was = r.getRenderTarget();
    r.setRenderTarget(this.#dot);
    r.render(this.#scene, this.#camera);
    r.setRenderTarget(was);
  }
}
