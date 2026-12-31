import * as THREE from 'three';
import type { Chunk, RoadSnow } from '../core/roadSnow';
import type { House } from '../data';

/** How far off each square is drawn at every corner, every second one, and every fourth from there on (m). */
const FINE_M = 26;
const HALF_M = 80;

type Step = 1 | 2 | 4;
/** Its sides hang down this far, so there's no crack where the next one is drawn in bigger pieces (m). */
const SKIRT_M = 0.3;
/** The snow all round is drawn this much lower than it lies, and so is this, down to this thin (m). */
const UNDER_M = 0.03;
const THIN_M = 0.06;

/** The ground of a yard, which has snow of its own to show there. */
export interface Hole {
  house: House['id'];
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** How far a bank's corners are rounded off, and how high the lumps in it stand up and sink in at the most (m). */
const ROUND = 0.55;
const LUMP_M = 0.075;
/** Less than this is a clear lane, and stays as flat as it is (m). */
const CLEAR_M = 0.05;

/** A number for each corner in town that looks like any other, but is always the same (-1 to 1). */
function lump(i: number, j: number): number {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) & 0xffff) / 0x7fff - 1;
}

/** How high a corner of a bank is drawn. The rules leave it in straight slopes and creases, and snow never lies so. */
function tumbled(high: Float32Array, p: number, w: number, i: number, j: number): number {
  const at = high[p] as number;
  if (at < CLEAR_M) return at;
  const near =
    ((high[p - 1] as number) +
      (high[p + 1] as number) +
      (high[p - w] as number) +
      (high[p + w] as number)) /
    4;
  // Only ever down off a crest, or up a little out of a crease.
  const round = Math.max(-0.12, Math.min(0.05, (near - at) * ROUND));
  const much = Math.min(1, (at - CLEAR_M) / 0.35);
  return Math.max(CLEAR_M, at + round + lump(i, j) * LUMP_M * much);
}

interface Drawn {
  chunk: Chunk;
  mesh: THREE.Mesh;
  pos: THREE.BufferAttribute;
  up: THREE.BufferAttribute;
  /** How much lies there (m), and whether it's been moved. */
  lies: THREE.BufferAttribute;
  /** The whole of it has changed since it was last on the screen, so it all has to go to the graphics card. */
  all: boolean;
  holes: readonly Hole[];
  /** For one with a yard in it, which of its pieces are drawn, for each way that can be. */
  cuts: Map<string, THREE.BufferAttribute>;
  how: string;
}

/**
 * The road snow a blade has been through, drawn from the rules' own numbers. The town's own ground makes
 * room for it, a square at a time (view/groundView.ts).
 */
export class RoadView {
  readonly group = new THREE.Group();
  /** What it's all drawn with. */
  readonly mat: THREE.Material;
  /** What the snow on the blade is drawn with. */
  readonly pile: THREE.Material;
  readonly #blade: THREE.Vector4;
  /** Whether the banks throw a shadow. */
  #shade: boolean;
  readonly #holes: readonly Hole[];
  readonly #open = new Set<House['id']>();
  readonly #drawn = new Map<number, Drawn>();
  /** Every whole square is put together the same way, so they share these. */
  readonly #whole = new Map<Step, THREE.BufferAttribute>();
  readonly #took: (key: number) => void;
  #snow: RoadSnow | null = null;
  #raw = new Float32Array(0);
  #pad = new Float32Array(0);

  /** `took` hears about each square as it's first drawn here. */
  constructor(
    mat: THREE.Material,
    pile: THREE.Material,
    blade: THREE.Vector4,
    holes: readonly Hole[],
    took: (key: number) => void,
    shade = false,
  ) {
    this.#shade = shade;
    this.mat = mat;
    this.pile = pile;
    this.#blade = blade;
    this.#holes = holes;
    this.#took = took;
  }

  /** Where a blade is with snow in front of it, so what's right there makes room for that. Null for none. */
  behind(at: { x: number; z: number; yaw: number } | null): void {
    if (at) this.#blade.set(at.x, at.z, Math.sin(at.yaw), Math.cos(at.yaw));
    else this.#blade.set(1e4, 0, 0, 1);
  }

  /** Whether a yard's own snow is showing, so none is wanted here on its ground. */
  uncover(house: House['id'], on: boolean): void {
    if (on) this.#open.add(house);
    else this.#open.delete(house);
  }

  /** Nothing's been plowed yet. */
  clear(): void {
    for (const { mesh, cuts } of this.#drawn.values()) {
      mesh.removeFromParent();
      // What's shared stays, and only what was its own goes.
      mesh.geometry.setIndex(null);
      mesh.geometry.dispose();
      cuts.clear();
    }
    this.#drawn.clear();
  }

  /** Catches up with the snow, and shows what can be seen from here as finely as that's worth. */
  update(
    snow: RoadSnow,
    yards: (x: number, z: number) => number | null,
    eye: { x: number; z: number },
    seenM: number,
  ): void {
    if (snow !== this.#snow) this.clear();
    this.#snow = snow;
    const size = snow.sizeM;
    // At most one new one is drawn each time, so nothing hitches. Until then, the ground's still there.
    let busy = false;
    for (const chunk of snow.chunks.values()) {
      if (!chunk.touched) continue;
      let d = this.#drawn.get(chunk.key);
      if (d?.chunk !== chunk) {
        if (busy) continue;
        busy = true;
        d = this.#make(snow, chunk);
        this.#drawn.set(chunk.key, d);
        this.#took(chunk.key);
        const { n } = snow;
        this.#draw(snow, d, yards, { i0: 0, i1: n, j0: 0, j1: n });
      } else if (chunk.dirty) this.#draw(snow, d, yards, chunk.dirty);
      chunk.dirty = null;
      const far = Math.hypot(
        Math.max(0, chunk.a * size - eye.x, eye.x - (chunk.a + 1) * size),
        Math.max(0, chunk.b * size - eye.z, eye.z - (chunk.b + 1) * size),
      );
      d.mesh.visible = far < seenM;
      this.#as(d, far < FINE_M ? 1 : far < HALF_M ? 2 : 4, snow);
    }
  }

  /** Whether the banks throw a shadow. */
  set shade(on: boolean) {
    this.#shade = on;
    for (const { mesh } of this.#drawn.values()) mesh.castShadow = on;
  }

  #make(snow: RoadSnow, chunk: Chunk): Drawn {
    const n = snow.n + 1;
    const all = n * n + 4 * n;
    const attribute = (each: number): THREE.BufferAttribute => {
      const a = new THREE.BufferAttribute(new Float32Array(all * each), each);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    const [pos, up, lies] = [attribute(3), attribute(3), attribute(2)];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', pos);
    geo.setAttribute('normal', up);
    geo.setAttribute('aSnow', lies);
    const size = snow.sizeM;
    const mid = new THREE.Vector3((chunk.a + 0.5) * size, 0.5, (chunk.b + 0.5) * size);
    geo.boundingSphere = new THREE.Sphere(mid, size * 0.75 + 1);
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.receiveShadow = true;
    mesh.castShadow = this.#shade;
    this.group.add(mesh);
    const [x0, z0] = [chunk.a * size, chunk.b * size];
    const holes = this.#holes.filter(
      (h) =>
        h.x0 < x0 + size + snow.cell &&
        h.x1 > x0 - snow.cell &&
        h.z0 < z0 + size + snow.cell &&
        h.z1 > z0 - snow.cell,
    );
    const made: Drawn = {
      ...{ chunk, mesh, pos, up, lies, holes },
      ...{ all: true, cuts: new Map(), how: '' },
    };
    // That only happens once it's in sight, and it can change plenty more before then.
    lies.onUpload(() => (made.all = false));
    return made;
  }

  /** Works out every corner in part of a square again, and one more all round, since they're lit by each other. */
  #draw(
    snow: RoadSnow,
    d: Drawn,
    yards: (x: number, z: number) => number | null,
    part: { i0: number; i1: number; j0: number; j1: number },
  ): void {
    const { chunk, pos, up, lies, holes } = d;
    const { n, cell } = snow;
    const across = n + 1;
    const [i0, i1] = [Math.max(0, part.i0 - 2), Math.min(n, part.i1 + 2)];
    const [j0, j1] = [Math.max(0, part.j0 - 2), Math.min(n, part.j1 + 2)];
    if (i1 < i0 || j1 < j0) return;
    // The heights with a border round them, so nothing has to be looked up twice.
    const w = i1 - i0 + 5;
    const h = j1 - j0 + 5;
    if (this.#raw.length < w * h) {
      this.#raw = new Float32Array(w * h);
      this.#pad = new Float32Array(w * h);
    }
    const [raw, pad] = [this.#raw, this.#pad];
    const [ai, aj] = [chunk.a * n, chunk.b * n];
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const [ci, cj] = [i0 - 2 + i, j0 - 2 + j];
        const inside = ci >= 0 && cj >= 0 && ci < n && cj < n;
        const [x, z] = [(ai + ci) * cell, (aj + cj) * cell];
        // What's in a yard only counts for the light on the road beside it, and lies as that yard has it.
        const its = holes.some((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1);
        raw[j * w + i] =
          (its ? yards(x, z) : null) ??
          (inside ? (chunk.high[cj * n + ci] as number) : snow.corner(ai + ci, aj + cj));
      }
    for (let j = 1; j < h - 1; j++)
      for (let i = 1; i < w - 1; i++) {
        const p = j * w + i;
        const [gi, gj] = [ai + i0 - 2 + i, aj + j0 - 2 + j];
        pad[p] = snow.movedAt(gi, gj) ? tumbled(raw, p, w, gi, gj) : (raw[p] as number);
      }
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const p = (j - j0 + 2) * w + (i - i0 + 2);
        let high = pad[p] as number;
        let x = (ai + i) * cell;
        let z = (aj + j) * cell;
        for (const hole of holes) {
          // Right up to the edge of a yard's own snow, and as high as that is there.
          const half = cell / 2;
          if (x <= hole.x0 - half || x >= hole.x1 + half) continue;
          if (z <= hole.z0 - half || z >= hole.z1 + half) continue;
          const ex = x <= hole.x0 + half ? hole.x0 : x >= hole.x1 - half ? hole.x1 : x;
          const ez = z <= hole.z0 + half ? hole.z0 : z >= hole.z1 - half ? hole.z1 : z;
          if (x === ex && z === ez) continue;
          x = ex;
          z = ez;
          high = yards(x, z) ?? high;
        }
        const moved = i < n && j < n ? chunk.moved[j * n + i] === 1 : snow.movedAt(ai + i, aj + j);
        const k = j * across + i;
        const y = high - UNDER_M * Math.min(1, high / THIN_M);
        const nx = (pad[p - 1] as number) - (pad[p + 1] as number);
        const nz = (pad[p - w] as number) - (pad[p + w] as number);
        const long = Math.hypot(nx, 2 * cell, nz);
        const put = (at: number, down: number): void => {
          pos.setXYZ(at, x, y - down, z);
          up.setXYZ(at, nx / long, (2 * cell) / long, nz / long);
          lies.setXY(at, high, moved ? 1 : 0);
        };
        put(k, 0);
        const side = across * across;
        if (j === 0) put(side + i, SKIRT_M);
        if (j === n) put(side + across + i, SKIRT_M);
        if (i === 0) put(side + 2 * across + j, SKIRT_M);
        if (i === n) put(side + 3 * across + j, SKIRT_M);
      }
    }
    d.all ||= (i1 - i0 + 1) * (j1 - j0 + 1) > (across * across) / 3;
    const edge = i0 === 0 || j0 === 0 || i1 === n || j1 === n;
    for (const a of [pos, up, lies]) {
      if (!d.all) {
        for (let j = j0; j <= j1; j++)
          a.addUpdateRange((j * across + i0) * a.itemSize, (i1 - i0 + 1) * a.itemSize);
        if (edge) a.addUpdateRange(across * across * a.itemSize, 4 * across * a.itemSize);
      } else a.clearUpdateRanges();
      a.needsUpdate = true;
    }
  }

  /** Draws a square in pieces this big, and leaves out any that are on the ground of a yard with its own. */
  #as(d: Drawn, step: Step, snow: RoadSnow): void {
    const open = d.holes.filter((h) => this.#open.has(h.house));
    const how = `${step} ${open.map((h) => h.house).join()}`;
    if (how === d.how) return;
    d.how = how;
    if (!open.length) {
      let index = this.#whole.get(step);
      if (!index) this.#whole.set(step, (index = pieces(snow.n, step, () => true)));
      d.mesh.geometry.setIndex(index);
      return;
    }
    let index = d.cuts.get(how);
    if (!index) {
      const { a, b } = d.chunk;
      const [x0, z0] = [a * snow.sizeM, b * snow.sizeM];
      const by = snow.cell;
      index = pieces(snow.n, step, (i, j) => {
        const [lx, hx] = [x0 + i * by, x0 + (i + step) * by];
        const [lz, hz] = [z0 + j * by, z0 + (j + step) * by];
        const pad = by / 2 + 1e-4;
        return !open.some(
          (h) => lx > h.x0 - pad && hx < h.x1 + pad && lz > h.z0 - pad && hz < h.z1 + pad,
        );
      });
      d.cuts.set(how, index);
    }
    d.mesh.geometry.setIndex(index);
  }
}

/** How the corners of a square go together, `step` of them to a piece, and its sides. */
function pieces(
  n: number,
  step: number,
  wanted: (i: number, j: number) => boolean,
): THREE.BufferAttribute {
  const across = n + 1;
  const side = across * across;
  const index: number[] = [];
  for (let j = 0; j < n; j += step)
    for (let i = 0; i < n; i += step) {
      if (!wanted(i, j)) continue;
      const [k, r] = [j * across + i, (j + step) * across + i];
      // Every other one's cut the other way, so ridges don't all lean the same way.
      if ((i / step + j / step) % 2) index.push(k, r, k + step, k + step, r, r + step);
      else index.push(k, r, r + step, k, r + step, k + step);
      const hang = (from: number, to: number, low: number, lowTo: number): void => {
        index.push(from, low, to, to, low, lowTo, from, to, low, to, lowTo, low);
      };
      if (j === 0) hang(k, k + step, side + i, side + i + step);
      if (j + step === n) hang(r, r + step, side + across + i, side + across + i + step);
      if (i === 0) hang(k, r, side + 2 * across + j, side + 2 * across + j + step);
      if (i + step === n)
        hang(k + step, r + step, side + 3 * across + j, side + 3 * across + j + step);
    }
  return new THREE.BufferAttribute(new Uint16Array(index), 1);
}
