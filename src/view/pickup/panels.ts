import * as THREE from 'three';
import { Shell } from '../car/body';

// What the pickup's made of, on top of the car's own kinds (BODY, TRIM, METAL, CABIN and TYRE). BODY here is
// a painted side with the second colour across it.
export const PLAIN = 5;
export const RUSTY = 6;
export const LENS = 7;
export const RED = 8;
export const AMBER = 9;
/** Wood, card and anything else that doesn't shine. */
export const MATTE = 10;
export const SNOW = 11;

/** A corner of a sheet of metal, and how worn it is there (0 to 1). */
export type Corner = readonly [x: number, y: number, z: number, worn?: number];

/** Collects a pickup's worth of panels. Everything has how worn it is, so rust starts where it would. */
export class Panels extends Shell {
  readonly #worn: number[] = [];

  /** A bent sheet through rows of corners. `out` is roughly the way its painted side faces. */
  sheet(
    rows: readonly (readonly Corner[])[],
    kind: number,
    colour: number,
    out: readonly [number, number, number],
  ): this {
    const base = this.pos.length / 3;
    const across = (rows[0] as readonly Corner[]).length;
    const c = new THREE.Color(colour);
    const pos: THREE.Vector3[] = [];
    for (const row of rows)
      for (const [x, y, z, worn = 0] of row) {
        pos.push(new THREE.Vector3(x, y, z));
        this.pos.push(x, y, z);
        this.colour.push(c.r, c.g, c.b);
        this.kind.push(kind);
        this.#worn.push(worn);
      }
    const normals = pos.map(() => new THREE.Vector3());
    const faces: [number, number, number][] = [];
    const [ab, ac] = [new THREE.Vector3(), new THREE.Vector3()];
    const all = new THREE.Vector3();
    const face = (p: number, q: number, r: number): void => {
      const [a, b, d] = [pos[p], pos[q], pos[r]] as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const n = ab.subVectors(b, a).cross(ac.subVectors(d, a));
      if (n.lengthSq() < 1e-16) return;
      for (const i of [p, q, r]) normals[i]?.add(n);
      all.add(n);
      faces.push([p, q, r]);
    };
    for (let j = 0; j < rows.length - 1; j++)
      for (let i = 0; i < across - 1; i++) {
        const k = j * across + i;
        face(k, k + across, k + 1);
        face(k + 1, k + across, k + across + 1);
      }
    const flip = all.dot(new THREE.Vector3(...out)) < 0;
    for (const n of normals) {
      n.normalize().multiplyScalar(flip ? -1 : 1);
      this.normal.push(n.x, n.y, n.z);
    }
    for (const [p, q, r] of faces)
      this.index.push(base + p, base + (flip ? r : q), base + (flip ? q : r));
    return this;
  }

  /** Any shape, put wherever `m` says, even leaned over or mirrored. */
  place(geo: THREE.BufferGeometry, m: THREE.Matrix4, kind: number, colour: number, worn = 0): this {
    const base = this.pos.length / 3;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const [p, n] = [geo.getAttribute('position'), geo.getAttribute('normal')];
    const c = new THREE.Color(colour);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.normal.push(v.x, v.y, v.z);
      this.colour.push(c.r, c.g, c.b);
      this.kind.push(kind);
      this.#worn.push(worn);
    }
    const flip = m.determinant() < 0;
    const at = (i: number): number => base + (geo.index ? geo.index.getX(i) : i);
    for (let i = 0; i < (geo.index?.count ?? p.count); i += 3)
      this.index.push(at(i), at(flip ? i + 2 : i + 1), at(flip ? i + 1 : i + 2));
    return this;
  }

  /** A plain box, `w` by `h` by `d`. */
  box(
    [w, h, d]: readonly [number, number, number],
    at: readonly [number, number, number],
    kind: number,
    colour: number,
    {
      turn = [0, 0, 0],
      worn = 0,
    }: { turn?: readonly [number, number, number]; worn?: number } = {},
  ): this {
    const m = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ'))
      .setPosition(...at);
    return this.place(new THREE.BoxGeometry(w, h, d), m, kind, colour, worn);
  }

  override geometry(): THREE.BufferGeometry {
    const g = super.geometry();
    // What the car's own shapes add doesn't say, so it's as good as new.
    const worn = new Float32Array(this.pos.length / 3);
    worn.set(this.#worn.slice(0, worn.length));
    g.setAttribute('aWorn', new THREE.BufferAttribute(worn, 1));
    return g;
  }

  override add(...a: Parameters<Shell['add']>): this {
    super.add(...a);
    while (this.#worn.length < this.pos.length / 3) this.#worn.push(0);
    return this;
  }
}
