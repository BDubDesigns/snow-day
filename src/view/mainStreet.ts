import * as THREE from 'three';
import { Bumps } from '../core/ground';
import { Rng } from '../core/rng';
import { FACES, parkedIn, type Place, type Pole, powerLines, rowOf } from '../core/town';
import type { GameData, Town } from '../data';
import { board, cut, longRoof, PAINTED, quilt, type Slope, slab, type Spot } from './houseKit';
import { homeFront } from './homeFront';
import { words } from './lettering';
import { BARK, type Glow, Pieces, PLANKS, SIDING, WHITE } from './propKit';
import { storeFront } from './storeFront';

// What makes the main street look like itself: the fire station and the bar side by side, both boarded up
// and down in the same dark brown, power poles along one side of the road, and tall street lamps along the
// other. Each building is drawn facing +z, round the middle of its own ground.

/** The rough brown boards on both of them. */
const ROUGH = 0x7d5c43;
const DARK = 0x3a2c22;
const STEEL = 0x9aa3ab;
const WARM = 0xffcf87;

type Landmark = Town['landmarks'][number];
type Post = Landmark['posts'][number];

/** Pale letters, every stroke of them however far off it's drawn. */
function sign(p: Pieces, text: string, at: Spot, tall: number, z: number, colour = 0xf4f0e4): void {
  const letters = new Pieces();
  words(letters, text, at, tall, z, colour);
  p.join(letters, p.frame);
}

/** A roll-up garage door, in panels, with a row of little windows. */
function rollDoor(p: Pieces, lit: Pieces, x: number, z: number, colour: number): void {
  const [w, h, rows] = [3.5, 3.25, 5];
  p.box(w + 0.3, h + 0.15, 0.08, { colour: DARK, at: [x, (h + 0.15) / 2, z] });
  for (let r = 0; r < rows; r++) {
    const y = ((r + 0.5) * h) / rows;
    p.box(w, h / rows - 0.035, 0.07, { colour, at: [x, y, z + 0.04] });
    if (r !== 3) continue;
    for (const s of [-1.5, -0.5, 0.5, 1.5])
      lit.box(0.62, 0.34, 0.02, { colour: 0xe9b36c, at: [x + s * 0.82, y, z + 0.085] });
  }
  // What the wind left against the bottom of it.
  p.soft(w * 0.96, 0.16, 0.34, 0.08, { colour: WHITE, at: [x, 0.02, z + 0.16] }, 3);
}

/** One floor with a wide, low point to the street and two doors for the trucks. */
function station(p: Pieces, lit: Pieces, glows: Glow[], { w, d, h }: Landmark): void {
  const eave = 3.75;
  const front = d / 2;
  p.box(w, eave, d - 0.1, { colour: 0xe4e7e8, pattern: SIDING, at: [0, eave / 2, -0.05] });
  const face: Spot[] = [
    [-w / 2, 0],
    [w / 2, 0],
    [w / 2, eave],
    [0, h],
    [-w / 2, eave],
  ];
  p.add(cut(face, 0.16), { colour: ROUGH, pattern: PLANKS, at: [0, 0, front - 0.08] });
  const gable: Spot[] = [
    [-w / 2, eave],
    [w / 2, eave],
    [0, h],
  ];
  p.add(cut(gable, 0.1), { colour: 0xe4e7e8, pattern: SIDING, at: [0, 0, -front] });
  longRoof(p, { w, d: d + 1.1, eave, top: h + 0.02, over: 0.45, colour: 0x3f6b4f });
  const z = front + 0.1;
  // The painted boards that finish the edge of the roof.
  for (const s of [-1, 1])
    board(p, [0, h - 0.04], [s * (w / 2 + 0.4), eave - 0.2], 0.24, 0.08, front + 0.56, 0xdfe3e2);
  rollDoor(p, lit, -3.3, z, 0x9b9f9f);
  rollDoor(p, lit, 3.3, z, 0xeceeec);
  // Between them, a plain white door with the sign over it.
  p.box(1.12, 2.24, 0.08, { colour: DARK, at: [0, 1.12, z] });
  p.box(0.94, 2.1, 0.08, { colour: PAINTED, at: [0, 1.05, z + 0.03] });
  p.ball(0.045, { colour: 0x8a7a50, at: [0.36, 1.02, z + 0.1] }, 8);
  p.box(3.5, 0.56, 0.06, { colour: 0x8a2620, at: [0, 4.06, z + 0.02] });
  sign(p, 'FIRE STATION', [0, 4.06], 0.3, z + 0.055);
  for (const x of [-5.45, 0, 5.45]) {
    p.box(0.2, 0.22, 0.26, { colour: 0x2f3338, at: [x, 3.55, z + 0.1] });
    lit.box(0.15, 0.05, 0.2, { colour: 0xfff0cf, at: [x, 3.42, z + 0.12] });
    glows.push({ x, y: 3.38, z: z + 0.2, colour: 0xffd9a0, size: 1.7 });
  }
  // Small windows, all down the side by the corner and a few down the other.
  for (const s of [-1, 1])
    for (const at of s < 0 ? [10, 5.5, 1, -3.5, -8] : [4, -6]) {
      const x = s * (w / 2 + 0.02);
      p.box(0.07, 0.95, 1.35, { colour: 0xc9ced1, at: [x, 2.35, at] });
      lit.box(0.05, 0.75, 1.15, {
        colour: at === 5.5 ? WARM : 0x7e93a8,
        at: [x * 1.004, 2.35, at],
      });
      p.soft(0.2, 0.12, 1.4, 0.05, { colour: WHITE, at: [x * 1.01, 1.9, at] }, 2);
    }
  // The radio's aerial.
  p.post(0.035, 0.02, 5.4, { colour: STEEL, at: [-2.2, h + 1.7, 4] }, 5);
  for (const [y, long] of [
    [3.2, 1.3],
    [3.8, 0.9],
  ] as const)
    p.box(long, 0.035, 0.035, { colour: STEEL, at: [-2.2, h + y, 4] });
}

/** One floor behind a tall front that steps up in the middle, right on the sidewalk. */
function bar(p: Pieces, lit: Pieces, glows: Glow[], { w, d, h, posts }: Landmark): void {
  const eave = 2.9;
  const front = d / 2;
  p.box(w, eave, d - 0.2, { colour: ROUGH, pattern: PLANKS, at: [0, eave / 2, -0.1] });
  longRoof(p, { w, d: d - 0.2, eave, top: 4, over: 0.4, colour: 0x7a3a28 });
  const [low, mid] = [3.65, 4.4];
  const steps: Spot[] = [
    [-w / 2 - 0.1, 0],
    [w / 2 + 0.1, 0],
    [w / 2 + 0.1, low],
    [w * 0.34, low],
    [w * 0.34, mid],
    [w * 0.19, mid],
    [w * 0.19, h],
    [-w * 0.19, h],
    [-w * 0.19, mid],
    [-w * 0.34, mid],
    [-w * 0.34, low],
    [-w / 2 - 0.1, low],
  ];
  p.add(cut(steps, 0.2), { colour: ROUGH, pattern: PLANKS, at: [0, 0, front - 0.1] });
  // A board along the top of every step, with snow on it.
  for (const [x0, x1, y] of [
    [-w / 2 - 0.1, -w * 0.34, low],
    [-w * 0.34, -w * 0.19, mid],
    [-w * 0.19, w * 0.19, h],
    [w * 0.19, w * 0.34, mid],
    [w * 0.34, w / 2 + 0.1, low],
  ] as const) {
    const at = (x0 + x1) / 2;
    p.box(x1 - x0 + 0.08, 0.1, 0.32, { colour: DARK, at: [at, y + 0.03, front] });
    p.soft(x1 - x0, 0.24, 0.32, 0.11, { colour: WHITE, at: [at, y + 0.16, front] }, 4);
  }
  const z = front + 0.1;
  // The awning, over the left two thirds of it, and it has sagged in the middle.
  const [a0, a1] = [-w / 2 + 0.15, w * 0.17];
  const sag = (a0 + a1) / 2;
  for (const [x0, x1, s0, s1] of [
    [a0, sag, 0, 0.11],
    [sag, a1, 0.11, 0],
  ] as const) {
    const slope: Slope = [
      [x0, 2.98 - s0 * 0.4, z],
      [x1, 2.98 - s1 * 0.4, z],
      [x0, 2.5 - s0, z + 1.5],
      [x1, 2.5 - s1, z + 1.5],
    ];
    slab(p, slope, 0.09, 0x6d5c4a);
    quilt(p, slope, { deep: 0.2, bare: 0.12, seed: 8 + x0, ragged: 0.12 });
  }
  for (const x of [a0 + 0.15, sag, a1 - 0.15]) {
    const y = x === sag ? 2.36 : 2.46;
    p.post(0.075, 0.065, y, { colour: DARK, pattern: BARK, at: [x, y / 2, z + 1.4] }, 7);
    p.ball(0.2, { colour: WHITE, at: [x, 0, z + 1.4], scale: [1, 0.55, 1] }, 8);
  }
  // Old barn lamps over that, on bent arms.
  for (const x of [-4.2, -2.1, 0]) {
    p.box(0.045, 0.045, 0.42, { colour: 0x24282b, at: [x, 3.55, z + 0.2] });
    p.add(new THREE.ConeGeometry(0.2, 0.17, 10, 1, true), {
      colour: 0x2d4238,
      at: [x, 3.46, z + 0.42],
    });
    lit.ball(0.07, { colour: 0xffe2ad, at: [x, 3.41, z + 0.42] }, 6);
    glows.push({ x, y: 3.38, z: z + 0.45, colour: 0xffb765, size: 1.5 });
  }
  // The door, with an antler over it.
  const door = -1.3;
  p.box(1.16, 2.24, 0.06, { colour: DARK, at: [door, 1.12, z + 0.02] });
  p.box(0.96, 2.1, 0.08, { colour: 0x6b231c, pattern: PLANKS, at: [door, 1.05, z + 0.04] });
  lit.box(0.4, 0.4, 0.02, { colour: WARM, at: [door, 1.62, z + 0.09] });
  for (const s of [-1, 1])
    for (const [x0, y0, x1, y1] of [
      [0.03, 2.32, 0.24, 2.36],
      [0.24, 2.36, 0.36, 2.58],
      [0.17, 2.35, 0.19, 2.52],
      [0.3, 2.47, 0.24, 2.62],
    ] as const)
      board(p, [door + s * x0, y0], [door + s * x1, y1], 0.035, 0.035, z + 0.12, 0xd9cdb4);
  for (const x of [-3.6, 0.95]) {
    p.box(1.72, 1.12, 0.07, { colour: DARK, at: [x, 1.55, z + 0.01] });
    lit.box(1.52, 0.92, 0.02, { colour: 0xf2a957, at: [x, 1.55, z + 0.05] });
    p.box(0.05, 0.94, 0.03, { colour: DARK, at: [x, 1.55, z + 0.065] });
    glows.push({ x, y: 1.5, z: z + 0.3, colour: 0xffa54a, size: 2.2 });
  }
  // Its name, painted on a big board up where the front's tallest, with a line round it.
  const name = { x: 0, y: 4.32, w: 4.06, h: 1.12 };
  p.box(name.w, name.h, 0.1, { colour: 0x2d5b45, at: [name.x, name.y, z + 0.04] });
  for (const s of [-1, 1]) {
    const line = { colour: 0xe9c878, keep: true };
    const [across, up] = [name.w / 2 - 0.09, name.h / 2 - 0.09];
    p.box(across * 2 + 0.04, 0.04, 0.02, { ...line, at: [name.x, name.y + s * up, z + 0.09] });
    p.box(0.04, up * 2, 0.02, { ...line, at: [name.x + s * across, name.y, z + 0.09] });
  }
  sign(p, 'PLOWED INN', [name.x, name.y + 0.13], 0.42, z + 0.1);
  sign(p, 'TAVERN & ROOMS', [name.x, name.y - 0.31], 0.2, z + 0.1, 0xf3d79a);
  // What they're pouring tonight, chalked on a slate on the bare third.
  const slate = w * 0.335;
  p.box(2.2, 1.62, 0.07, { colour: 0x6f5a45, at: [slate, 2.16, z + 0.03] });
  p.box(2.02, 1.44, 0.04, { colour: 0x20262a, at: [slate, 2.16, z + 0.06] });
  p.soft(2.16, 0.15, 0.16, 0.07, { colour: WHITE, at: [slate, 3, z + 0.04] }, 3);
  sign(p, 'DRINK SPECIAL', [slate, 2.67], 0.13, z + 0.085, 0xd6dbd8);
  sign(p, "GETTIN'", [slate, 2.29], 0.32, z + 0.085, 0xf1c95b);
  sign(p, 'PLOWED', [slate, 1.8], 0.32, z + 0.085, 0xf1c95b);
  // A wagon wheel leaned on the wall, and two half barrels.
  const hub: [number, number, number] = [w * 0.36, 0.58, z + 0.16];
  p.add(new THREE.TorusGeometry(0.55, 0.045, 5, 18), {
    colour: 0x6f5a45,
    at: hub,
    turn: [-0.16, 0, 0],
  });
  for (let i = 0; i < 5; i++)
    p.box(1.06, 0.045, 0.04, { colour: 0x6f5a45, at: hub, turn: [-0.16, 0, (i * Math.PI) / 5] });
  for (const x of [-2.35, 0.02]) {
    p.post(0.27, 0.33, 0.46, { colour: 0x5e4733, pattern: PLANKS, at: [x, 0.23, z + 0.42] }, 12);
    p.ball(0.32, { colour: WHITE, at: [x, 0.44, z + 0.42], scale: [1, 0.5, 1] }, 10);
  }
  const [left, right, lot] = posts as [Post, Post, Post];
  motto(p, left, right);
  parking(p, lot, w / 2 + 4);
}

/** The board by the lot, where whoever drives past can read it. */
function motto(p: Pieces, left: Post, right: Post): void {
  const [mid, z] = [(left.x + right.x) / 2, left.z];
  const [w, h, y] = [3.5, 2.16, 2.85];
  for (const { x } of [left, right]) {
    p.box(0.17, 4.15, 0.17, { colour: DARK, pattern: PLANKS, at: [x, 2.07, z - 0.1] });
    p.ball(0.15, { colour: WHITE, at: [x, 4.16, z - 0.1], scale: [1, 0.6, 1] }, 8);
  }
  p.box(w, h, 0.08, { colour: 0x2d5b45, at: [mid, y, z + 0.03] });
  for (const s of [-1, 1]) {
    const line = { colour: 0xe9c878, keep: true };
    const [across, up] = [w / 2 - 0.08, h / 2 - 0.08];
    p.box(across * 2 + 0.04, 0.04, 0.02, { ...line, at: [mid, y + s * up, z + 0.075] });
    p.box(0.04, up * 2, 0.02, { ...line, at: [mid + s * across, y, z + 0.075] });
  }
  p.soft(w, 0.2, 0.26, 0.09, { colour: WHITE, at: [mid, y + h / 2 + 0.07, z] }, 4);
  for (const [text, up, tall, colour] of [
    ['WHERE THE ONLY', 0.76, 0.245, 0xf4f0e4],
    ['THING GETTING', 0.37, 0.245, 0xf4f0e4],
    ['PLOWED', -0.14, 0.46, 0xf1c95b],
    ['IS THE PATRONS', -0.7, 0.245, 0xf4f0e4],
  ] as const)
    sign(p, text, [mid, y + up], tall, z + 0.08, colour);
}

/** The lines on the lot beside the bar, a kerb at the end of each place, and the sign that says who they're for. */
function parking(p: Pieces, at: Post, from: number): void {
  const paint = { colour: 0xf2dc86, keep: true };
  const [far, long, wide] = [from + 11.6 - 0.5, 4.9, 2.75];
  for (let i = 0; i <= 4; i++) {
    const z = 4.2 - i * wide;
    p.box(long, 0.02, 0.15, { ...paint, at: [far - long / 2, 0.014, z] });
    if (i === 4) continue;
    p.box(0.17, 0.14, 1.8, { colour: 0xa7a59d, at: [far - 0.35, 0.07, z - wide / 2] });
    p.soft(0.16, 0.06, 1.7, 0.03, { colour: WHITE, at: [far - 0.35, 0.16, z - wide / 2] }, 2);
  }
  const { x, z } = at;
  p.box(0.09, 2.5, 0.09, { colour: STEEL, at: [x, 1.25, z - 0.06] });
  p.box(1.7, 0.84, 0.05, { colour: 0x2f4f7d, at: [x, 2.1, z] });
  p.box(1.62, 0.76, 0.02, { colour: 0x27446e, at: [x, 2.1, z + 0.025] });
  sign(p, 'PATRON', [x, 2.27], 0.23, z + 0.04);
  sign(p, 'PARKING', [x, 1.93], 0.23, z + 0.04);
  p.soft(1.7, 0.13, 0.16, 0.06, { colour: WHITE, at: [x, 2.57, z] }, 3);
}

/** What's left to see of each car out front of the bar: its paint, and what's on its aerial. */
const STUCK = [
  { paint: 0x9c3b32, tag: 0xff8a2a },
  { paint: 0xc79a3c, tag: null },
  { paint: 0x4d6f8c, tag: 0xd8433a },
] as const;
/** The first three sit on the arm, that far along the road from the middle of the pole (m). */
const ARM_M = 0.13;

/**
 * Where each wire from one pole to another starts and ends. Between two that don't face the same way, like the ones at a
 * corner, the three up on the arms go across in the order that keeps them clear of each other.
 */
export function wiresBetween(
  a: Pole,
  b: Pole,
): { from: THREE.Vector3; to: THREE.Vector3; sagM: number }[] {
  const on = (p: Pole, { x, down }: { x: number; down: number }, armM: number): THREE.Vector3 => {
    const { faces: f } = p;
    return new THREE.Vector3(
      p.x + x * f.x + armM * f.z,
      p.highM - down,
      p.z + x * f.z - armM * f.x,
    );
  };
  const side = (p: Pole): number => p.faces.x * (b.z - a.z) - p.faces.z * (b.x - a.x);
  const over = side(a) * side(b) < 0;
  const arms = WIRES.slice(0, 3);
  return WIRES.map((wire, i) => {
    const arm = i < arms.length ? ARM_M : 0;
    const end = arm && over ? (arms[arms.length - 1 - i] ?? wire) : wire;
    return { from: on(a, wire, arm), to: on(b, end, arm), sagM: wire.sagM };
  });
}

/**
 * A car that was parked there when the plough went by, on its +x side: a long mound up against it, with a bit
 * of roof showing. The snow's lower on the side by the sidewalk.
 */
function buried(p: Pieces, i: number): void {
  const { paint, tag } = STUCK[i % STUCK.length] as (typeof STUCK)[number];
  const side = -1;
  const at = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  p.box(1.62, 0.5, 3.9, { colour: paint, at: at(0, 0.55, 0) });
  // The cabin leans in toward the roof, with glass all round it.
  p.add(new THREE.CylinderGeometry(0.82, 1.08, 0.46, 4, 1).rotateY(Math.PI / 4), {
    colour: 0x2b333c,
    at: at(0, 1.1, -0.2),
    scale: [1, 1, 1.55],
  });
  p.soft(1.2, 0.1, 1.85, 0.05, { colour: paint, at: at(0, 1.36, -0.2) }, 3);
  p.soft(1.16, 0.26, 1.72, 0.12, { colour: WHITE, at: at(side * -0.05, 1.5, -0.24) }, 4);
  p.box(0.2, 0.14, 0.09, { colour: paint, at: at(side * 0.95, 1, 0.62) });
  p.soft(0.2, 0.1, 0.13, 0.04, { colour: WHITE, at: at(side * 0.95, 1.1, 0.62) }, 2);
  const mast = { colour: 0x2a2d31, turn: [-0.12, 0, side * 0.05] as [number, number, number] };
  p.twig(0.014, 0.009, 1.05, { ...mast, at: at(side * -0.6, 1.5, 0.95) }, 4);
  if (tag) p.ball(0.07, { colour: tag, at: at(side * -0.625, 2.02, 0.89), keep: true }, 6);

  const [across, long] = [13, 23];
  const bumps = new Bumps(`stuck${String(i)}`);
  const [pos, index]: [number[], number[]] = [[], []];
  for (let b = 0; b < long; b++)
    for (let a = 0; a < across; a++) {
      const [u, v] = [(a / (across - 1)) * 2 - 1, (b / (long - 1)) * 2 - 1];
      const [mx, mz] = [u * 1.3 - 0.35, v * 3.1];
      const swell = (1 - Math.abs(u) ** 2.6) * (1 - v ** 4);
      // The wind has scooped it out along one side, down to the glass and the mirror.
      const bare = Math.exp(-(((mx - side * 0.95) / 0.5) ** 2) - ((mz - 0.2) / 1.05) ** 2);
      // And a little of the windscreen shows from the street.
      const glass = Math.exp(-((mx / 0.62) ** 2) - ((mz - 1.05) / 0.6) ** 2);
      const y = swell * (1.22 + 0.16 * bumps.at(mx * 0.9, mz * 0.8) - 0.5 * bare - 0.4 * glass);
      pos.push(mx, Math.max(0, y), mz);
      if (a === across - 1 || b === long - 1) continue;
      const k = b * across + a;
      index.push(k, k + across, k + 1, k + 1, k + across, k + across + 1);
    }
  const mound = new THREE.BufferGeometry();
  mound.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  mound.setIndex(index);
  mound.computeVertexNormals();
  p.add(mound, { colour: WHITE, at: at(0, 0, 0) });
}

/** A painted board on two posts, on the way into town. */
function welcome(p: Pieces, _lit: Pieces, _glows: Glow[], { w, h }: Landmark): void {
  const wood = 0x5a4230;
  for (const s of [-1, 1]) {
    p.box(0.2, h, 0.2, { colour: wood, at: [s * (w / 2 - 0.12), h / 2, 0] });
    p.ball(0.16, { colour: WHITE, at: [s * (w / 2 - 0.12), h + 0.02, 0], scale: [1, 0.6, 1] }, 8);
  }
  p.box(w - 0.36, 1.35, 0.1, { colour: 0x2f5a46, at: [0, h - 0.85, 0] });
  p.box(w - 0.5, 1.2, 0.12, { colour: 0x274b3b, at: [0, h - 0.85, 0] });
  p.soft(w - 0.4, 0.2, 0.24, 0.08, { colour: WHITE, at: [0, h - 0.1, 0] }, 3);
  sign(p, 'WELCOME TO', [0, h - 0.52], 0.22, 0.07);
  sign(p, "WILLIAMSON'S LANDING", [0, h - 0.98], 0.21, 0.07);
}

/** How far apart the markers are along a road nobody has plowed, and how far off the edge of it (m). */
const MARKS = { everyM: 9, offM: 0.6 };

/** Both sides of every road that somebody has to plow, so there's telling where it goes under the snow. None stands in another road. */
export function markersAlong(town: Town): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (const { runs, at, from, to, halfM, snowed, hired } of town.streets) {
    if (!snowed && !hired) continue;
    const n = Math.round((to - from) / MARKS.everyM);
    for (let i = 0; i <= n; i++)
      for (const side of [-1, 1]) {
        const along = from + ((to - from) * i) / n;
        const off = at + side * (halfM + MARKS.offM);
        const [x, z] = runs === 'east' ? [along, off] : [off, along];
        const inRoad = town.streets.some((o) => {
          const [a, b] = o.runs === 'east' ? [x, z - o.at] : [z, x - o.at];
          const reach = o.halfM + MARKS.offM * 0.9;
          return Math.abs(b) < reach && a > o.from - reach && a < o.to + reach;
        });
        const shut = town.closed.some(
          (c) => Math.abs(x - c.x) < c.w / 2 + 2 && Math.abs(z - c.z) < c.d / 2 + 2,
        );
        if (!inRoad && !shut) out.push({ x, z });
      }
  }
  return out;
}

/** A tall orange stick with a white band on it, the sort that shows a plow where the edge of the road is. */
function marker(p: Pieces): void {
  p.box(0.07, 2, 0.07, { colour: 0xe0591a, at: [0, 1, 0] });
  p.box(0.08, 0.22, 0.08, { colour: 0xf4f1e6, at: [0, 1.72, 0] });
}

/** Where the board stands, and which way it faces, in front of a pile that shuts a road off. */
export function boardAt({ x, z, w, d, faces }: Town['closed'][number]): Place {
  // The other way from a house on that side of a street.
  const way = { x: -FACES[faces].x, z: -FACES[faces].z };
  const out = (way.x ? w : d) / 2 + 1.9;
  return { x: x + way.x * out, z: z + way.z * out, faces: way };
}

/** The board in front of a pile that shuts a road off. */
export function roadClosed(p: Pieces, lit: Pieces): void {
  for (const s of [-1, 1]) p.box(0.09, 1.75, 0.09, { colour: STEEL, at: [s * 0.95, 0.85, 0] });
  p.box(2.5, 0.72, 0.05, { colour: 0xe9e6dc, at: [0, 1.38, 0] });
  p.box(2.5, 0.22, 0.05, { colour: 0xd9622b, at: [0, 0.72, 0] });
  for (let i = -2; i <= 2; i++)
    p.box(0.16, 0.24, 0.06, { colour: 0xe9e6dc, at: [i * 0.5, 0.72, 0.005], turn: [0, 0, 0.6] });
  const letters = new Pieces();
  words(letters, 'ROAD CLOSED', [0, 1.38], 0.24, 0.035, 0x23262a);
  p.join(letters, p.frame);
  p.soft(2.5, 0.14, 0.14, 0.06, { colour: WHITE, at: [0, 1.79, 0] }, 3);
  for (const s of [-1, 1]) lit.ball(0.09, { colour: 0xffab3d, at: [s * 0.95, 1.9, 0.02] }, 8);
}

const BUILD = { bar, station, welcome };

/** Puts up one of the buildings, wherever the pieces' frame says. */
export function landmark(
  p: Pieces,
  lit: Pieces,
  glows: Glow[],
  which: Landmark,
  { store, garage }: Pick<GameData, 'store' | 'garage'>,
): void {
  if (which.id === 'store') storeFront(p, lit, glows, which, store);
  else if (which.id === 'home') homeFront(p, lit, glows, which, garage);
  else BUILD[which.id](p, lit, glows, which);
}

/** A hydrant at the corner of the station's concrete. */
function hydrant(p: Pieces): void {
  const [yellow, green] = [0xd9a92c, 0x2f6b4a];
  p.post(0.13, 0.12, 0.72, { colour: yellow, at: [0, 0.36, 0] }, 10);
  p.box(0.42, 0.12, 0.12, { colour: green, at: [0, 0.52, 0] });
  p.ball(0.14, { colour: green, at: [0, 0.74, 0] }, 10);
  p.ball(0.16, { colour: WHITE, at: [0, 0.86, 0], scale: [1, 0.6, 1] }, 8);
}

/** How a wire hangs off a pole: how far to the side, how far down from the top, and how much it sags (m). */
const WIRES = [
  { x: -1.08, down: 0.42, sagM: 0.55 },
  { x: 0.42, down: 0.42, sagM: 0.6 },
  { x: 1.08, down: 0.42, sagM: 0.52 },
  { x: 0.12, down: 1.75, sagM: 0.7 },
  { x: 0.14, down: 2.95, sagM: 0.85 },
  { x: 0.14, down: 3.25, sagM: 0.8 },
] as const;

/** A wooden power pole. The road is over at +z, and the wires go past it along x. */
function pole(p: Pieces, highM: number, rng: Rng, can: boolean): void {
  const wood = 0x6a5746;
  p.post(0.17, 0.11, highM + 0.3, { colour: wood, pattern: BARK, at: [0, highM / 2 - 0.15, 0] }, 8);
  const y = highM - 0.55;
  const lean = rng.range(-0.025, 0.025);
  p.box(0.1, 0.12, 2.4, { colour: wood, at: [ARM_M, y, 0], turn: [lean, 0, 0] });
  p.soft(
    0.12,
    0.07,
    2.36,
    0.03,
    { colour: WHITE, at: [ARM_M, y + 0.085, 0], turn: [lean, 0, 0] },
    2,
  );
  for (const s of [-1, 1])
    p.box(0.03, 0.03, 0.75, {
      colour: STEEL,
      at: [0.12, y - 0.24, s * 0.3],
      turn: [s * 0.85, 0, 0],
    });
  for (const { x, down } of WIRES.slice(0, 3))
    p.post(0.05, 0.04, 0.16, { colour: 0x8a9298, at: [ARM_M, highM - down - 0.03, x] }, 6);
  if (can) {
    p.post(0.25, 0.25, 0.85, { colour: 0xa9b0b5, at: [0.06, highM - 1.9, 0.42] }, 12);
    p.ball(0.25, { colour: WHITE, at: [0.06, highM - 1.46, 0.42], scale: [1, 0.4, 1] }, 8);
  }
  p.ball(0.42, { colour: WHITE, at: [0, 0.18, 0], scale: [1, 0.6, 1] }, 9);
}

/** A tall steel lamp whose arm curves out over the road, toward +z. */
function lamp(p: Pieces, lit: Pieces, highM: number): void {
  const up = highM - 1.5;
  p.post(0.13, 0.13, 0.5, { colour: STEEL, at: [0, 0.2, 0] }, 8);
  p.post(0.09, 0.062, up + 0.2, { colour: STEEL, at: [0, up / 2, 0] }, 8);
  const arm = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, up, 0),
    new THREE.Vector3(0, up + 0.75, 0.16),
    new THREE.Vector3(0, up + 1.3, 0.85),
    new THREE.Vector3(0, highM, 2.1),
  ]);
  p.add(new THREE.TubeGeometry(arm, 9, 0.05, 6), { colour: STEEL });
  p.soft(0.3, 0.16, 0.74, 0.07, { colour: 0x8d959c, at: [0, highM, 2.42] }, 3);
  p.soft(0.27, 0.1, 0.7, 0.05, { colour: WHITE, at: [0, highM + 0.1, 2.42] }, 3);
  lit.box(0.2, 0.05, 0.42, { colour: 0xdfe6ea, at: [0, highM - 0.085, 2.45] });
  p.ball(0.36, { colour: WHITE, at: [0, 0.14, 0], scale: [1, 0.55, 1] }, 9);
}

/**
 * Everything standing along the edges of the road, put where it goes in the town, and the wires from pole
 * to pole as pairs of points.
 */
export function alongTheRoad(
  town: Town,
  p: Pieces,
  lit: Pieces,
  frame: (place: Place) => THREE.Matrix4,
): THREE.BufferGeometry {
  const rng = new Rng('poles');
  const lines = powerLines(town);
  for (const row of lines.rows)
    row.forEach((place, i) => {
      p.frame = frame(place);
      pole(p, place.highM, rng, i % 3 === 1);
    });
  for (const place of rowOf(town, town.lamps)) {
    p.frame = lit.frame = frame(place);
    lamp(p, lit, town.lamps.highM);
  }
  for (const { x, z } of markersAlong(town)) {
    p.frame = lit.frame = new THREE.Matrix4().makeTranslation(x, 0, z);
    marker(p);
  }
  for (const pile of town.closed) {
    // One that somebody can plow through gets a board that can be knocked down (view/closedBoard.ts).
    if (pile.gives) continue;
    p.frame = lit.frame = frame(boardAt(pile));
    roadClosed(p, lit);
  }
  parkedIn(town).forEach(({ x, z, faces: f }, i) => {
    // Along the street, with the road on its right.
    p.frame = frame({ x, z, faces: { x: -f.z, z: f.x } });
    buried(p, i);
  });
  const at = town.landmarks.find((l) => l.id === 'station');
  const [pad] = town.pads;
  if (at && pad) {
    p.frame = new THREE.Matrix4().makeTranslation(
      pad.x + pad.w / 2 - 1.3,
      0,
      pad.z + pad.d / 2 + 0.9,
    );
    hydrant(p);
  }
  const wires: number[] = [];
  const spans = 9;
  for (const [a, b] of lines.spans)
    for (const { from, to, sagM } of wiresBetween(a, b)) {
      const spot = (t: number): [number, number, number] => {
        const { x, y, z } = from.clone().lerp(to, t);
        return [x, y - 4 * sagM * t * (1 - t), z];
      };
      for (let k = 0; k < spans; k++) wires.push(...spot(k / spans), ...spot((k + 1) / spans));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  return g;
}
