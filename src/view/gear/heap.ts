import * as THREE from 'three';
import { SNOW } from './material';

const ACROSS = 18;
const BACK = 18;

/** Cheap repeatable lumps: a few waves that never line up. */
const lumps = (x: number, z: number, seed: number): number =>
  Math.sin(x * 2.1 + seed) * Math.cos(z * 2.7 - seed * 1.7) * 0.5 +
  Math.sin(x * 5.3 - z * 3.1 + seed * 2.3) * 0.28 +
  Math.sin(x * 9.7 + z * 11.3 + seed) * 0.16 +
  Math.sin(x * 21 + z * 17 + seed * 3.1) * 0.08;

const DRY = new THREE.Color(1, 1, 1);
const SLUSH = new THREE.Color(0.2, 0.24, 0.29);
const ICE = new THREE.Color(0.55, 0.74, 0.88);

/** The colour of a lump of snow that's part slush and part broken ice. */
export const heapColour = (wet: number, broken: number): THREE.Color =>
  DRY.clone()
    .lerp(ICE, broken * 0.8)
    .lerp(SLUSH, wet);

/**
 * Loose snow riding on something flat. It's one sheet pulled up into a mound, and it's reshaped as
 * the load grows, so snow slides on at the front edge and piles up toward the back.
 */
export class Heap {
  readonly mesh: THREE.Mesh;
  readonly #pos: THREE.BufferAttribute;
  readonly #geo = new THREE.BufferGeometry();
  readonly #tint = new THREE.Color(1, 1, 1);

  constructor(material: THREE.Material) {
    const n = (ACROSS + 1) * (BACK + 1);
    const gear = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) gear.set([SNOW, 0, 0], i * 3);
    const index: number[] = [];
    for (let j = 0; j < BACK; j++) {
      for (let i = 0; i < ACROSS; i++) {
        const k = j * (ACROSS + 1) + i;
        const m = k + ACROSS + 1;
        if ((i + j) % 2) index.push(k, m, k + 1, k + 1, m, m + 1);
        else index.push(k, m, m + 1, k, m + 1, k + 1);
      }
    }
    this.#pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    const g = this.#geo;
    g.setAttribute('position', this.#pos);
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    g.setAttribute('aGear', new THREE.BufferAttribute(gear, 3));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** What it's a heap of: snow, or as much slush and broken ice as this (0 to 1). */
  colour(wet: number, broken: number): void {
    const to = heapColour(wet, broken);
    if (Math.abs(to.r - this.#tint.r) + Math.abs(to.b - this.#tint.b) < 0.01) return;
    this.#tint.copy(to);
    const c = this.#geo.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < c.count; i++) c.setXYZ(i, to.r, to.g, to.b);
    c.needsUpdate = true;
  }

  /**
   * Shapes the mound. `w` and `l` are what it sits on, `front` and `back` how much of that it covers
   * (0 at the front edge), `high` its peak, and `slide` how far it has slid, which rolls the lumps.
   * `on.floor` is the height of what it lies on, so nothing pokes through. A little snow lies on top of
   * that (`on.coat` 1), and a big load fills it in (0). `on.over` moves it to one side, in half widths,
   * and `on.tilt` makes it higher on one (-1 left to 1 right).
   */
  shape(
    w: number,
    l: number,
    front: number,
    back: number,
    high: number,
    slide: number,
    on: {
      floor?: (u: number, v: number) => number;
      coat?: number;
      round?: boolean;
      over?: number;
      tilt?: number;
    } = {},
  ): void {
    this.mesh.visible = high > 0.004 && back - front > 0.02;
    if (!this.mesh.visible) return;
    const span = (back - front) * l;
    const middle = ((on.over ?? 0) * w) / 2;
    for (let j = 0; j <= BACK; j++) {
      // Rows bunch up at both ends, where the sides are steep.
      const v = 0.5 - Math.cos((j / BACK) * Math.PI) / 2;
      for (let i = 0; i <= ACROSS; i++) {
        const u = -Math.cos((i / ACROSS) * Math.PI);
        // A soft-cornered block of snow: steep at the sides, fuller toward the back.
        const side = Math.max(0, 1 - Math.abs(u) ** 3.2) ** 0.6;
        const toe = Math.min(1, v / 0.5);
        const heel = Math.min(1, (1 - v) / 0.22);
        const run = Math.sin((toe * Math.PI) / 2) ** 0.8 * Math.sin((heel * Math.PI) / 2) ** 0.7;
        const edge = side * run;
        // In the hands it's a heap, narrower toward its ends, and so is a little on a blade. A lot fills
        // the width.
        const taper = on.round ? 1 : (on.coat ?? 0);
        const x = middle + ((u * w) / 2) * (1 - taper * 0.75 * (1 - Math.sin(v * Math.PI) ** 0.5));
        const z = front * l + v * span;
        const rough = lumps(x * 17, (z - slide) * 17, 1.3);
        const out = 1 + 0.07 * lumps(z * 23, x * 9, 4.1);
        const deep = high * edge * (0.86 + 0.26 * rough) * (1 + 0.8 * (on.tilt ?? 0) * u);
        const under = on.floor?.((x * 2) / w, z / l) ?? 0;
        this.#pos.setXYZ(
          j * (ACROSS + 1) + i,
          middle + (x - middle) * out,
          Math.max(deep, under + deep * (on.coat ?? 0)) + 0.002,
          z + 0.012 * lumps(x * 29, 3, 2.2) * (1 - run) * (v < 0.5 ? 1 : 0),
        );
      }
    }
    this.#pos.needsUpdate = true;
    this.#geo.computeVertexNormals();
  }
}
