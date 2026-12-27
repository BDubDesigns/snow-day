import * as THREE from 'three';
import { Bumps } from '../core/ground';
import { Rng } from '../core/rng';
import type { Box, Yard } from '../data';
import {
  BARK,
  BOARDS,
  BRICK,
  type Glow,
  LAID,
  Pieces,
  type PieceOptions,
  PLANKS,
  SHINGLES,
  WHITE,
} from './propKit';

// The town hall: a tall white house with a grand front. Four fluted columns
// two floors high hold up a gable, with a balcony hung between them. Behind that stands the house's own
// steeper gable, full of fancy cut trim. A lower wing runs off to the left with a porch of its own.

const PAINT = 0xdfe3e3;
const TRIM = 0xf3f5f5;
/** The same paint where no sky gets at it: ceilings, and behind the cut trim. */
const SHADY = 0xbcc6cf;
const ROOF = 0x6e3a33;
const RED_BRICK = 0x8e5a48;
const STONE = 0x83878c;
const STEEL = 0x9aa3ab;
const BLACK = 0x23272b;
const OAK = 0x4b2f22;
const GOLD = 0xd9b45a;

type At = [number, number, number];
type Spot = readonly [number, number];

/** Heights up the tall part (m): the balcony's underside and floor, the top of the columns, and the beam on them. */
const BALCONY = { under: 3.35, floor: 3.92, rail: 4.64 };
const BEAM = { from: 5.68, to: 6.2 };
/** The front gable: how steep, its top, and how far its roof hangs past the columns. */
const GABLE = { slope: 0.28, top: 7.38, over: 0.44 };
/** The tall roof: where it meets the side walls, and how far it hangs over in front and at the sides. */
const HIGH = { eave: 7.1, front: 0.56, side: 0.45 };
/** The wing: where its roof meets the wall, and its porch's beam and roof. */
const WING = { eave: 5.95, over: 0.42, beam: 2.85, porchLow: 3.12, porchHigh: 3.74 };

/** Sets the frame so a wall at a spot, facing some way round, is drawn facing +z at z = 0. */
function stand(p: Pieces, lit: Pieces, x: number, z: number, turn = 0): void {
  p.frame = lit.frame = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z);
}

/** A flat shape facing +z, `deep` thick, with its back at z = 0. */
function cut(points: readonly Spot[], deep: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return deep > 0
    ? new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false, curveSegments: 5 })
    : new THREE.ShapeGeometry(shape);
}

/** A board from one spot to another, seen from the front. */
function board(
  p: Pieces,
  [x0, y0]: Spot,
  [x1, y1]: Spot,
  wide: number,
  deep: number,
  z: number,
  colour = TRIM,
): void {
  p.box(Math.hypot(x1 - x0, y1 - y0), wide, deep, {
    colour,
    at: [(x0 + x1) / 2, (y0 + y1) / 2, z],
    turn: [0, 0, Math.atan2(y1 - y0, x1 - x0)],
  });
}

/** Four corners of a flat piece of roof: along the ridge, then along the eave under it. */
type Slope = readonly [ridge0: At, ridge1: At, eave0: At, eave1: At];

const v3 = (a: At): THREE.Vector3 => new THREE.Vector3(...a);

/** A slab of roof: shingles on top, painted boards underneath. */
function slab(p: Pieces, slope: Slope, thick = 0.07, colour = ROOF): void {
  const [a, b, c, d] = slope.map(v3) as [
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
  ];
  const out = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  if (out.y < 0) out.negate();
  const layer = (from: number, to: number, o: PieceOptions): void => {
    const lift = (v: THREE.Vector3, h: number): THREE.Vector3 => v.clone().addScaledVector(out, h);
    const quads = [
      [lift(a, to), lift(b, to), lift(d, to), lift(c, to)],
      [lift(a, from), lift(c, from), lift(d, from), lift(b, from)],
      [lift(c, to), lift(d, to), lift(d, from), lift(c, from)],
      [lift(a, to), lift(c, to), lift(c, from), lift(a, from)],
      [lift(b, to), lift(b, from), lift(d, from), lift(d, to)],
    ] as THREE.Vector3[][];
    const pos: number[] = [];
    const index: number[] = [];
    const mid = a.clone().add(b).add(c).add(d).multiplyScalar(0.25);
    mid.addScaledVector(out, (from + to) / 2);
    for (const q of quads) {
      const [q0, q1, q2, q3] = q as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
      // Whichever way round faces outward.
      const n = q1.clone().sub(q0).cross(q2.clone().sub(q0));
      const at = q0.clone().add(q2).multiplyScalar(0.5).sub(mid);
      const k = pos.length / 3;
      for (const v of [q0, q1, q2, q3]) pos.push(v.x, v.y, v.z);
      if (n.dot(at) > 0) index.push(k, k + 1, k + 2, k, k + 2, k + 3);
      else index.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    p.add(g, o);
  };
  layer(0, thick, { colour, pattern: SHINGLES });
  layer(-0.05, 0, { colour: SHADY });
}

/**
 * Snow lying on a piece of roof, in one thick quilt. It has slid a little way down the shingles and broken
 * off, so a ragged strip of them shows along the bottom, `bare` wide or so.
 */
function quilt(
  p: Pieces,
  slope: Slope,
  o: { deep: number; bare: number; seed: number; ragged?: number; over?: number },
): void {
  const [a, b, c, d] = slope.map(v3) as [
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
  ];
  const bumps = new Bumps('hall-roof');
  const long = Math.max(a.distanceTo(b), c.distanceTo(d));
  const run = (a.distanceTo(c) + b.distanceTo(d)) / 2;
  const cols = Math.max(10, Math.round(long / 0.24));
  const rows = Math.max(9, Math.round(run / 0.26));
  const steep = Math.hypot(1, (a.y - c.y) / Math.max(0.01, Math.hypot(c.x - a.x, c.z - a.z)));
  const { ragged = 0.3, over = 0 } = o;
  const round = 0.17;
  const pos: number[] = [];
  const index: number[] = [];
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const gather = (t: number, by: number): number => Math.sign(t) * (1 - (1 - Math.abs(t)) ** by);
  const curve = (m: number): number =>
    Math.sqrt(1 - (1 - Math.min(1, Math.max(0, m) / round)) ** 2);
  for (let i = 0; i <= cols; i++) {
    const u = (gather((i / cols) * 2 - 1, 1.35) + 1) / 2;
    const along = u * long;
    const rag =
      bumps.at(along * 0.55 + o.seed, o.seed) + 0.5 * bumps.at(along * 1.9 + o.seed, 3 - o.seed);
    const ends = Math.max(0.35, 1 - (o.bare + ragged * rag - over) / run);
    from.lerpVectors(a, b, u);
    to.lerpVectors(c, d, u);
    for (let j = 0; j <= rows; j++) {
      const t = 1 - (1 - j / rows) ** 1.6;
      const down = t * ends;
      const v = from.clone().lerp(to, down);
      const side = Math.min(along, long - along);
      const lumps = 1 + 0.16 * bumps.at(along * 0.8, down * run * 0.8 + o.seed);
      const h =
        o.deep *
        lumps *
        curve(side) *
        curve((1 - t) * ends * run) *
        (1 - 0.25 * Math.exp(-down * run * 5));
      pos.push(v.x, v.y + (h - 0.012) * steep, v.z);
    }
  }
  const w = rows + 1;
  // Whichever way round puts the top on top.
  const up = b.clone().sub(a).cross(c.clone().sub(a)).y > 0;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const k = i * w + j;
      if (up) index.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
      else index.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  p.add(g, { colour: WHITE });
}

/** The shaft of a column: hollows cut all the way round it, a little slimmer at the top. */
function shaft(r: number, h: number): THREE.BufferGeometry {
  const flutes = 18;
  const each = 5;
  const n = flutes * each;
  const pos: number[] = [];
  const index: number[] = [];
  const rings = [0, 0.035, 0.05, 0.5, 0.955, 0.97, 1];
  rings.forEach((t, j) => {
    const fat = r * (1 - 0.14 * t ** 1.6);
    // The hollows stop short of the ends.
    const deep = j < 2 || j > rings.length - 3 ? 0 : r * 0.13;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const across = (i % each) / each;
      const rr = fat - deep * Math.sin(Math.PI * Math.min(1, across * 1.25)) ** 0.8;
      pos.push(Math.cos(a) * rr, t * h, Math.sin(a) * rr);
    }
  });
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const next = j * n + ((i + 1) % n);
      index.push(k, k + n, next, next, k + n, next + n);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A column from the floor at `y` up to `top`: a tall boxed foot, a fluted shaft, and a scroll each side on top. */
function column(p: Pieces, x: number, z: number, y: number, top: number, r: number): void {
  const foot = r * 3.7;
  const half = r * 1.42;
  const at = (dy: number): At => [x, y + dy, z];
  // The foot, flared at the bottom, with strips up each face.
  p.box(half * 2.28, r * 0.42, half * 2.28, { colour: TRIM, at: at(r * 0.21) });
  p.box(half * 2.12, r * 0.24, half * 2.12, { colour: TRIM, at: at(r * 0.52) });
  p.box(half * 1.86, foot, half * 1.86, { colour: TRIM, at: at(foot / 2) });
  for (const [sx, sz] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ] as const)
    for (const u of [-0.75, -0.25, 0.25, 0.75]) {
      const off = half * 0.95;
      p.box(sz ? half * 0.3 : r * 0.1, foot * 0.78, sz ? r * 0.1 : half * 0.3, {
        colour: TRIM,
        at: [
          x + sx * off + (sz ? u * half : 0),
          y + foot * 0.54,
          z + sz * off + (sx ? u * half : 0),
        ],
      });
    }
  p.box(half * 2.1, r * 0.22, half * 2.1, { colour: TRIM, at: at(foot + r * 0.05) });
  p.box(half * 1.94, r * 0.16, half * 1.94, { colour: TRIM, at: at(foot + r * 0.24) });
  const ring = new THREE.TorusGeometry(r * 1.06, r * 0.17, 8, 28);
  ring.rotateX(Math.PI / 2);
  p.add(ring, { colour: TRIM, at: at(foot + r * 0.44) });
  const from = foot + r * 0.5;
  const cap = r * 1.75;
  const to = top - y - cap;
  p.add(shaft(r, to - from), { colour: TRIM, at: at(from) });
  // The scrolls: a rolled bolster across the front and back, with a curl on the end of each.
  const collar = new THREE.TorusGeometry(r * 0.92, r * 0.1, 8, 28);
  collar.rotateX(Math.PI / 2);
  p.add(collar, { colour: TRIM, at: at(to) });
  p.post(r * 0.88, r * 1.24, cap * 0.55, { colour: TRIM, at: at(to + cap * 0.28) }, 24);
  const curl = r * 0.56;
  for (const s of [-1, 1]) {
    const cx = x + s * r * 1.16;
    const cy = y + to + cap * 0.46;
    p.post(
      curl * 0.86,
      curl * 0.86,
      r * 1.9,
      { colour: TRIM, at: [cx, cy, z], turn: [Math.PI / 2, 0, 0] },
      18,
    );
    for (const f of [-1, 1]) {
      const cz = z + f * r * 0.98;
      p.add(new THREE.TorusGeometry(curl * 0.84, curl * 0.17, 6, 20), {
        colour: TRIM,
        at: [cx, cy, cz],
      });
      p.add(new THREE.TorusGeometry(curl * 0.45, curl * 0.13, 6, 16), {
        colour: TRIM,
        at: [cx, cy, cz],
      });
      p.ball(curl * 0.2, { colour: TRIM, at: [cx, cy, cz + f * 0.004] }, 8);
      if (s > 0)
        p.box(r * 2.3, r * 0.3, r * 0.14, { colour: TRIM, at: [x, y + to + cap * 0.72, cz] });
    }
  }
  p.box(r * 3.1, r * 0.34, r * 2.5, { colour: TRIM, at: at(top - y - r * 0.17) });
}

/** A fan of flat petals round a spot, from one angle to another. */
function fan(
  p: Pieces,
  [x, y]: Spot,
  z: number,
  r: number,
  from: number,
  to: number,
  petals: number,
): void {
  const each = (to - from) / petals;
  const inner = r * 0.16;
  // The petal's round end is as wide as there's room for.
  const half = (r / (1 + Math.sin(each / 2))) * Math.sin(each / 2) * 0.93;
  const neck = r - half;
  const petal: Spot[] = [
    [inner, -inner * Math.tan(each / 2) * 0.9],
    ...Array.from({ length: 9 }, (_, i): Spot => {
      const a = -Math.PI / 2 + (i / 8) * Math.PI;
      return [neck + Math.cos(a) * half, Math.sin(a) * half];
    }),
    [inner, inner * Math.tan(each / 2) * 0.9],
  ];
  const g = cut(petal, 0.032);
  for (let i = 0; i < petals; i++) {
    const a = from + (i + 0.5) * each;
    p.add(g, { colour: TRIM, at: [x, y, z + (i % 2) * 0.004], turn: [0, 0, a] });
  }
  // Something darker behind, so every petal has an edge.
  const back = Array.from({ length: 25 }, (_, i): Spot => {
    const a = from + (i / 24) * (to - from);
    return [Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97];
  });
  p.add(cut([[0, 0], ...back], 0), { colour: 0x5f6f80, at: [x, y, z - 0.012] });
  p.post(
    inner * 1.15,
    inner * 1.15,
    0.06,
    { colour: TRIM, at: [x, y, z + 0.02], turn: [Math.PI / 2, 0, 0] },
    16,
  );
}

interface Sash {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Small panes across the top sash. */
  panes?: boolean;
  /** No casing of its own, for windows set in something that has one. */
  plain?: boolean;
  /** Nobody's in there. */
  dim?: boolean;
}

/** A tall old window with lace behind it, in a wall facing +z at z = 0. */
function sash(p: Pieces, lit: Pieces, { x, y, w, h, panes, plain, dim }: Sash): void {
  const bar = (bw: number, bh: number, bx: number, by: number, d: number): void => {
    p.box(bw, bh, d, { colour: TRIM, at: [bx, by, d / 2] });
  };
  if (!plain) {
    const c = 0.13;
    for (const s of [-1, 1]) bar(c, h + 0.1, x + s * (w / 2 + c / 2), y, 0.045);
    bar(w + c * 2 + 0.05, 0.17, x, y + h / 2 + 0.115, 0.05);
    bar(w + c * 2 + 0.16, 0.05, x, y + h / 2 + 0.225, 0.11);
    bar(w + c * 2 + 0.12, 0.06, x, y - h / 2 - 0.05, 0.1);
    bar(w + c * 2, 0.1, x, y - h / 2 - 0.13, 0.035);
  }
  const rim = 0.045;
  for (const s of [-1, 1]) bar(rim, h, x + s * (w / 2 - rim / 2), y, 0.03);
  for (const s of [-1, 1]) bar(w, rim, x, y + s * (h / 2 - rim / 2), 0.03);
  bar(w, 0.05, x, y + 0.02, 0.036);
  if (panes) {
    bar(0.028, h / 2, x, y + h / 4, 0.026);
    bar(w, 0.028, x, y + h / 4 + 0.02, 0.026);
  }
  // Lamplight, and lace hung over it in folds, gathered up a little at the middle.
  const glass = (colour: number): number =>
    dim ? new THREE.Color(colour).multiply(new THREE.Color(0.42, 0.5, 0.66)).getHex() : colour;
  lit.box(w, h, 0.004, { colour: glass(0xf5b768), at: [x, y, 0.006] });
  const folds = Math.max(4, Math.round((w * 0.4) / 0.045));
  for (const s of [-1, 1])
    for (let i = 0; i < folds; i++) {
      const t = i / (folds - 1);
      const drop = h * (0.98 - 0.16 * t ** 2);
      lit.box((w * 0.43) / folds, drop, 0.004, {
        colour: glass([0xf7dcab, 0xecc98f, 0xfbe6bf][i % 3] as number),
        at: [x + s * (w / 2 - (w * 0.43 * (i + 0.5)) / folds), y + (h - drop) / 2, 0.011],
      });
    }
  lit.box(w, h * 0.1, 0.004, { colour: glass(0xfbe8c6), at: [x, y + h * 0.45, 0.014] });
}

/** A painted door with lace in its window, in a wall facing +z at z = 0. */
function door(
  p: Pieces,
  lit: Pieces,
  x: number,
  y: number,
  how: { over: boolean; wreath: boolean; w?: number },
): void {
  const w = how.w ?? 0.94;
  const h = 2.05;
  const above = how.over ? 0.5 : 0;
  const all = h + above + 0.06;
  for (const s of [-1, 1])
    p.box(0.15, all, 0.07, { colour: TRIM, at: [x + s * (w / 2 + 0.075), y + all / 2, 0.03] });
  p.box(w + 0.42, 0.2, 0.08, { colour: TRIM, at: [x, y + all + 0.1, 0.035] });
  p.box(w + 0.56, 0.06, 0.15, { colour: TRIM, at: [x, y + all + 0.22, 0.07] });
  p.box(w, h, 0.04, { colour: 0xe9ecec, at: [x, y + h / 2, 0.012] });
  if (how.over) {
    p.box(w, 0.08, 0.08, { colour: TRIM, at: [x, y + h + 0.03, 0.03] });
    lit.box(w - 0.06, above - 0.08, 0.004, { colour: 0xf3c27d, at: [x, y + h + 0.3, 0.02] });
    for (let i = 1; i < 6; i++)
      p.box(0.016, above - 0.08, 0.01, {
        colour: TRIM,
        at: [x - w / 2 + (w * i) / 6, y + h + 0.3, 0.028],
      });
  }
  // Glass above, and two panels under it.
  const gw = w - 0.3;
  p.box(gw + 0.1, 0.96, 0.02, { colour: TRIM, at: [x, y + 1.43, 0.036] });
  lit.box(gw, 0.86, 0.004, { colour: 0xf4c27c, at: [x, y + 1.43, 0.049] });
  for (let i = 0; i < 9; i++)
    lit.box(gw / 9, 0.84, 0.003, {
      colour: i % 2 ? 0xf9dfb2 : 0xefcd97,
      at: [x - gw / 2 + ((i + 0.5) * gw) / 9, y + 1.43, 0.052],
    });
  for (const s of [-1, 1]) {
    p.box(gw / 2 - 0.02, 0.6, 0.016, {
      colour: SHADY,
      at: [x + (s * gw) / 4 + s * 0.02, y + 0.5, 0.034],
    });
    p.box(gw / 2 - 0.09, 0.53, 0.024, {
      colour: TRIM,
      at: [x + (s * gw) / 4 + s * 0.02, y + 0.5, 0.036],
    });
  }
  p.ball(0.036, { colour: BLACK, at: [x + w / 2 - 0.08, y + 0.98, 0.08] }, 10);
  p.box(0.045, 0.2, 0.012, { colour: BLACK, at: [x + w / 2 - 0.08, y + 1.0, 0.038] });
  p.box(w, 0.035, 0.14, { colour: 0x6e4a3b, at: [x, y + 0.012, 0.07] });
  if (!how.wreath) return;
  const ring = new THREE.TorusGeometry(0.21, 0.075, 8, 22);
  p.add(ring, { colour: 0x26502f, at: [x, y + 1.5, 0.12] });
  const rng = new Rng('wreath');
  for (let i = 0; i < 46; i++) {
    const a = rng.range(0, Math.PI * 2);
    const rr = 0.21 + rng.range(-0.08, 0.09);
    p.add(new THREE.ConeGeometry(0.014, 0.1, 4), {
      colour: [0x2f6238, 0x3a7443, 0x214a2b][i % 3] as number,
      at: [x + Math.cos(a) * rr, y + 1.5 + Math.sin(a) * rr, 0.14 + rng.range(0, 0.05)],
      turn: [rng.range(0.4, 1.4), 0, a - Math.PI / 2 + rng.range(-0.8, 0.8)],
    });
  }
  for (const s of [-1, 1]) {
    p.ball(
      0.07,
      { colour: 0xb3262a, at: [x + s * 0.07, y + 1.71, 0.2], scale: [1.1, 0.7, 0.5] },
      10,
    );
    p.box(0.05, 0.3, 0.012, {
      colour: 0xa92328,
      at: [x + s * 0.045, y + 1.55, 0.2],
      turn: [0, 0, s * 0.16],
    });
  }
  p.ball(0.036, { colour: 0xc4383a, at: [x, y + 1.7, 0.22] }, 8);
}

/** A rail with square posts under it, along local x from one place to another. */
function railing(p: Pieces, x0: number, x1: number, z: number): void {
  const long = x1 - x0;
  const mid = (x0 + x1) / 2;
  const { floor, rail } = BALCONY;
  p.box(long, 0.055, 0.11, { colour: TRIM, at: [mid, rail, z] });
  p.box(long, 0.05, 0.06, { colour: TRIM, at: [mid, rail - 0.05, z] });
  p.box(long, 0.05, 0.07, { colour: TRIM, at: [mid, floor + 0.12, z] });
  const n = Math.max(2, Math.round(long / 0.175));
  for (let i = 0; i < n; i++)
    p.box(0.048, rail - floor - 0.19, 0.048, {
      colour: TRIM,
      at: [x0 + ((i + 0.5) * long) / n, (rail + floor + 0.06) / 2, z],
    });
}

/** The balcony's front edge: a deep board with shallow panels in it. */
function fascia(p: Pieces, x0: number, x1: number, z: number): void {
  const { under, floor } = BALCONY;
  const tall = floor - under;
  const mid = (x0 + x1) / 2;
  const y = (under + floor) / 2;
  p.box(x1 - x0, tall, 0.1, { colour: PAINT, at: [mid, y, z] });
  p.box(x1 - x0, 0.09, 0.17, { colour: TRIM, at: [mid, floor - 0.03, z] });
  p.box(x1 - x0, 0.1, 0.14, { colour: TRIM, at: [mid, under + 0.05, z] });
  for (const x of [x0 + 0.06, mid, x1 - 0.06])
    p.box(0.13, tall - 0.12, 0.13, { colour: TRIM, at: [x, y, z] });
  p.box(x1 - x0, 0.035, 0.125, { colour: TRIM, at: [mid, floor - 0.13, z] });
}

/** Letters as strokes in a square, bottom left to top right. */
const LETTERS: Record<string, readonly (readonly [number, number, number, number])[]> = {
  W: [
    [0, 1, 0.25, 0],
    [0.25, 0, 0.5, 0.7],
    [0.5, 0.7, 0.75, 0],
    [0.75, 0, 1, 1],
  ],
  I: [[0.5, 0, 0.5, 1]],
  L: [
    [0.08, 0, 0.08, 1],
    [0.08, 0.05, 0.92, 0.05],
  ],
  A: [
    [0, 0, 0.5, 1],
    [0.5, 1, 1, 0],
    [0.2, 0.34, 0.8, 0.34],
  ],
  M: [
    [0.05, 0, 0.05, 1],
    [0.05, 1, 0.5, 0.3],
    [0.5, 0.3, 0.95, 1],
    [0.95, 1, 0.95, 0],
  ],
  S: [
    [0.95, 0.95, 0.08, 0.95],
    [0.08, 0.95, 0.08, 0.52],
    [0.08, 0.52, 0.92, 0.52],
    [0.92, 0.52, 0.92, 0.05],
    [0.92, 0.05, 0.05, 0.05],
  ],
  O: [
    [0.08, 0, 0.08, 1],
    [0.92, 0, 0.92, 1],
    [0.08, 0.95, 0.92, 0.95],
    [0.08, 0.05, 0.92, 0.05],
  ],
  N: [
    [0.08, 0, 0.08, 1],
    [0.08, 1, 0.92, 0],
    [0.92, 0, 0.92, 1],
  ],
  D: [
    [0.08, 0, 0.08, 1],
    [0.08, 0.95, 0.6, 0.95],
    [0.6, 0.95, 0.92, 0.7],
    [0.92, 0.7, 0.92, 0.3],
    [0.92, 0.3, 0.6, 0.05],
    [0.6, 0.05, 0.08, 0.05],
  ],
  G: [
    [0.95, 0.95, 0.08, 0.95],
    [0.08, 0.95, 0.08, 0.05],
    [0.08, 0.05, 0.92, 0.05],
    [0.92, 0.05, 0.92, 0.48],
    [0.92, 0.48, 0.5, 0.48],
  ],
  T: [
    [0.5, 0, 0.5, 1],
    [0, 0.95, 1, 0.95],
  ],
  H: [
    [0.08, 0, 0.08, 1],
    [0.92, 0, 0.92, 1],
    [0.08, 0.5, 0.92, 0.5],
  ],
  "'": [[0.55, 1, 0.45, 0.7]],
};

/** Painted words on a board, centred on a spot. */
function words(p: Pieces, text: string, [x, y]: Spot, tall: number, z: number): void {
  const wide = tall * 0.66;
  const gap = tall * 0.26;
  const letters = Array.from(text);
  const each = letters.map((c) =>
    c === ' ' ? wide * 0.55 : c === 'I' || c === "'" ? wide * 0.35 : wide,
  );
  let at = x - (each.reduce((a, b) => a + b, 0) + gap * (each.length - 1)) / 2;
  letters.forEach((c, i) => {
    const w = each[i] as number;
    for (const [x0, y0, x1, y1] of LETTERS[c] ?? [])
      board(
        p,
        [at + x0 * w, y + (y0 - 0.5) * tall],
        [at + x1 * w, y + (y1 - 0.5) * tall],
        tall * 0.15,
        0.008,
        z,
        BLACK,
      );
    at += w + gap;
  });
}

/** A row of bricks laid on end along the edge of a floor, from one x to another, facing the street. */
function nosing(p: Pieces, x0: number, x1: number, z: number, top: number, rng: Rng): void {
  const n = Math.round((x1 - x0) / 0.105);
  const each = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const tone = 0.72 + 0.42 * rng.next();
    p.box(each - 0.008, 0.075, 0.2, {
      colour: new THREE.Color(RED_BRICK).multiplyScalar(tone).getHex(),
      at: [
        x0 + (i + 0.5) * each,
        top - 0.0365 + rng.range(-0.002, 0.002),
        z - 0.092 + rng.range(-0.003, 0.003),
      ],
    });
  }
}

/** A brick floor with nothing on it. */
function deck(p: Pieces, box: Box, rng: Rng): void {
  const { x, z, w, d, h } = box;
  // A finger's width proud of the ground it covers, so no lawn shows in the crack.
  const front = z + d / 2 + 0.03;
  p.box(w - 0.03, h - 0.003, d - 0.03, {
    colour: RED_BRICK,
    pattern: LAID,
    at: [x, h / 2 - 0.0015, z - 0.015],
  });
  nosing(p, x - w / 2, x + w / 2, front, h, rng);
}

/** A slatted wooden bench, facing the street. */
function bench(p: Pieces, { x, z, w, d }: Box, y: number): void {
  const wood = (l: number): number => new THREE.Color(OAK).offsetHSL(0, 0, l).getHex();
  const seat = 0.43;
  for (let i = 0; i < 5; i++)
    p.box(w - 0.06, 0.026, 0.074, {
      colour: wood(0.02 * (i % 2)),
      at: [x, y + seat, z + d / 2 - 0.06 - i * 0.088],
    });
  const back = z - d / 2 + 0.07;
  const n = 13;
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    const h = 0.4 + 0.07 * (1 - u * u);
    p.box(0.05, h, 0.018, {
      colour: wood(0.015 * (i % 3)),
      at: [x + u * (w / 2 - 0.1), y + seat + 0.03 + h / 2, back],
      turn: [-0.13, 0, 0],
    });
    if (i === n - 1) continue;
    const next = ((i + 1) / (n - 1)) * 2 - 1;
    const top = (v: number): number => y + seat + 0.44 + 0.07 * (1 - v * v);
    board(
      p,
      [x + u * (w / 2 - 0.05), top(u)],
      [x + next * (w / 2 - 0.05), top(next)],
      0.07,
      0.036,
      back - 0.03,
      wood(0.01),
    );
  }
  for (const s of [-1, 1]) {
    const lx = x + s * (w / 2 - 0.05);
    p.box(0.055, seat + 0.24, 0.055, {
      colour: wood(0),
      at: [lx, y + (seat + 0.24) / 2, z + d / 2 - 0.05],
    });
    p.box(0.055, seat + 0.46, 0.055, { colour: wood(0), at: [lx, y + (seat + 0.46) / 2, back] });
    p.box(0.075, 0.03, d - 0.04, { colour: wood(0.02), at: [lx, y + seat + 0.25, z] });
  }
  p.box(w - 0.1, 0.07, 0.025, { colour: wood(0), at: [x, y + seat - 0.05, z + d / 2 - 0.05] });
}

/** A pot with a clipped evergreen in it, dry under the roof. */
function pot(p: Pieces, x: number, y: number, z: number, big: number): void {
  p.post(0.15 * big, 0.2 * big, 0.32 * big, { colour: 0x2a2c2f, at: [x, y + 0.16 * big, z] }, 16);
  p.post(0.215 * big, 0.215 * big, 0.04, { colour: 0x33363a, at: [x, y + 0.32 * big, z] }, 16);
  const rng = new Rng(`pot${x}`);
  for (let i = 0; i < 46; i++) {
    const a = rng.range(0, Math.PI * 2);
    const up = rng.next();
    const r = 0.17 * big * Math.sqrt(1 - up * 0.92);
    p.add(new THREE.ConeGeometry(0.03, 0.16, 4), {
      colour: [0x2c5738, 0x376644, 0x244a30][i % 3] as number,
      at: [x + Math.cos(a) * r, y + 0.34 * big + up * 0.44 * big, z + Math.sin(a) * r],
      turn: [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7],
    });
  }
}

/** Old brick, with a stepped top and a lump of snow on it. */
function chimney(p: Pieces, x: number, z: number, from: number, top: number, w: number): void {
  p.box(w, top - from, w * 0.8, { colour: 0x9a5a48, pattern: BRICK, at: [x, (top + from) / 2, z] });
  p.box(w + 0.09, 0.16, w * 0.8 + 0.09, {
    colour: 0x8a5040,
    pattern: BRICK,
    at: [x, top - 0.2, z],
  });
  p.box(w * 0.62, 0.06, w * 0.5, { colour: BLACK, at: [x, top + 0.01, z] });
  for (const s of [-1, 1])
    p.soft(
      w * 0.24,
      0.12,
      w * 0.8,
      0.05,
      { colour: WHITE, at: [x + s * w * 0.38, top + 0.045, z] },
      4,
    );
}

/** A round white pipe down a corner, with its two bends at the top. */
function spout(p: Pieces, [x, z]: Spot, from: number, out: number, foot: number): void {
  const r = 0.042;
  const o = { colour: TRIM };
  p.post(r, r, from - 0.5 - foot, { ...o, at: [x, (from - 0.5 + foot) / 2, z] }, 8);
  p.post(
    r,
    r,
    Math.hypot(0.5, out) + 0.05,
    { ...o, at: [x, from - 0.25, z + out / 2], turn: [Math.atan2(out, 0.5), 0, 0] },
    8,
  );
}

/** The bay window on the side: three tall windows across, one on each slant, and panels under them. */
function bay(p: Pieces, lit: Pieces, box: Box, glows: Glow[]): void {
  const wall = box.x - box.w / 2;
  const out = box.x + box.w / 2;
  const [z0, z1] = [box.z + box.d / 2, box.z - box.d / 2];
  const slant = 0.66;
  const outline = (by: number): [At, At, At, At] => [
    [wall, 0, z0 + by],
    [out + by, 0, z0 - slant + by * 0.45],
    [out + by, 0, z1 + slant - by * 0.45],
    [wall, 0, z1 - by],
  ];
  /** A flat layer in the shape of the bay, swelled out a little. */
  const layer = (by: number, from: number, to: number, colour: number, pattern?: number): void => {
    const g = cut(
      outline(by).map(([x, , z]): Spot => [x, -z]),
      to - from,
    );
    g.rotateX(-Math.PI / 2);
    p.add(g, { colour, at: [0, from, 0], ...(pattern !== undefined && { pattern }) });
  };
  layer(0.03, -0.1, 0.36, STONE);
  layer(0, 0.3, 3.2, PAINT);
  layer(0.05, 0.36, 0.5, TRIM);
  layer(0.055, 1.12, 1.22, TRIM);
  layer(0.05, 2.98, 3.06, TRIM);
  layer(0.05, 3.2, 3.42, TRIM);
  layer(0.2, 3.42, 3.5, TRIM);
  layer(0.27, 3.5, 3.62, TRIM);
  const edge = outline(0);
  for (let i = 0; i < 3; i++) {
    const [a, b] = [edge[i] as At, edge[i + 1] as At];
    const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
    // Out from the house, whichever way the wall runs.
    const turn = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    stand(p, lit, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2, turn);
    const n = i === 1 ? 3 : 1;
    const each = long / n;
    for (let k = 0; k < n; k++) {
      const x = -long / 2 + (k + 0.5) * each;
      const w = Math.min(0.52, each - 0.22);
      sash(p, lit, { x, y: 2.1, w, h: 1.62, plain: true });
      p.box(w + 0.02, 0.44, 0.02, { colour: SHADY, at: [x, 0.81, 0.006] });
      p.box(w - 0.08, 0.34, 0.034, { colour: TRIM, at: [x, 0.81, 0.012] });
      p.box(0.15, 0.15, 0.05, { colour: PAINT, at: [x, 0.81, 0.02], turn: [0, 0, Math.PI / 4] });
      if (k) p.box(0.1, 2.7, 0.06, { colour: TRIM, at: [x - each / 2, 1.72, 0.02] });
    }
    for (const s of [-1, 1])
      p.box(0.1, 2.75, 0.07, { colour: TRIM, at: [(s * long) / 2 - s * 0.04, 1.75, 0.015] });
    // Little teeth along under the eave.
    const teeth = Math.round(long / 0.13);
    for (let k = 0; k < teeth; k++)
      p.box(0.055, 0.09, 0.12, {
        colour: TRIM,
        at: [-long / 2 + ((k + 0.5) * long) / teeth, 3.36, 0.1],
      });
    if (i === 1) glows.push({ x: out + 0.3, y: 2.1, z: box.z, colour: 0xffb765, size: 2.6 });
  }
  p.frame = lit.frame = new THREE.Matrix4();
  // A low roof that leans back against the wall.
  const rim = outline(0.27).map(([x, , z]): At => [x, 3.62, z]) as [At, At, At, At];
  const peak: [At, At] = [
    [wall, 4.16, z0 - 0.75],
    [wall, 4.16, z1 + 0.75],
  ];
  const faces: Slope[] = [
    [peak[0], peak[0], rim[0], rim[1]],
    [peak[0], peak[1], rim[1], rim[2]],
    [peak[1], peak[1], rim[2], rim[3]],
  ];
  faces.forEach((f, i) => {
    slab(p, f, 0.03);
    quilt(p, f, { deep: 0.13, bare: 0.1, ragged: 0.08, seed: 20 + i });
  });
}

/** Builds all of it, in the yard's own metres. Returns the top of a chimney with a fire under it. */
export function townHall(p: Pieces, lit: Pieces, yard: Yard, glows: Glow[]): THREE.Vector3 {
  const { house } = yard.boxes;
  const [wing, side, seat] = yard.blocks as unknown as [Box, Box, Box];
  const [patio, stoop] = yard.decks as unknown as [Box, Box];
  const posts = yard.posts.filter((c) => c.kind === 'column');
  const tall = posts.filter((c) => c.h > 4);
  const short = posts.filter((c) => c.h <= 4);
  const home = new THREE.Matrix4();
  const mid = house.x;
  const half = house.w / 2;
  const front = house.z + house.d / 2;
  const back = house.z - house.d / 2;
  const rng = new Rng('hall');
  const first = tall[0] as Yard['posts'][number];
  const last = tall.at(-1) as Yard['posts'][number];

  // The tall part: walls, a stone foot, and boards up the corners.
  p.box(house.w, HIGH.eave, house.d, {
    colour: PAINT,
    pattern: BOARDS,
    at: [mid, HIGH.eave / 2, house.z],
  });
  p.box(house.w + 0.05, 0.3, house.d + 0.05, { colour: STONE, at: [mid, 0.13, house.z] });
  for (const s of [-1, 1])
    for (const z of [front, back])
      p.box(0.2, HIGH.eave, 0.2, {
        colour: TRIM,
        at: [mid + s * (half - 0.07), HIGH.eave / 2, z + (z === front ? -0.07 : 0.07)],
      });
  const pitch = (house.h - HIGH.eave) / half;
  const point: Spot[] = [
    [-half, HIGH.eave],
    [half, HIGH.eave],
    [0, house.h],
  ];
  for (const [z, turn] of [
    [front, 0],
    [back, Math.PI],
  ] as const) {
    stand(p, lit, mid, z, turn);
    p.add(cut(point, 0), { colour: PAINT, pattern: BOARDS });
  }
  p.frame = lit.frame = home;

  // Its roof, with a red strip showing under the snow.
  const reach = half + HIGH.side;
  const eave = house.h - pitch * reach;
  const [gz, bz] = [front + HIGH.front, back - 0.4];
  for (const s of [-1, 1]) {
    const slope: Slope = [
      [mid, house.h, gz],
      [mid, house.h, bz],
      [mid + s * reach, eave, gz],
      [mid + s * reach, eave, bz],
    ];
    slab(p, slope);
    quilt(p, slope, { deep: 0.2, bare: 0.75, seed: 3 + s });
    // The gutter.
    p.box(0.1, 0.11, gz - bz, {
      colour: TRIM,
      at: [mid + s * (reach + 0.03), eave - 0.01, (gz + bz) / 2],
    });
  }
  p.box(house.w + 0.06, 0.2, house.d, {
    colour: TRIM,
    at: [mid, HIGH.eave - 0.42, house.z - 0.02],
  });

  // The boards up each side of the point, and the cut trim that fills it.
  stand(p, lit, mid, gz, 0);
  const drop = (y: number): number => (house.h - y) / pitch;
  for (const s of [-1, 1]) {
    board(p, [0, house.h - 0.17], [s * reach, eave - 0.17], 0.27, 0.06, -0.02);
    board(p, [0, house.h - 0.03], [s * (reach + 0.03), eave - 0.05], 0.09, 0.12, -0.01);
  }
  const truss = 8.8;
  const span = drop(truss) - 0.28;
  p.box(span * 2, 0.17, 0.07, { colour: TRIM, at: [0, truss, -0.08] });
  p.box(0.12, house.h - 0.2 - truss, 0.1, {
    colour: TRIM,
    at: [0, (house.h - 0.2 + truss) / 2, -0.06],
  });
  p.box(0.17, 0.12, 0.14, { colour: TRIM, at: [0, house.h - 1.0, -0.06] });
  p.box(0.09, 0.42, 0.09, { colour: TRIM, at: [0, house.h + 0.14, -0.02] });
  p.ball(0.07, { colour: TRIM, at: [0, house.h + 0.4, -0.02] }, 12);
  fan(p, [0, truss + 0.08], -0.1, 0.96, 0.06, Math.PI - 0.06, 13);
  const down = Math.PI / 2 - Math.atan(pitch);
  fan(p, [0, house.h - 0.4], -0.1, 0.84, -Math.PI / 2 - down * 0.96, -Math.PI / 2 + down * 0.96, 9);
  for (const s of [-1, 1]) {
    const lean = Math.atan(pitch);
    const x = s * (span - 0.08);
    const [a, b] = s < 0 ? [0.05, lean * 0.98] : [Math.PI - lean * 0.98, Math.PI - 0.05];
    fan(p, [x, truss + 0.08], -0.1, 0.66, a, b, 4);
    // Under the beam, a board with bites out of it.
    const bites: Spot[] = [[0, 0]];
    for (let i = 0; i < 3; i++)
      for (let k = 0; k <= 6; k++) {
        const t = (i + k / 6) / 3;
        bites.push([t * span * 0.62, -0.3 * (1 - t) - 0.02 + 0.075 * Math.sin((k / 6) * Math.PI)]);
      }
    bites.push([span * 0.62, 0]);
    p.add(cut(bites, 0.035), {
      colour: TRIM,
      at: [s * span, truss - 0.06, s < 0 ? -0.1 : -0.065],
      scale: [-s, 1, 1],
    });
  }

  // The front they added: floor, columns, balcony, beam and gable.
  p.frame = lit.frame = home;
  deck(p, patio, rng);
  for (const c of tall) column(p, c.x, c.z, patio.h, c.h, 0.205);
  const cz = first.z;
  const depth = cz - front;
  p.box(last.x - first.x + 0.2, 0.05, depth + 0.1, {
    colour: SHADY,
    pattern: PLANKS,
    at: [mid, BALCONY.under + 0.02, front + depth / 2],
  });
  p.box(last.x - first.x + 0.2, 0.05, depth + 0.1, {
    colour: 0x9aa1a6,
    at: [mid, BALCONY.floor - 0.02, front + depth / 2],
  });
  tall.slice(1).forEach((c, i) => {
    const from = tall[i] as Yard['posts'][number];
    fascia(p, from.x + 0.12, c.x - 0.12, cz);
    railing(p, from.x + 0.17, c.x - 0.17, cz);
  });
  for (const [c, s] of [
    [first, -1],
    [last, 1],
  ] as const) {
    stand(p, lit, c.x, front + depth / 2, (s * Math.PI) / 2);
    fascia(p, -depth / 2, depth / 2 - 0.12, 0);
    railing(p, -depth / 2 + 0.02, depth / 2 - 0.17, 0);
    p.box(depth, BEAM.to - BEAM.from, 0.4, {
      colour: PAINT,
      at: [0, (BEAM.from + BEAM.to) / 2, 0],
    });
    p.box(depth, 0.1, 0.54, { colour: TRIM, at: [0, BEAM.to - 0.05, 0] });
  }
  p.frame = lit.frame = home;
  const beamW = last.x - first.x + 0.5;
  const face = cz + 0.23;
  p.box(beamW, BEAM.to - BEAM.from, 0.46, {
    colour: PAINT,
    at: [mid, (BEAM.from + BEAM.to) / 2, cz],
  });
  p.box(beamW + 0.05, 0.05, 0.52, { colour: TRIM, at: [mid, BEAM.from + 0.03, cz] });
  p.box(beamW + 0.16, 0.09, 0.64, { colour: TRIM, at: [mid, BEAM.to - 0.04, cz] });
  p.box(beamW - 0.2, 0.05, depth, {
    colour: SHADY,
    pattern: PLANKS,
    at: [mid, BEAM.from + 0.06, front + depth / 2],
  });
  const lap = beamW / 2 + GABLE.over;
  const [low, gx] = [GABLE.top - GABLE.slope * lap, face + GABLE.over];
  stand(p, lit, mid, face, 0);
  const up = (x: number): number => GABLE.top - 0.09 - GABLE.slope * Math.abs(x);
  p.add(
    cut(
      [
        [-beamW / 2, BEAM.to],
        [beamW / 2, BEAM.to],
        [beamW / 2, up(beamW / 2)],
        [0, up(0)],
        [-beamW / 2, up(beamW / 2)],
      ],
      0,
    ),
    { colour: PAINT, pattern: BOARDS, at: [0, 0, -0.06] },
  );
  p.box(beamW, 0.13, 0.07, { colour: TRIM, at: [0, BEAM.to + 0.08, -0.03] });
  for (const s of [-1, 1]) {
    // Wide flat boards up inside the point, then the ones on the roof's own edge.
    board(p, [0, up(0) - 0.14], [(s * beamW) / 2, up(beamW / 2) - 0.14], 0.28, 0.05, -0.03);
    board(p, [0, GABLE.top - 0.13], [s * lap, low - 0.13], 0.2, 0.06, GABLE.over - 0.03);
    board(p, [0, GABLE.top - 0.03], [s * (lap + 0.03), low - 0.04], 0.07, 0.11, GABLE.over - 0.02);
  }
  p.ball(0.055, { colour: 0x6c5a52, at: [0, GABLE.top + 0.14, GABLE.over - 0.05] }, 10);
  // Who it belongs to.
  const signY = (BEAM.from + BEAM.to) / 2 + 0.005;
  p.box(3.06, 0.52, 0.04, { colour: BLACK, at: [0, signY, 0.03] });
  p.box(3, 0.46, 0.05, { colour: 0xf1efe6, at: [0, signY, 0.032] });
  words(p, "WILLIAMSON'S LANDING", [0, signY + 0.125], 0.125, 0.06);
  words(p, 'TOWN HALL', [0, signY - 0.085], 0.19, 0.06);
  p.frame = lit.frame = home;
  for (const s of [-1, 1]) {
    const slope: Slope = [
      [mid, GABLE.top, gx],
      [mid, GABLE.top, front - 0.05],
      [mid + s * lap, low, gx],
      [mid + s * lap, low, front - 0.05],
    ];
    slab(p, slope, 0.06);
    quilt(p, slope, { deep: 0.2, bare: 0.3, ragged: 0.16, seed: 9 + s });
    p.box(0.09, 0.1, gx - front, {
      colour: TRIM,
      at: [mid + s * (lap + 0.03), low - 0.02, (gx + front) / 2],
    });
    spout(p, [mid + s * (half + 0.02), front + 0.06], low, 0.02, 0.2);
  }

  // Its front wall, under and over the balcony.
  stand(p, lit, mid, front, 0);
  const way = yard.path.x - mid;
  door(p, lit, way, patio.h, { over: true, wreath: true });
  for (const x of [seat.x - mid, 2.28]) sash(p, lit, { x, y: 1.98, w: 0.8, h: 1.72 });
  for (const x of [-2.2, 2.2]) sash(p, lit, { x, y: 4.72, w: 0.72, h: 1.28, dim: x > 0 });
  // The balcony's door has a screen on it, with curly corners.
  const [bw, by, bh] = [0.84, BALCONY.floor, 1.56];
  for (const s of [-1, 1])
    p.box(0.13, bh + 0.04, 0.05, { colour: TRIM, at: [s * (bw / 2 + 0.065), by + bh / 2, 0.025] });
  p.box(bw + 0.4, 0.09, 0.09, { colour: TRIM, at: [0, by + bh + 0.05, 0.04] });
  lit.box(bw, bh, 0.004, { colour: 0xb98a58, at: [0, by + bh / 2, 0.006] });
  for (let i = 0; i < 8; i++)
    lit.box(bw / 8, bh, 0.003, {
      colour: i % 2 ? 0xc89a68 : 0xae8152,
      at: [-bw / 2 + ((i + 0.5) * bw) / 8, by + bh / 2, 0.01],
    });
  for (const [w, h, x, y] of [
    [0.07, bh, -bw / 2 + 0.035, bh / 2],
    [0.07, bh, bw / 2 - 0.035, bh / 2],
    [bw, 0.08, 0, 0.04],
    [bw, 0.07, 0, 0.66],
    [bw, 0.07, 0, bh - 0.035],
    [0.03, bh, 0, bh / 2],
  ] as const)
    p.box(w, h, 0.03, { colour: TRIM, at: [x, by + y, 0.03] });
  for (const s of [-1, 1])
    for (const y of [0.13, 0.57, 0.78, bh - 0.16])
      p.add(new THREE.TorusGeometry(0.075, 0.014, 5, 14), {
        colour: TRIM,
        at: [s * (bw / 2 - 0.13), by + y, 0.03],
      });
  // A letter box, a plaque and a bell by the front door.
  p.box(0.16, 0.36, 0.09, { colour: BLACK, at: [way + 0.86, patio.h + 1.32, 0.05] });
  p.box(0.22, 0.13, 0.02, { colour: 0x5a3a30, at: [way + 0.88, patio.h + 1.68, 0.02] });
  p.box(0.05, 0.09, 0.02, { colour: 0x3a3e42, at: [way + 0.69, patio.h + 1.12, 0.02] });
  p.frame = lit.frame = home;
  glows.push({ x: seat.x, y: 2, z: front + 0.3, colour: 0xffb765, size: 2.4 });
  glows.push({ x: mid + 2.28, y: 2, z: front + 0.3, colour: 0xffb765, size: 2.4 });
  glows.push({ x: yard.path.x, y: 1.9, z: front + 0.3, colour: 0xffc27a, size: 1.7 });
  // The lantern hanging in the middle.
  const [lx, ly, lz] = [mid, 2.84, front + depth * 0.62];
  p.post(
    0.008,
    0.008,
    BALCONY.under - ly - 0.17,
    { colour: BLACK, at: [lx, (BALCONY.under + ly + 0.17) / 2, lz] },
    5,
  );
  p.add(new THREE.ConeGeometry(0.14, 0.11, 6), { colour: BLACK, at: [lx, ly + 0.2, lz] });
  p.post(0.09, 0.11, 0.025, { colour: BLACK, at: [lx, ly - 0.15, lz] }, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    p.post(
      0.007,
      0.007,
      0.3,
      { colour: BLACK, at: [lx + Math.sin(a) * 0.11, ly, lz + Math.cos(a) * 0.11] },
      4,
    );
  }
  lit.post(0.09, 0.105, 0.27, { colour: 0xffdfa4, at: [lx, ly, lz] }, 6);
  glows.push({ x: lx, y: ly, z: lz + 0.1, colour: 0xffb765, size: 2.1 });
  bench(p, seat, patio.h);
  pot(p, last.x - 0.9, patio.h, front + 0.42, 1.05);
  pot(p, last.x - 0.42, patio.h, front + 0.5, 0.85);
  // The bottom step, in the same brick.
  const { steps } = yard;
  if (steps) {
    const long = steps.topM;
    p.box(steps.w - 0.02, steps.riseM - 0.003, long - 0.02, {
      colour: RED_BRICK,
      pattern: LAID,
      at: [steps.x, steps.riseM / 2 - 0.0015, steps.z - long / 2 - 0.01],
    });
    nosing(p, steps.x - steps.w / 2, steps.x + steps.w / 2, steps.z, steps.riseM, rng);
  }

  // The right-hand side: a bay, and windows up and down.
  bay(p, lit, side, glows);
  stand(p, lit, mid + half, house.z, Math.PI / 2);
  for (const z of [-6.2, -8.2, -10.4])
    sash(p, lit, { x: house.z - z, y: 5.15, w: 0.78, h: 1.66, dim: z < -9 });
  sash(p, lit, { x: house.z + 11, y: 1.95, w: 0.78, h: 1.66, dim: true });
  p.frame = lit.frame = home;

  // The wing.
  const zw = wing.z + wing.d / 2;
  const wl = wing.x - wing.w / 2;
  const wr = wing.x + wing.w / 2;
  p.box(wing.w, WING.eave, wing.d, {
    colour: PAINT,
    pattern: BOARDS,
    at: [wing.x, WING.eave / 2, wing.z],
  });
  p.box(wing.w + 0.05, 0.3, wing.d + 0.05, { colour: STONE, at: [wing.x, 0.13, wing.z] });
  for (const z of [zw - 0.07, wing.z - wing.d / 2 + 0.07])
    p.box(0.18, WING.eave, 0.18, { colour: TRIM, at: [wl + 0.06, WING.eave / 2, z] });
  p.box(wing.w, 0.22, 0.05, { colour: TRIM, at: [wing.x, WING.eave - 0.4, zw + 0.02] });
  const lean = (wing.h - WING.eave) / (wing.d / 2);
  const far = wing.d / 2 + WING.over;
  const wingLow = wing.h - lean * far;
  // Its ridge runs on until it meets the tall roof.
  const meets = mid - (house.h - wing.h) / pitch + 0.15;
  for (const s of [1, -1]) {
    const slope: Slope = [
      [wl - 0.4, wing.h, wing.z],
      [meets, wing.h, wing.z],
      [wl - 0.4, wingLow, wing.z + s * far],
      [meets, wingLow, wing.z + s * far],
    ];
    slab(p, slope);
    quilt(p, slope, { deep: 0.19, bare: 1.35, ragged: 0.5, seed: 14 + s });
    p.box(wing.w + 0.4, 0.11, 0.1, {
      colour: TRIM,
      at: [wing.x - 0.2, wingLow - 0.01, wing.z + s * (far + 0.03)],
    });
  }
  stand(p, lit, wl, wing.z, -Math.PI / 2);
  p.add(
    cut(
      [
        [-wing.d / 2, WING.eave],
        [wing.d / 2, WING.eave],
        [0, wing.h],
      ],
      0,
    ),
    { colour: PAINT, pattern: BOARDS },
  );
  for (const s of [-1, 1])
    board(p, [0, wing.h - 0.14], [s * far, wingLow - 0.14], 0.22, 0.05, 0.38);
  for (const [x, y] of [
    [-1.4, 4.75],
    [1.4, 4.75],
    [-1.4, 1.75],
  ] as const)
    sash(p, lit, { x, y, w: 0.74, h: 1.45, dim: y > 3 });
  p.frame = lit.frame = home;

  // Three windows in one frame upstairs, and what's on the porch.
  stand(p, lit, 0, zw, 0);
  const three = { x: -5.1, y: 4.82, w: 0.56, h: 1.16, gap: 0.74 };
  p.box(three.gap * 3 + 0.1, three.h + 0.16, 0.035, {
    colour: TRIM,
    at: [three.x, three.y, 0.012],
  });
  p.box(three.gap * 3 + 0.36, 0.16, 0.05, {
    colour: TRIM,
    at: [three.x, three.y + three.h / 2 + 0.12, 0.025],
  });
  p.box(three.gap * 3 + 0.44, 0.05, 0.12, {
    colour: TRIM,
    at: [three.x, three.y + three.h / 2 + 0.22, 0.05],
  });
  p.box(three.gap * 3 + 0.36, 0.07, 0.12, {
    colour: TRIM,
    at: [three.x, three.y - three.h / 2 - 0.1, 0.05],
  });
  p.soft(
    three.gap * 3 + 0.3,
    0.09,
    0.12,
    0.04,
    { colour: WHITE, at: [three.x, three.y - three.h / 2 - 0.035, 0.085] },
    4,
  );
  const inset = new THREE.Matrix4().makeTranslation(0, 0, 0.03);
  p.frame = lit.frame = p.frame.clone().multiply(inset);
  for (const s of [-1, 0, 1])
    sash(p, lit, {
      x: three.x + s * three.gap,
      y: three.y,
      w: three.w,
      h: three.h,
      panes: true,
      plain: true,
    });
  stand(p, lit, 0, zw, 0);
  const [, up2] = yard.legs;
  const wx = up2?.x ?? wing.x;
  door(p, lit, wx, stoop.h, { over: false, wreath: false, w: 0.88 });
  sash(p, lit, { x: wx - 1.42, y: 1.78, w: 0.78, h: 1.5 });
  sash(p, lit, { x: wx + 1.5, y: 1.78, w: 0.6, h: 1.5 });
  // The notice board, with a few papers pinned up.
  const nx = wl + 1.65;
  p.box(1.12, 0.98, 0.07, { colour: 0x4a2620, at: [nx, 1.68, 0.035] });
  p.box(1.24, 0.06, 0.16, { colour: 0x5c2f27, at: [nx, 2.2, 0.07] });
  p.box(1, 0.86, 0.02, { colour: 0x8a6a4c, at: [nx, 1.68, 0.07] });
  for (const [x, y, w, h, colour] of [
    [-0.27, 0.14, 0.22, 0.29, 0xe8e6dc],
    [0.02, 0.17, 0.2, 0.26, 0xeceadf],
    [0.3, 0.1, 0.24, 0.34, 0xd8dfd6],
    [-0.22, -0.23, 0.3, 0.21, 0xf0e3b4],
    [0.12, -0.2, 0.2, 0.27, 0xefeeea],
  ] as const)
    p.box(w, h, 0.004, { colour, at: [nx + x, 1.68 + y, 0.083] });
  // A lamp by its door.
  p.box(0.07, 0.2, 0.03, { colour: BLACK, at: [wx - 0.82, 1.98, 0.015] });
  p.add(new THREE.ConeGeometry(0.075, 0.08, 6), { colour: BLACK, at: [wx - 0.82, 2.16, 0.11] });
  lit.post(0.035, 0.055, 0.15, { colour: 0xffdfa4, at: [wx - 0.82, 2.04, 0.11] }, 6);
  p.frame = lit.frame = home;
  glows.push({ x: wx - 0.82, y: 2.04, z: zw + 0.2, colour: 0xffb765, size: 1.4 });
  glows.push({ x: wx - 1.42, y: 1.8, z: zw + 0.3, colour: 0xffb765, size: 2 });
  glows.push({ x: three.x, y: three.y, z: zw + 0.3, colour: 0xffb765, size: 2 });

  // Its porch: brick floor, three short columns, and a lean-to roof.
  deck(p, stoop, rng);
  for (const c of short) column(p, c.x, c.z, stoop.h, c.h, 0.145);
  const pz = (short[0] as Yard['posts'][number]).z;
  const edge = pz + 0.56;
  const [pl, pr] = [wl - 0.1, wr];
  p.box(pr - pl, WING.porchLow - WING.beam, 0.32, {
    colour: TRIM,
    at: [(pl + pr) / 2, (WING.porchLow + WING.beam) / 2, pz],
  });
  p.box(0.32, WING.porchLow - WING.beam, pz - zw, {
    colour: TRIM,
    at: [pl + 0.3, (WING.porchLow + WING.beam) / 2, (pz + zw) / 2],
  });
  p.box(pr - pl, 0.04, pz - zw, {
    colour: SHADY,
    pattern: PLANKS,
    at: [(pl + pr) / 2, WING.beam + 0.12, (pz + zw) / 2],
  });
  const lid: Slope = [
    [pl - 0.12, WING.porchHigh, zw],
    [pr + 0.05, WING.porchHigh, zw],
    [pl - 0.12, WING.porchLow, edge],
    [pr + 0.05, WING.porchLow, edge],
  ];
  slab(p, lid, 0.06);
  quilt(p, lid, { deep: 0.24, bare: 0.42, ragged: 0.2, seed: 31 });
  p.box(pr - pl + 0.2, 0.15, 0.04, {
    colour: TRIM,
    at: [(pl + pr) / 2, WING.porchLow - 0.06, edge],
  });
  stand(p, lit, pl + 0.14, (zw + edge) / 2, -Math.PI / 2);
  const w = (edge - zw) / 2;
  p.add(
    cut(
      [
        [-w, WING.porchLow - 0.1],
        [w, WING.porchLow - 0.1],
        [w, WING.porchLow],
        [-w, WING.porchHigh],
      ],
      0,
    ),
    { colour: PAINT, pattern: BOARDS },
  );
  p.frame = lit.frame = home;

  chimney(p, wl + 2.7, wing.z - 0.1, wing.h - 0.8, wing.h + 1.05, 0.62);
  chimney(p, mid, back + 4.2, house.h - 0.9, house.h + 1.3, 0.8);
  return new THREE.Vector3(wl + 2.7, wing.h + 1.15, wing.z - 0.1);
}

const FLAG = { long: 1.85, tall: 1.05, red: 0xb22a35, white: 0xf0f1f2, blue: 0x2a3a68 };

/** A tall steel pole with the flag up, stirring in the wind. */
export function flagpole(p: Pieces, h: number, r: number, deep: number): void {
  p.post(r, r * 0.45, h, { colour: STEEL, at: [0, h / 2, 0] }, 14);
  p.post(r * 1.75, r * 1.6, 0.05, { colour: STEEL, at: [0, deep * 0.5 + 0.06, 0] }, 14);
  p.post(r * 1.12, r * 1.12, 0.03, { colour: 0x868e96, at: [0, 3.4, 0] }, 14);
  p.post(r * 0.62, r * 0.62, 0.07, { colour: 0x7d858d, at: [0, h + 0.02, 0] }, 12);
  p.ball(0.095, { colour: GOLD, at: [0, h + 0.14, 0] }, 16);
  // The rope, and the cleat it's tied off on.
  p.post(0.007, 0.007, h - 1.5, { colour: 0xd8dadb, at: [r + 0.045, h / 2 + 0.65, 0.02] }, 4);
  p.box(0.03, 0.17, 0.03, { colour: 0x6f777f, at: [r + 0.02, 1.36, 0] });
  // Snow blown up against the foot of it.
  p.ball(0.34, { colour: WHITE, at: [-0.03, deep - 0.06, 0.02], scale: [1, 0.4, 1] }, 18);
  const top = h - 0.18;
  const { long, tall } = FLAG;
  /** Where a spot on the cloth is: it sags a bit further out, and ripples. */
  const at = (u: number, v: number): THREE.Vector3 =>
    new THREE.Vector3(
      r * 0.5 + 0.03 + u * long * (1 - 0.1 * u),
      top - v * tall - 0.42 * u ** 1.6 - 0.03 * Math.sin(u * 7 + v * 2),
      0.15 * u ** 0.7 * Math.sin(u * 7.4 - v * 1.7 + 0.4) + 0.12 * u,
    );
  const cloth = (u0: number, u1: number, v0: number, v1: number, colour: number, out = 0): void => {
    const n = Math.max(1, Math.round((u1 - u0) * 22));
    for (const side of [1, -1]) {
      const pos: number[] = [];
      const index: number[] = [];
      for (let i = 0; i <= n; i++)
        for (const v of [v0, v1]) {
          const q = at(u0 + ((u1 - u0) * i) / n, v);
          pos.push(q.x, q.y, q.z + side * (0.002 + out));
        }
      for (let i = 0; i < n; i++) {
        const k = i * 2;
        if (side > 0) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        else index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      p.add(g, { colour });
    }
  };
  const canton = 0.4;
  for (let i = 0; i < 13; i++)
    cloth(i < 7 ? canton : 0, 1, i / 13, (i + 1) / 13, i % 2 ? FLAG.white : FLAG.red);
  cloth(0, canton, 0, 7 / 13, FLAG.blue);
  for (let row = 0; row < 9; row++)
    for (let i = 0; i < (row % 2 ? 5 : 6); i++) {
      const u = ((i + (row % 2 ? 1 : 0.5)) / 6) * canton;
      const v = ((row + 0.7) / 9.4) * (7 / 13);
      cloth(u - 0.009, u + 0.009, v - 0.014, v + 0.014, FLAG.white, 0.004);
    }
}

/** One of the little painted posts that stand along the street, with something to read on it. */
export function marker(p: Pieces, h: number, r: number): void {
  const cream = 0xe3d49a;
  p.box(r * 1.5, h - 0.24, r * 1.5, { colour: cream, at: [0, (h - 0.24) / 2, 0] });
  p.box(r * 2.05, 0.05, r * 2.05, { colour: cream, at: [0, h - 0.22, 0] });
  p.box(r * 1.7, 0.05, r * 1.7, { colour: cream, at: [0, h - 0.17, 0] });
  p.add(new THREE.ConeGeometry(r * 1.2, 0.16, 4), {
    colour: cream,
    at: [0, h - 0.07, 0],
    turn: [0, Math.PI / 4, 0],
  });
  p.add(new THREE.ConeGeometry(r * 1.12, 0.12, 4), {
    colour: WHITE,
    at: [0, h - 0.025, 0],
    turn: [0, Math.PI / 4, 0],
  });
  p.box(0.3, 0.38, 0.014, { colour: 0xe9ebea, at: [0, h - 0.5, r * 0.75 + 0.008] });
  for (let i = 0; i < 8; i++)
    p.box(i % 4 === 3 ? 0.13 : 0.23, 0.011, 0.004, {
      colour: 0x6d7377,
      at: [i % 4 === 3 ? -0.05 : 0, h - 0.37 - i * 0.034, r * 0.75 + 0.017],
    });
}

/** An old birch whose twigs hang down in long strings, bare for the winter. */
export function birch(p: Pieces, h: number, r: number): void {
  const rng = new Rng('birch');
  const up = new THREE.Vector3(0, 1, 0);
  /** A length of branch or twig from one spot to another. */
  const limb = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    r0: number,
    r1: number,
    colour: number,
    sides: number,
    bark = false,
  ): void => {
    const way = b.clone().sub(a);
    const len = way.length();
    const e = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(up, way.normalize()),
      'YXZ',
    );
    const o = {
      colour,
      at: a.clone().lerp(b, 0.5).toArray(),
      turn: [e.x, e.y, e.z] as At,
      snow: 0.8,
    };
    p.post(r0, r1, len * 1.02, bark ? { ...o, pattern: BARK } : o, sides);
  };
  const pale = 0xc9c6bd;
  // The trunk leans one way and then the other.
  const trunk = [0, 0.16, 0.36, 0.56, 0.76, 0.93].map(
    (t, i) => new THREE.Vector3(Math.sin(i * 1.7) * 0.13, t * h, Math.cos(i * 2.1) * 0.1 - 0.1),
  );
  trunk.slice(1).forEach((b, i) => {
    const t = i / 5;
    limb(
      trunk[i] as THREE.Vector3,
      b,
      r * (1.25 - t * 1.05),
      r * (1.04 - t * 1.05),
      i ? pale : 0xaaa59b,
      10,
      true,
    );
  });
  for (let i = 0; i < 26; i++) {
    const t = rng.range(0.12, 0.7);
    const k = Math.min(4, Math.floor(t * 5));
    const on = (trunk[k] as THREE.Vector3).clone().lerp(trunk[k + 1] as THREE.Vector3, t * 5 - k);
    const a = rng.range(0, 6.3);
    const rr = r * (1.2 - t * 1.02);
    p.box(rng.range(0.08, 0.2), rng.range(0.012, 0.05), 0.03, {
      colour: 0x3c3834,
      at: [on.x + Math.sin(a) * rr * 0.93, on.y, on.z + Math.cos(a) * rr * 0.93],
      turn: [0, a, 0],
    });
  }
  const twig = 0x6d5850;
  const hang = (from: THREE.Vector3, long: number): void => {
    let a = from;
    const sway = rng.range(0, 6.3);
    const parts = 3;
    for (let i = 0; i < parts; i++) {
      const b = a
        .clone()
        .add(
          new THREE.Vector3(Math.sin(sway + i) * 0.09, -long / parts, Math.cos(sway + i) * 0.09),
        );
      limb(a, b, 0.0095 - i * 0.002, 0.0075 - i * 0.002, twig, 3);
      // Shorter ones off the side of it.
      if (rng.chance(0.7)) {
        const s = rng.range(0, 6.3);
        const c = a.clone().lerp(b, 0.4);
        limb(
          c,
          c.clone().add(new THREE.Vector3(Math.sin(s) * 0.16, -long * 0.2, Math.cos(s) * 0.16)),
          0.005,
          0.003,
          twig,
          3,
        );
      }
      a = b;
    }
  };
  for (let i = 0; i < 15; i++) {
    const t = 0.34 + 0.56 * (i / 14);
    const k = Math.min(4, Math.floor(t * 5));
    const from = (trunk[k] as THREE.Vector3).clone().lerp(trunk[k + 1] as THREE.Vector3, t * 5 - k);
    const a = i * 2.4 + rng.range(-0.3, 0.3);
    const out = h * (0.36 - 0.24 * Math.abs(t - 0.52)) * rng.range(0.8, 1.05);
    // Up and out, and then over.
    const path = [0, 0.35, 0.7, 1].map(
      (s) =>
        new THREE.Vector3(
          from.x + Math.sin(a) * out * s,
          from.y + h * 0.2 * Math.sin(s * 2.2) * (1.1 - t * 0.5),
          from.z + Math.cos(a) * out * s,
        ),
    );
    path.slice(1).forEach((b, n) => {
      const thick = r * 0.36 * (1 - t * 0.45);
      const c = path[n] as THREE.Vector3;
      limb(c, b, thick * (1 - n * 0.3), thick * (0.72 - n * 0.3), n ? 0x7c6a60 : pale, 6, true);
      for (let q = 0; q < 5; q++) {
        const at = c.clone().lerp(b, (q + rng.next()) / 5);
        at.x += rng.range(-0.25, 0.25);
        at.z += rng.range(-0.25, 0.25);
        if (n || q > 2) hang(at, Math.min(at.y - 0.9, h * rng.range(0.2, 0.42)));
      }
    });
  }
}

/** A big old evergreen shrub, bowed under what fell on it. */
export function bush(p: Pieces, h: number, r: number): void {
  const rng = new Rng('bush');
  const bumps = new Bumps('hall-bush');
  /** How far out it reaches, some way round and some way up from the middle. */
  const reach = (a: number, e: number): number => {
    const [u, v] = [Math.cos(a) * 2 + 7, Math.sin(a) * 2 + 7];
    return (
      1 + 0.13 * bumps.at(u * 0.9 + e, v * 0.9 - e) + 0.12 * bumps.at(u * 2.4 + e * 2, v * 2.4)
    );
  };
  const on = (a: number, e: number, by: number): At => {
    const k = reach(a, e) * by;
    const flat = Math.cos(e) ** 0.75;
    return [
      Math.cos(a) * flat * r * k,
      h * 0.42 + Math.sin(e) * h * 0.56 * k,
      Math.sin(a) * flat * r * k,
    ];
  };
  const [around, rows] = [44, 18];
  const pos: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < around; i++)
      pos.push(...on((i / around) * Math.PI * 2, -1 + (j / rows) * 2.57, 1));
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < around; i++) {
      const k = j * around + i;
      const next = j * around + ((i + 1) % around);
      index.push(k, k + around, next, next, k + around, next + around);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  p.add(g, { colour: 0x22382a, snow: 1 });
  // Small leaves all over it, hanging down in the cold.
  const leaf = new THREE.ConeGeometry(0.042, 0.16, 3, 1, true);
  leaf.scale(1, 1, 0.4);
  leaf.translate(0, 0.045, 0);
  for (let i = 0; i < 1900; i++) {
    const a = rng.range(0, Math.PI * 2);
    const e = rng.range(-0.85, 0.8);
    const colour = [0x3a5a3f, 0x47694a, 0x2f4c35, 0x587a50][i % 4] as number;
    p.add(leaf, {
      colour,
      snow: e > 0.45 ? 0.4 : 0,
      at: on(a, e, rng.range(0.99, 1.05)),
      turn: [rng.range(1.5, 2.7), Math.PI / 2 - a + rng.range(-0.9, 0.9), 0],
    });
  }
}
