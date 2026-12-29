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

/** A clipped evergreen hedge, along z, with last night's snow in a long loaf on top of it. */
export function hedge(p: Pieces, { w, d, h }: Box): void {
  const rng = new Rng('hedge');
  const bumps = new Bumps('hedge');
  const top = h - 0.12;
  /** Round it from the foot of one side, over the top, to the foot of the other (0 to 1), at a spot along it. */
  const on = (u: number, z: number, out: number): THREE.Vector3 => {
    const side = Math.sign(u - 0.5);
    const v = Math.abs(u - 0.5) * 2;
    // Flat along the top as far as the shoulder, then down a side that leans out a little to its foot.
    const shoulder = 0.24;
    const lump = 0.055 * bumps.at(u * 9 + 3, z * 1.7) + 0.03 * bumps.at(u * 21, z * 4.3);
    const half = w / 2 - 0.05;
    // Its two ends are rounded in.
    const end = Math.sqrt(Math.max(0, 1 - Math.max(0, (Math.abs(z) - d / 2 + 0.35) / 0.35) ** 2));
    if (v < shoulder) {
      const t = v / shoulder;
      const x = side * t * (half - 0.09);
      return new THREE.Vector3(x * end, top + lump + out - 0.03 * t * t, z);
    }
    const t = (v - shoulder) / (1 - shoulder);
    const round = 0.09 * (1 - Math.min(1, t / 0.12)) ** 2;
    const x = side * (half - round + 0.03 * t + lump + out);
    return new THREE.Vector3(x * (0.35 + 0.65 * end), top * (1 - t) - 0.04 * t, z);
  };
  const [round, long] = p.far ? [8, Math.ceil(d / 0.9)] : [22, Math.ceil(d / 0.22)];
  const pos: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= long; j++)
    for (let i = 0; i <= round; i++)
      pos.push(...on(i / round, -d / 2 + (j / long) * d, -0.03).toArray());
  const n = round + 1;
  for (let j = 0; j < long; j++)
    for (let i = 0; i < round; i++) {
      const k = j * n + i;
      index.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setIndex(index);
  body.computeVertexNormals();
  p.add(body, { colour: HEDGE, snow: 0.5, pattern: LEAFY });
  // Leaves that stick out, so its edges aren't cut with a ruler. From over the road nobody can tell.
  const leaf = new THREE.ConeGeometry(0.017, 0.07, 3, 1, true);
  leaf.scale(1, 1, 0.45);
  leaf.translate(0, 0.02, 0);
  const many = p.far ? 0 : Math.round(d * 230);
  for (let i = 0; i < many; i++) {
    const u = rng.range(0.02, 0.98);
    const z = rng.range(-d / 2 + 0.03, d / 2 - 0.03);
    const at = on(u, z, rng.range(-0.025, 0.03));
    const side = Math.sign(u - 0.5);
    p.add(leaf, {
      colour: LEAVES[i % 4] as number,
      at: at.toArray(),
      turn: [rng.range(-0.9, 0.9), rng.range(-0.7, 0.7), -side * rng.range(0.6, 1.9)],
    });
  }
  // The snow on it: thick along the middle, thin at the shoulders, and gone here and there at the edge.
  const cap: number[] = [];
  const caps: number[] = [];
  const [across, steps] = p.far ? [4, Math.ceil(d / 1.2)] : [10, Math.ceil(d / 0.16)];
  for (let j = 0; j <= steps; j++) {
    const z = -d / 2 + 0.06 + (j / steps) * (d - 0.12);
    const end = Math.sqrt(Math.max(0, 1 - Math.max(0, (Math.abs(z) - d / 2 + 0.4) / 0.35) ** 2));
    for (let i = 0; i <= across; i++) {
      const s = (i / across) * 2 - 1;
      const wide =
        (w / 2 - 0.02 + 0.07 * bumps.at(z * 1.3 + 40, s > 0 ? 4 : 11)) * (0.2 + 0.8 * end);
      const deep = 0.15 * (1 - s ** 4) * end * (1 + 0.3 * bumps.at(s * 1.2 + 9, z * 1.1));
      // Here and there a bit of it hangs over the edge.
      const sag = (0.05 + 0.05 * Math.max(0, bumps.at(z * 2.1, s > 0 ? 20 : 30))) * s * s;
      cap.push(s * wide, top - sag + deep, z);
    }
  }
  for (let j = 0; j < steps; j++)
    for (let i = 0; i < across; i++) {
      const k = j * (across + 1) + i;
      const m = k + across + 1;
      caps.push(k, m, k + 1, k + 1, m, m + 1);
    }
  const snow = new THREE.BufferGeometry();
  snow.setAttribute('position', new THREE.Float32BufferAttribute(cap, 3));
  snow.setIndex(caps);
  snow.computeVertexNormals();
  p.add(snow, { colour: WHITE, keep: true });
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
