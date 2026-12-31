import * as THREE from 'three';
import type { GameData, Town } from '../data';
import { cut, longRoof } from './houseKit';
import { glowPoints } from './particles';
import { type Glow, Pieces, PLANKS, SIDING, TRIM, WHITE } from './propKit';
import { house, windowAt } from './yardProps';

// Their own house, seen from outside: one low floor with a porch, and the garage on the end with its gable to the
// road. It's drawn facing +z round its own middle. It's nobody's real house.

type Landmark = Town['landmarks'][number];
type Garage = GameData['garage'];

const SAGE = 0x74897b;
const SLATE = 0x474c55;
const RED = 0x7d2a22;
const CREAM = 0xe6e2d6;
const WARM = 0xffc877;
/** The garage walls are this thick (m), and the door runs this far in from the room's front wall. */
const THICK = 0.25;
const TRACK = 0.05;
/** How far the walls outside keep clear of what's drawn inside (m). */
const HAIR = 0.012;
/** Where the garage roof starts. */
const EAVE = 2.95;

/** Where the garage goes from and to along the front. */
const sides = ({ room }: Garage): [number, number] => [
  room.x - room.w / 2 - THICK,
  room.x + room.w / 2 + THICK,
];

/** Everything but the garage's own walls and door. */
export function homeFront(
  p: Pieces,
  lit: Pieces,
  glows: Glow[],
  { w, d, h, posts }: Landmark,
  garage: Garage,
): void {
  const [x0, x1] = sides(garage);
  const Z = d / 2;
  const long = x0 + w / 2;
  const mid = (x0 - w / 2) / 2;
  const at = new THREE.Matrix4().makeTranslation(mid, 0, 0);
  // The house itself, with its bulbs along the eave.
  const own = { solid: new Pieces(p.far), lit: new Pieces(p.far), glows: [] as Glow[] };
  house(
    own.solid,
    own.lit,
    { w: long, d, h },
    { wall: SAGE, door: RED, roof: SLATE, seed: 'home', detail: true, baseM: 0.3 },
    own.glows,
  );
  windowAt(own.solid, own.lit, -3.1, 1.62, Z, 1.9, 1.25, WARM);
  windowAt(own.solid, own.lit, 0.75, 1.62, Z, 1.15, 1.25, WARM);
  p.join(own.solid, p.frame.clone().multiply(at));
  lit.join(own.lit, lit.frame.clone().multiply(at));
  for (const g of own.glows) glows.push({ ...g, x: g.x + mid });
  for (const x of [-3.1, 0.75])
    glows.push({ x: x + mid, y: 1.6, z: Z + 0.3, colour: 0xffb765, size: 2.2 });

  // The garage's roof, with its gable to the road.
  const roofX = (x0 + x1) / 2;
  const roof = new Pieces(p.far);
  longRoof(roof, { w: x1 - x0, d: d + 0.8, eave: EAVE, top: h, over: 0.4, colour: SLATE });
  const front = cut(
    [
      [-(x1 - x0) / 2, 0],
      [(x1 - x0) / 2, 0],
      [0, h - EAVE - 0.03],
    ],
    0.16,
  );
  const wall = { colour: SAGE, pattern: SIDING };
  roof.add(front, { ...wall, at: [0, EAVE, Z - 0.16] });
  roof.add(front, { ...wall, at: [0, EAVE, -Z] });
  // Boards along the edges of it, and a vent up in the peak.
  const half = (x1 - x0) / 2 + 0.4;
  const drop = (0.4 * (h - EAVE)) / ((x1 - x0) / 2);
  const run = Math.hypot(half, h - EAVE + drop);
  const lean = Math.atan2(h - EAVE + drop, half);
  for (const s of [-1, 1])
    roof.box(run, 0.2, 0.05, {
      colour: TRIM,
      at: [(s * half) / 2, (h + EAVE - drop) / 2 - 0.07, Z + 0.4],
      turn: [0, 0, -s * lean],
    });
  roof.box(0.62, 0.46, 0.06, { colour: TRIM, at: [0, h - 0.86, Z + 0.01] });
  for (let i = 0; i < 5; i++)
    roof.box(0.5, 0.05, 0.05, {
      colour: 0xa9b0b4,
      at: [0, h - 1.02 + i * 0.08, Z + 0.04],
      turn: [0.5, 0, 0],
    });
  p.join(roof, p.frame.clone().multiply(new THREE.Matrix4().makeTranslation(roofX, 0, 0)));

  porch(p, lit, glows, posts, Z);
  hoop(p, roofX + garage.opening.x + 0.1, Z);
  bits(p, w, Z, x1);
}

/** Three steps wide of a porch, with a roof of its own over the front door. */
function porch(p: Pieces, lit: Pieces, glows: Glow[], posts: Landmark['posts'], Z: number): void {
  const xs = posts.map((o) => o.x);
  const [a, b] = [Math.min(...xs) - 0.12, Math.max(...xs) + 0.12];
  const [mid, wide, deep, top] = [(a + b) / 2, b - a, 1.5, 0.3];
  p.box(wide, top, deep, { colour: 0x9a8b78, pattern: PLANKS, at: [mid, top / 2, Z + deep / 2] });
  p.box(1.3, top / 2, 0.34, {
    colour: 0x9a8b78,
    pattern: PLANKS,
    at: [mid, top / 4, Z + deep + 0.17],
  });
  // What blew in lies up against the rail.
  p.soft(0.42, 0.12, deep * 0.8, 0.05, { colour: WHITE, at: [a + 0.24, top + 0.03, Z + 0.8] }, 4);
  for (const { x, z } of posts) {
    p.box(0.14, 2.2, 0.14, { colour: TRIM, at: [x, top + 1.1, z] });
    p.box(0.22, 0.12, 0.22, { colour: TRIM, at: [x, top + 0.06, z] });
  }
  for (const x of [a + 0.12, b - 0.12]) {
    p.box(0.07, 0.07, deep - 0.2, { colour: TRIM, at: [x, top + 0.85, Z + deep / 2] });
    for (let i = 0; i < 6; i++)
      p.box(0.04, 0.8, 0.04, { colour: TRIM, at: [x, top + 0.42, Z + 0.16 + i * 0.22] });
  }
  p.box(wide + 0.3, 0.14, deep + 0.3, { colour: TRIM, at: [mid, top + 2.27, Z + deep / 2] });
  p.soft(
    wide + 0.4,
    0.38,
    deep + 0.36,
    0.18,
    { colour: WHITE, at: [mid, top + 2.48, Z + deep / 2] },
    7,
  );
  // The door, its wreath, a mat, and the lamp that's always left on.
  p.box(1.16, 2.16, 0.07, { colour: TRIM, at: [mid, top + 1.06, Z + 0.03] });
  p.box(0.94, 2.02, 0.07, { colour: RED, at: [mid, top + 1.01, Z + 0.06] });
  for (const y of [0.5, 1.45])
    for (const s of [-1, 1])
      p.box(0.32, y < 1 ? 0.6 : 0.72, 0.02, {
        colour: 0x6b231c,
        at: [mid + s * 0.21, top + y, Z + 0.1],
      });
  p.ball(0.04, { colour: 0xd9b45a, at: [mid + 0.37, top + 0.98, Z + 0.13], keep: true }, 8);
  p.add(new THREE.TorusGeometry(0.22, 0.075, 6, 16), {
    colour: 0x2f6b41,
    snow: 0.35,
    at: [mid, top + 1.5, Z + 0.14],
  });
  p.ball(0.07, { colour: 0xc8352f, at: [mid, top + 1.3, Z + 0.2], keep: true }, 8);
  p.box(0.8, 0.02, 0.46, { colour: 0x4b3b2c, at: [mid, top + 0.012, Z + 0.42] });
  lit.box(0.11, 0.2, 0.1, { colour: 0xffe0a8, at: [mid - 0.75, top + 1.65, Z + 0.1] });
  glows.push({ x: mid - 0.75, y: top + 1.65, z: Z + 0.25, colour: 0xffb765, size: 1.9 });
}

/** A basketball hoop over the garage door, with snow on the rim. */
function hoop(p: Pieces, x: number, Z: number): void {
  const [y, z] = [3.25, Z + 0.34];
  p.box(0.06, 0.5, 0.34, { colour: 0x33383d, at: [x, y, Z + 0.17] });
  p.box(1.18, 0.78, 0.04, { colour: 0xeceff1, at: [x, y + 0.06, z] });
  for (const s of [-1, 1]) {
    p.box(0.035, 0.34, 0.01, { colour: RED, at: [x + s * 0.24, y - 0.04, z + 0.025], keep: true });
    p.box(0.5, 0.035, 0.01, { colour: RED, at: [x, y - 0.04 + s * 0.17, z + 0.025], keep: true });
  }
  p.add(new THREE.TorusGeometry(0.225, 0.016, 5, 16).rotateX(Math.PI / 2), {
    colour: 0xd2541f,
    at: [x, y - 0.24, z + 0.28],
    keep: true,
  });
  p.add(new THREE.CylinderGeometry(0.22, 0.14, 0.34, 9, 2, true), {
    colour: 0xdfe3e4,
    at: [x, y - 0.42, z + 0.28],
    keep: true,
  });
  p.soft(1.16, 0.12, 0.13, 0.05, { colour: WHITE, at: [x, y + 0.49, z] }, 3);
}

/** What's round the outside: bushes under the windows, firewood by the garage, and a mailbox at the road. */
function bits(p: Pieces, w: number, Z: number, end: number): void {
  for (const [x, r] of [
    [-w / 2 + 0.9, 0.55],
    [-w / 2 + 2.1, 0.46],
    [-w / 2 + 3.2, 0.52],
    [-1.35, 0.42],
  ] as const) {
    p.ball(r, { colour: 0x3c5a41, snow: 0.6, at: [x, r * 0.62, Z + 0.62] }, 12);
    p.ball(r * 0.94, { colour: WHITE, at: [x, r * 0.95, Z + 0.6], scale: [1, 0.72, 0.94] }, 12);
  }
  // Split logs stacked against the end wall, under a cap of snow.
  for (let row = 0; row < 5; row++)
    for (let i = 0; i < 11 - (row % 2); i++)
      p.post(
        0.085,
        0.085,
        0.42,
        {
          colour: (row * 3 + i) % 4 ? 0xb08a5c : 0x9a7146,
          at: [end + 0.28, 0.1 + row * 0.15, -1.6 + (row % 2) * 0.085 + i * 0.172],
          turn: [0, 0, Math.PI / 2],
          keep: true,
        },
        6,
      );
  p.soft(0.52, 0.24, 2, 0.1, { colour: WHITE, at: [end + 0.28, 0.86, -0.74] }, 5);
}

/**
 * The garage walls, with the opening in the front one. What's in there is the real room (garage/room.ts), drawn through the
 * opening whenever the door's up. They stop a hair short of it on every side, so the two never flicker.
 */
function walls(p: Pieces, lit: Pieces, glows: Glow[], { d }: Landmark, garage: Garage): void {
  const { room, opening, way } = garage;
  const [x0, x1] = sides(garage);
  const Z = d / 2;
  const o0 = room.x + opening.x - opening.w / 2 - HAIR;
  const o1 = o0 + opening.w + HAIR * 2;
  const top = way.h + HAIR;
  const thick = THICK - HAIR * 3;
  const clad = { colour: SAGE, pattern: SIDING };
  p.box(thick, EAVE, d, { ...clad, at: [x1 - thick / 2, EAVE / 2, 0] });
  p.box(thick, EAVE, d, { ...clad, at: [x0 + thick / 2, EAVE / 2, 0] });
  p.box(x1 - x0, EAVE, thick, { ...clad, at: [(x0 + x1) / 2, EAVE / 2, -Z + thick / 2] });
  const front = Z - thick / 2;
  for (const [a, b] of [
    [x0, o0],
    [o1, x1],
  ] as const)
    p.box(b - a, EAVE, thick, { ...clad, at: [(a + b) / 2, EAVE / 2, front] });
  p.box(o1 - o0, EAVE - top, thick, { ...clad, at: [(o0 + o1) / 2, (EAVE + top) / 2, front] });
  // White boards round the opening and down the corners.
  for (const x of [o0 - 0.07, o1 + 0.07])
    p.box(0.14, top + 0.14, 0.05, { colour: TRIM, at: [x, (top + 0.14) / 2, Z + 0.02] });
  p.box(o1 - o0 + 0.28, 0.14, 0.05, { colour: TRIM, at: [(o0 + o1) / 2, top + 0.07, Z + 0.02] });
  for (const x of [x0 + 0.07, x1 - 0.07])
    p.box(0.14, EAVE, 0.04, { colour: TRIM, at: [x, EAVE / 2, Z + 0.01] });
  // A lamp either side.
  for (const x of [o0 - 0.42, o1 + 0.42]) {
    p.box(0.12, 0.26, 0.14, { colour: 0x2f3338, at: [x, 2.0, Z + 0.08] });
    lit.box(0.08, 0.16, 0.1, { colour: 0xffd9a0, at: [x, 1.98, Z + 0.11] });
    glows.push({ x, y: 1.98, z: Z + 0.2, colour: 0xffb765, size: 1.4 });
  }
}

/** One panel of the big door, its middle at the origin. The top one's glass goes in the second. */
function panels(garage: Garage): { plain: THREE.BufferGeometry; glazed: THREE.BufferGeometry } {
  const tall = garage.way.h / PANELS;
  const wide = garage.opening.w + 0.12;
  const p = new Pieces();
  const lit = new Pieces();
  p.box(wide, tall - 0.012, 0.045, { colour: CREAM });
  // What the joints between them are backed with, so no light gets through.
  p.box(wide, tall + 0.004, 0.02, { colour: 0xa9a394, at: [0, 0, -0.004] });
  for (let i = 0; i < 5; i++) {
    const x = ((i - 2) * wide) / 5;
    const across = wide / 5 - 0.16;
    for (const s of [-1, 1]) {
      p.box(across, 0.02, 0.012, { colour: 0xf4f1e8, at: [x, s * (tall / 2 - 0.09), 0.026] });
      p.box(0.02, tall - 0.2, 0.012, { colour: 0xcfcabd, at: [x + (s * across) / 2, 0, 0.026] });
    }
    lit.box(across - 0.08, tall - 0.26, 0.055, { colour: 0xe9b97a, at: [x, 0, 0] });
  }
  return { plain: p.geometry(), glazed: lit.geometry() };
}

/** How many panels the door's in, from the ground up. */
const PANELS = 4;
/** How tight a turn it takes at the top (m). */
const BEND = 0.24;

/** How far up the bottom of it is (m). It starts and stops gently. */
export const upTo = (open: number, { way }: Garage): number =>
  open * open * (3 - 2 * open) * (way.h + 0.1);

/** The big door: its panels go straight up, round the bend, and in along the ceiling. */
export class RollDoor {
  readonly group = new THREE.Group();
  readonly #panels: THREE.InstancedMesh;
  readonly #glass: THREE.InstancedMesh;
  readonly #garage: Garage;
  readonly #high: number;
  #open = -1;

  constructor(garage: Garage, solid: THREE.Material, shine: THREE.Material) {
    this.#garage = garage;
    this.#high = garage.way.h;
    const { plain, glazed } = panels(garage);
    this.#panels = new THREE.InstancedMesh(plain, solid, PANELS);
    this.#glass = new THREE.InstancedMesh(glazed, shine, 1);
    this.group.add(this.#panels, this.#glass);
    this.group.position.z = garage.room.d / 2 - TRACK;
    for (const m of this.group.children) m.frustumCulled = false;
    this.slide(0);
  }

  /** 0 is shut, and 1 is all the way up. True if it moved. */
  slide(open: number): boolean {
    if (open === this.#open) return false;
    this.#open = open;
    const up = upTo(open, this.#garage);
    const turn = (BEND * Math.PI) / 2;
    for (let i = 0; i < PANELS; i++) {
      const along = ((i + 0.5) * this.#high) / PANELS + up;
      const past = along - this.#high + 0.06;
      const m = new THREE.Matrix4();
      if (past <= 0) m.makeTranslation(0, along, 0);
      else {
        const a = Math.min(1, past / turn) * (Math.PI / 2);
        const flat = Math.max(0, past - turn);
        m.makeRotationX(-a).setPosition(
          0,
          this.#high - 0.06 + BEND * Math.sin(a),
          -BEND * (1 - Math.cos(a)) - flat,
        );
      }
      this.#panels.setMatrixAt(i, m);
      if (i === PANELS - 1) this.#glass.setMatrixAt(0, m);
    }
    this.#panels.instanceMatrix.needsUpdate = this.#glass.instanceMatrix.needsUpdate = true;
    return true;
  }
}

/** The garage as it stands in the town, all of it that the real room takes the place of while they're in there. */
export class HomeShell {
  readonly group = new THREE.Group();
  readonly glows: THREE.Points;
  readonly #door: RollDoor;

  constructor(mark: Landmark, garage: Garage, solid: THREE.Material, shine: THREE.Material) {
    const [p, lit, glows] = [new Pieces(true), new Pieces(true), [] as Glow[]];
    walls(p, lit, glows, mark, garage);
    this.glows = glowPoints(glows);
    this.#door = new RollDoor(garage, solid, shine);
    this.#door.group.position.x = garage.room.x + garage.opening.x;
    this.group.add(
      new THREE.Mesh(p.geometry(), solid),
      new THREE.Mesh(lit.geometry(), shine),
      this.glows,
      this.#door.group,
    );
  }

  /** True if it moved. */
  slide(open: number): boolean {
    return this.#door.slide(open);
  }
}
