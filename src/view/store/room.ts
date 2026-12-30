import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import type { GameData } from '../../data';
import { Pieces } from '../propKit';
import {
  flatFir,
  gapsOf,
  HEAD,
  PICTURE_M,
  picturesIn,
  SIDE0,
  SIDE1,
  SIDE_SILL,
  SILL,
  THICK,
} from '../storeFront';
import { type Section, Stock } from './goods';
import {
  aisleSign,
  arched,
  carved,
  exitSign,
  type Hanging,
  iceCreamSign,
  lit,
  produceSign,
  slate,
} from './signs';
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

/** About how wide each door of the drinks coolers is (m). */
const DOOR_M = 0.78;
/** The high windows start this far up, and stop under the beams (m). */
const [LOW, HIGH] = [2.78, 3.72];
export interface Room {
  /** Everything the light falls on, in a draw for each part of the store. */
  solid: THREE.BufferGeometry[];
  /** Tubes, and the light in the coolers, which make their own. */
  bright: THREE.BufferGeometry;
  /** The glass in the coolers. */
  glass: THREE.BufferGeometry;
  /** The glass in the windows, which the lot's seen through. */
  windows: THREE.BufferGeometry;
  stock: Stock;
  signs: Hanging[];
}

type At = [number, number, number];
type Box = GameData['store']['runs'][number];

/** An onion or an apple, before it's squashed. Its corners are shared, since there are hundreds of them. */
function roundish(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1);
  g.deleteAttribute('uv');
  return mergeVertices(g);
}

/**
 * Builds the store from the data's sizes, a piece at a time, so it can be got ready while they're still out
 * driving. Everything lines up with what they bump into (core/store.ts).
 */
export function* buildRoom({ store }: GameData): Generator<undefined, Room> {
  const { room, solids, runs, rack } = store;
  let solid = new Pieces();
  const bright = new Pieces();
  const glass = new Pieces();
  const windows = new Pieces();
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
  /** The same, for something with enough in it to stop for breath along the way. */
  function* standSlowly(
    x: number,
    z: number,
    turn: number,
    draw: (m: THREE.Matrix4) => Generator<undefined, void>,
  ): Generator<undefined, void> {
    const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z);
    solid.frame = bright.frame = glass.frame = m;
    yield* draw(m);
    solid.frame = bright.frame = glass.frame = new THREE.Matrix4();
  }

  const ends = (): void => {
    const { endWall, sideWall } = solids;
    stand(endWall.x - endWall.w / 2, endWall.z, Math.PI / 2, (m) => {
      shelving(m, endWall.d, 'bath', 1.85, endWall.w);
    });
    stand(sideWall.x + sideWall.w / 2, sideWall.z, -Math.PI / 2, (m) => {
      shelving(m, sideWall.d, 'odds', 1.85, sideWall.w);
    });
  };
  // What's drawn together stands together, so whatever's behind them is left out.
  const parts: (() => unknown)[][] = [
    [shell, porch, overhead],
    ...runs.slice(0, 3).map((run) => [() => aisle(run)]),
    [coolers],
    [drinks],
    [back, ends],
    [tools, coffee],
    [dry, salt],
    [tills, freezer],
  ];
  const made: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    solid = new Pieces();
    for (const build of part) {
      // The biggest of them stop for breath in the middle.
      const more = build() as Generator<undefined, void> | undefined;
      if (more) yield* more;
      yield;
    }
    made.push(solid.geometry());
    yield;
  }
  return {
    solid: made,
    bright: bright.geometry(),
    glass: glass.geometry(),
    windows: windows.geometry(),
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
      windows.box(b - a, HEAD - SILL, 0.01, { colour: 0xffffff, at: [at, (HEAD + SILL) / 2, z] });
    }
    // The backs of the pictures stuck along the bottom of the glass, with the day coming through them.
    for (const { from, to, low, firs } of picturesIn(store)) {
      bright.box(to - from, PICTURE_M, 0.01, {
        colour: 0x8fa8b5,
        at: [(from + to) / 2 - room.x, low + PICTURE_M / 2, z - 0.02],
      });
      for (const { x, tall, dark, out } of firs)
        bright.add(flatFir(tall), {
          colour: dark ? 0x5c7f78 : 0x6f9088,
          at: [x - room.x, low, z - 0.027 - out],
          turn: [0, Math.PI, 0],
        });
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
    windows.box(room.w, HIGH - LOW, 0.01, { colour: 0xffffff, at: [0, (HIGH + LOW) / 2, z] });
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
    windows.box(0.01, HEAD - SIDE_SILL, s1 - s0, {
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

  /**
   * The underside of the porch roof, which shows through the high windows: planks sloping down, with the braces
   * that hold them. From out on the walk there's a ceiling under it all. The rest of what's past the glass is
   * the real lot (gameView.ts).
   */
  function porch(): void {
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
    for (let x = -X + BAY_M / 2; x < X + 3; x += BAY_M)
      bright.box(0.12, 0.14, 1.05, {
        colour: green,
        at: [x, eave + 0.52, at + 0.62],
        turn: [0.62, 0, 0],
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
  function* aisle(run: Box): Generator<undefined, void> {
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
    yield;
    stand(mid, run.z, Math.PI, (m) => {
      shelving(m, long, rear, 1.85, run.d / 2);
    });
    yield;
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
  function* coolers(): Generator<undefined, void> {
    const cooler = (
      b: Box,
      fill: (m: THREE.Matrix4, long: number) => Generator<undefined, void>,
    ): Generator<undefined, void> =>
      standSlowly(b.x, b.z + b.d / 2, Math.PI, function* (m) {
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
        yield* fill(m, w - 0.1);
      });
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

    yield* cooler(solids.dairy, function* (m, long) {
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
      yield;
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

    yield;
    yield* cooler(solids.produce, function* (_m, long) {
      const ball = roundish();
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
      for (const [i, y] of [0.52, 0.86, 1.14, 1.42].entries()) {
        const deep = [0.74, 0.54, 0.47, 0.42][i] as number;
        if (i) shelf(y, deep, long);
        const row = kinds[i] ?? [];
        for (const [k, [r, colour]] of row.entries()) {
          const each = long / row.length;
          const x0 = -long / 2 + k * each;
          heap(y, 0.02 + deep - r, x0 + 0.02, x0 + each - 0.02, r, colour);
          yield;
        }
      }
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
  function* drinks(): Generator<undefined, void> {
    const b = solids.drinks;
    stand(b.x, b.z - b.d / 2, 0, () => {
      const { w, d } = b;
      const black = { colour: BLACK, pattern: PAINT };
      const doors = Math.round(w / DOOR_M);
      const each = w / doors;
      solid.box(w, 2.15, 0.04, { ...black, at: [0, 1.075, 0.02] });
      solid.box(w, 0.2, d, { ...black, at: [0, 0.1, d / 2] });
      solid.box(w, 0.26, d, { ...black, at: [0, 2.02, d / 2] });
      for (const s of [-1, 1])
        solid.box(0.05, 2.15, d, { ...black, at: [s * (w / 2 - 0.025), 1.075, d / 2] });
      bright.box(w - 0.1, 1.7, 0.01, { colour: 0x8c979d, at: [0, 1.04, 0.32] });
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
      glass.box(w - 0.1, 1.7, 0.006, { colour: 0xffffff, at: [0, 1.04, d - 0.03] });
    });
    const { w, d } = b;
    const doors = Math.round(w / DOOR_M);
    const each = w / doors;
    const milk = 4;
    for (const [y, gap] of [
      [0.21, 0.36],
      [0.6, 0.36],
      [0.98, 0.33],
      [1.33, 0.4],
    ] as const) {
      yield;
      stand(b.x, b.z - d / 2, 0, (m) => {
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
      });
    }
    signs.push({
      ...{ w: 3.2, h: 0.46, px: 260, paint: carved('COLD DRINKS') },
      at: [2.6, 2.86, -Z + 0.03],
    });
  }

  /** The rack just inside the doors, with the tools on it. */
  function* tools(): Generator<undefined, void> {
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
    for (const [i, off] of [0.29, 0.47, -0.55, -0.37].entries()) {
      const x = b.x + off;
      const y = i < 2 ? 1.78 : 1.84;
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
    yield;
    // Wool hats under those on the left, and boots along the deck.
    for (const [x, colour] of [
      [b.x - 0.55, 0x6d2430],
      [b.x - 0.35, 0x2f4d44],
    ] as const) {
      peg(x, 1.42, 0.07);
      solid.soft(0.15, 0.15, 0.05, 0.024, { colour, pattern: CLOTH, at: [x, 1.32, face + 0.05] });
      solid.soft(0.165, 0.055, 0.06, 0.02, {
        ...{ colour: 0xb9b2a0, pattern: CLOTH },
        at: [x, 1.24, face + 0.05],
      });
    }
    for (const [i, off] of [-0.62, -0.48, -0.26, -0.12, 0.3, 0.44].entries()) {
      const x = b.x + off;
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
    yield;
    snowshoes(solid, b.x - 1.12, 1.28, face + 0.05);
    // Jugs and bags of ice melt along the deck, at the ends where nothing hangs.
    const deck = new THREE.Matrix4().makeTranslation(0, 0.14, face);
    for (const [off, z] of [
      [-1.46, 0.32],
      [-1.26, 0.3],
      [-1.36, 0.56],
      [1.56, 0.3],
      [1.4, 0.52],
    ] as const)
      stock.add('salt', 'bottle', deck, {
        at: [b.x + off, 0, z],
        size: [0.17, 0.27, 0.13],
        turn: rng.range(-0.2, 0.2),
        cap: new THREE.Color(0x2f62a8),
        shade: 0.2,
      });
    stand(b.x, b.z - b.d / 2 + 0.55, Math.PI, (m) => {
      shelving(m, b.w, 'snacks', 1.85, 0.53);
    });
  }

  /**
   * Where they pay, all down the right-hand wall: one long bar with a till at each of the two places to stand
   * behind it, sweets along the front, and shelves behind up to the window.
   */
  function tills(): void {
    const { counter, backBar, gate, farGate } = solids;
    const top = 0.96;
    const long = counter.d;
    // From the bar's back edge, looking at it the way somebody paying does: +x is toward the doors.
    stand(counter.x + counter.w / 2, counter.z, -Math.PI / 2, (m) => {
      const deep = counter.w;
      const maroon = { colour: 0x64292c, pattern: PAINT };
      const oak = { colour: 0x8a5f38, pattern: WOOD_X };
      solid.box(long, top - 0.05, deep - 0.04, { ...maroon, at: [0, (top - 0.05) / 2, deep / 2] });
      solid.box(long + 0.002, 0.1, deep - 0.02, { colour: 0x2c2a2a, at: [0, 0.05, deep / 2] });
      solid.box(long + 0.04, 0.05, deep + 0.08, {
        ...{ colour: COUNTER, pattern: PAINT },
        at: [0, top - 0.025, deep / 2],
      });
      solid.box(long + 0.05, 0.055, 0.02, { ...oak, at: [0, top - 0.026, deep + 0.05] });
      // Oak battens up the front of it, so it reads as panels and not one long slab.
      for (let i = 0; i <= 8; i++)
        solid.box(0.06, top - 0.15, 0.018, {
          ...{ colour: 0x8a5f38, pattern: WOOD_Y },
          at: [(i / 8 - 0.5) * (long - 0.06), (top + 0.05) / 2, deep - 0.012],
        });
      store.tills.forEach((z, i) => {
        till(z - counter.z, i + 1, top, deep);
      });
      // Sweets to reach for, either side of the place to stand at each till.
      for (const [at, wide] of [
        [0.55, 1.5],
        [3.12, 0.9],
        [-1.95, 0.75],
      ] as const)
        for (const [k, y] of [0.24, 0.45, 0.66].entries()) {
          const out = 0.2 - k * 0.045;
          solid.box(wide, 0.014, out, { colour: 0x3a3d40, at: [at, y, deep + out / 2 - 0.02] });
          stock.fill({
            frame: m
              .clone()
              .multiply(
                new THREE.Matrix4().makeTranslation(at - wide / 2, y + 0.007, deep + out - 0.03),
              ),
            long: wide,
            gap: 0.19,
            section: 'candy',
          });
        }
    });
    // Little swing doors, to get in behind it.
    for (const g of [gate, farGate]) {
      solid.box(g.w - 0.06, 0.62, 0.04, {
        ...{ colour: 0x8a5f38, pattern: WOOD_X },
        at: [g.x, 0.6, g.z],
      });
      solid.box(g.w, 0.04, 0.09, { colour: COUNTER, pattern: PAINT, at: [g.x, 0.94, g.z] });
    }
    // Soft mats where they stand all day.
    for (const z of store.tills)
      solid.box(0.62, 0.016, 1.3, {
        ...{ colour: 0x26282b, pattern: CLOTH },
        at: [gate.x, 0.008, z],
      });
    // The wall behind: a low cupboard under the window, and shelves all the way up past it.
    const sill = Z + THICK - SIDE1 - 0.1;
    const ends = [backBar.z - backBar.d / 2, backBar.z + backBar.d / 2] as const;
    const deep = backBar.w;
    solid.box(deep, 0.84, ends[1] - sill, {
      ...{ colour: 0x6d5a44, pattern: WOOD_Z },
      at: [backBar.x, 0.42, (ends[1] + sill) / 2],
    });
    solid.box(deep + 0.04, 0.04, ends[1] - sill, {
      ...{ colour: COUNTER, pattern: PAINT },
      at: [backBar.x - 0.01, 0.86, (ends[1] + sill) / 2],
    });
    const shelves = sill - ends[0];
    stand(X, (sill + ends[0]) / 2, -Math.PI / 2, (m) => {
      shelving(m, shelves, 'odds', 1.85, deep);
    });
    // Paper bags, a roll of tickets and the like, along the top of the cupboard.
    stand(X, 5.3, -Math.PI / 2, (m) => {
      stock.fill({
        frame: m.clone().multiply(new THREE.Matrix4().makeTranslation(-0.3, 0.88, deep - 0.03)),
        long: 0.62,
        gap: 0.3,
        section: 'paper',
      });
    });
  }

  /** One till on the bar: `u` is where along it, and everything's laid out for whoever's paying at it. */
  function till(u: number, n: number, top: number, deep: number): void {
    const dark = { colour: 0x25282b, pattern: PAINT };
    // The mat things get put down on, and the glass they're run over.
    solid.box(0.95, 0.012, deep - 0.14, {
      ...{ colour: 0x1c1d1f, pattern: CLOTH },
      at: [u - 0.72, top + 0.006, deep / 2 + 0.02],
    });
    solid.box(0.32, 0.012, 0.36, {
      colour: STEEL,
      pattern: IRON,
      at: [u - 0.06, top + 0.006, 0.36],
    });
    bright.box(0.13, 0.004, 0.13, { colour: 0x5a1412, at: [u - 0.06, top + 0.014, 0.36] });
    // The drawer, and the screen over it, which faces the other way.
    solid.soft(0.44, 0.13, 0.42, 0.02, { ...dark, at: [u + 0.4, top + 0.065, 0.24] });
    solid.box(0.3, 0.012, 0.02, { colour: STEEL, pattern: IRON, at: [u + 0.4, top + 0.09, 0.025] });
    solid.post(0.022, 0.022, 0.24, { ...dark, at: [u + 0.4, top + 0.24, 0.26] });
    solid.box(0.38, 0.27, 0.03, { ...dark, at: [u + 0.4, top + 0.42, 0.24], turn: [0.2, 0, 0] });
    bright.box(0.33, 0.22, 0.004, {
      colour: 0x9fc6d8,
      at: [u + 0.4, top + 0.417, 0.222],
      turn: [0.2, 0, 0],
    });
    // What it comes to, on a little one for them.
    solid.box(0.2, 0.075, 0.04, { ...dark, at: [u + 0.4, top + 0.17, 0.46], turn: [-0.3, 0, 0] });
    bright.box(0.16, 0.04, 0.004, {
      colour: 0x4fb59a,
      at: [u + 0.4, top + 0.173, 0.482],
      turn: [-0.3, 0, 0],
    });
    solid.post(0.012, 0.012, 0.16, { ...dark, at: [u + 0.13, top + 0.08, deep - 0.12] });
    solid.box(0.09, 0.03, 0.16, {
      ...dark,
      at: [u + 0.13, top + 0.18, deep - 0.1],
      turn: [0.6, 0, 0],
    });
    // Its number, up on a pole and lit.
    const pole = u + 0.72;
    solid.post(0.02, 0.02, 1.2, { colour: STEEL, pattern: IRON, at: [pole, top + 0.6, 0.14] });
    const [y, z] = [top + 1.3, 0.14];
    bright.box(0.26, 0.26, 0.16, { colour: 0xf3efe2, at: [pole, y, z] });
    // Out in the store's own metres, since that's where signs hang.
    const { counter } = solids;
    signs.push({
      ...{ w: 0.24, h: 0.24, px: 260, both: true },
      at: [counter.x + counter.w / 2 - z, y, counter.z + pole],
      turn: -Math.PI / 2,
      thick: 0.081,
      paint: lit(String(n)),
    });
    signs.push({
      ...{ w: 0.15, h: 0.24, px: 260, both: true },
      at: [counter.x + counter.w / 2 - z, y, counter.z + pole],
      thick: 0.131,
      paint: lit(String(n)),
    });
  }

  /** The coffee bar: an island to walk all the way round, with pots on one side and the machine on the other. */
  function coffee(): void {
    const { x, z, w, d } = solids.coffee;
    const top = 0.92;
    solid.box(w - 0.06, top - 0.05, d - 0.06, {
      ...{ colour: 0x7a5a3c, pattern: WOOD_Y },
      at: [x, (top - 0.05) / 2, z],
    });
    solid.box(w - 0.02, 0.1, d - 0.02, { colour: 0x26221f, at: [x, 0.05, z] });
    solid.soft(w + 0.02, 0.05, d + 0.02, 0.018, {
      ...{ colour: 0x3f3a36, pattern: PAINT },
      at: [x, top - 0.025, z],
    });
    const black = { colour: BLACK, pattern: PAINT };
    const paper = (at: At, tall: number, wide = 0.042): void => {
      solid.post(wide * 0.8, wide, tall, { colour: 0xe8e3d6, pattern: LABEL, at });
    };
    for (const side of [0, 1])
      stand(x, z, side ? -Math.PI / 2 : Math.PI / 2, () => {
        // Cupboard doors under it, with a gap for the bin.
        for (let i = 0; i < 4; i++) {
          const u = (i - 1.5) * 0.45;
          const bin = i === 3;
          solid.box(0.41, 0.66, 0.016, {
            ...{ colour: bin ? 0x5c4630 : 0x8a6846, pattern: WOOD_Y },
            at: [u, 0.47, w / 2 - 0.024],
          });
          if (bin) solid.box(0.24, 0.12, 0.012, { ...black, at: [u, 0.68, w / 2 - 0.014] });
          else
            solid.box(0.02, 0.12, 0.02, {
              ...{ colour: STEEL, pattern: IRON },
              at: [u + (i % 2 ? -0.16 : 0.16), 0.66, w / 2 - 0.008],
            });
        }
        if (side) {
          // The one that does cocoa and the rest, and jugs that keep it hot.
          solid.box(0.5, 0.66, 0.4, {
            ...{ colour: 0x7d2421, pattern: PAINT },
            at: [-0.42, top + 0.33, 0.22],
          });
          solid.box(0.4, 0.24, 0.02, { colour: 0x1d1f22, at: [-0.42, top + 0.21, 0.42] });
          bright.box(0.4, 0.2, 0.004, { colour: 0x8c5230, at: [-0.42, top + 0.5, 0.423] });
          for (const u of [-0.52, -0.42, -0.32])
            solid.box(0.03, 0.05, 0.05, { ...black, at: [u, top + 0.29, 0.43] });
          for (const [i, u] of [0.05, 0.25, 0.45].entries()) {
            solid.post(0.075, 0.075, 0.3, {
              ...{ colour: 0xa9aeb1, pattern: IRON },
              at: [u, top + 0.15, 0.24],
            });
            solid.post(0.077, 0.06, 0.05, { ...black, at: [u, top + 0.325, 0.24] });
            solid.box(0.03, 0.03, 0.09, { ...black, at: [u, top + 0.3, 0.33] });
            solid.box(0.07, 0.05, 0.004, {
              ...{ colour: [0x7a4a22, 0x2f5a3c, 0x8a2a24][i] as number, pattern: LABEL },
              at: [u, top + 0.16, 0.316],
            });
          }
        } else
          for (const [i, u] of [-0.7, -0.34, 0.02].entries()) {
            solid.box(0.3, 0.5, 0.1, { ...black, at: [u, top + 0.25, 0.1] });
            solid.box(0.3, 0.16, 0.34, { ...black, at: [u, top + 0.44, 0.22] });
            solid.box(0.3, 0.05, 0.34, { ...black, at: [u, top + 0.025, 0.22] });
            solid.post(0.075, 0.06, 0.16, {
              ...{ colour: 0x2a1810, pattern: PAINT },
              at: [u, top + 0.13, 0.27],
            });
            solid.box(0.02, 0.1, 0.05, { ...black, at: [u, top + 0.14, 0.37] });
            bright.box(0.02, 0.012, 0.004, {
              colour: i === 1 ? 0x59d06a : 0xff5a2a,
              at: [u + 0.09, top + 0.44, 0.392],
            });
          }
        // Cups in three sizes, their lids, and a box of sugar and stirrers.
        for (let i = 0; i < 3; i++) {
          paper([0.62 + i * 0.1, top + 0.15 - i * 0.02, 0.2], 0.3 - i * 0.04, 0.045 - i * 0.004);
          solid.post(0.045, 0.045, 0.05 + i * 0.02, {
            ...{ colour: 0x2a2b2d, pattern: PAINT },
            at: [0.62 + i * 0.1, top + 0.03 + i * 0.01, 0.36],
          });
        }
        if (!side)
          for (let i = 0; i < 3; i++)
            solid.box(0.085, 0.07, 0.16, {
              ...{ colour: [0xe9e4d4, 0xd98a9a, 0x7fa3c9][i] as number, pattern: LABEL },
              at: [0.27 + i * 0.1, top + 0.035, 0.32],
            });
      });
    // The sign over it, for as soon as they're in the door.
    const [wide, high, y] = [1.7, 0.42, 2.58];
    solid.box(wide + 0.02, high + 0.02, 0.024, { colour: 0x12261f, at: [x, y, z + 0.1] });
    for (const s of [-1, 1])
      solid.box(0.006, H - y - high / 2, 0.006, {
        colour: STEEL,
        at: [x + s * (wide / 2 - 0.12), (H + y + high / 2) / 2, z + 0.1],
      });
    signs.push({
      ...{ w: wide, h: high, px: 300, both: true, paint: carved('COFFEE BAR') },
      at: [x, y, z + 0.1],
    });
  }

  /** What grows and keeps without a cooler, heaped in wooden bins under the window. */
  function* dry(): Generator<undefined, void> {
    const b = solids.dry;
    const wood = (colour: number) => ({ colour, pattern: WOOD_X });
    const ball = roundish();
    // One banana, bent round, with the ends tapered.
    const curve = new THREE.TorusGeometry(0.105, 0.019, 6, 7, 1.75);
    yield* standSlowly(b.x, b.z + b.d / 2, Math.PI, function* () {
      const { w, d } = b;
      const bins = 4;
      const each = w / bins;
      const tiers: [y: number, z: number, deep: number][] = [
        [0.74, 0.04, 0.4],
        [0.46, 0.44, 0.44],
      ];
      for (const [y, z, deep] of tiers) {
        solid.box(w, 0.03, deep, {
          ...wood(0x8a6846),
          at: [0, y, z + deep / 2],
          turn: [0.2, 0, 0],
        });
        solid.box(w, 0.13, 0.025, { ...wood(0x9a7650), at: [0, y - 0.01, z + deep] });
        for (let i = 0; i <= bins; i++)
          solid.box(0.022, 0.16, deep, {
            ...{ colour: 0x9a7650, pattern: WOOD_Z },
            at: [(i / bins - 0.5) * (w - 0.022), y + 0.03, z + deep / 2],
            turn: [0.2, 0, 0],
          });
      }
      solid.box(w, 0.4, 0.03, { ...wood(0x7a5a3c), at: [0, 0.2, d - 0.05] });
      solid.box(w - 0.02, 0.72, 0.03, { ...wood(0x6d5038), at: [0, 0.36, 0.42] });
      for (const s of [-1, 1]) {
        const side = { colour: 0x7a5a3c, pattern: WOOD_Z };
        solid.box(0.03, 0.42, d - 0.05, { ...side, at: [s * (w / 2 - 0.015), 0.21, d / 2] });
        solid.box(0.03, 0.74, 0.42, { ...side, at: [s * (w / 2 - 0.016), 0.37, 0.22] });
      }
      /** Heaps one sort in a bin: how big each is, how long for its width, and how many rows up it goes. */
      const heap = (bin: number, tier: number, r: number, colours: number[], long = 1): void => {
        const [y, z, deep] = tiers[tier] as (typeof tiers)[number];
        const x0 = (bin / bins - 0.5) * w + 0.03 + r * long;
        const x1 = ((bin + 1) / bins - 0.5) * w - 0.03 - r * long;
        for (let up = 0; up < 2; up++)
          for (let v = r + 0.02; v < deep - 0.05 - up * r; v += r * 1.85)
            for (let u = x0 + (Math.round(v / r) % 2) * r * 0.6; u <= x1; u += r * 2.02 * long)
              solid.add(ball, {
                ...{ colour: rng.pick(colours), pattern: PAINT },
                at: [
                  u + rng.range(-0.12, 0.12) * r,
                  y + 0.04 - (v - deep / 2) * 0.2 + r * (0.7 + up * 1.35),
                  z + v + up * r * 0.9,
                ],
                turn: [rng.range(-0.3, 0.3), rng.range(0, 3), rng.range(-0.3, 0.3)],
                scale: [r * long, r * rng.range(0.84, 0.95), r],
              });
      };
      heap(0, 0, 0.042, [0x9d2f2a, 0xa83a2c, 0xb5542e]);
      yield;
      heap(1, 0, 0.04, [0x4d2342, 0x5c2a4c, 0x431d3a]);
      yield;
      heap(0, 1, 0.043, [0xa87c4e, 0x9a6f45, 0xb0875a], 1.35);
      yield;
      heap(1, 1, 0.044, [0xc98f3e, 0xbf8433, 0xd39c4c]);
      yield;
      heap(2, 1, 0.055, [0xb06a34, 0xa5602e, 0xb9743c], 1.45);
      yield;
      heap(3, 1, 0.036, [0x3c4a2a, 0x334024, 0x46542f], 1.3);
      yield;
      // Bananas, a hand of them at a time, over two bins of the top row.
      const [y, z] = tiers[0] as (typeof tiers)[number];
      for (let row = 0; row < 2; row++)
        for (let k = 0; k < 5; k++) {
          const u = 0.12 + k * 0.19 + rng.range(-0.012, 0.012);
          for (let i = 0; i < 5; i++)
            solid.add(curve, {
              ...{ colour: rng.pick([0xe2b52c, 0xd9a925, 0xe6c03a]), pattern: PAINT },
              at: [
                u + (i - 2) * 0.03,
                y + 0.1 - row * 0.03 + rng.range(0, 0.008),
                z + 0.1 + row * 0.17,
              ],
              turn: [0.15, -Math.PI / 2 + (i - 2) * 0.12, -0.12],
            });
          solid.box(0.07, 0.022, 0.03, {
            colour: 0x5a4a20,
            at: [u, y + 0.2 - row * 0.03, z + 0.09 + row * 0.17],
          });
        }
      // A slate on a stick for each.
      const names: [string, number, number, number][] = [
        ['APPLES', 0.5, 0, each],
        ['RED ONIONS', 1.5, 0, each],
        ['BANANAS', 3, 0, each],
        ['POTATOES', 0.5, 1, each],
        ['ONIONS', 1.5, 1, each],
        ['SWEET POTATOES', 2.5, 1, each],
        ['AVOCADOS', 3.5, 1, each],
      ];
      for (const [word, bin, tier] of names) {
        const [ty, tz, deep] = tiers[tier] as (typeof tiers)[number];
        const u = (bin / bins - 0.5) * w;
        const [at, out] = [ty - 0.015, tz + deep + 0.016];
        signs.push({
          ...{ w: 0.34, h: 0.1, px: 620, thick: 0.002, paint: slate(word) },
          // Turned round with the stand, so left is right.
          at: [b.x - u, at, b.z + b.d / 2 - out],
          turn: Math.PI,
        });
      }
    });
  }

  /** A small chest of ice cream, with glass on top that slides back to get at it. */
  function freezer(): void {
    const { x, z, w: deep, d: long } = solids.freezer;
    stand(x, z, -Math.PI / 2, (m) => {
      const white = { colour: 0xdfe3e5, pattern: PAINT };
      solid.soft(long, 0.7, deep, 0.035, { ...white, at: [0, 0.42, 0] });
      solid.box(long - 0.08, 0.08, deep - 0.08, { colour: 0x2b2d30, at: [0, 0.04, 0] });
      const rim = 0.8;
      for (const s of [-1, 1]) {
        solid.box(0.05, 0.1, deep, { ...white, at: [s * (long / 2 - 0.025), rim, 0] });
        solid.box(long, 0.1, 0.05, { ...white, at: [0, rim, s * (deep / 2 - 0.025)] });
      }
      bright.box(long - 0.1, 0.01, deep - 0.1, { colour: 0x9fb4bf, at: [0, 0.772, 0] });
      for (let u = -long / 2 + 0.13; u < long / 2 - 0.1; u += 0.15)
        for (let v = -deep / 2 + 0.11; v < deep / 2 - 0.05; v += 0.13)
          stock.add(rng.pick(['iceCream', 'berry', 'pops', 'iceCream'] as const), 'box', m, {
            at: [u, 0.778, v + 0.06],
            size: [0.135, 0.11, 0.05],
            turn: rng.range(-0.08, 0.08),
            lean: -1.15,
            glow: 0.25,
            shade: 0,
          });
      // Two panes that run over each other. Somebody's left the near one a hand's width open.
      const pane = long / 2 + 0.03;
      for (const [u, y] of [
        [-long / 4, rim + 0.056],
        [long / 4 - 0.13, rim + 0.072],
      ] as const) {
        glass.box(pane - 0.04, 0.006, deep - 0.08, { colour: 0xffffff, at: [u, y, 0] });
        const edge = { colour: 0x8f979c, pattern: IRON };
        for (const s of [-1, 1]) {
          solid.box(0.022, 0.014, deep - 0.05, {
            ...edge,
            at: [u + (s * (pane - 0.02)) / 2, y, 0],
          });
          solid.box(pane, 0.014, 0.022, { ...edge, at: [u, y, s * (deep / 2 - 0.035)] });
        }
        solid.box(0.02, 0.022, 0.16, {
          ...{ colour: 0x2f6ea8, pattern: PAINT },
          at: [u + (u < 0 ? -1 : 1) * (pane / 2 - 0.05), y + 0.014, 0],
        });
      }
    });
    signs.push({
      ...{ w: 0.78, h: 0.24, px: 420, thick: 0.002, paint: iceCreamSign },
      at: [x - deep / 2 - 0.001, 0.48, z],
      turn: -Math.PI / 2,
    });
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
