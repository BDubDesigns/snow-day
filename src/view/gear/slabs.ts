import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { PLASTIC } from './material';
import { clamp01, smooth } from './pose';

const MOST = 9;
const CORNERS = 6;
const THICK_M = 0.024;
/** Top and bottom, and a wall for every side. */
const VERTS = CORNERS * 2 + CORNERS * 4;

interface Slab {
  /** Its corners round its middle, as shares of a blade's width. */
  corners: { x: number; z: number }[];
  /** Where it comes to rest: across (-1 to 1), back from the front edge (0 to 1), and how it's turned. */
  u: number;
  v: number;
  turn: THREE.Euler;
}

/** Broken plates of ice lying on a shovel, one on top of another. Each slides on over the front edge. */
export class Slabs {
  readonly mesh: THREE.Mesh;
  readonly #geo = new THREE.BufferGeometry();
  readonly #slabs: Slab[];
  /** How many are on there, and how long ago each came (s). */
  #ages: number[] = [];

  constructor(material: THREE.Material) {
    const rng = new Rng('slabs');
    this.#slabs = Array.from({ length: MOST }, (_, n) => ({
      corners: Array.from({ length: CORNERS }, (_, i) => {
        const a = ((i + rng.range(-0.28, 0.28)) / CORNERS) * Math.PI * 2;
        const r = rng.range(0.19, 0.27);
        return { x: Math.cos(a) * r, z: Math.sin(a) * r * 0.9 };
      }),
      u: [-0.36, 0.38, 0.02, 0.42, -0.42, 0.1, -0.25, 0.28, 0][n % 9] as number,
      v: [0.56, 0.5, 0.44, 0.58, 0.6, 0.54, 0.48, 0.5, 0.55][n % 9] as number,
      turn: new THREE.Euler(rng.range(-0.09, 0.09), rng.range(-1, 1), rng.range(-0.1, 0.1)),
    }));
    const all = VERTS * MOST;
    const colour = new Float32Array(all * 3);
    const gear = new Float32Array(all * 3);
    const index: number[] = [];
    this.#slabs.forEach((_, n) => {
      const base = n * VERTS;
      const pale = rng.range(0, 1);
      for (let i = 0; i < VERTS; i++) {
        // Milky on its faces, and blue-green where you look into a broken side.
        const face = i < CORNERS * 2;
        const c = face
          ? [0.62 + 0.16 * pale, 0.73 + 0.12 * pale, 0.8 + 0.1 * pale]
          : [0.32, 0.52, 0.6];
        colour.set(c, (base + i) * 3);
        gear.set([PLASTIC, face ? 0.25 : 0, 0], (base + i) * 3);
      }
      for (let i = 1; i < CORNERS - 1; i++) {
        index.push(base, base + i + 1, base + i);
        index.push(base + CORNERS, base + CORNERS + i, base + CORNERS + i + 1);
      }
      for (let i = 0; i < CORNERS; i++) {
        const k = base + CORNERS * 2 + i * 4;
        index.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
    });
    const g = this.#geo;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(all * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(all * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    g.setAttribute('aGear', new THREE.BufferAttribute(gear, 3));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = 'slabs';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /**
   * Shows as many as fit the load. `share` is how much of a full blade is ice (0 to 1), and `w`, `l` and
   * `floor` the blade they lie on.
   */
  show(
    share: number,
    w: number,
    l: number,
    floor: (u: number, v: number) => number,
    dt: number,
  ): void {
    const n = share < 0.03 ? 0 : Math.min(MOST, Math.max(1, Math.round(share * MOST)));
    const was = this.#ages.length;
    const settled = was === n && this.#ages.every((s) => s > 0.4);
    if (n < was) this.#ages.length = n;
    while (this.#ages.length < n) this.#ages.push(0);
    this.mesh.visible = n > 0;
    if (settled || !n) return;
    const pos = this.#geo.getAttribute('position') as THREE.BufferAttribute;
    const e = new THREE.Matrix4();
    const p = new THREE.Vector3();
    this.#ages.forEach((age, i) => {
      this.#ages[i] = age + dt;
      const { corners, u, v, turn } = this.#slabs[i] as Slab;
      // It hops up over the front edge and slides back to where it lies.
      const t = smooth(age / 0.22);
      const back = -0.12 + (v + 0.12) * t;
      e.makeRotationFromEuler(
        new THREE.Euler(turn.x - 0.5 * (1 - t), turn.y, turn.z * (0.4 + 0.6 * t)),
      );
      const x = u * w * 0.35;
      // It rests on whichever corner the blade comes up to first, and on the ones under it.
      let high = 0;
      for (const c of corners) {
        p.set(c.x * w, -THICK_M / 2, c.z * w).applyMatrix4(e);
        const across = Math.max(-1, Math.min(1, ((x + p.x) * 2) / w));
        high = Math.max(high, floor(across, clamp01(back + p.z / l)) - p.y);
      }
      high += 0.004 + i * THICK_M * 0.62;
      e.setPosition(x, high + Math.sin(Math.PI * t) * 0.05, back * l);
      const at = i * VERTS;
      corners.forEach((c, j) => {
        const next = corners[(j + 1) % CORNERS] as { x: number; z: number };
        const put = (k: number, q: { x: number; z: number }, y: number): void => {
          p.set(q.x * w, y, q.z * w).applyMatrix4(e);
          pos.setXYZ(at + k, p.x, p.y, p.z);
        };
        put(j, c, THICK_M / 2);
        put(CORNERS + j, c, -THICK_M / 2);
        const k = CORNERS * 2 + j * 4;
        put(k, c, THICK_M / 2);
        put(k + 1, next, THICK_M / 2);
        put(k + 2, next, -THICK_M / 2);
        put(k + 3, c, -THICK_M / 2);
      });
    });
    pos.needsUpdate = true;
    this.#geo.setDrawRange(0, (n * (this.#geo.index as THREE.BufferAttribute).count) / MOST);
    this.#geo.computeVertexNormals();
  }
}
