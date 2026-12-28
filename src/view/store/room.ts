import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { GameData } from '../../data';
import { Pieces } from '../propKit';
import { gapsOf, HEAD, SIDE0, SIDE1, SIDE_SILL, SILL, THICK } from '../storeFront';
import { type Section, Stock } from './goods';
import { aisleSign, arched, carved, exitSign, type Hanging, produceSign } from './signs';
import { BAY_M, LIGHTS_M } from './sizes';
import {
  BLOCK,
  CEILING,
  CLOTH,
  IRON,
  LABEL,
  LIP,
  PAINT,
  PEGS,
  TILE,
  WOOD_X,
  WOOD_Y,
  WOOD_Z,
} from './surface';

// The inside of the store, the way a country grocery looks: block walls under a high plank ceiling on big
// beams, long lights, straight aisles of steel shelves, and open coolers along the front under the windows.

const WALL = 0xd9d8d2;
const PLANK = 0xc8a070;
const BEAM = 0xb98c58;
const MAROON = 0x4a1c20;
const TAN = 0xc9c0a8;
const BLACK = 0x17181a;
const STEEL = 0x8d9499;
const COUNTER = 0xbfb49c;

/** The high windows start this far up, and stop under the beams (m). */
const [LOW, HIGH] = [2.78, 3.72];
export interface Room {
  /** Everything the light falls on, in one draw. */
  solid: THREE.BufferGeometry;
  /** Tubes, the light in the coolers, and the daylight outside, which make their own. */
  bright: THREE.BufferGeometry;
  /** Window glass, all in one. */
  glass: THREE.BufferGeometry;
  stock: Stock;
  signs: Hanging[];
}

type At = [number, number, number];
type Box = GameData['store']['runs'][number];

/** Builds the store from the data's sizes. Everything lines up with what they bump into (core/store.ts). */
export function buildRoom({ store }: GameData): Room {
  const { room, solids, runs, rack } = store;
  const solid = new Pieces();
  const bright = new Pieces();
  const glass = new Pieces();
  const rng = new Rng('store');
  const stock = new Stock(rng);
  const signs: Hanging[] = [];
  const [X, Z, H] = [room.w / 2, room.d / 2, room.h];
  const trim = (store.paints[store.paint] as GameData['store']['paints'][string]).posts;

  /** Draws in a piece of furniture's own metres: x along its front, and +z out to whoever's looking at it. */
  const stand = (x: number, z: number, turn: number, draw: (m: THREE.Matrix4) => void): void => {
    const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z);
    solid.frame = bright.frame = glass.frame = m;
    draw(m);
    solid.frame = bright.frame = glass.frame = new THREE.Matrix4();
  };

  shell();
  outside();
  for (const run of runs.slice(0, 3)) aisle(run);
  back();
  coolers();
  drinks();
  tools();
  tills();
  coffee();
  freezer();
  salt();
  stand(solids.endWall.x - solids.endWall.w / 2, solids.endWall.z, Math.PI / 2, (m) => {
    shelving(m, solids.endWall.d, 'bath', 1.85, solids.endWall.w);
  });
  stand(solids.sideWall.x + solids.sideWall.w / 2, solids.sideWall.z, -Math.PI / 2, (m) => {
    shelving(m, solids.sideWall.d, 'odds', 1.85, solids.sideWall.w);
  });
  overhead();

  return {
    solid: solid.geometry(),
    bright: bright.geometry(),
    glass: glass.geometry(),
    stock,
    signs,
  };

  /** The floor, the walls with their windows, and the ceiling on its beams. */
  function shell(): void {
    solid.box(room.w, 0.04, room.d, { colour: 0xb9b19c, pattern: TILE, at: [0, -0.02, 0] });
    solid.box(room.w + 0.6, 0.04, room.d + 0.6, {
      colour: PLANK,
      pattern: CEILING,
      at: [0, H + 0.02, 0],
    });
    const wall = { colour: WALL, pattern: BLOCK };
    const T = THICK;
    solid.box(room.w + T * 2, H, T, { ...wall, at: [0, H / 2, -Z - T / 2] });
    solid.box(T, H, room.d, { ...wall, at: [-X - T / 2, H / 2, 0] });
    // The wall to the right, round its one window.
    const front = Z + THICK;
    const [s0, s1] = [front - SIDE1, front - SIDE0];
    const side = X + T / 2;
    solid.box(T, H, s0 + Z, { ...wall, at: [side, H / 2, (s0 - Z) / 2] });
    solid.box(T, H, Z - s1, { ...wall, at: [side, H / 2, (s1 + Z) / 2] });
    solid.box(T, SIDE_SILL, s1 - s0, { ...wall, at: [side, SIDE_SILL / 2, (s0 + s1) / 2] });
    solid.box(T, H - HEAD, s1 - s0, { ...wall, at: [side, (H + HEAD) / 2, (s0 + s1) / 2] });

    // Along the front: block as far as the big windows, then stone and glass, and the doors.
    const { panes, door } = gapsOf(store);
    const [first, , last] = panes.map(({ from, to }) => [from - room.x, to - room.x]) as [
      number[],
      number[],
      number[],
    ];
    const [left, right] = [(first[0] ?? 0) - 0.12, (last[1] ?? 0) + 0.12];
    const z = Z + T / 2;
    solid.box(left + X, LOW, T, { ...wall, at: [(left - X) / 2, LOW / 2, z] });
    solid.box(X - right, LOW, T, { ...wall, at: [(X + right) / 2, LOW / 2, z] });
    const frame = { colour: MAROON };
    for (const { from, to } of panes) {
      const [a, b] = [from - room.x, to - room.x];
      const at = (a + b) / 2;
      solid.box(b - a + 0.24, SILL, T, { ...wall, at: [at, SILL / 2, z] });
      solid.box(b - a + 0.24, 0.05, T + 0.12, { ...frame, at: [at, SILL, z - 0.05] });
      for (const x of [a, b])
        solid.box(0.09, HEAD - SILL, 0.14, { ...frame, at: [x, (HEAD + SILL) / 2, z] });
      solid.box(b - a, 0.06, 0.1, { ...frame, at: [at, HEAD - 0.62, z] });
      glass.box(b - a, HEAD - SILL, 0.01, { colour: 0xffffff, at: [at, (HEAD + SILL) / 2, z] });
      // The backs of the pictures stuck along the bottom of the glass.
      bright.box(b - a - 0.1, 0.62, 0.01, { colour: 0x9fb2bd, at: [at, SILL + 0.39, z - 0.02] });
    }
    for (const x of [door.from - room.x, door.to - room.x])
      solid.box(0.12, HEAD, T, { colour: 0x9aa0a4, at: [x, HEAD / 2, z] });
    solid.box(store.way.w + 0.2, HEAD - store.way.h, T + 0.06, {
      colour: 0x9aa0a4,
      at: [store.door.x, (HEAD + store.way.h) / 2, z],
    });
    solid.box(0.32, 0.1, 0.08, { colour: BLACK, at: [store.door.x, store.way.h + 0.1, Z - 0.06] });
    signs.push({
      ...{ w: 0.42, h: 0.18, px: 300, paint: exitSign },
      at: [store.door.x, HEAD - 0.12, Z - 0.05],
      turn: Math.PI,
    });
    solid.box(room.w, LOW - HEAD, T + 0.05, { ...frame, at: [0, (LOW + HEAD) / 2, z] });
    // The high windows, the whole way along, with the ends of the beams between them.
    solid.box(room.w, 0.09, T, { ...frame, at: [0, LOW + 0.045, z] });
    solid.box(room.w, H - HIGH, T, { colour: BEAM, pattern: WOOD_X, at: [0, (H + HIGH) / 2, z] });
    solid.box(room.w, 0.08, T, { ...frame, at: [0, HIGH - 0.04, z] });
    glass.box(room.w, HIGH - LOW, 0.01, { colour: 0xffffff, at: [0, (HIGH + LOW) / 2, z] });
    for (let x = -X; x <= X + 0.01; x += BAY_M) {
      solid.box(0.24, HIGH - LOW, T + 0.02, { ...frame, at: [x, (HIGH + LOW) / 2, z] });
      if (x < X)
        solid.box(0.07, HIGH - LOW, 0.1, { ...frame, at: [x + BAY_M / 2, (HIGH + LOW) / 2, z] });
    }
    // The side window.
    for (const zz of [s0, (s0 + s1) / 2, s1])
      solid.box(0.12, HEAD - SIDE_SILL, 0.08, { ...frame, at: [side, (HEAD + SIDE_SILL) / 2, zz] });
    for (const y of [SIDE_SILL, HEAD])
      solid.box(T + 0.1, 0.07, s1 - s0 + 0.08, { ...frame, at: [side - 0.03, y, (s0 + s1) / 2] });
    glass.box(0.01, HEAD - SIDE_SILL, s1 - s0, {
      colour: 0xffffff,
      at: [side, (HEAD + SIDE_SILL) / 2, (s0 + s1) / 2],
    });
    // A rubber foot along the walls.
    const foot = { colour: 0x4b4744 };
    solid.box(left + X, 0.1, 0.012, { ...foot, at: [(left - X) / 2, 0.05, Z - 0.006] });
    solid.box(0.012, 0.1, room.d, { ...foot, at: [X - 0.006, 0.05, 0] });

    // Big glued beams from front to back, and one across the middle on two posts.
    for (let x = -X + BAY_M; x < X - 0.1; x += BAY_M)
      solid.box(0.17, 0.42, room.d, { colour: BEAM, pattern: WOOD_Z, at: [x, H - 0.21, 0] });
    // Mats inside the doors.
    solid.box(2.1, 0.014, 1.5, {
      colour: 0x33353a,
      pattern: CLOTH,
      at: [store.door.x, 0.007, Z - 0.85],
    });
  }

  /** What's past the glass: the walk under its plank roof, the plowed lot, and the trees behind the haze. */
  function outside(): void {
    const at = Z + THICK;
    const [walk, eave] = [2.5, 3.1];
    // Planks under the roof, sloping down to the edge, with the beam and the braces that hold it.
    const long = room.w + 14;
    const [x0, slope] = [-3, Math.atan2(H - eave, walk + 0.2)];
    bright.box(long, 0.03, Math.hypot(walk + 0.2, H - eave), {
      colour: 0xc99a66,
      at: [x0, (H + eave) / 2, at + walk / 2],
      turn: [slope, 0, 0],
    });
    for (let i = 0; i < 17; i++) {
      const t = (i + 0.5) / 17;
      bright.box(long, 0.005, 0.016, {
        colour: 0x7f5a35,
        at: [x0, H - (H - eave) * t - 0.03, at + walk * t],
        turn: [slope, 0, 0],
      });
    }
    const green = new THREE.Color(trim).lerp(new THREE.Color(0x9fc2b4), 0.35).getHex();
    bright.box(long, 0.24, 0.2, { colour: green, at: [x0, eave - 0.16, at + 2.15] });
    for (let x = -X + BAY_M / 2; x < X + 3; x += BAY_M)
      bright.box(0.12, 0.14, 1.9, {
        colour: green,
        at: [x, eave + 0.33, at + 1.05],
        turn: [0.62, 0, 0],
      });
    for (const x of [-7.4, -3.6, 0.4, 6.4, 10.2]) {
      bright.box(0.19, eave, 0.19, { colour: green, at: [x, eave / 2, at + 2.15] });
      bright.box(0.29, 0.95, 0.29, { colour: green, at: [x, 0.475, at + 2.15] });
    }
    bright.box(60, 0.02, walk, { colour: 0xa5a8ab, at: [0, -0.03, at + walk / 2] });
    // The lot goes pale with the light on it, up to a bank of snow, the road, and a field.
    const ground: [number, number, number][] = [
      [14, 0x7d868f, -0.12],
      [6, 0xdfe8f2, 0.25],
      [9, 0x949da6, 0],
      [50, 0xe6edf5, 0.2],
    ];
    let z = at + walk;
    for (const [deep, colour, y] of ground) {
      bright.box(150, 0.02, deep, { colour, at: [0, y, z + deep / 2] });
      z += deep;
    }
    bright.box(90, 0.02, 60, { colour: 0xe0e8f1, at: [X + 60, -0.02, -14] });
    // Hazy firs, near and far, all round what can be seen from in here.
    for (let i = 0; i < 90; i++) {
      const a = -1.2 + (i / 90) * 3.4;
      const far = rng.range(38, 70);
      const high = rng.range(7, 13);
      const haze = Math.min(0.72, 0.02 + far / 130 + rng.range(-0.05, 0.05));
      bright.add(new THREE.ConeGeometry(high * 0.2, high, 5, 1, true), {
        colour: new THREE.Color(0x1d3329).lerp(new THREE.Color(0xbccfdd), haze).getHex(),
        at: [Math.cos(a) * far, high / 2 - 0.4, Z + Math.sin(a) * far],
      });
    }
    for (let i = 0; i < 8; i++)
      bright.add(new THREE.CylinderGeometry(95, 95, 6, 36, 1, true, -1.2, 3.6), {
        colour: new THREE.Color(0xdbe6f2).lerp(new THREE.Color(0x9dbbe0), i / 7).getHex(),
        at: [0, 2 + i * 6, 0],
        scale: [-1, 1, 1],
      });
  }

  /** One side of a run of shelves, `long` from end to end with its back at 0. */
  function shelving(m: THREE.Matrix4, long: number, section: Section, high: number, deep = 0.5) {
    const steel = { colour: TAN, pattern: PAINT };
    const [base, shelf] = [deep - 0.02, deep - 0.09];
    solid.box(long, high, 0.03, { colour: 0xa9a08a, pattern: PEGS, at: [0, high / 2, 0.015] });
    solid.box(long, 0.1, base - 0.04, { colour: 0x5c564b, at: [0, 0.05, base / 2 - 0.02] });
    // Closer together toward the top, the way the photos of any store have them.
    const ups = [0.13, 0.5, 0.86, 1.18, 1.5, high];
    ups.forEach((y, i) => {
      const d = i ? shelf : base;
      solid.box(long, 0.025, d, { ...steel, at: [0, y - 0.0125, d / 2] });
      solid.box(long, 0.042, 0.008, {
        colour: 0xd8d2be,
        pattern: LIP,
        at: [0, y - 0.018, d + 0.004],
      });
      const gap = (ups[i + 1] ?? y + 0.24) - y - 0.025;
      stock.fill({
        frame: m.clone().multiply(new THREE.Matrix4().makeTranslation(-long / 2, y, d)),
        long,
        gap,
        section: i === ups.length - 1 && section === 'tins' ? 'cereal' : section,
      });
    });
    for (let x = -long / 2; x <= long / 2 + 0.01; x += long / Math.round(long / 1.22))
      solid.box(0.03, high + 0.03, 0.05, { ...steel, at: [x, high / 2, 0.03] });
  }

  /** A run to walk either side of, with one more set of shelves across the end by the doors. */
  function aisle(run: Box): void {
    const n = runs.indexOf(run);
    const sells: [Section, Section][] = [
      ['snacks', 'baking'],
      ['tins', 'cereal'],
      ['paper', 'cleaning'],
    ];
    const [front, rear] = sells[n] as [Section, Section];
    const end = run.x + run.w / 2;
    const long = run.w - 0.42;
    const mid = run.x - 0.21;
    stand(mid, run.z, 0, (m) => {
      shelving(m, long, front, 1.85, run.d / 2);
    });
    stand(mid, run.z, Math.PI, (m) => {
      shelving(m, long, rear, 1.85, run.d / 2);
    });
    stand(end - 0.42, run.z, Math.PI / 2, (m) => {
      shelving(m, run.d, (['snacks', 'drinks', 'paper'] as const)[n] ?? 'snacks', 1.85, 0.42);
    });
    solid.box(0.03, 1.88, run.d - 0.06, {
      colour: TAN,
      at: [run.x - run.w / 2 - 0.015, 0.94, run.z],
    });
  }

  /** The short run behind the tools. */
  function back(): void {
    const run = runs[3];
    if (!run) return;
    stand(run.x, run.z, 0, (m) => {
      shelving(m, run.w, 'odds', 1.85, run.d / 2);
    });
    stand(run.x, run.z, Math.PI, (m) => {
      shelving(m, run.w, 'snacks', 1.85, run.d / 2);
    });
    for (const s of [-1, 1])
      solid.box(0.03, 1.88, run.d - 0.06, {
        colour: TAN,
        at: [run.x + s * (run.w / 2 + 0.015), 0.94, run.z],
      });
  }

  /** Tall black open coolers along the front: what grows in one, and meat and cheese in the other. */
  function coolers(): void {
    const cooler = (b: Box, fill: (m: THREE.Matrix4, long: number) => void): void => {
      stand(b.x, b.z + b.d / 2, Math.PI, (m) => {
        const { w, d } = b;
        const black = { colour: BLACK, pattern: PAINT };
        solid.box(w, 2.12, 0.05, { ...black, at: [0, 1.06, 0.025] });
        for (const s of [-1, 1]) {
          solid.box(0.05, 2.12, d - 0.14, {
            ...black,
            at: [s * (w / 2 - 0.025), 1.06, d / 2 - 0.07],
          });
          solid.box(0.05, 0.52, 0.16, { ...black, at: [s * (w / 2 - 0.025), 0.26, d - 0.08] });
        }
        // The kick plate, with its long grooves, and the hood with the light under it.
        solid.box(w, 0.44, d - 0.02, { ...black, at: [0, 0.22, d / 2 - 0.01] });
        for (const y of [0.13, 0.29])
          solid.box(w, 0.018, 0.02, { colour: 0x3a3d41, pattern: IRON, at: [0, y, d - 0.008] });
        solid.box(w, 0.1, 0.05, { ...black, at: [0, 0.49, d - 0.025] });
        solid.box(w, 0.3, d - 0.1, { ...black, at: [0, 1.97, d / 2 - 0.05] });
        bright.box(w - 0.12, 0.035, 0.07, { colour: 0xffffff, at: [0, 1.8, d - 0.2] });
        bright.box(w - 0.1, 1.3, 0.01, { colour: 0x4b4f50, at: [0, 1.15, 0.056] });
        bright.box(w - 0.1, 0.012, d - 0.2, { colour: 0xc4c8c6, at: [0, 1.815, d / 2 - 0.05] });
        fill(m, w - 0.1);
      });
    };
    /** A black shelf in one, tipped toward whoever's looking. */
    const shelf = (y: number, deep: number, long: number): void => {
      solid.box(long, 0.02, deep, { colour: 0x24262a, at: [0, y - 0.01, 0.06 + deep / 2] });
      solid.box(long, 0.045, 0.008, {
        colour: 0x1d1f22,
        pattern: LIP,
        at: [0, y - 0.018, 0.064 + deep],
      });
    };
    const shift = (m: THREE.Matrix4, x: number, y: number, z: number): THREE.Matrix4 =>
      m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));

    cooler(solids.dairy, (m, long) => {
      const ups: [number, number, Section][] = [
        [0.86, 0.56, 'cheese'],
        [1.1, 0.5, 'cheese'],
        [1.33, 0.45, 'cheese'],
        [1.55, 0.4, 'milk'],
      ];
      ups.forEach(([y, deep, section], i) => {
        shelf(y, deep, long);
        const gap = (ups[i + 1]?.[0] ?? 1.86) - y - 0.02;
        stock.fill({ frame: shift(m, -long / 2, y, 0.06 + deep), long, gap, section, glow: 0.42 });
      });
      // Meat, wrapped on its trays, lying in the bottom.
      for (let row = 0; row < 4; row++)
        for (let x = -long / 2 + 0.12; x < long / 2 - 0.1; x += rng.range(0.205, 0.23))
          stock.add(rng.next() < 0.68 ? 'beef' : 'pork', 'box', m, {
            at: [x, 0.545 + row * 0.05, 0.86 - row * 0.165],
            size: [rng.range(0.18, 0.2), 0.16, 0.035],
            turn: rng.range(-0.06, 0.06),
            lean: -1.25,
            glow: 0.3,
            shade: 0,
          });
    });

    cooler(solids.produce, (_m, long) => {
      const ball = new THREE.IcosahedronGeometry(1, 1);
      const heap = (y: number, z: number, x0: number, x1: number, r: number, colour: number) => {
        for (let row = 0; row < 3; row++)
          for (let x = x0 + r + (row % 2) * r; x < x1 - r; x += r * 2.02) {
            const c = new THREE.Color(colour).multiplyScalar(rng.range(0.5, 0.78));
            bright.add(ball, {
              colour: c.getHex(),
              at: [x, y + r * (0.9 + row * 0.75), z - row * r * 1.5],
              turn: [rng.range(0, 3), rng.range(0, 3), 0],
              scale: r * rng.range(0.92, 1.04),
            });
          }
      };
      const kinds: [number, number][][] = [
        [
          [0.075, 0x7fa650],
          [0.044, 0xe88a24],
          [0.044, 0xc3362b],
        ],
        [
          [0.036, 0xe8b92c],
          [0.042, 0xdf7a22],
          [0.04, 0x5f8f3a],
        ],
        [
          [0.034, 0xc22f28],
          [0.05, 0x6d4a34],
          [0.036, 0xe0c23a],
        ],
        [
          [0.05, 0x8c9f4a],
          [0.032, 0xb5282c],
          [0.045, 0xd9d2ba],
        ],
      ];
      [0.52, 0.86, 1.14, 1.42].forEach((y, i) => {
        const deep = [0.74, 0.54, 0.47, 0.42][i] as number;
        if (i) shelf(y, deep, long);
        const row = kinds[i] ?? [];
        row.forEach(([r, colour], k) => {
          const each = long / row.length;
          const x0 = -long / 2 + k * each;
          heap(y, 0.02 + deep - r, x0 + 0.02, x0 + each - 0.02, r, colour);
        });
      });
    });

    const over = Z - 0.03;
    signs.push(
      {
        ...{ w: 1.75, h: 0.92, px: 360, paint: produceSign },
        at: [solids.produce.x, 2.92, over - 0.05],
        turn: Math.PI,
      },
      {
        ...{ w: 2.9, h: 0.86, px: 330, paint: arched('FRESH MEAT') },
        at: [solids.dairy.x, 2.95, over],
        turn: Math.PI,
      },
    );
  }

  /** Along the back: tall coolers with glass doors, for anything to drink. */
  function drinks(): void {
    const b = solids.drinks;
    stand(b.x, b.z - b.d / 2, 0, (m) => {
      const { w, d } = b;
      const black = { colour: BLACK, pattern: PAINT };
      const doors = Math.round(w / 0.78);
      const each = w / doors;
      solid.box(w, 2.15, 0.04, { ...black, at: [0, 1.075, 0.02] });
      solid.box(w, 0.2, d, { ...black, at: [0, 0.1, d / 2] });
      solid.box(w, 0.26, d, { ...black, at: [0, 2.02, d / 2] });
      for (const s of [-1, 1])
        solid.box(0.05, 2.15, d, { ...black, at: [s * (w / 2 - 0.025), 1.075, d / 2] });
      bright.box(w - 0.1, 1.7, 0.01, { colour: 0x8c979d, at: [0, 1.04, 0.32] });
      const milk = 4;
      for (let i = 0; i <= doors; i++) {
        const x = -w / 2 + i * each;
        solid.box(0.075, 1.72, 0.05, { ...black, at: [x, 1.04, d - 0.03] });
        bright.box(0.02, 1.6, 0.02, { colour: 0xf4fbff, at: [x + 0.05, 1.04, d - 0.09] });
        if (i < doors)
          solid.box(0.022, 0.5, 0.03, {
            colour: STEEL,
            pattern: IRON,
            at: [x + (i % 2 ? 0.075 : each - 0.075), 1.1, d + 0.02],
          });
      }
      for (const [y, gap] of [
        [0.21, 0.36],
        [0.6, 0.36],
        [0.98, 0.33],
        [1.33, 0.4],
      ] as const) {
        solid.box(w - 0.1, 0.015, 0.4, { colour: 0xb9bec0, at: [0, y - 0.01, d - 0.3] });
        for (let i = 0; i < doors; i++)
          stock.fill({
            frame: m
              .clone()
              .multiply(new THREE.Matrix4().makeTranslation(-w / 2 + i * each + 0.05, y, d - 0.13)),
            long: each - 0.09,
            gap,
            section: i < milk ? 'milk' : 'drinks',
            glow: 0.34,
          });
      }
      glass.box(w - 0.1, 1.7, 0.006, { colour: 0xffffff, at: [0, 1.04, d - 0.03] });
    });
    signs.push({
      ...{ w: 3.2, h: 0.46, px: 260, paint: carved('COLD DRINKS') },
      at: [2.6, 2.86, -Z + 0.03],
    });
  }

  /** The rack just inside the doors, with the tools on it. */
  function tools(): void {
    const b = solids.rack;
    const face = rack.z;
    const top = 2.18;
    solid.box(b.w, top, 0.05, {
      colour: 0xb4ac98,
      pattern: PEGS,
      at: [b.x, top / 2, face - 0.025],
    });
    for (const s of [-1, 1])
      solid.box(0.06, top + 0.42, 0.12, {
        colour: 0x3a3d40,
        pattern: PAINT,
        at: [b.x + s * (b.w / 2 - 0.03), (top + 0.42) / 2, face - 0.02],
      });
    // The deck out in front, a hand high.
    const deep = b.z + b.d / 2 - face;
    solid.box(b.w, 0.12, deep, {
      colour: 0x4a4d50,
      pattern: PAINT,
      at: [b.x, 0.06, face + deep / 2],
    });
    solid.box(b.w, 0.02, deep, { colour: TAN, pattern: PAINT, at: [b.x, 0.13, face + deep / 2] });
    signs.push({
      ...{ w: b.w - 0.12, h: 0.4, px: 300, paint: carved(store.name), both: true },
      at: [b.x, top + 0.22, face - 0.016],
    });
    solid.box(b.w - 0.1, 0.42, 0.03, { colour: 0x12261f, at: [b.x, top + 0.22, face - 0.016] });
    // Pegs for each tool, and some smaller winter things round them.
    const peg = (x: number, y: number, long = 0.1): void => {
      solid.post(0.009, 0.009, long, {
        colour: STEEL,
        pattern: IRON,
        at: [x, y, face + long / 2],
        turn: [Math.PI / 2, 0, 0],
      });
    };
    for (const { x, y } of store.slots) for (const s of [-1, 1]) peg(x + s * 0.045, y);
    // Gloves in pairs, on cards.
    const gloves = [0x23272b, 0x7c2622, 0x2d4a6b, 0x5b4a2f];
    for (const [i, x] of [5.36, 5.56, 5.36, 5.56, 3.98, 4.16].entries()) {
      const y = i < 2 ? 1.78 : i < 4 ? 1.36 : 1.84;
      const colour = gloves[(i * 3) % 4] as number;
      peg(x, y + 0.06, 0.07);
      solid.box(0.12, 0.07, 0.008, { colour: 0xe8e2cf, at: [x, y, face + 0.045] });
      for (const s of [-1, 1]) {
        solid.soft(0.055, 0.13, 0.03, 0.014, {
          ...{ colour, pattern: CLOTH },
          at: [x + s * 0.032, y - 0.1, face + 0.045],
        });
        solid.soft(0.05, 0.09, 0.028, 0.012, {
          ...{ colour, pattern: CLOTH },
          at: [x + s * 0.032, y - 0.2, face + 0.045],
        });
      }
    }
    // Wool hats under those on the left, and boots along the deck.
    for (const [x, colour] of [
      [3.98, 0x6d2430],
      [4.18, 0x2f4d44],
    ] as const) {
      peg(x, 1.42, 0.07);
      solid.soft(0.15, 0.15, 0.05, 0.024, { colour, pattern: CLOTH, at: [x, 1.32, face + 0.05] });
      solid.soft(0.165, 0.055, 0.06, 0.02, {
        ...{ colour: 0xb9b2a0, pattern: CLOTH },
        at: [x, 1.24, face + 0.05],
      });
    }
    for (const [i, x] of [3.62, 3.76, 3.98, 4.12, 5.42, 5.56].entries()) {
      const colour = [0x4a3524, 0x23272b, 0x3c4a38][i >> 1] as number;
      const leather = { colour, pattern: CLOTH };
      solid.soft(0.105, 0.085, 0.29, 0.035, { ...leather, at: [x, 0.2, face + 0.26] });
      solid.soft(0.1, 0.25, 0.13, 0.04, { ...leather, at: [x, 0.32, face + 0.18] });
      solid.box(0.108, 0.025, 0.29, { colour: 0x1a1a1a, at: [x, 0.153, face + 0.26] });
      solid.soft(0.112, 0.045, 0.142, 0.02, {
        ...{ colour: 0xc9bfa6, pattern: CLOTH },
        at: [x, 0.45, face + 0.18],
      });
    }
    snowshoes(solid, 3.32, 1.28, face + 0.05);
    // Jugs and bags of ice melt along the deck, at the ends where nothing hangs.
    const deck = new THREE.Matrix4().makeTranslation(0, 0.14, face);
    for (const [x, z] of [
      [2.98, 0.32],
      [3.18, 0.3],
      [6.5, 0.3],
      [6.32, 0.34],
      [6.5, 0.56],
    ] as const)
      stock.add('salt', 'bottle', deck, {
        at: [x, 0, z],
        size: [0.17, 0.27, 0.13],
        turn: rng.range(-0.2, 0.2),
        cap: new THREE.Color(0x2f62a8),
        shade: 0.2,
      });
    stand(b.x, b.z - b.d / 2 + 0.55, Math.PI, (m) => {
      shelving(m, b.w, 'snacks', 1.85, 0.53);
    });
  }

  /** The way out past the till: a belt, the till and its screen, and sweets to reach for. */
  function tills(): void {
    const { x, z, w, d } = solids.counter;
    const top = 0.92;
    solid.box(w, top - 0.04, d, { colour: 0x64292c, pattern: PAINT, at: [x, (top - 0.04) / 2, z] });
    solid.box(w + 0.01, 0.1, d + 0.01, { colour: 0x2c2a2a, at: [x, 0.05, z] });
    solid.box(w + 0.05, 0.05, d + 0.05, {
      colour: COUNTER,
      pattern: PAINT,
      at: [x, top - 0.02, z],
    });
    solid.box(1.15, 0.012, d - 0.2, {
      colour: 0x1c1d1f,
      pattern: CLOTH,
      at: [x + 0.32, top + 0.01, z],
    });
    solid.box(0.3, 0.01, 0.3, { colour: STEEL, pattern: IRON, at: [x - 0.45, top + 0.01, z] });
    bright.box(0.12, 0.004, 0.12, { colour: 0x5a1412, at: [x - 0.45, top + 0.016, z] });
    // The screen on its stand, the card reader, and the pole with the number on it.
    const dark = { colour: 0x25282b, pattern: PAINT };
    solid.post(0.02, 0.02, 0.36, { ...dark, at: [x - 0.78, top + 0.18, z + 0.2] });
    solid.box(0.36, 0.26, 0.03, {
      ...dark,
      at: [x - 0.76, top + 0.42, z + 0.2],
      turn: [0, 0.5, 0],
    });
    solid.soft(0.4, 0.14, 0.42, 0.02, { ...dark, at: [x - 0.72, top + 0.07, z + 0.14] });
    solid.post(0.012, 0.012, 0.22, { ...dark, at: [x - 0.12, top + 0.11, z - 0.24] });
    solid.box(0.1, 0.16, 0.04, {
      ...dark,
      at: [x - 0.12, top + 0.24, z - 0.26],
      turn: [-0.6, 0, 0],
    });
    solid.post(0.02, 0.02, 1.25, {
      colour: STEEL,
      pattern: IRON,
      at: [x - 0.86, top + 0.6, z - 0.26],
    });
    bright.box(0.26, 0.26, 0.16, { colour: 0xf3efe2, at: [x - 0.86, top + 1.34, z - 0.26] });
    signs.push({
      ...{ w: 0.24, h: 0.24, px: 260, both: true },
      at: [x - 0.86, top + 1.34, z - 0.26],
      turn: Math.PI / 2,
      thick: 0.13,
      paint: (ink, a, b) => {
        ink.fillStyle = '#f7f3e6';
        ink.fillRect(0, 0, a, b);
        ink.fillStyle = '#64292c';
        ink.font = `700 ${String(Math.round(b * 0.8))}px Georgia, serif`;
        ink.textAlign = 'center';
        ink.textBaseline = 'middle';
        ink.fillText('1', a / 2, b * 0.55);
      },
    });
    // Sweets along the front of it.
    stand(x + 0.25, z - d / 2 - 0.001, Math.PI, (m) => {
      for (const y of [0.3, 0.52, 0.74]) {
        solid.box(1.2, 0.012, 0.14, { colour: 0x3a3d40, at: [0, y, 0.07] });
        stock.fill({
          frame: m.clone().multiply(new THREE.Matrix4().makeTranslation(-0.6, y + 0.006, 0.13)),
          long: 1.2,
          gap: 0.18,
          section: 'candy',
        });
      }
    });
    // Behind it, a low cupboard under the window.
    const { behind } = solids;
    solid.box(behind.w, 0.6, 0.4, {
      colour: 0x6d5a44,
      pattern: WOOD_X,
      at: [behind.x, 0.3, Z - 0.2],
    });
  }

  /** Coffee under the window with the sign in it. */
  function coffee(): void {
    const { x, z, w, d } = solids.coffee;
    const top = 0.92;
    solid.box(w, top - 0.04, d, {
      colour: 0x7a5a3c,
      pattern: WOOD_X,
      at: [x, (top - 0.04) / 2, z],
    });
    solid.box(w, 0.1, d + 0.004, { colour: 0x26221f, at: [x, 0.05, z] });
    solid.box(w + 0.05, 0.045, d + 0.04, {
      colour: 0x3f3a36,
      pattern: PAINT,
      at: [x, top - 0.02, z],
    });
    for (const [i, a] of [-0.72, -0.32].entries()) {
      const c = { colour: BLACK, pattern: PAINT };
      solid.box(0.3, 0.5, 0.1, { ...c, at: [x + a, top + 0.25, z + 0.18] });
      solid.box(0.3, 0.16, 0.38, { ...c, at: [x + a, top + 0.44, z + 0.04] });
      solid.box(0.3, 0.05, 0.38, { ...c, at: [x + a, top + 0.025, z + 0.04] });
      solid.post(0.075, 0.06, 0.16, {
        ...{ colour: 0x2a1810, pattern: PAINT },
        at: [x + a, top + 0.13, z - 0.03],
      });
      solid.box(0.02, 0.1, 0.04, { ...c, at: [x + a, top + 0.14, z - 0.13] });
      bright.box(0.02, 0.012, 0.004, {
        colour: i ? 0xff5a2a : 0x59d06a,
        at: [x + a + 0.09, top + 0.44, z - 0.152],
      });
    }
    solid.box(0.4, 0.62, 0.42, {
      colour: 0x7d2421,
      pattern: PAINT,
      at: [x + 0.2, top + 0.31, z + 0.05],
    });
    solid.box(0.32, 0.24, 0.02, { colour: 0x1d1f22, at: [x + 0.2, top + 0.24, z - 0.165] });
    for (let i = 0; i < 4; i++)
      solid.post(0.042, 0.034, rng.range(0.16, 0.34), {
        ...{ colour: 0xe8e3d6, pattern: LABEL },
        at: [x + 0.6 + i * 0.1, top + 0.1, z - 0.1 + (i % 2) * 0.12],
      });
  }

  /** A chest of ice cream under the side window, with sliding glass on top. */
  function freezer(): void {
    const { x, z, w, d } = solids.freezer;
    const white = { colour: 0xdfe3e5, pattern: PAINT };
    solid.box(w, 0.7, d, { ...white, at: [x, 0.43, z] });
    solid.box(w - 0.08, 0.1, d - 0.08, { colour: 0x2b2d30, at: [x, 0.05, z] });
    for (const s of [-1, 1]) {
      solid.box(0.07, 0.14, d, { ...white, at: [x + s * (w / 2 - 0.035), 0.85, z] });
      solid.box(w, 0.14, 0.07, { ...white, at: [x, 0.85, z + s * (d / 2 - 0.035)] });
    }
    solid.box(0.012, 0.16, d - 0.1, {
      colour: 0x2f6ea8,
      pattern: PAINT,
      at: [x - w / 2 - 0.004, 0.5, z],
    });
    bright.box(w - 0.14, 0.01, d - 0.14, { colour: 0x9fb4bf, at: [x, 0.79, z] });
    const lid = new THREE.Matrix4();
    for (let a = -d / 2 + 0.2; a < d / 2 - 0.15; a += 0.2)
      for (let b = -0.27; b < 0.3; b += 0.18)
        stock.add(rng.pick(['iceCream', 'berry', 'pops', 'iceCream'] as const), 'box', lid, {
          at: [x + b, 0.8, z + a],
          size: [0.17, 0.07, 0.12],
          turn: -Math.PI / 2 + rng.range(-0.1, 0.1),
          lean: -0.5,
          glow: 0.25,
          shade: 0,
        });
    for (const s of [-1, 1])
      solid.box(w - 0.1, 0.02, 0.03, { colour: 0x3b3f43, at: [x, 0.925, z + s * 0.02] });
    glass.box(w - 0.12, 0.008, d - 0.12, { colour: 0xffffff, at: [x, 0.915, z] });
  }

  /** Sacks of salt by the doors, for the ice outside. */
  function salt(): void {
    const { x, z, w, d } = solids.salt;
    solid.box(w, 0.11, d, { colour: 0x9a7f58, pattern: WOOD_X, at: [x, 0.055, z] });
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < 2; i++) {
        const at: At = [
          x - 0.26 + i * 0.52 + rng.range(-0.02, 0.02),
          0.17 + r * 0.12,
          z + rng.range(-0.02, 0.02),
        ];
        const turn: At = [0, rng.range(-0.05, 0.05), rng.range(-0.02, 0.02)];
        solid.soft(0.49, 0.13, 0.72, 0.055, { colour: 0xd9dadb, pattern: CLOTH, at, turn }, 7);
        solid.soft(0.493, 0.132, 0.26, 0.055, { colour: 0x2a5a94, pattern: CLOTH, at, turn }, 7);
      }
  }

  /** The long lights on their chains, and the signs over the aisles. */
  function overhead(): void {
    const long = 2.44;
    for (let x = -X + BAY_M / 2; x < X; x += BAY_M)
      for (let i = 0; i < 4; i++) {
        const z = -Z + 1.9 + i * 3.05;
        solid.box(0.17, 0.05, long, {
          colour: 0xe9ebea,
          pattern: PAINT,
          at: [x, LIGHTS_M + 0.05, z],
        });
        for (const s of [-1, 1]) {
          bright.box(0.028, 0.028, long - 0.04, {
            colour: 0xffffff,
            at: [x + s * 0.045, LIGHTS_M + 0.012, z],
          });
          solid.box(0.006, H - LIGHTS_M - 0.07, 0.006, {
            colour: STEEL,
            at: [x, (H + LIGHTS_M + 0.07) / 2, z + s * (long / 2 - 0.2)],
          });
        }
      }
    const [a, b, c] = runs as [Box, Box, Box];
    const lanes: [number, [string, string, string, string]][] = [
      [
        (solids.dairy.z - solids.dairy.d / 2 + a.z + a.d / 2) / 2,
        ['Fresh Produce', 'Snacks', 'Fresh Meat', 'Dairy'],
      ],
      [(a.z + b.z) / 2, ['Baking Supplies', 'Canned Fruit', 'Canned Goods', 'Soup & Pasta']],
      [(b.z + c.z) / 2, ['Cereal', 'Coffee & Tea', 'Paper Goods', 'Foil & Bags']],
      [
        (c.z - c.d / 2 + solids.drinks.z + solids.drinks.d / 2) / 2,
        ['Laundry', 'Cleaning Supplies', 'Cold Drinks', 'Milk'],
      ],
    ];
    const [w, h, y] = [1.15, 0.5, 2.62];
    lanes.forEach(([z, sells], i) => {
      const x = a.x + a.w / 2 - 0.9;
      solid.box(0.024, h + 0.02, w + 0.02, { colour: 0x2f1219, at: [x, y, z] });
      for (const s of [-1, 1])
        solid.box(0.006, H - 0.42 - y - h / 2, 0.006, {
          colour: STEEL,
          at: [x, (H - 0.42 + y + h / 2) / 2, z + s * (w / 2 - 0.1)],
        });
      signs.push({
        ...{ w, h, px: 420, both: true, paint: aisleSign(i + 1, sells) },
        at: [x, y, z],
        turn: Math.PI / 2,
      });
    });
  }
}

/** A pair of snowshoes: a bent wood frame, two bars, and lacing. */
function snowshoes(solid: Pieces, x: number, y: number, z: number): void {
  for (const a of [-1, 1]) {
    const m = new THREE.Matrix4().makeRotationZ(a * 0.24);
    solid.frame = m.setPosition(x + a * 0.13, y, z + (a + 1) * 0.012);
    solid.add(new THREE.TorusGeometry(0.17, 0.011, 8, 32), {
      colour: 0xa67c48,
      pattern: WOOD_Y,
      scale: [0.72, 1.75, 1],
    });
    solid.box(0.022, 0.36, 0.018, { colour: 0xa67c48, pattern: WOOD_Y, at: [0, -0.44, 0] });
    for (const up of [-0.1, 0.12])
      solid.box(0.225, 0.02, 0.014, { colour: 0xa67c48, pattern: WOOD_X, at: [0, up, 0] });
    for (let i = -6; i <= 6; i++)
      for (const lean of [-0.7, 0.7]) {
        const up = i * 0.042;
        const half = 0.12 * Math.sqrt(Math.max(0, 1 - (up / 0.29) ** 2));
        if (half > 0.03)
          solid.box((half * 2) / Math.cos(lean) - 0.03, 0.004, 0.004, {
            colour: 0xd8c8a2,
            at: [0, up, 0],
            turn: [0, 0, lean],
          });
      }
  }
  solid.frame = new THREE.Matrix4();
}
