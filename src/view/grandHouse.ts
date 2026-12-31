import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { Box, Yard } from '../data';
import { type At, board, quilt, slab, type Slope } from './houseKit';
import { BLOCK, type Glow, LEAFY, type Pieces, PLANKS, STONES, TRIM, WHITE } from './propKit';

// The big stone houses on Rosewater Ln: two tall floors, a steep roof with four sides to it, two gables that stand out
// at the front, dormers, and a chimney at each end. One of them has a yard, and the rest are what can be seen from there.

const WARM = 0xffd48c;
const GREEN = 0x2f6b41;
const IRON = 0x23262b;
const STONE = 0xb7b2a6;
/** Rough stone is dark by itself, so it's nearly white here. */
export const ROUGH = 0xfff4e2;

export interface GrandLook {
  wall: number;
  door: number;
  roof: number;
  seed: string;
  /** It's the one they're shoveling at, with its lights and wreaths out. */
  detail: boolean;
}

/** A tall window with stone round it, shutters, and a candle in it. */
function tall(
  p: Pieces,
  lit: Pieces,
  [x, y, z]: At,
  [w, h]: readonly [number, number],
  look: GrandLook,
  shutters = true,
): void {
  p.box(w + 0.26, h + 0.26, 0.1, { colour: TRIM, at: [x, y, z + 0.02] });
  lit.box(w, h, 0.02, { colour: WARM, at: [x, y, z + 0.08], keep: true });
  // What divides it up, and the curtains either side.
  p.box(0.05, h, 0.03, { colour: TRIM, at: [x, y, z + 0.1] });
  for (const u of [-0.2, 0.17])
    p.box(w, 0.045, 0.03, { colour: TRIM, at: [x, y + u * h, z + 0.1] });
  for (const s of [-1, 1]) {
    lit.box(w * 0.17, h, 0.01, { colour: 0xd39a5e, at: [x + s * w * 0.41, y, z + 0.093] });
    if (shutters)
      p.box(w * 0.42, h + 0.1, 0.05, {
        colour: look.door,
        pattern: PLANKS,
        at: [x + s * (w * 0.72 + 0.14), y, z + 0.04],
        keep: true,
      });
  }
  p.box(w + 0.42, 0.11, 0.24, { colour: STONE, at: [x, y - h / 2 - 0.17, z + 0.1] });
  p.soft(w + 0.38, 0.13, 0.24, 0.06, { colour: WHITE, at: [x, y - h / 2 - 0.07, z + 0.12] }, 4);
  if (!look.detail) return;
  p.add(new THREE.TorusGeometry(0.2, 0.06, 6, 14), {
    colour: GREEN,
    snow: 0.35,
    at: [x, y + h * 0.2, z + 0.15],
  });
  p.ball(0.06, { colour: 0xc8352f, at: [x, y + h * 0.2 - 0.19, z + 0.2] }, 6);
}

/** One side of a roof: shingles, and the snow on them. */
function side(p: Pieces, slope: Slope, colour: number, seed: number, deep = 0.3): void {
  slab(p, slope, 0.14, colour);
  const up = (a: At): At => [a[0], a[1] + 0.13, a[2]];
  const [a, b, c, d] = slope;
  quilt(p, [up(a), up(b), up(c), up(d)], { deep, bare: 0.32, seed, ragged: 0.22 });
}

/** A stone chimney with two pots on it, up from the roof. */
function stack(p: Pieces, x: number, z: number, from: number, top: number): void {
  p.box(1.5, top - from, 0.95, { colour: ROUGH, pattern: STONES, at: [x, (top + from) / 2, z] });
  p.box(1.68, 0.2, 1.12, { colour: STONE, at: [x, top - 0.05, z] });
  for (const s of [-1, 1])
    p.post(0.17, 0.14, 0.5, { colour: 0x9a5a48, at: [x + s * 0.4, top + 0.28, z] }, 10);
  p.soft(1.6, 0.2, 1.04, 0.09, { colour: WHITE, at: [x, top + 0.13, z] }, 5);
}

/** Builds one facing +z, round the middle of its box. Returns where its smoke comes out. */
export function* grandHouse(
  p: Pieces,
  lit: Pieces,
  { w, d, h }: Pick<Box, 'w' | 'd' | 'h'>,
  look: GrandLook,
  glows: Glow[],
): Generator<void, THREE.Vector3> {
  const rng = new Rng(look.seed);
  const eave = h * 0.55;
  const front = d / 2;
  const over = 0.5;
  const wall = { colour: look.wall, pattern: BLOCK };
  p.box(w, eave, d, { ...wall, at: [0, eave / 2, 0] });
  p.box(w + 0.16, 0.8, d + 0.16, { colour: ROUGH, pattern: STONES, at: [0, 0.4, 0] });
  p.box(w + 0.1, 0.18, d + 0.1, { colour: STONE, at: [0, eave * 0.5, 0] });
  p.box(w + 0.7, 0.34, d + 0.7, { colour: TRIM, at: [0, eave - 0.1, 0] });
  // Four sides of roof up to a ridge that's a good deal shorter than the house.
  const ridge = w / 2 - d * 0.42;
  const [ex, ez] = [w / 2 + over, front + over];
  const low = eave + 0.06;
  const corner = (sx: number, sz: number): At => [sx * ex, low, sz * ez];
  const [r0, r1]: [At, At] = [
    [-ridge, h, 0],
    [ridge, h, 0],
  ];
  for (const s of [1, -1]) side(p, [r0, r1, corner(-1, s), corner(1, s)], look.roof, 3 + s);
  for (const s of [1, -1]) {
    const top: At = s > 0 ? r1 : r0;
    const by: At = [top[0], top[1], 0.02];
    side(p, [[top[0], top[1], -0.02], by, corner(s, -1), corner(s, 1)], look.roof, 9 + s);
  }
  p.soft(ridge * 2 + 0.9, 0.34, 0.7, 0.16, { colour: WHITE, at: [0, h + 0.2, 0] }, 6);

  yield;
  // Two gables, standing out from the front, with a window up in the point of each.
  const out = 0.95;
  const half = Math.min(2.7, w * 0.125);
  const steep = (h - low) / ez;
  const peak = eave + half * 1.12;
  const bays = [-w * 0.335, w * 0.335];
  for (const x of bays) {
    yield;
    const face = front + out;
    p.box(half * 2, eave, out + 0.3, { ...wall, at: [x, eave / 2, front + out / 2 - 0.15] });
    p.box(half * 2 + 0.16, 0.8, 0.3, {
      colour: ROUGH,
      pattern: STONES,
      at: [x, 0.4, face - 0.07],
    });
    const point = new THREE.BufferGeometry();
    point.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-half, 0, 0, half, 0, 0, 0, peak - eave, 0], 3),
    );
    point.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    p.add(point, { ...wall, at: [x, eave, face], keep: true });
    // Back to where it runs into the roof behind it.
    const back = ez - (peak + 0.1 - low) / steep;
    const reach = half + 0.4;
    const foot = eave - 0.4 * 1.12;
    for (const s of [-1, 1]) {
      side(
        p,
        [
          [x, peak + 0.06, face + 0.38],
          [x, peak + 0.06, back],
          [x + s * reach, foot + 0.06, face + 0.38],
          [x + s * reach, foot + 0.06, ez - (foot - low) / steep - 0.3],
        ],
        look.roof,
        x + s * 2,
        0.26,
      );
      board(p, [x, peak - 0.04], [x + s * reach, foot - 0.04], 0.24, 0.06, face + 0.36, TRIM);
    }
    tall(p, lit, [x, 1.95, face], [1.75, 2.1], look, false);
    tall(p, lit, [x, eave * 0.5 + 1.75, face], [1.45, 1.75], look);
    p.post(0.36, 0.36, 0.08, { colour: TRIM, at: [x, eave + half * 0.42, face], turn: [Math.PI / 2, 0, 0] }, 14); // prettier-ignore
    lit.post(0.27, 0.27, 0.02, { colour: WARM, at: [x, eave + half * 0.42, face + 0.05], turn: [Math.PI / 2, 0, 0], keep: true }, 12); // prettier-ignore
    glows.push({ x, y: 1.9, z: face + 0.35, colour: 0xffb765, size: 3 });
  }
  yield;
  // The rest of the windows, either side of the door and over it, and dormers up on the roof.
  const mid = bays[1] as number;
  const beside = (mid - half) * 0.7;
  for (const s of [-1, 1]) {
    tall(p, lit, [s * beside, 1.95, front], [1.05, 1.95], look);
    tall(p, lit, [s * beside, eave * 0.5 + 1.75, front], [1.05, 1.6], look);
    const [dx, dy] = [s * beside * 0.86, eave + 1.05];
    const face = ez - (dy - 0.75 - low) / steep;
    const roofAt = (y: number): number => ez - (y - low) / steep;
    p.box(1.15, 1.5, 1.5, { colour: TRIM, at: [dx, dy, face - 0.75] });
    lit.box(0.66, 0.92, 0.02, { colour: WARM, at: [dx, dy + 0.1, face + 0.02], keep: true });
    p.box(0.045, 0.92, 0.03, { colour: TRIM, at: [dx, dy + 0.1, face + 0.04] });
    for (const t of [-1, 1])
      side(
        p,
        [
          [dx, dy + 1.35, face + 0.22],
          [dx, dy + 1.35, roofAt(dy + 1.35)],
          [dx + t * 0.82, dy + 0.62, face + 0.22],
          [dx + t * 0.82, dy + 0.62, roofAt(dy + 0.62)],
        ],
        look.roof,
        dx + t,
        0.2,
      );
  }
  tall(p, lit, [0, eave * 0.5 + 1.75, front], [1.3, 1.7], look);
  yield;
  // Windows down both ends, for whoever's coming along the road.
  for (const s of [-1, 1])
    for (const z of [-d * 0.24, d * 0.24])
      for (const y of [1.95, eave * 0.5 + 1.75]) {
        const x = s * (w / 2 + 0.03);
        p.box(0.1, 1.95, 1.3, { colour: TRIM, at: [x, y, z] });
        lit.box(0.02, 1.7, 1.05, { colour: WARM, at: [x + s * 0.06, y, z], keep: true });
        p.box(0.03, 1.7, 0.05, { colour: TRIM, at: [x + s * 0.08, y, z] });
      }
  yield;
  // And along the back, which is all there is to see of some of them from town.
  for (const u of [-0.36, -0.13, 0.13, 0.36])
    for (const y of [1.95, eave * 0.5 + 1.75]) {
      p.box(1.36, 1.85, 0.08, { colour: TRIM, at: [u * w, y, -front - 0.02], keep: true });
      lit.box(1.1, 1.6, 0.02, { colour: WARM, at: [u * w, y, -front - 0.07], keep: true });
      p.box(0.05, 1.6, 0.03, { colour: TRIM, at: [u * w, y, -front - 0.09] });
      p.box(1.1, 0.05, 0.03, { colour: TRIM, at: [u * w, y, -front - 0.09] });
    }
  for (const s of [-1, 1])
    stack(p, s * (ridge + 0.4), -d * 0.1, h - 2.4, h + 1.15 + rng.next() * 0.3);
  yield;
  if (look.detail) {
    // White lights all along the eave, and icicles between them.
    for (let x = -w / 2 - 0.3; x < w / 2 + 0.3; x += 0.5) {
      const under = bays.some((b) => Math.abs(b - x) < half + 0.35);
      const z = (under ? front + out + 0.42 : ez) + 0.02;
      if (!under) {
        lit.add(new THREE.OctahedronGeometry(0.05), { colour: 0xfff0cf, at: [x, eave - 0.2, z], keep: true }); // prettier-ignore
        glows.push({ x, y: eave - 0.2, z: z + 0.03, colour: 0xffdfa8, size: 0.4 });
      }
      for (let i = 0; i < 2; i++) {
        if (under || !rng.chance(0.6)) continue;
        const long = rng.range(0.15, 0.6);
        p.add(new THREE.ConeGeometry(0.035, long, p.far ? 3 : 5, 1, p.far), {
          colour: 0xcfe6fb,
          keep: true,
          at: [x + rng.range(-0.2, 0.2), eave - 0.16 - long / 2, z - 0.06],
          turn: [Math.PI, 0, 0],
        });
      }
    }
  } else {
    // A plain way in: two columns, and a flat roof over the door.
    const [reach, high] = [1.7, 3.3];
    for (const s of [-1, 1])
      p.post(0.2, 0.17, high, { colour: TRIM, at: [s * 1.35, high / 2, front + reach - 0.3] }, 10);
    p.box(3.5, 0.36, reach, { colour: TRIM, at: [0, high + 0.1, front + reach / 2] });
    p.soft(3.5, 0.34, reach, 0.16, { colour: WHITE, at: [0, high + 0.4, front + reach / 2] }, 5);
    doors(p, lit, [0, 0.2, front], look, glows);
  }
  return new THREE.Vector3(-(ridge + 0.4), h + 1.75, -d * 0.1);
}

/** Two tall front doors, with a light over them and one either side. */
function doors(p: Pieces, lit: Pieces, [x, y, z]: At, look: GrandLook, glows: Glow[]): void {
  p.box(2.35, 2.95, 0.12, { colour: TRIM, at: [x, y + 1.47, z + 0.02], keep: true });
  for (const s of [-1, 1]) {
    p.box(0.88, 2.3, 0.1, {
      colour: look.door,
      at: [x + s * 0.46, y + 1.15, z + 0.08],
      keep: true,
    });
    for (const v of [0.5, 1.55])
      p.box(0.56, v > 1 ? 0.95 : 0.6, 0.03, { colour: 0x20302a, at: [x + s * 0.46, y + v, z + 0.14] }); // prettier-ignore
    p.ball(0.045, { colour: 0xd9b45a, at: [x + s * 0.12, y + 1.08, z + 0.18] }, 8);
    lit.box(0.16, 0.34, 0.14, {
      colour: 0xffe0a8,
      at: [x + s * 1.42, y + 2, z + 0.14],
      keep: true,
    });
    p.box(0.22, 0.05, 0.2, { colour: IRON, at: [x + s * 1.42, y + 2.2, z + 0.14] });
    glows.push({ x: x + s * 1.42, y: y + 2, z: z + 0.32, colour: 0xffb765, size: 1.8 });
    if (look.detail) {
      p.add(new THREE.TorusGeometry(0.25, 0.08, 7, 18), { colour: GREEN, snow: 0.35, at: [x + s * 0.46, y + 1.62, z + 0.2] }); // prettier-ignore
      p.ball(0.075, { colour: 0xc8352f, at: [x + s * 0.46, y + 1.39, z + 0.28] }, 8);
    }
  }
  lit.box(1.75, 0.34, 0.03, { colour: WARM, at: [x, y + 2.6, z + 0.1], keep: true });
}

/** The one with a yard: the house itself, and the tall porch that's held up by its columns. */
export function* manor(
  p: Pieces,
  lit: Pieces,
  yard: Yard,
  glows: Glow[],
): Generator<void, THREE.Vector3> {
  const { house: home } = yard.boxes;
  const look: GrandLook = {
    ...{ wall: 0xc9c0ae, door: 0x243c33, roof: 0x3b3f48 },
    seed: 'manor',
    detail: true,
  };
  const at = new THREE.Matrix4().makeTranslation(home.x, 0, home.z);
  p.frame = lit.frame = at;
  const own: Glow[] = [];
  const smoke = yield* grandHouse(p, lit, home, look, own);
  yield;
  const [deck] = yard.decks;
  if (deck) {
    p.frame = lit.frame = new THREE.Matrix4();
    const { x, z, w, d, h: up } = deck;
    const [back, front] = [z - d / 2, z + d / 2];
    p.box(w, up, d, { colour: ROUGH, pattern: STONES, at: [x, up / 2 - 0.02, z] });
    p.box(w + 0.08, 0.08, d + 0.04, { colour: 0xc2bdb1, at: [x, up - 0.04, z + 0.02] });
    const columns = yard.posts.filter((c) => c.kind === 'column');
    const top = up + (columns[0]?.h ?? 5);
    for (const c of columns) {
      p.post(c.r, c.r * 0.84, c.h, { colour: TRIM, at: [c.x, up + c.h / 2, c.z], keep: true }, 18);
      for (const [y, r] of [
        [up + 0.09, 1.35],
        [top - 0.09, 1.25],
      ] as const)
        p.box(c.r * 2 * r, 0.18, c.r * 2 * r, { colour: TRIM, at: [c.x, y, c.z] });
      // Greenery wound round them.
      for (let i = 0; i < 26; i++) {
        const [a, y] = [i * 0.74, up + 0.35 + (i / 26) * (c.h - 0.8)];
        const r = c.r * (1 - (0.16 * (y - up)) / c.h) + 0.05;
        const spot: At = [c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r];
        p.ball(0.095, { colour: GREEN, snow: 0.4, at: spot }, 5);
        if (i % 3 === 0) lit.ball(0.035, { colour: 0xfff0cf, at: [spot[0] * 1.012, y, spot[2] + 0.06] }, 5); // prettier-ignore
      }
    }
    // A beam along the top, and a point over it, as deep as the porch.
    const [reach, high] = [w / 2 + 0.25, 1.55];
    p.box(reach * 2, 0.62, d + 0.2, { colour: TRIM, at: [x, top + 0.31, z + 0.05], keep: true });
    const face = front + 0.17;
    const point = new THREE.BufferGeometry();
    const flat = [-reach + 0.1, 0, 0, reach - 0.1, 0, 0, 0, high, 0];
    point.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
    point.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    p.add(point, { colour: 0xd9d4c8, at: [x, top + 0.6, face - 0.1], keep: true });
    for (const s of [-1, 1]) {
      side(
        p,
        [
          [x, top + 0.72 + high, face + 0.2],
          [x, top + 0.72 + high, back],
          [x + s * (reach + 0.25), top + 0.62, face + 0.2],
          [x + s * (reach + 0.25), top + 0.62, back],
        ],
        look.roof,
        s * 5,
        0.26,
      );
      board(p, [x, top + 0.64 + high], [x + s * (reach + 0.25), top + 0.54], 0.22, 0.07, face + 0.17); // prettier-ignore
    }
    // A big lantern hangs in the middle of it.
    p.post(0.02, 0.02, 1.1, { colour: IRON, at: [x, top - 0.55, z + 0.3] }, 6);
    p.box(0.5, 0.06, 0.5, { colour: IRON, at: [x, top - 1.1, z + 0.3] });
    lit.box(0.36, 0.56, 0.36, { colour: 0xffe3b0, at: [x, top - 1.42, z + 0.3], keep: true });
    p.box(0.5, 0.06, 0.5, { colour: IRON, at: [x, top - 1.72, z + 0.3] });
    glows.push({ x, y: top - 1.4, z: z + 0.6, colour: 0xffb765, size: 3.4 });
    const inside: Glow[] = [];
    doors(p, lit, [x, up, back], look, inside);
    glows.push(...inside);
  }
  for (const g of own) glows.push({ ...g, x: g.x + home.x, z: g.z + home.z });
  yield;
  // The steps up to it, in the same stone.
  const { steps } = yard;
  if (steps) {
    const { rises, riseM, treadM, topM } = steps;
    const long = treadM * (rises - 1) + topM;
    for (let i = 0; i < rises; i++) {
      const [far, near] = [-long, -i * treadM - 0.03];
      const o = { colour: 0xb1aca0, at: [steps.x, (i + 0.5) * riseM - 0.012, steps.z + (far + near) / 2] as At }; // prettier-ignore
      p.box(steps.w - 0.05, riseM + 0.01, near - far, o);
    }
    for (const s of [-1, 1]) {
      const x = steps.x + s * (steps.w / 2 + 0.24);
      p.box(0.42, 0.62, long + 0.1, { colour: ROUGH, pattern: STONES, at: [x, 0.31, steps.z - long / 2] }); // prettier-ignore
      p.soft(
        0.46,
        0.14,
        long + 0.12,
        0.06,
        { colour: WHITE, at: [x, 0.66, steps.z - long / 2] },
        5,
      );
    }
  }
  return smoke.add(new THREE.Vector3(home.x, 0, home.z));
}

/** A stone fountain, frozen where it ran, with snow on both its bowls. */
export function fountain(p: Pieces, h: number, r: number): void {
  const stone = { colour: ROUGH, pattern: STONES };
  const smooth = { colour: 0xbdb8ab, snow: 0.6 };
  p.post(r, r, 0.5, { ...stone, at: [0, 0.25, 0] }, 28);
  p.add(new THREE.TorusGeometry(r - 0.06, 0.1, 6, 28), { ...smooth, at: [0, 0.52, 0], turn: [Math.PI / 2, 0, 0], keep: true }); // prettier-ignore
  p.add(new THREE.SphereGeometry(r - 0.1, 22, 8, 0, Math.PI * 2, 0, Math.PI / 2), { colour: WHITE, at: [0, 0.46, 0], scale: [1, 0.22, 1], keep: true }); // prettier-ignore
  const bowl = (y: number, wide: number, seed: string): void => {
    p.post(wide * 0.35, wide, 0.26, { ...smooth, at: [0, y - 0.13, 0], keep: true }, 20);
    p.add(new THREE.SphereGeometry(wide - 0.03, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2), { colour: WHITE, at: [0, y - 0.02, 0], scale: [1, 0.36, 1], keep: true }); // prettier-ignore
    // Where it ran over the edge, it's hanging there still.
    const rng = new Rng(seed);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rng.range(-0.08, 0.08);
      const long = rng.range(0.18, 0.62) * (wide > 0.5 ? 1 : 0.6);
      const at: At = [
        Math.cos(a) * (wide - 0.01),
        y - 0.03 - long / 2,
        Math.sin(a) * (wide - 0.01),
      ];
      p.add(new THREE.ConeGeometry(0.05, long, p.far ? 3 : 6), { colour: i % 3 ? 0xc3dff5 : 0xdcedfb, at, turn: [Math.PI, 0, 0] }); // prettier-ignore
    }
  };
  p.post(0.24, 0.15, h * 0.58, { ...smooth, at: [0, h * 0.29, 0], keep: true }, 14);
  bowl(h * 0.62, r * 0.6, 'low');
  p.post(0.13, 0.09, h * 0.34, { ...smooth, at: [0, h * 0.76, 0] }, 12);
  bowl(h * 0.92, r * 0.3, 'high');
  p.ball(0.12, { ...smooth, at: [0, h + 0.05, 0] }, 12);
}

/** A stone post with a lit lantern on it. */
export function lantern(p: Pieces, lit: Pieces, h: number, r: number, glows: Glow[]): void {
  const w = r * 1.55;
  p.box(w, h, w, { colour: ROUGH, pattern: STONES, at: [0, h / 2, 0] });
  p.box(w + 0.14, 0.1, w + 0.14, { colour: STONE, at: [0, h + 0.03, 0] });
  p.soft(w + 0.1, 0.12, w + 0.1, 0.05, { colour: WHITE, at: [0, h + 0.12, 0] }, 5);
  lit.box(0.2, 0.32, 0.2, { colour: 0xffe3b0, at: [0, h + 0.36, 0], keep: true });
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    // prettier-ignore
    p.box(0.03, 0.34, 0.03, { colour: IRON, at: [x * 0.12, h + 0.36, z * 0.12] });
  p.add(new THREE.ConeGeometry(0.24, 0.2, 4), { colour: IRON, snow: 0.9, at: [0, h + 0.62, 0], turn: [0, Math.PI / 4, 0], keep: true }); // prettier-ignore
  glows.push({ x: 0, y: h + 0.36, z: 0, colour: 0xffb765, size: 2.2 });
}

/** An evergreen clipped to a point, in the same leaves as the hedges. */
export function topiary(p: Pieces, h: number, r: number, seed: string, lights?: Pieces): void {
  evergreen(p, h, r, seed, p.far ? 7 : 14, p.far ? 5 : 12, 0x5f8a58);
  if (!lights) return;
  for (let i = 0; i < 40; i++) {
    const [a, u] = [i * 0.9, i / 40];
    const wide = r * (1 - u) ** 0.75 * 1.02 + 0.02;
    const at: At = [Math.cos(a) * wide, 0.2 + u * (h - 0.3), Math.sin(a) * wide];
    lights.add(new THREE.OctahedronGeometry(0.03), { colour: 0xfff0cf, at });
  }
}

/** One arborvitae: straight sides drawn in to a soft point, fuller on some sides than others, with snow lying in it. */
export function evergreen(
  p: Pieces,
  h: number,
  r: number,
  seed: string,
  sides: number,
  rows: number,
  colour: number,
): void {
  const rng = new Rng(seed);
  const pos: number[] = [];
  const index: number[] = [];
  const turn = rng.range(0, 6);
  for (let j = 0; j <= rows; j++) {
    const u = j / rows;
    const wide = r * Math.min(1, 0.86 + u * 0.9) * (1 - u ** 2.6) ** 0.8;
    for (let i = 0; i < sides; i++) {
      const a = turn + ((i + (j % 2) * 0.5) / sides) * Math.PI * 2;
      const lump = 1 + rng.range(-0.1, 0.1);
      pos.push(Math.cos(a) * wide * lump, u * h, Math.sin(a) * wide * lump);
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < sides; i++) {
      const [a, b] = [j * sides + i, j * sides + ((i + 1) % sides)];
      index.push(a, a + sides, b, b, a + sides, b + sides);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // It's all little sprays that point up and out, so it takes light and snow like something that leans back a bit.
  const normal = g.getAttribute('normal');
  const n = new THREE.Vector3();
  for (let i = 0; i < normal.count; i++) {
    n.fromBufferAttribute(normal, i);
    n.y += 0.3;
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  p.add(g, { colour, snow: 1, pattern: LEAFY, keep: true });
}
