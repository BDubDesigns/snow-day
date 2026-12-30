import * as THREE from 'three';

/** Which bones a spot on somebody goes with, and how much with each. */
export type Goes = readonly (readonly [bone: string, share: number])[];

/** One ring of a limb or a trunk: its middle, the two ways across it, and how far it reaches along each (m). */
export interface Ring {
  at: THREE.Vector3;
  x: THREE.Vector3;
  z: THREE.Vector3;
  rx: number;
  rz: number;
  goes: Goes;
  /** Under 1 it's squarer than round. */
  square?: number;
  /** How much further it bulges on the side `z` points to (m). */
  front?: number;
}

/** What it's made of (gear/material.ts), and its colour. */
export interface Cloth {
  kind: number;
  colour: number;
}

/** How a loft is finished: closed at each end, and the snow and shade on it by ring and by how far round. */
export interface Finish {
  shut?: readonly [first: boolean, last: boolean];
  snow?: (ring: number, round: number) => number;
  shade?: (ring: number, round: number) => number;
  /** Where a spot goes, if that takes more than which ring it's on. */
  drape?: (at: THREE.Vector3, goes: Goes) => Goes;
}

export const ease = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Between one bone and the next. */
export const blend = (a: string, b: string, t: number): Goes => {
  if (t <= 0) return [[a, 1]];
  return t >= 1
    ? [[b, 1]]
    : [
        [a, 1 - t],
        [b, t],
      ];
};

/** A smooth line through some points: how thick something is, by how far along it. */
export function profile(points: readonly (readonly [at: number, much: number])[]) {
  return (v: number): number => {
    const next = points.findIndex(([at]) => at >= v);
    if (next === 0) return (points[0] as readonly [number, number])[1];
    if (next < 0) return (points.at(-1) as readonly [number, number])[1];
    const [a, from] = points[next - 1] as readonly [number, number];
    const [b, to] = points[next] as readonly [number, number];
    const t = (v - a) / (b - a);
    return from + ((to - from) * (t * t * (3 - 2 * t) + t)) / 2;
  };
}

/** Puts somebody together, a piece at a time, into one skin on their bones that takes a single draw. */
export class Body {
  readonly #bones: (name: string) => number;
  readonly #pos: number[] = [];
  readonly #colour: number[] = [];
  readonly #gear: number[] = [];
  readonly #skin: number[] = [];
  readonly #much: number[] = [];
  readonly #index: number[] = [];

  constructor(bones: (name: string) => number) {
    this.#bones = bones;
  }

  #spot(
    at: THREE.Vector3,
    { kind }: Cloth,
    c: THREE.Color,
    snow: number,
    shade: number,
    goes: Goes,
  ) {
    this.#pos.push(at.x, at.y, at.z);
    this.#colour.push(c.r, c.g, c.b);
    this.#gear.push(kind, snow, shade);
    const four = [...goes].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = four.reduce((all, [, share]) => all + share, 0);
    for (let i = 0; i < 4; i++) {
      const [bone, share] = four[i] ?? [null, 0];
      this.#skin.push(bone === null ? 0 : this.#bones(bone));
      this.#much.push(share / sum);
    }
    return this.#pos.length / 3 - 1;
  }

  /** Rings joined up into a sleeve, `round` spots to each. */
  loft(rings: readonly Ring[], round: number, cloth: Cloth, how: Finish = {}): void {
    const colour = new THREE.Color(cloth.colour);
    const first = this.#pos.length / 3;
    rings.forEach((r, i) => {
      for (let j = 0; j < round; j++) {
        const a = (j / round) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const square = r.square ?? 1;
        const x = Math.sign(c) * Math.abs(c) ** square * r.rx;
        const z =
          Math.sign(s) * Math.abs(s) ** square * r.rz + (s > 0 ? (r.front ?? 0) * s * s : 0);
        const at = r.at.clone().addScaledVector(r.x, x).addScaledVector(r.z, z);
        const goes = how.drape?.(at, r.goes) ?? r.goes;
        this.#spot(at, cloth, colour, how.snow?.(i, a) ?? 0, how.shade?.(i, a) ?? 0, goes);
      }
    });
    const [a, b] = rings as readonly [Ring, Ring];
    const outward = a.x.clone().cross(a.z).dot(b.at.clone().sub(a.at)) > 0;
    const tri = (p: number, q: number, r: number): void => {
      if (outward) this.#index.push(p, q, r);
      else this.#index.push(p, r, q);
    };
    for (let i = 0; i + 1 < rings.length; i++)
      for (let j = 0; j < round; j++) {
        const p = first + i * round + j;
        const q = first + i * round + ((j + 1) % round);
        tri(p, q, p + round);
        tri(q, q + round, p + round);
      }
    const [begin, end] = how.shut ?? [true, true];
    const cap = (i: number, way: boolean): void => {
      const r = rings[i] as Ring;
      const mid = this.#spot(r.at, cloth, colour, how.snow?.(i, 0) ?? 0, way ? 0 : 0.5, r.goes);
      for (let j = 0; j < round; j++) {
        const [p, q] = [first + i * round + j, first + i * round + ((j + 1) % round)];
        if (way) tri(mid, p, q);
        else tri(mid, q, p);
      }
    };
    if (begin) cap(0, false);
    if (end) cap(rings.length - 1, true);
  }

  /**
   * Cloth of any shape: `at` says where each spot of it is, `u` across and `v` along, both 0 to 1. A way that's
   * joined up comes back round to where it started. It faces the way `u` turning onto `v` would screw.
   */
  sheet(
    at: (u: number, v: number) => THREE.Vector3,
    [nu, nv]: readonly [number, number],
    [ringU, ringV]: readonly [boolean, boolean],
    cloth: Cloth,
    goes: (at: THREE.Vector3) => Goes,
    how: {
      snow?: (u: number, v: number) => number;
      shade?: (u: number, v: number) => number;
    } = {},
  ): void {
    const colour = new THREE.Color(cloth.colour);
    const first = this.#pos.length / 3;
    const [wide, long] = [ringU ? nu : nu + 1, ringV ? nv : nv + 1];
    for (let j = 0; j < long; j++)
      for (let i = 0; i < wide; i++) {
        const [u, v] = [i / nu, j / nv];
        const spot = at(u, v);
        const [snow, shade] = [how.snow?.(u, v) ?? 0, how.shade?.(u, v) ?? 0];
        this.#spot(spot, cloth, colour, snow, shade, goes(spot));
      }
    const id = (i: number, j: number): number => first + (j % long) * wide + (i % wide);
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const [a, b, c, d] = [id(i, j), id(i + 1, j), id(i, j + 1), id(i + 1, j + 1)];
        this.#index.push(a, b, c, b, d, c);
      }
  }

  /** Any ready-made shape, moved to `at` and stuck there. */
  stick(
    shape: THREE.BufferGeometry,
    at: THREE.Vector3,
    goes: Goes,
    cloth: Cloth,
    snow = 0,
    shade = 0,
  ) {
    const p = shape.getAttribute('position');
    const colour = new THREE.Color(cloth.colour);
    const first = this.#pos.length / 3;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++)
      this.#spot(v.fromBufferAttribute(p, i).add(at), cloth, colour, snow, shade, goes);
    const n = shape.index?.count ?? p.count;
    for (let i = 0; i < n; i++) this.#index.push(first + (shape.index?.getX(i) ?? i));
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const floats = (name: string, from: number[], wide: number): void => {
      g.setAttribute(name, new THREE.Float32BufferAttribute(from, wide));
    };
    floats('position', this.#pos, 3);
    floats('color', this.#colour, 3);
    floats('aGear', this.#gear, 3);
    floats('skinWeight', this.#much, 4);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.#skin, 4));
    g.setIndex(this.#index);
    g.computeVertexNormals();
    return g;
  }
}
