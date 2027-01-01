import * as THREE from 'three';
import { Bumps } from '../core/ground';
import { Rng } from '../core/rng';
import type { Box } from '../data';
import type { At } from './houseKit';
import { BARK, type Glow, LEAFY, type Pieces, PLANKS, SHINGLES, TRIM, WHITE } from './propKit';

// What stands about in a yard that isn't part of the house: hedges, gates and benches. Each is built
// round the middle of the box the rules have for it, so what you see is what you bump into.

const HEDGE = 0x6f9a62;
const LEAVES = [0x3d6040, 0x4b7349, 0x34553a, 0x5a8252] as const;
const GREY_WOOD = 0x8b7763;

/** How far in from each end it starts to turn the corner (m), and how many steps that takes. */
const TURN_M = 0.36;

/** Rows along something `d` long whose ends are rounded: where each is, and how much of its width it has there (0 to 1). */
function rounded(d: number, every: number, corner: number): { z: number; wide: number }[] {
  const turn = Math.min(TURN_M, d / 2);
  const straight = d / 2 - turn;
  const steps = Math.max(1, Math.ceil((straight * 2) / every));
  const rows: { z: number; wide: number }[] = [];
  for (let i = corner; i > 0; i--) {
    const a = ((i / corner) * Math.PI) / 2;
    rows.push({ z: -straight - turn * Math.sin(a), wide: Math.cos(a) });
  }
  for (let i = 0; i <= steps; i++)
    rows.push({ z: -straight + (i / steps) * straight * 2, wide: 1 });
  return [
    ...rows,
    ...rows
      .slice(0, corner)
      .map(({ z, wide }) => ({ z: -z, wide }))
      .reverse(),
  ];
}

/** The triangles of a sheet with so many rows, and so many squares across each. */
function sheet(rows: number, across: number): number[] {
  const index: number[] = [];
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < across; i++) {
      const k = j * (across + 1) + i;
      const m = k + across + 1;
      index.push(k, m, k + 1, k + 1, m, m + 1);
    }
  return index;
}

function made(pos: number[], index: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** A clipped evergreen hedge, along z, with last night's snow in a long loaf on top of it. Its ends are rounded, and shut. */
export function hedge(p: Pieces, { w, d, h }: Box): void {
  const rng = new Rng('hedge');
  const bumps = new Bumps('hedge');
  const top = h - 0.12;
  /** Round it from the foot of one side, over the top, to the foot of the other (0 to 1), at a spot along it. */
  const on = (u: number, z: number, wide: number, out: number): THREE.Vector3 => {
    const side = Math.sign(u - 0.5);
    const v = Math.abs(u - 0.5) * 2;
    // Flat along the top as far as the shoulder, then down a side that leans out a little to its foot.
    const shoulder = 0.24;
    const lump = 0.055 * bumps.at(u * 9 + 3, z * 1.7) + 0.03 * bumps.at(u * 21, z * 4.3);
    const half = w / 2 - 0.05;
    if (v < shoulder) {
      const t = v / shoulder;
      const x = side * t * (half - 0.09);
      return new THREE.Vector3(x * wide, top + lump * wide + out - 0.03 * t * t, z);
    }
    const t = (v - shoulder) / (1 - shoulder);
    const round = 0.09 * (1 - Math.min(1, t / 0.12)) ** 2;
    const x = side * (half - round + 0.03 * t + lump + out);
    return new THREE.Vector3(x * wide, top * (1 - t) - 0.04 * t, z);
  };
  const across = p.far ? 8 : 22;
  const rows = rounded(d, p.far ? 0.9 : 0.22, p.far ? 3 : 7);
  const pos = rows.flatMap(({ z, wide }) =>
    Array.from({ length: across + 1 }, (_, i) => on(i / across, z, wide, -0.03).toArray()).flat(),
  );
  p.add(made(pos, sheet(rows.length, across)), { colour: HEDGE, snow: 0.5, pattern: LEAFY });
  // Leaves that stick out, so its edges aren't cut with a ruler. From over the road nobody can tell.
  const leaf = new THREE.ConeGeometry(0.017, 0.07, 3, 1, true);
  leaf.scale(1, 1, 0.45);
  leaf.translate(0, 0.02, 0);
  const many = p.far ? 0 : Math.round(d * 230);
  const straight = d / 2 - Math.min(TURN_M, d / 2);
  for (let i = 0; i < many; i++) {
    const u = rng.range(0.02, 0.98);
    // Evenly all the way round, ends and all.
    const along = rng.range(-1, 1) * (straight + (TURN_M * Math.PI) / 2);
    const a = Math.max(0, Math.abs(along) - straight) / TURN_M;
    const way = Math.sign(along);
    const z = way * (Math.min(Math.abs(along), straight) + TURN_M * Math.sin(a));
    const at = on(u, z, Math.cos(a), rng.range(-0.025, 0.03));
    const side = Math.sign(u - 0.5);
    p.add(leaf, {
      colour: LEAVES[i % 4] as number,
      at: at.toArray(),
      turn: [
        rng.range(-0.9, 0.9),
        rng.range(-0.7, 0.7) - side * way * a,
        -side * rng.range(0.6, 1.9),
      ],
    });
  }
  // The snow on it: thick along the middle, thin at the shoulders, and gone here and there at the edge.
  const slices = p.far ? 4 : 10;
  const drift = rounded(d - 0.06, p.far ? 1.2 : 0.16, p.far ? 3 : 6);
  const cap = drift.flatMap(({ z, wide }) =>
    Array.from({ length: slices + 1 }, (_, i) => {
      const s = (i / slices) * 2 - 1;
      const half = (w / 2 - 0.02 + 0.07 * bumps.at(z * 1.3 + 40, s > 0 ? 4 : 11)) * wide;
      const deep = 0.15 * (1 - s ** 4) * wide * (1 + 0.3 * bumps.at(s * 1.2 + 9, z * 1.1));
      // Here and there a bit of it hangs over the edge.
      const sag = (0.05 + 0.05 * Math.max(0, bumps.at(z * 2.1, s > 0 ? 20 : 30))) * s * s;
      return [s * half, top - Math.max(sag, 0.05 * (1 - wide)) + deep, z];
    }).flat(),
  );
  p.add(made(cap, sheet(drift.length, slices)), { colour: WHITE, keep: true });
}

/**
 * A big old maple: roots in the snow, a trunk to walk round, and limbs that reach out over the walk, high
 * enough to go under. It's lost its leaves, all but a few.
 */
export function oldMaple(p: Pieces, h: number, r: number): void {
  const rng = new Rng('old-maple');
  const up = new THREE.Vector3(0, 1, 0);
  const wood = { colour: 0x6f6259, snow: 0.85, pattern: BARK };
  const tips: THREE.Vector3[] = [];
  const piece = (
    from: THREE.Vector3,
    to: THREE.Vector3,
    r0: number,
    r1: number,
    sides: number,
  ): void => {
    const way = to.clone().sub(from);
    const e = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(up, way.clone().normalize()),
      'YXZ',
    );
    const at = from.clone().lerp(to, 0.5);
    const turn: At = [e.x, e.y, e.z];
    p.twig(r0, r1, way.length() * 1.04, { ...wood, at: at.toArray(), turn }, sides);
    // What's lying along the top of it.
    if (r0 < 0.02 || Math.abs(way.y) / way.length() > 0.8) return;
    const o = { colour: WHITE, at: [at.x, at.y + (r0 + r1) * 0.3, at.z] as At, turn };
    p.twig(r0 * 0.78, r1 * 0.78, way.length() * 0.96, o, Math.min(sides, 5));
  };
  const limb = (
    from: THREE.Vector3,
    way: THREE.Vector3,
    long: number,
    thick: number,
    deep: number,
  ): void => {
    // Each goes along in two crooked lengths, and lifts at the end.
    const bend = new THREE.Vector3(
      rng.range(-0.22, 0.22),
      rng.range(-0.05, 0.2),
      rng.range(-0.22, 0.22),
    );
    const mid = from.clone().addScaledVector(way, long * 0.5);
    const on = way.clone().add(bend).normalize();
    const to = mid.clone().addScaledVector(on, long * 0.5);
    const sides = deep > 2 ? 8 : deep > 1 ? 5 : 3;
    piece(from, mid, thick, thick * 0.84, sides);
    piece(mid, to, thick * 0.84, thick * 0.66, sides);
    if (!deep) {
      tips.push(to);
      return;
    }
    const round = rng.range(0, 6.3);
    const kids = deep > 2 ? 3 : 2;
    for (let i = 0; i < kids; i++) {
      const a = round + (i / kids) * Math.PI * 2 + rng.range(-0.5, 0.5);
      const side = new THREE.Vector3(Math.cos(a), rng.range(-0.1, 0.35), Math.sin(a));
      const next = on.clone().addScaledVector(side, rng.range(0.5, 0.85)).normalize();
      next.y = Math.max(next.y, 0.08);
      const at = i ? mid.clone().lerp(to, rng.range(0.3, 1)) : to;
      limb(at, next.normalize(), long * rng.range(0.62, 0.8), thick * (i ? 0.45 : 0.6), deep - 1);
    }
  };
  // The trunk, wider at the foot and at the fork, a ring at a time so the bark isn't dead straight.
  const fork = h * 0.27;
  const rings = p.far ? 3 : 8;
  const round = p.far ? 8 : 16;
  const pos: number[] = [];
  const index: number[] = [];
  const bumps = new Bumps('old-maple');
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    const y = -0.05 + t * (fork + 0.15);
    const wide = r * (1 + 0.55 * (1 - t) ** 5 - 0.12 * Math.sin(t * Math.PI) + 0.1 * t ** 3);
    for (let i = 0; i < round; i++) {
      const a = (i / round) * Math.PI * 2;
      const root =
        1 +
        0.3 * (1 - t) ** 6 * Math.sin(a * 5 + 1) +
        0.09 * bumps.at(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + t * 3);
      pos.push(Math.cos(a) * wide * root + 0.06 * Math.sin(t * 2.4), y, Math.sin(a) * wide * root);
    }
  }
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < round; i++) {
      const [a, b] = [j * round + i, j * round + ((i + 1) % round)];
      index.push(a, a + round, b, b, a + round, b + round);
    }
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  trunk.setIndex(index);
  trunk.computeVertexNormals();
  p.add(trunk, { ...wood, snow: 0.5 });
  const arms = 5;
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const lean = i === 0 ? 0.18 : rng.range(0.75, 1.15);
    const way = new THREE.Vector3(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize();
    const from = new THREE.Vector3(
      Math.cos(a) * r * 0.35,
      fork + rng.range(-0.18, 0.05),
      Math.sin(a) * r * 0.35,
    );
    limb(from, way, h * 0.27, r * (i === 0 ? 0.62 : 0.5), 4);
  }
  const leaf = new THREE.CircleGeometry(p.far ? 0.08 : 0.036, p.far ? 3 : 5);
  for (let i = 0; i < (p.far ? 60 : 170); i++) {
    const t = rng.pick(tips);
    p.add(leaf, {
      colour: [0x8a4a22, 0x7a3a20, 0x9c5a2a, 0x6a3420][i % 4] as number,
      keep: true,
      at: [t.x + rng.range(-0.1, 0.1), t.y - rng.range(0.02, 0.16), t.z + rng.range(-0.1, 0.1)],
      turn: [rng.range(-1.2, 1.2), rng.range(0, 6.3), rng.range(-0.8, 0.8)],
    });
  }
}

/** A board gate across a path, shut, seen from the front. */
export function boardGate(p: Pieces, { w, h }: Box): void {
  const wood = { colour: 0x9a7a5c, pattern: PLANKS };
  const iron = 0x2b2f35;
  for (const s of [-1, 1]) {
    p.box(0.11, h + 0.14, 0.11, { ...wood, at: [s * (w / 2 - 0.055), h / 2 + 0.07, 0] });
    p.soft(0.17, 0.15, 0.17, 0.07, { colour: WHITE, at: [s * (w / 2 - 0.055), h + 0.19, 0] }, 4);
  }
  const wide = w - 0.28;
  const n = Math.round(wide / 0.145);
  for (let i = 0; i < n; i++) {
    const x = -wide / 2 + ((i + 0.5) * wide) / n;
    const tall = h - 0.1 - 0.012 * (i % 3);
    p.box(wide / n - 0.008, tall, 0.028, { ...wood, at: [x, 0.06 + tall / 2, -0.012] });
  }
  for (const y of [0.32, h - 0.27]) p.box(wide, 0.1, 0.03, { ...wood, at: [0, y, 0.018] });
  const rise = h - 0.69;
  p.box(Math.hypot(wide - 0.1, rise), 0.09, 0.028, {
    ...wood,
    at: [0, (h + 0.05) / 2, 0.018],
    turn: [0, 0, Math.atan2(rise, wide - 0.1)],
  });
  for (const y of [0.32, h - 0.27])
    p.box(0.3, 0.035, 0.012, { colour: iron, at: [-wide / 2 + 0.13, y, 0.04] });
  p.box(0.13, 0.03, 0.03, { colour: iron, at: [wide / 2 - 0.02, h - 0.42, 0.045] });
  p.soft(wide, 0.1, 0.085, 0.04, { colour: WHITE, at: [0, h, 0] }, 6);
}

/** A wooden garden bench, facing +z, with a cushion of snow along the seat. */
export function bench(p: Pieces, long: number, deep: number, high: number): void {
  const wood = { colour: GREY_WOOD, pattern: PLANKS };
  const seat = 0.44;
  for (const s of [-1, 1]) {
    const x = s * (long / 2 - 0.07);
    p.box(0.06, seat + 0.2, 0.06, { ...wood, at: [x, (seat + 0.2) / 2, deep / 2 - 0.05] });
    p.box(0.06, high, 0.06, { ...wood, at: [x, high / 2, -deep / 2 + 0.05], turn: [-0.07, 0, 0] });
    p.box(0.075, 0.035, deep, { ...wood, at: [x, seat + 0.2, 0.01] });
    p.soft(0.085, 0.07, deep * 0.9, 0.03, { colour: WHITE, at: [x, seat + 0.245, 0.01] }, 3);
  }
  for (let i = 0; i < 4; i++)
    p.box(long, 0.026, deep / 4 - 0.016, {
      ...wood,
      at: [0, seat, -deep / 2 + 0.06 + ((i + 0.5) * (deep - 0.08)) / 4],
    });
  for (let i = 0; i < 3; i++)
    p.box(long - 0.12, 0.095, 0.022, {
      ...wood,
      at: [0, seat + 0.13 + i * 0.125, -deep / 2 + 0.035 - i * 0.008],
      turn: [-0.07, 0, 0],
    });
  p.soft(long * 0.94, 0.2, deep * 0.86, 0.09, { colour: WHITE, at: [0, seat + 0.1, 0.03] }, 9);
  p.soft(
    long * 0.9,
    0.08,
    0.075,
    0.035,
    { colour: WHITE, at: [0, high + 0.02, -deep / 2 + 0.01] },
    5,
  );
}

/** The door somebody really uses: a hood over it with snow on, and a lamp. It faces +z, on the wall at z = 0. */
export function sideDoor(p: Pieces, lit: Pieces, door: number, glows: Glow[]): void {
  p.box(1.2, 2.2, 0.08, { colour: TRIM, at: [0, 1.1, 0.03] });
  p.box(0.96, 2.04, 0.07, { colour: door, at: [0, 1.04, 0.06] });
  // Glass in the top half, in four panes.
  lit.box(0.6, 0.72, 0.02, { colour: 0xffd48c, at: [0, 1.52, 0.095] });
  p.box(0.035, 0.72, 0.02, { colour: TRIM, at: [0, 1.52, 0.108] });
  p.box(0.6, 0.035, 0.02, { colour: TRIM, at: [0, 1.52, 0.108] });
  p.box(0.6, 0.42, 0.015, {
    colour: new THREE.Color(door).multiplyScalar(0.82).getHex(),
    at: [0, 0.62, 0.097],
  });
  p.ball(0.036, { colour: 0xd9b45a, at: [0.38, 1.0, 0.14] }, 8);
  // One flat stone to stand on.
  p.box(1.25, 0.05, 0.2, { colour: 0x8d8f96, at: [0, 0.02, 0.1] });
  const lean = 0.42;
  const roof: At = [lean, 0, 0];
  p.box(1.55, 0.05, 0.62, { colour: 0x3f434d, pattern: SHINGLES, at: [0, 2.5, 0.27], turn: roof });
  p.soft(1.56, 0.2, 0.6, 0.09, { colour: WHITE, at: [0, 2.6, 0.29], turn: roof }, 7);
  for (const s of [-1, 1]) {
    p.box(0.055, 0.5, 0.055, { colour: TRIM, at: [s * 0.68, 2.25, 0.04] });
    p.box(0.05, 0.62, 0.05, { colour: TRIM, at: [s * 0.68, 2.2, 0.25], turn: [0.85, 0, 0] });
  }
  p.box(0.1, 0.05, 0.12, { colour: 0x2f3338, at: [0.86, 1.98, 0.08] });
  lit.box(0.09, 0.17, 0.09, { colour: 0xffe0a8, at: [0.86, 1.86, 0.11] });
  glows.push({ x: 0.86, y: 1.86, z: 0.22, colour: 0xffb765, size: 1.5 });
}

/** Split logs stacked for the winter, cut ends to the front (+z), with snow along the top unless they're `inside`. */
export function woodpile(p: Pieces, { w, d, h }: Pick<Box, 'w' | 'd' | 'h'>, inside = false): void {
  const rng = new Rng('woodpile');
  const bark = 0x5b4a3d;
  const top = h - 0.1;
  if (p.far) {
    p.box(w - 0.1, top, d - 0.06, { colour: 0x8a6d50, at: [0, top / 2, 0] });
    if (inside) return;
    p.soft(w, 0.24, d, 0.1, { colour: WHITE, at: [0, h, 0] }, 5);
    return;
  }
  // Posts to hold it up at the ends, and rails to keep it off the ground.
  for (const s of [-1, 1])
    for (const f of [-1, 1])
      p.box(0.07, h + 0.02, 0.07, {
        colour: GREY_WOOD,
        pattern: PLANKS,
        at: [s * (w / 2 - 0.035), h / 2, f * (d / 2 - 0.12)],
      });
  p.box(w - 0.14, 0.95 * top, d - 0.3, { colour: 0x2a211b, at: [0, top / 2, 0] });
  const r = 0.075;
  const rows = Math.floor((top - 0.06) / (r * 1.74));
  for (let j = 0; j < rows; j++) {
    const shift = j % 2 ? r : 0;
    for (let x = -w / 2 + 0.16 + shift; x < w / 2 - 0.12; x += r * 2.02) {
      const y = 0.08 + r + j * r * 1.74 + rng.range(-0.006, 0.006);
      const out = rng.range(-0.035, 0.035);
      const thick = r * rng.range(0.9, 1.04);
      const sides = rng.pick([3, 5, 6, 7]);
      const spin = rng.range(0, 6.3);
      const log = new THREE.CylinderGeometry(thick, thick, d - 0.1, sides, 1, true);
      log.rotateY(spin);
      log.rotateX(Math.PI / 2);
      p.add(log, { colour: bark, at: [x, y, out] });
      const end = new THREE.CircleGeometry(thick * 0.97, sides, spin + Math.PI / 2);
      const heart = new THREE.CircleGeometry(thick * 0.45, 7);
      const colour = rng.pick([0xc79e6b, 0xb98d5c, 0xd2ac7a, 0xa97f55]);
      p.add(end, { colour, at: [x, y, out + d / 2 - 0.05] });
      p.add(heart, {
        colour: new THREE.Color(colour).multiplyScalar(0.8).getHex(),
        at: [x + rng.range(-0.012, 0.012), y, out + d / 2 - 0.048],
      });
    }
  }
  if (inside) return;
  p.soft(w + 0.06, 0.26, d + 0.05, 0.11, { colour: WHITE, at: [0, h - 0.01, 0] }, 10);
}

/**
 * A lean-to for the firewood, open to the front (+z): board walls on three sides, a tin roof that slopes to the back,
 * two rows of split logs, and a block to split them on with the axe left in it.
 */
export function woodshed(p: Pieces, lit: Pieces, { w, d, h }: Box, glows: Glow[]): void {
  const wood = { colour: 0x75604c, pattern: PLANKS };
  const [bw, bd] = [w - 0.3, d - 0.35];
  const [high, low] = [h - 0.1, h - 0.55];
  const [front, back] = [bd / 2, -bd / 2];
  p.box(bw, low, 0.05, { ...wood, at: [0, low / 2, back] });
  for (const s of [-1, 1]) {
    const x = s * (bw / 2);
    // The sides go up with the roof.
    const side = new THREE.Shape([
      new THREE.Vector2(-bd / 2, 0),
      new THREE.Vector2(bd / 2, 0),
      new THREE.Vector2(bd / 2, high),
      new THREE.Vector2(-bd / 2, low),
    ]);
    const board = new THREE.ExtrudeGeometry(side, { depth: 0.05, bevelEnabled: false });
    p.add(board, { ...wood, at: [x + 0.025, 0, 0], turn: [0, -Math.PI / 2, 0], keep: true });
    p.box(0.12, high, 0.12, { colour: GREY_WOOD, at: [x, high / 2, front - 0.02] });
  }
  p.box(0.1, high, 0.1, { colour: GREY_WOOD, at: [0, high / 2, front - 0.02] });
  p.box(bw + 0.1, 0.16, 0.09, { colour: GREY_WOOD, at: [0, high - 0.09, front] });
  // Dark at the back of it, and bare earth on the floor.
  p.box(bw - 0.1, low - 0.05, 0.02, { colour: 0x2a221c, at: [0, low / 2, back + 0.05] });
  p.box(bw - 0.06, 0.03, bd - 0.05, { colour: 0x4b3c30, at: [0, 0.015, 0] });
  const tilt = Math.atan2(high - low, bd);
  const run = Math.hypot(high - low, bd) + 0.42;
  const top = (high + low) / 2 + 0.05;
  p.box(w, 0.04, run, { colour: 0x6f767c, at: [0, top, 0.02], turn: [-tilt, 0, 0], keep: true });
  p.soft(
    w + 0.05,
    0.26,
    run + 0.02,
    0.12,
    { colour: WHITE, at: [0, top + 0.13, 0.03], turn: [-tilt, 0, 0], keep: true },
    9,
  );
  const was = p.frame.clone();
  const put = (x: number, z: number, build: () => void): void => {
    p.frame = was.clone().multiply(new THREE.Matrix4().makeTranslation(x, 0, z));
    build();
    p.frame = was;
  };
  put(-0.62, back + 0.52, () => {
    woodpile(p, { w: 1.3, d: 0.85, h: 1.55 }, true);
  });
  put(0.68, back + 0.52, () => {
    woodpile(p, { w: 1.2, d: 0.85, h: 1.15 }, true);
  });
  if (!p.far)
    put(0.72, 0.62, () => {
      p.post(0.2, 0.19, 0.42, { colour: 0x5b4a3d, pattern: BARK, at: [0, 0.21, 0] }, 14);
      p.post(0.185, 0.185, 0.01, { colour: 0xc79e6b, at: [0, 0.425, 0] }, 14);
      p.box(0.035, 0.62, 0.028, { colour: 0xb08a5a, at: [-0.19, 0.66, 0], turn: [0, 0, 0.62] });
      p.box(0.17, 0.09, 0.03, { colour: 0x7c848b, at: [-0.02, 0.43, 0], turn: [0, 0, 0.62] });
    });
  // A bulb on a wire, so they can find it in the dark.
  p.box(0.09, 0.05, 0.09, { colour: 0x2b2f35, at: [0.32, high - 0.2, front - 0.12] });
  lit.ball(0.05, { colour: 0xffd79a, at: [0.32, high - 0.27, front - 0.12] }, 8);
  glows.push({ x: 0.32, y: high - 0.27, z: front, colour: 0xffb765, size: 1.7 });
}

/** Two bins on wheels, side by side, with the lids snowed shut. */
export function bins(p: Pieces, { w, d, h }: Box): void {
  const each = w / 2 - 0.08;
  for (const [s, body, lid] of [
    [-1, 0x2f4d3a, 0x263f30],
    [1, 0x2f5a86, 0x274b70],
  ] as const) {
    const x = s * (w / 4);
    const tall = h - 0.14;
    // Narrower at the foot than at the lip.
    const tub = new THREE.CylinderGeometry(0.5, 0.42, tall - 0.08, 4, 1)
      .rotateY(Math.PI / 4)
      .toNonIndexed();
    tub.computeVertexNormals();
    tub.scale(each * Math.SQRT2, 1, (d - 0.12) * Math.SQRT2);
    p.add(tub, { colour: body, at: [x, 0.08 + (tall - 0.08) / 2, 0], keep: true });
    p.box(each + 0.03, 0.07, d - 0.09, { colour: body, at: [x, tall - 0.02, 0] });
    p.box(each + 0.05, 0.05, d - 0.05, { colour: lid, at: [x, tall + 0.03, 0.01], keep: true });
    p.box(each * 0.7, 0.04, 0.05, { colour: lid, at: [x, tall - 0.02, -d / 2 + 0.03] });
    for (const f of [-1, 1])
      p.post(
        0.1,
        0.1,
        0.05,
        {
          colour: 0x1f2225,
          at: [x + f * (each / 2 - 0.06), 0.1, -d / 2 + 0.16],
          turn: [0, 0, Math.PI / 2],
        },
        12,
      );
    p.soft(
      each + 0.02,
      0.2,
      d - 0.1,
      0.09,
      { colour: WHITE, at: [x, tall + 0.12, 0.01], keep: true },
      8,
    );
  }
}

/** One hen, out for a look. She faces +z. */
function hen(p: Pieces, colour: number): void {
  const [comb, beak] = [0xb8322a, 0xd9a03c];
  p.ball(0.12, { colour, at: [0, 0.17, -0.02], scale: [0.86, 0.92, 1.25] }, 12);
  p.ball(0.075, { colour, at: [0, 0.255, 0.09], scale: [0.8, 1.15, 0.85] }, 10);
  p.ball(0.048, { colour, at: [0, 0.345, 0.115] }, 10);
  // Her tail stands up behind.
  for (const [x, turn] of [
    [-0.02, 0.5],
    [0.02, 0.62],
    [0, 0.38],
  ] as const)
    p.box(0.018, 0.15, 0.07, { colour, at: [x, 0.27, -0.16], turn: [-turn, 0, x * 6] });
  p.box(0.01, 0.034, 0.055, { colour: comb, at: [0, 0.395, 0.11] });
  p.box(0.012, 0.026, 0.012, { colour: comb, at: [0, 0.305, 0.158] });
  p.add(new THREE.ConeGeometry(0.013, 0.036, 5), {
    colour: beak,
    at: [0, 0.342, 0.172],
    turn: [Math.PI / 2, 0, 0],
  });
  for (const s of [-1, 1]) {
    p.ball(0.006, { colour: 0x16120f, at: [s * 0.04, 0.355, 0.135] }, 5);
    p.box(0.012, 0.09, 0.012, { colour: beak, at: [s * 0.04, 0.045, 0] });
  }
}

/** A henhouse up on short legs, door to the front (+z), with a lamp on inside to keep them warm. */
export function henhouse(p: Pieces, lit: Pieces, { w, d, h }: Box, glows: Glow[]): void {
  const barn = { colour: 0x8c3a30, pattern: PLANKS };
  const [low, high] = [0.34, 1.62];
  const [bw, bd] = [w - 0.3, d - 0.5];
  const front = bd / 2;
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      p.box(0.12, low + 0.1, 0.12, {
        colour: GREY_WOOD,
        at: [x * (bw / 2 - 0.08), (low + 0.1) / 2, z * (bd / 2 - 0.08)],
      });
  // Dark under it, where the snow never gets in.
  p.box(bw - 0.3, low, bd - 0.3, { colour: 0x1d1a1a, at: [0, low / 2, 0] });
  p.box(bw, high - low, bd, { ...barn, at: [0, (low + high) / 2, 0] });
  if (!p.far)
    for (let x = -bw / 2 + 0.17; x < bw / 2 - 0.1; x += 0.17)
      p.box(0.022, high - low, 0.012, {
        colour: 0x74302a,
        at: [x, (low + high) / 2, front + 0.005],
      });
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      p.box(0.1, high - low + 0.02, 0.1, {
        colour: TRIM,
        at: [x * (bw / 2 - 0.02), (low + high) / 2, z * (bd / 2 - 0.02)],
      });
  p.box(bw + 0.04, 0.09, bd + 0.04, { colour: TRIM, at: [0, low + 0.03, 0] });
  // The roof, its ridge along the front, and the points at the ends boarded in.
  const rise = h - high - 0.02;
  const half = bd / 2 + 0.24;
  const tilt = Math.atan2(rise, half);
  const slope = Math.hypot(rise, half) + 0.04;
  for (const s of [-1, 1]) {
    const at: At = [0, high + rise / 2 + 0.02, (s * half) / 2];
    p.box(w, 0.05, slope, { colour: 0x4a4746, pattern: SHINGLES, at, turn: [s * tilt, 0, 0] });
    p.soft(
      w + 0.08,
      0.24,
      slope + 0.06,
      0.1,
      { colour: WHITE, at: [0, at[1] + 0.13, at[2] + s * 0.03], turn: [s * tilt, 0, 0] },
      9,
    );
  }
  for (const s of [-1, 1]) {
    const point = new THREE.Shape([
      new THREE.Vector2(-bd / 2, 0),
      new THREE.Vector2(bd / 2, 0),
      new THREE.Vector2(0, rise * (bd / 2 / half)),
    ]);
    p.add(new THREE.ShapeGeometry(point), {
      ...barn,
      at: [s * (bw / 2 - 0.001), high - 0.01, 0],
      turn: [0, (s * Math.PI) / 2, 0],
    });
  }
  // The door for people, with a crossed brace and a latch.
  const door = -0.42;
  const tall = high - low - 0.12;
  const mid = low + 0.06 + tall / 2;
  p.box(0.78, tall + 0.05, 0.03, { colour: TRIM, at: [door, mid + 0.02, front + 0.012] });
  p.box(0.66, tall - 0.04, 0.035, { ...barn, at: [door, mid, front + 0.028] });
  for (const s of [-1, 1])
    p.box(0.055, Math.hypot(0.56, tall - 0.2), 0.012, {
      colour: TRIM,
      at: [door, mid, front + 0.05],
      turn: [0, 0, s * Math.atan2(0.56, tall - 0.2)],
    });
  p.box(0.03, 0.12, 0.03, { colour: 0x2b2f35, at: [door + 0.27, mid, front + 0.06] });
  // A window with the lamp behind it.
  const [wx, wy] = [-1.13, 1.13];
  p.box(0.54, 0.46, 0.03, { colour: TRIM, at: [wx, wy, front + 0.012] });
  lit.box(0.44, 0.36, 0.02, { colour: 0xffa04a, at: [wx, wy, front + 0.022] });
  p.box(0.03, 0.36, 0.02, { colour: TRIM, at: [wx, wy, front + 0.034] });
  p.box(0.44, 0.03, 0.02, { colour: TRIM, at: [wx, wy, front + 0.034] });
  p.soft(0.56, 0.07, 0.1, 0.03, { colour: WHITE, at: [wx, wy - 0.22, front + 0.05] }, 4);
  glows.push({ x: wx, y: wy, z: front + 0.12, colour: 0xff8a3c, size: 1.3 });
  // The door for hens: a dark hole with the slide up, and a ramp down from it.
  const hole = 0.78;
  p.box(0.44, 0.5, 0.03, { colour: TRIM, at: [hole, low + 0.33, front + 0.012] });
  p.box(0.32, 0.38, 0.03, { colour: 0x17110e, at: [hole, low + 0.29, front + 0.016] });
  p.box(0.34, 0.16, 0.025, { ...barn, at: [hole, low + 0.62, front + 0.03] });
  const run = 0.62;
  const down = Math.atan2(low + 0.04, run);
  p.box(0.3, 0.03, Math.hypot(run, low), {
    colour: GREY_WOOD,
    pattern: PLANKS,
    at: [hole, (low + 0.1) / 2, front + 0.02 + run / 2],
    turn: [down, 0, 0],
  });
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    p.box(0.3, 0.02, 0.025, {
      colour: 0x6d5c4b,
      at: [hole, (low + 0.1) * (1 - t) + 0.03, front + 0.02 + run * t],
      turn: [down, 0, 0],
    });
  }
  if (p.far) return;
  const was = p.frame.clone();
  const stand = (x: number, y: number, z: number, turn: number): void => {
    p.frame = was.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z));
  };
  stand(hole, low + 0.06, front - 0.02, 0.25);
  hen(p, 0xa5663a);
  p.frame = was;
}
