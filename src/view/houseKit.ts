import * as THREE from 'three';
import { Bumps } from '../core/ground';
import type { Rng } from '../core/rng';
import { type Pieces, type PieceOptions, SHINGLES, WHITE } from './propKit';

// What the houses with a shape of their own are put together from: walls and boards seen from the front,
// flat pieces of roof with snow on them, and brick edges.

export const PAINTED = 0xf3f5f5;
/** The same paint where no sky gets at it: ceilings, and behind the trim. */
export const SHADY = 0xbcc6cf;
export const RED_BRICK = 0x8e5a48;

export type At = [number, number, number];
export type Spot = readonly [number, number];

/** Sets the frame so a wall at a spot, facing some way round, is drawn facing +z at z = 0. */
export function stand(p: Pieces, lit: Pieces, x: number, z: number, turn = 0): void {
  p.frame = lit.frame = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z);
}

/** A flat shape facing +z, `deep` thick, with its back at z = 0. */
export function cut(points: readonly Spot[], deep: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return deep > 0
    ? new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false, curveSegments: 5 })
    : new THREE.ShapeGeometry(shape);
}

/** A board from one spot to another, seen from the front. */
export function board(
  p: Pieces,
  [x0, y0]: Spot,
  [x1, y1]: Spot,
  wide: number,
  deep: number,
  z: number,
  colour = PAINTED,
): void {
  p.box(Math.hypot(x1 - x0, y1 - y0), wide, deep, {
    colour,
    at: [(x0 + x1) / 2, (y0 + y1) / 2, z],
    turn: [0, 0, Math.atan2(y1 - y0, x1 - x0)],
  });
}

/** Four corners of a flat piece of roof: along the ridge, then along the eave under it. */
export type Slope = readonly [ridge0: At, ridge1: At, eave0: At, eave1: At];

const v3 = (a: At): THREE.Vector3 => new THREE.Vector3(...a);

/** A slab of roof: shingles (or metal) on top, painted boards underneath. */
export function slab(
  p: Pieces,
  slope: Slope,
  thick: number,
  colour: number,
  pattern = SHINGLES,
): void {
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
  layer(0, thick, { colour, pattern });
  layer(-0.05, 0, { colour: SHADY });
}

/**
 * Snow lying on a piece of roof, in one thick quilt. It has slid a little way down the shingles and broken
 * off, so a ragged strip of them shows along the bottom, `bare` wide or so.
 */
export function quilt(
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
  const coarse = p.far ? 2.6 : 1;
  const cols = Math.max(10, Math.round(long / (0.24 * coarse)));
  const rows = Math.max(p.far ? 6 : 9, Math.round(run / (0.26 * coarse)));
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

/** A row of bricks laid on end along the edge of a floor, from one x to another, facing the street. */
export function nosing(
  p: Pieces,
  x0: number,
  x1: number,
  z: number,
  top: number,
  rng: Rng,
  colour = RED_BRICK,
): void {
  const n = Math.round((x1 - x0) / 0.105);
  const each = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const tone = 0.72 + 0.42 * rng.next();
    p.box(each - 0.008, 0.075, 0.2, {
      colour: new THREE.Color(colour).multiplyScalar(tone).getHex(),
      at: [
        x0 + (i + 0.5) * each,
        top - 0.0365 + rng.range(-0.002, 0.002),
        z - 0.092 + rng.range(-0.003, 0.003),
      ],
    });
  }
}

/** Both sides of a roof whose ridge runs front to back, each with its snow. */
export function longRoof(
  p: Pieces,
  { w, d, eave, top, over, colour }: Record<'w' | 'd' | 'eave' | 'top' | 'over' | 'colour', number>,
): void {
  const drop = (over * (top - eave)) / (w / 2);
  for (const s of [-1, 1]) {
    const out = s * (w / 2 + over);
    const slope: Slope = [
      [0, top, d / 2],
      [0, top, -d / 2],
      [out, eave - drop, d / 2],
      [out, eave - drop, -d / 2],
    ];
    slab(p, slope, 0.1, colour);
    quilt(p, slope, { deep: 0.3, bare: 0.35, seed: 3 + s, ragged: 0.25 });
  }
}
