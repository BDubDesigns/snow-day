import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { GameData, Town } from '../data';
import { type At, board, cut, quilt, type Slope, slab, type Spot } from './houseKit';
import { words } from './lettering';
import { BLOCK, type Glow, Pieces, PLANKS, SEAMS, STONES, WHITE } from './propKit';

// The store out on the highway, seen from outside: a low block building on the corner of its lot, with a
// green metal roof that comes down over a walk along the front and round the side, and a tall front of
// boards standing up out of it with the sign on. It's drawn facing +z round its own middle, and the way
// in is up by the corner to the right.

type Landmark = Town['landmarks'][number];

const GREEN = 0x2a6b60;
const FRAME = 0x9aa0a4;
const DARK = 0x24282b;
const CEMENT = 0x9d9a93;
const FADED = 0xd9dcdc;
const CEILING = 0xeef0ee;

/** The edge of the roof, how far out it comes from the walls, and how steep it is (rise over run). */
const EAVE = 3.1;
const OUT = 2.5;
const PITCH = 0.44;
/** How far in from the edge the roof goes flat, out of sight. */
const RUN = 8.4;
/** The tall front stands this far back from the wall under it (m). */
const BACK = 1;
/** The windows: from the stone up to here (m). The wall's this thick. */
export const [SILL, HEAD, THICK] = [0.62, 2.72, 0.24];
/** The room that shows through the glass goes back this far from the front, and starts this far along it. */
const [DEEP, FROM] = [10.8, 3.2];
/** The window round the side: how far back from the front it starts and ends, and how high it starts (m). */
export const [SIDE0, SIDE1, SIDE_SILL] = [1.7, 4.7, 0.95];

const roofAt = (inM: number): number => EAVE + PITCH * inM;

/** A strip of wall along x with openings in it, each from one x to another and from a sill to a head. */
interface Gap {
  from: number;
  to: number;
  low: number;
}

/** Where the windows and the door go along the front: the door last. */
export function gapsOf({ way }: GameData['store']): { panes: Gap[]; door: Gap } {
  const [d0, d1] = [way.x - way.w / 2 - 0.08, way.x + way.w / 2 + 0.08];
  return {
    panes: [
      { from: FROM + 0.1, to: (FROM + d0) / 2 - 0.03, low: SILL },
      { from: (FROM + d0) / 2 + 0.03, to: d0 - 0.1, low: SILL },
      { from: d1 + 0.1, to: 12.25, low: SILL },
    ],
    door: { from: d0, to: d1, low: 0 },
  };
}

/**
 * The walls with their windows and what shows through them. It's a piece of its own, since from inside the real
 * room's there in its place.
 */
export function storeShell(
  p: Pieces,
  lit: Pieces,
  glows: Glow[],
  { w, d }: Landmark,
  store: GameData['store'],
): void {
  const paint = store.paints[store.paint] as GameData['store']['paints'][string];
  const [X, Z] = [w / 2, d / 2];
  const wallTop = roofAt(OUT) - 0.04;
  const block = { colour: paint.walls, pattern: BLOCK };
  const { panes, door } = gapsOf(store);

  // The walls. The corner by the door is hollow, so there's a real room behind the glass.
  p.box(FROM + X, wallTop, d, { ...block, at: [(FROM - X) / 2, wallTop / 2, 0] });
  p.box(X - FROM, wallTop, d - DEEP, { ...block, at: [(X + FROM) / 2, wallTop / 2, -DEEP / 2] });
  const front = Z - THICK / 2;
  p.box(X - FROM, wallTop - HEAD, THICK, {
    ...block,
    at: [(X + FROM) / 2, (wallTop + HEAD) / 2, front],
  });
  p.box(X - 12.35, HEAD, THICK, { ...block, at: [(X + 12.35) / 2, HEAD / 2, front] });
  const side = X - THICK / 2;
  p.box(THICK, wallTop - HEAD, DEEP, { ...block, at: [side, (wallTop + HEAD) / 2, Z - DEEP / 2] });
  for (const [z0, z1] of [
    [Z - SIDE0, Z],
    [Z - DEEP, Z - SIDE1],
  ] as const)
    p.box(THICK, HEAD, z1 - z0, { ...block, at: [side, HEAD / 2, (z0 + z1) / 2] });
  p.box(THICK, 0.95, SIDE1 - SIDE0, { ...block, at: [side, 0.475, Z - (SIDE0 + SIDE1) / 2] });

  // Its own paint over the outside of the side wall, all but the window. It's flat, so it has no edges to
  // catch the sun, and just proud of the wall, so the two never flicker.
  const facing = (z0: number, z1: number, y0: number, y1: number): Pieces =>
    p.add(new THREE.PlaneGeometry(z1 - z0, y1 - y0), {
      colour: paint.shaded,
      pattern: BLOCK,
      at: [X + 0.015, (y0 + y1) / 2, (z0 + z1) / 2],
      turn: [0, Math.PI / 2, 0],
    });
  facing(-Z, Z - SIDE1, 0, wallTop);
  facing(Z - SIDE0, Z, 0, wallTop);
  facing(Z - SIDE1, Z - SIDE0, 0, SIDE_SILL);
  facing(Z - SIDE1, Z - SIDE0, HEAD, wallTop);

  // Field stones under the windows, with a slab along the top of them.
  for (const { from, to } of panes) {
    const at = (from + to) / 2;
    p.box(to - from + 0.2, SILL - 0.06, 0.34, {
      colour: 0xffffff,
      pattern: STONES,
      at: [at, (SILL - 0.06) / 2, front + 0.05],
    });
    p.box(to - from + 0.24, 0.07, 0.42, { colour: CEMENT, at: [at, SILL - 0.03, front + 0.06] });
  }
  // Metal frames, and a rail across where the high panes start.
  const frame = { colour: DARK, keep: true };
  const rail = HEAD - 0.62;
  for (const { from, to } of panes) {
    for (const x of [from - 0.04, to + 0.04])
      p.box(0.08, HEAD - SILL, 0.12, { ...frame, at: [x, (HEAD + SILL) / 2, front] });
    for (const y of [SILL + 0.03, rail, HEAD - 0.04])
      p.box(to - from + 0.08, 0.07, 0.11, { ...frame, at: [(from + to) / 2, y, front] });
  }
  const mid = (SIDE0 + SIDE1) / 2;
  for (const z of [SIDE0 + 0.04, mid, SIDE1 - 0.04])
    p.box(0.11, HEAD - 0.95, 0.07, { ...frame, at: [side, (HEAD + 0.95) / 2, Z - z] });
  for (const y of [0.98, HEAD - 0.04])
    p.box(0.12, 0.07, SIDE1 - SIDE0, { ...frame, at: [side, y, Z - mid] });

  // High windows over the coolers, tucked up under the roof, with the lights on inside.
  const [h0, h1] = [store.room.x - store.room.w / 2, FROM - 0.12];
  const high = { colour: 0x4d3a27, keep: true };
  lit.box(h1 - h0, 0.4, 0.02, { ...high, at: [(h0 + h1) / 2, 2.86, Z + 0.005] });
  for (let x = h0 + 0.5; x < h1; x += 1) {
    lit.box(0.62, 0.03, 0.01, { colour: 0xfffbea, at: [x, 2.94, Z + 0.02], turn: [0, 0, 0.14] });
    p.box(0.07, 0.4, 0.06, { ...frame, at: [x - 0.5, 2.86, Z + 0.01] });
  }
  p.box(h1 - h0, 0.06, 0.08, { ...frame, at: [(h0 + h1) / 2, 2.66, Z + 0.01] });

  // Round the way in: the frame the doors slide behind, the box over them that sees people coming, and
  // boards over that.
  const { way } = store;
  for (const x of [door.from, door.to])
    p.box(0.12, HEAD, 0.2, { colour: FRAME, at: [x, HEAD / 2, front] });
  p.box(way.w + 0.2, 0.2, 0.26, { colour: FRAME, at: [way.x, way.h + 0.1, front + 0.02] });
  p.box(0.3, 0.09, 0.1, { ...frame, at: [way.x, way.h + 0.1, front + 0.18] });
  lit.box(0.03, 0.03, 0.02, {
    colour: 0xff4433,
    at: [way.x + 0.1, way.h + 0.1, front + 0.235],
    keep: true,
  });
  p.box(way.w + 0.2, HEAD - way.h - 0.2, 0.16, {
    colour: 0xa4703f,
    pattern: PLANKS,
    at: [way.x, (HEAD + way.h + 0.2) / 2, front],
  });
  inside(p, lit, store, X, Z);
  signs(p, lit, glows, store, X, Z);
}

/** Everything else: the roof and what holds it up, the tall front, and all that's out on the walk and the lot. */
export function storeFront(
  p: Pieces,
  lit: Pieces,
  glows: Glow[],
  { w, d, h, posts }: Landmark,
  store: GameData['store'],
): void {
  const paint = store.paints[store.paint] as GameData['store']['paints'][string];
  const [X, Z] = [w / 2, d / 2];
  const { way } = store;
  p.box(way.w + 0.5, 0.02, 1.2, { colour: 0x33363a, at: [way.x, 0.03, Z + 0.75] });
  roof(p, X, Z, paint.edge);
  tallFront(p, X, Z, h, paint.boards);
  const name = store.name.toUpperCase().split(' ');
  nameBoard(p, name, [8.2, 5.72], Z - BACK + 0.2);

  // Square posts with a thicker foot, each with a slanted brace to either side.
  for (const o of posts.filter((o) => o.is === 'leg')) {
    const trim = { colour: paint.posts };
    const alongX = o.z > Z;
    p.box(0.19, EAVE - 0.1, 0.19, { ...trim, at: [o.x, (EAVE - 0.1) / 2, o.z] });
    p.box(0.29, 0.95, 0.29, { ...trim, at: [o.x, 0.475, o.z] });
    for (const s of [-1, 1]) {
      const by = 0.42 * s;
      const at: At = alongX ? [o.x + by, EAVE - 0.55, o.z] : [o.x, EAVE - 0.55, o.z + by];
      const turn: At = alongX ? [0, 0, -s * 0.76] : [s * 0.76, 0, 0];
      p.box(0.13, 1.12, 0.13, { ...trim, at, turn });
    }
    p.ball(0.26, { colour: WHITE, at: [o.x, 0.02, o.z], scale: [1, 0.4, 1] }, 8);
  }
  // The beam they hold up.
  const beam = { colour: paint.posts };
  p.box(w + OUT + 2, 0.24, 0.2, {
    ...beam,
    at: [(X + 2.15 - X - OUT + 0.35) / 2, EAVE - 0.16, 12.15],
  });
  p.box(0.2, 0.24, d + OUT * 2 - 0.5, { ...beam, at: [X + 2.15, EAVE - 0.16, 0] });

  onTheWalk(p, lit, X, Z);
  lot(p, X, Z);
  shelter(p, 32, -4, paint);
  pumps(p, lit, glows, posts);
}

/** What shows through the glass: a pale floor, full shelves, coolers along the back, and the lights over it all. */
function inside(p: Pieces, lit: Pieces, store: GameData['store'], X: number, Z: number): void {
  const { panes } = gapsOf(store);
  const [x0, x1, z0, z1] = [FROM, X - THICK, Z - DEEP, Z - THICK];
  const [mx, mz, dx, dz] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
  const all = { keep: true };
  lit.box(dx, 0.02, dz, { colour: 0xa9a08c, at: [mx, 0.03, mz] });
  lit.box(dx, 0.03, dz, { colour: 0x8d6a44, at: [mx, HEAD + 0.28, mz] });
  lit.box(dx, HEAD + 0.3, 0.04, { colour: 0xb9b2a2, at: [mx, HEAD / 2, z0 + 0.03] });
  lit.box(0.04, HEAD + 0.3, dz, { colour: 0xa39c8d, at: [x0 + 0.03, HEAD / 2, mz] });
  const side = Z - SIDE1 - z0;
  lit.box(0.03, HEAD, side, { colour: 0x8f897c, at: [x1 - 0.01, HEAD / 2, z0 + side / 2] });
  // Beams under the ceiling, and long lights between them.
  for (let x = x0 + 0.9; x < x1; x += 2.1) {
    lit.box(0.2, 0.26, dz, { colour: 0x7a5836, at: [x, HEAD + 0.14, mz] });
    lit.box(0.14, 0.05, 2.4, { colour: 0xfffbea, at: [x + 1.05, HEAD + 0.1, z1 - 1.6], ...all });
    lit.box(0.14, 0.05, 2.2, { colour: 0xfffbea, at: [x + 1.05, HEAD + 0.1, z1 - 5], ...all });
    lit.box(0.14, 0.05, 2.2, { colour: 0xfffbea, at: [x + 1.05, HEAD + 0.1, z0 + 1.7], ...all });
  }
  // Coolers against the back wall, with light behind what's in them.
  for (let x = x0 + 0.6; x < x1 - 0.9; x += 1.25) {
    lit.box(1.2, 2.05, 0.5, { colour: 0x23262a, at: [x + 0.4, 1.03, z0 + 0.3] });
    lit.box(1.02, 1.5, 0.03, { colour: 0xd9e4e8, at: [x + 0.4, 1.15, z0 + 0.56] });
  }
  const rng = new Rng('through-the-glass');
  const goods = [0x9c3a2e, 0x35608a, 0xc4923c, 0x4b7a53, 0xcfc7b4, 0x7d5674, 0xb86a35, 0x3f474e];
  const row = (from: number, to: number, y: number, z: number, high: number): void => {
    for (let x = from; x < to;) {
      const wide = rng.range(0.1, 0.3);
      const colour = rng.pick(goods);
      const tall = high * rng.range(0.62, 1);
      if (x + wide <= to)
        lit.box(wide - 0.015, tall, 0.18, { colour, at: [x + wide / 2, y + tall / 2, z], ...all });
      x += wide;
    }
  };
  for (const y of [0.45, 0.85, 1.25, 1.62]) row(x0 + 0.5, x1 - 0.6, y, z0 + 0.66, 0.26);
  // What they'll walk in on, where it really is: the rack straight ahead, the bar down the right with shelves
  // behind it, the coffee on the left, and bins and an aisle past that.
  const { room, solids, tills } = store;
  const box = (
    b: { x: number; z: number; w: number; d: number },
    low: number,
    high: number,
    colour: number,
    more = 0,
  ): void => {
    lit.box(b.w + more, high - low, b.d + more, {
      ...{ colour, at: [room.x + b.x, (low + high) / 2, z1 - room.d / 2 + b.z] },
      ...all,
    });
  };
  const { rack, counter, backBar, coffee, dry, salt } = solids;
  const board = { x: rack.x, z: store.rack.z, w: rack.w, d: 0.06 };
  box(
    { ...rack, z: (rack.z + rack.d / 2 + board.z) / 2, d: rack.z + rack.d / 2 - board.z },
    0,
    0.14,
    0xa79f8c,
  );
  box(board, 0.14, 2.18, 0xb4ac98);
  box(board, 2.2, 2.62, 0x12261f);
  for (const [i, { x, y }] of store.slots.entries()) {
    box(
      { x, z: board.z + 0.08, w: 0.03, d: 0.03 },
      y - 1.2,
      y,
      [0xb98f56, 0x2d5f9a, 0xb98f56][i % 3] as number,
    );
    box(
      { x, z: board.z + 0.1, w: i ? 0.3 : 0.62, d: 0.05 },
      y - 1.28,
      y - 1,
      i % 2 ? 0x24282c : 0x2f6cb0,
    );
  }
  box(counter, 0, 0.91, 0x5a2528);
  box(counter, 0.91, 0.96, 0x9d9481, 0.05);
  for (const z of tills)
    box({ x: counter.x + 0.1, z: z + 0.4, w: 0.4, d: 0.4 }, 0.96, 1.4, 0x25282b);
  box({ ...backBar, x: backBar.x + 0.1, z: backBar.z - 1, d: backBar.d - 2 }, 0.1, 1.75, 0x9a907a);
  for (const y of [0.98, 1.36]) {
    const from = backBar.z - backBar.d / 2;
    for (let z = from; z < from + backBar.d - 2.1; z += 0.3)
      box({ x: backBar.x - 0.06, z: z + 0.15, w: 0.2, d: 0.28 }, y, y + 0.27, rng.pick(goods));
  }
  box(coffee, 0, 0.87, 0x6d5036);
  box(coffee, 0.87, 0.92, 0x3f3a36, 0.04);
  box({ x: coffee.x + 0.2, z: coffee.z - 0.3, w: 0.35, d: 0.9 }, 0.92, 1.42, 0x1c1e20);
  box(dry, 0, 0.7, 0x7a5a3c);
  box({ ...dry, w: dry.w - 0.1, d: dry.d - 0.1 }, 0.7, 0.84, 0xb5702f);
  box(salt, 0.1, 0.6, 0xd0d2d3);
  for (const run of store.runs.slice(0, 2)) {
    const [a, b, z] = [x0 + 0.3, room.x + run.x + run.w / 2, z1 - room.d / 2 + run.z] as const;
    lit.box(b - a, 1.8, 0.08, { colour: 0x8b8068, at: [(a + b) / 2, 0.95, z] });
    for (const y of [0.16, 0.56, 0.96, 1.36]) {
      lit.box(b - a, 0.035, 0.42, { colour: 0xb7ab91, at: [(a + b) / 2, y, z + 0.2], ...all });
      row(a + 0.04, b - 0.04, y + 0.02, z + 0.28, 0.29);
    }
  }
  // Dark in under the sills, where the light doesn't get.
  for (const { from, to } of panes)
    p.box(to - from, 0.3, 0.05, { colour: 0x4a4740, at: [(from + to) / 2, 0.2, z1 - 0.03] });
}

/** A picture stuck along the bottom of a window, and the firs on it. It shows through from inside. */
export interface Picture {
  from: number;
  to: number;
  low: number;
  firs: { x: number; tall: number; dark: boolean; out: number }[];
}

/** How high the pictures are (m). */
export const PICTURE_M = 0.62;

export function picturesIn(store: GameData['store']): Picture[] {
  const rng = new Rng('window-pictures');
  return gapsOf(store).panes.map((g) => {
    const [from, to, low] = [g.from + 0.06, g.to - 0.06, SILL + 0.08];
    const firs: Picture['firs'] = [];
    for (let x = from + 0.14; x < to - 0.1; x += rng.range(0.16, 0.3))
      firs.push({ x, tall: rng.range(0.24, 0.5), dark: rng.next() < 0.5, out: rng.next() * 0.004 });
    return { from, to, low, firs };
  });
}

/** One of the firs on them, `tall` high. */
export const flatFir = (tall: number): THREE.BufferGeometry =>
  cut(
    [
      [-tall * 0.24, 0],
      [tall * 0.24, 0],
      [0, tall],
    ],
    0,
  );

/** Neon in the windows, and what's on offer painted along the bottom of the glass. */
function signs(
  p: Pieces,
  lit: Pieces,
  glows: Glow[],
  store: GameData['store'],
  X: number,
  Z: number,
): void {
  const { panes } = gapsOf(store);
  const z = Z - THICK - 0.02;
  const neon = (
    text: string,
    x: number,
    y: number,
    tall: number,
    colour: number,
    ring: number,
  ): void => {
    const long = text.length * tall * 0.92;
    const tube = { colour: ring, keep: true };
    for (const s of [-1, 1]) {
      lit.box(long + 0.16, 0.022, 0.02, { ...tube, at: [x, y + s * (tall * 0.95), z] });
      lit.box(0.022, tall * 1.9, 0.02, { ...tube, at: [x + s * (long / 2 + 0.08), y, z] });
    }
    lines(lit, text, [x, y], tall, z, colour);
    glows.push({ x, y, z: Z + 0.05, colour, size: 0.35 });
  };
  const [a, b, c] = panes as [Gap, Gap, Gap];
  const at = (g: Gap): number => (g.from + g.to) / 2;
  neon('COFFEE', at(a) - 0.35, 2.4, 0.17, 0xffa63d, 0x3f8cff);
  neon('TACKLE', at(b) + 0.5, 2.4, 0.17, 0x57b6ff, 0xff5a4a);
  neon('OPEN', at(c), 2.4, 0.2, 0xff4a35, 0x3f8cff);
  // Pictures stuck along the bottom of the glass: hills and firs, faded by the sun.
  for (const { from, to, low, firs } of picturesIn(store)) {
    p.box(to - from, PICTURE_M, 0.02, {
      colour: 0x7e9db0,
      at: [(from + to) / 2, low + PICTURE_M / 2, z],
    });
    for (const { x, tall, dark, out } of firs)
      p.add(flatFir(tall), {
        colour: dark ? 0x2f5145 : 0x46695a,
        at: [x, low, z + 0.013 + out],
        keep: true,
      });
  }
  // Round the side: a big red OPEN, over another picture.
  const turned = new Pieces();
  const glass = new Pieces();
  const mid = (SIDE0 + SIDE1) / 2;
  lines(glass, 'OPEN', [0, 2.3], 0.24, 0, 0xff4a35);
  for (const s of [-1, 1])
    glass.box(1.12, 0.024, 0.02, { colour: 0x3f8cff, at: [0, 2.3 + s * 0.22, 0] });
  turned.box(SIDE1 - SIDE0 - 0.2, 0.78, 0.02, { colour: 0xa9967a, at: [0, 1.42, 0] });
  turned.add(
    cut(
      [
        [-1.2, 1.03],
        [1.2, 1.03],
        [0.3, 1.66],
        [-0.3, 1.42],
        [-0.7, 1.6],
      ],
      0,
    ),
    { colour: 0x5f6b62, at: [0, 0, 0.014] },
  );
  const m = new THREE.Matrix4()
    .makeRotationY(Math.PI / 2)
    .setPosition(X - THICK - 0.02, 0, Z - mid);
  p.join(turned, p.frame.clone().multiply(m));
  lit.join(glass, lit.frame.clone().multiply(m));
  glows.push({ x: X + 0.05, y: 2.3, z: Z - mid, colour: 0xff4a35, size: 0.45 });
}

/** Thin letters, every stroke of them however far off it's drawn. */
function lines(p: Pieces, text: string, at: Spot, tall: number, z: number, colour: number): void {
  const letters = new Pieces();
  words(letters, text, at, tall, z, colour);
  p.join(letters, p.frame);
}

/** The green metal roof: down over the walk all the way round, with the snow slid off the bottom of it. */
function roof(p: Pieces, X: number, Z: number, edge: number): void {
  const [ox, oz] = [X + OUT, Z + OUT];
  const [ix, iz, top] = [ox - RUN, oz - RUN, roofAt(RUN)];
  const corner = (x: number, z: number): At => [x * ox, EAVE, z * oz];
  const inner = (x: number, z: number): At => [x * ix, top, z * iz];
  const sides: [Spot, Spot][] = [
    [
      [-1, 1],
      [1, 1],
    ],
    [
      [1, 1],
      [1, -1],
    ],
    [
      [1, -1],
      [-1, -1],
    ],
    [
      [-1, -1],
      [-1, 1],
    ],
  ];
  sides.forEach(([a, b], i) => {
    const slope: Slope = [inner(...a), inner(...b), corner(...a), corner(...b)];
    slab(p, slope, 0.07, GREEN, SEAMS);
    // The tall front stands in the way of the front one, so what's lying there is only the strip below it.
    if (i > 0) quilt(p, slope, { deep: 0.3, bare: 2.5, seed: 31 + i, ragged: 0.5 });
    const alongX = a[1] === b[1];
    const [long, at] = [alongX ? ox * 2 : oz * 2, corner((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)];
    // The board along the edge, the gutter on it, and the ceiling over the walk.
    const size = (thin: number): [number, number] => (alongX ? [long, thin] : [thin, long]);
    const [w0, d0] = size(0.05);
    p.box(w0, 0.24, d0, { colour: edge, at: [at[0], EAVE - 0.08, at[2]] });
    const [w1, d1] = size(0.11);
    const out = 0.06;
    p.box(w1, 0.1, d1, {
      colour: edge,
      at: [
        at[0] + (alongX ? 0 : Math.sign(at[0]) * out),
        EAVE + 0.02,
        at[2] + (alongX ? Math.sign(at[2]) * out : 0),
      ],
    });
  });
  const run = OUT + BACK;
  const strip: Slope = [
    [-ox + run, roofAt(run) + 0.02, Z - BACK],
    [ox - run, roofAt(run) + 0.02, Z - BACK],
    corner(-1, 1),
    corner(1, 1),
  ];
  quilt(p, strip, { deep: 0.2, bare: 2.3, seed: 31, ragged: 0.4 });
  // Snow on the flat, and lying along the bottom edge here and there where it caught on the gutter.
  p.soft(ix * 2, 0.4, iz * 2, 0.15, { colour: WHITE, at: [0, top + 0.1, 0] }, 3);
  // Under it, boards painted pale.
  p.box(ox * 2 - 0.1, 0.04, OUT - 0.05, { colour: CEILING, at: [0, EAVE - 0.03, Z + OUT / 2] });
  p.box(OUT - 0.05, 0.04, oz * 2 - 0.1, { colour: CEILING, at: [X + OUT / 2, EAVE - 0.03, 0] });
  // A pipe out of it, and the fan on the coolers.
  p.post(0.09, 0.09, 0.8, { colour: 0x8d9499, at: [9.6, roofAt(5.6) + 0.4, 3.2] }, 8);
  p.post(0.15, 0.15, 0.1, { colour: 0x8d9499, at: [9.6, roofAt(5.6) + 0.85, 3.2] }, 8);
}

/** The tall front: upright boards, low along most of it, up a few steps and over in an arch behind the sign. */
function tallFront(p: Pieces, X: number, Z: number, h: number, colour: number): void {
  const z = Z - BACK;
  const [low, foot] = [6.12, roofAt(OUT)];
  const mid = 8.2;
  const half = X - mid - 0.96;
  const steps: Spot[] = [
    [X, low],
    [X - 0.32, low + 0.0],
    [X - 0.32, low + 0.24],
    [X - 0.64, low + 0.24],
    [X - 0.64, low + 0.48],
    [X - 0.96, low + 0.48],
  ];
  const spring = low + 0.72;
  const arch: Spot[] = Array.from({ length: 25 }, (_, i) => {
    const t = 1 - i / 12;
    return [mid + half * t, spring + (h - spring) * (1 - Math.abs(t) ** 2.1)];
  });
  const over: Spot[] = steps.map(([x, y]) => [mid * 2 - x, y]);
  const line: Spot[] = [...steps, ...arch, ...over.reverse(), [-X, low]];
  const deep = 0.34;
  p.add(cut([[-X, foot], [X, foot], ...line], deep), {
    colour,
    pattern: PLANKS,
    at: [0, 0, z - deep / 2],
  });
  // A thin cap along the top of the boards, and snow on that wherever it's flat enough to lie.
  const dark = new THREE.Color(colour).multiplyScalar(0.62).getHex();
  line.slice(1).forEach((b, i) => {
    const a = line[i] as Spot;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long < 0.05) return;
    board(p, a, b, 0.06, deep + 0.1, z, dark);
    if (Math.abs(b[1] - a[1]) > 0.8 * Math.abs(b[0] - a[0])) return;
    p.soft(
      Math.abs(b[0] - a[0]) + 0.1,
      0.17,
      deep + 0.04,
      0.07,
      {
        colour: WHITE,
        at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.1, z],
        turn: [0, 0, Math.atan((b[1] - a[1]) / (b[0] - a[0]))],
      },
      2,
    );
  });
}

/** The one big sign: firs over the water, and the store's name. */
function nameBoard(p: Pieces, name: string[], [x, y]: Spot, z: number): void {
  const shape = (by: number): Spot[] => {
    const [w, low, high] = [1.75 + by, -1.28 - by, 0.62 + by];
    const curve: Spot[] = Array.from({ length: 13 }, (_, i) => {
      const t = 1 - i / 6;
      return [w * t, high + 0.62 * (1 - t * t)];
    });
    return [[-w, low], [w, low], ...curve];
  };
  const flat = (by: number, at: number, colour: number): void => {
    p.add(cut(shape(by), 0.05), { colour, at: [x, y, at] });
  };
  flat(0.09, z, 0xe4c77c);
  flat(0, z + 0.03, 0x173f38);
  const face = z + 0.085;
  // Three firs with the moon behind them, and the river going by.
  p.add(new THREE.CircleGeometry(0.34, 20), { colour: 0xf0e2bd, at: [x + 0.5, y + 0.68, face] });
  for (const [at, tall] of [
    [-0.95, 0.62],
    [-0.5, 0.86],
    [-0.12, 0.58],
    [0.98, 0.5],
  ] as const)
    for (const [low, wide] of [
      [0, 0.5],
      [0.3, 0.38],
      [0.56, 0.25],
    ] as const)
      p.add(
        cut(
          [
            [(-wide * tall) / 2, low * tall],
            [(wide * tall) / 2, low * tall],
            [0, (low + 0.45) * tall],
          ],
          0,
        ),
        { colour: 0x5f9a78, at: [x + at, y + 0.32, face + 0.004], keep: true },
      );
  for (let i = 0; i < 9; i++)
    for (const s of [-1, 1])
      board(
        p,
        [x - 1.44 + i * 0.36 + (s > 0 ? 0.18 : 0), y + (s > 0 ? 0.27 : 0.21)],
        [x - 1.44 + i * 0.36 + (s > 0 ? 0.36 : 0.18), y + (s > 0 ? 0.21 : 0.27)],
        0.045,
        0.006,
        face + 0.006,
        0x86b7c9,
      );
  const [first = '', second = ''] = name;
  lines(p, first, [x, y - 0.13], 0.44, face, 0xf4e7c3);
  p.box(3.34, 0.52, 0.03, { colour: 0x7e2a26, at: [x, y - 0.78, face] });
  lines(
    p,
    second,
    [x, y - 0.78],
    Math.min(0.32, 2.95 / (second.length * 0.92)),
    face + 0.02,
    0xf2cf72,
  );
}

/** What stands on the walk: the ice chest round the side, carts by the door, a table, and the mat. */
function onTheWalk(p: Pieces, lit: Pieces, X: number, Z: number): void {
  // The edge of the walk, a hand's width over the lot.
  p.box(X * 2 + OUT, 0.1, 0.16, { colour: CEMENT, at: [OUT / 2, 0.04, Z + OUT] });
  p.box(0.16, 0.1, Z * 2 + OUT, { colour: CEMENT, at: [X + OUT, 0.04, OUT / 2] });
  // Two ice chests side by side, doors to the lot.
  const chest = new Pieces();
  for (const s of [-1, 1]) {
    chest.box(0.92, 1.72, 0.8, { colour: 0xe8ebec, at: [s * 0.47, 0.92, 0] });
    chest.box(0.74, 1.12, 0.03, { colour: 0xd3d9dc, at: [s * 0.47, 0.72, 0.41] });
    chest.box(0.04, 0.3, 0.05, { colour: 0x7d858a, at: [s * 0.16, 0.8, 0.44] });
  }
  lines(chest, 'ICE', [0, 1.52], 0.26, 0.415, 0xb5322b);
  for (const [i, c] of Array.from('ICE').entries())
    lines(chest, c, [0.47, 1.1 - i * 0.34], 0.24, 0.43, 0xb5322b);
  p.join(
    chest,
    p.frame
      .clone()
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(X + 0.43, 0, 2.85)),
  );
  // A board with notices on it, and a light over the side walk.
  p.box(0.04, 0.5, 0.36, { colour: 0xb5392f, at: [X + 0.02, 1.6, Z - 1.1] });
  p.box(0.045, 0.36, 0.28, { colour: 0xf0efe9, at: [X + 0.02, 1.57, Z - 1.1] });
  for (const x of [-9, -3, 5.6, 9.5])
    lit.box(0.9, 0.05, 0.16, { colour: 0xfff4d8, at: [x, EAVE - 0.07, Z + 1.1], keep: true });
  // Carts, pushed one into the next.
  for (let i = 0; i < 5; i++) cart(p, 7.75 - i * 0.36, Z + 0.48);
  // A picnic table, with the snow still on it.
  const [tx, tz] = [-5.5, Z + 1];
  const wood = { colour: 0x7b6047, pattern: PLANKS };
  p.box(1.9, 0.06, 0.74, { ...wood, at: [tx, 0.76, tz] });
  for (const s of [-1, 1]) {
    p.box(1.9, 0.05, 0.26, { ...wood, at: [tx, 0.45, tz + s * 0.66] });
    for (const t of [-1, 1])
      p.box(0.08, 0.88, 0.08, {
        ...wood,
        at: [tx + s * 0.7, 0.38, tz + t * 0.3],
        turn: [t * -0.5, 0, 0],
      });
  }
  p.soft(1.84, 0.13, 0.7, 0.06, { colour: WHITE, at: [tx, 0.84, tz] }, 3);
}

/** One shopping cart, its nose to the left. */
function cart(p: Pieces, x: number, z: number): void {
  const wire = { colour: 0x7f878c, keep: true };
  // The basket gets deeper and wider toward the handle.
  const low = (a: number): number => 0.62 - a * 0.16;
  for (const s of [-1, 1]) {
    for (const t of [0, 0.25, 0.5, 0.75, 1])
      p.box(0.82, 0.012, 0.012, {
        ...wire,
        at: [x, 0.96 - t * 0.34, z + s * (0.25 - t * 0.03)],
        turn: [0, 0, -0.16 * t],
      });
    for (let i = 0; i <= 6; i++) {
      const a = i / 3 - 1;
      p.box(0.01, 0.96 - low(a), 0.01, {
        ...wire,
        at: [x + a * 0.4, (0.96 + low(a)) / 2, z + s * 0.235],
      });
    }
    p.box(0.03, 0.62, 0.03, { ...wire, at: [x + 0.36, 0.4, z + s * 0.22], turn: [0, 0, 0.12] });
    p.box(0.8, 0.028, 0.028, { ...wire, at: [x, 0.15, z + s * 0.2], turn: [0, 0, 0.04] });
    for (const t of [-1, 1])
      p.box(0.11, 0.11, 0.035, {
        colour: DARK,
        at: [x + t * 0.36, 0.075, z + s * 0.2],
        keep: true,
      });
  }
  for (const y of [0.78, 0.96]) p.box(0.014, 0.014, 0.5, { ...wire, at: [x - 0.41, y, z] });
  for (const t of [-0.3, -0.1, 0.1, 0.3])
    p.box(0.01, 0.01, 0.46, { ...wire, at: [x + t, low(t / 0.4), z] });
  p.box(0.04, 0.04, 0.54, { colour: 0xa8322b, at: [x + 0.47, 1.02, z], keep: true });
}

/** The lot: stops for the wheels, faded lines, and the stripes that keep cars off the corner. */
function lot(p: Pieces, X: number, Z: number): void {
  const paint = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    wide = 0.11,
    colour = FADED,
  ): void => {
    p.box(Math.hypot(x1 - x0, z1 - z0), 0.012, wide, {
      colour,
      at: [(x0 + x1) / 2, 0.018, (z0 + z1) / 2],
      turn: [0, Math.atan2(z0 - z1, x1 - x0), 0],
      keep: true,
    });
  };
  const stop = (x: number, z: number, turned: boolean): void => {
    const size: At = turned ? [0.2, 0.15, 1.85] : [1.85, 0.15, 0.2];
    p.box(...size, { colour: 0xd8d6cf, at: [x, 0.075, z] });
    p.soft(size[0] - 0.05, 0.08, size[2] - 0.05, 0.035, { colour: WHITE, at: [x, 0.17, z] }, 2);
  };
  const [front, side] = [Z + OUT + 0.35, X + OUT + 0.35];
  const [long, wide] = [5.2, 2.75];
  for (let i = 0; i < 10; i++) {
    const x = 8.35 - i * wide;
    paint(x, front, x, front + long);
    if (i < 9) stop(x - wide / 2, front + 0.55, false);
  }
  for (let i = 0; i < 6; i++) {
    const z = Z - 1.6 - i * wide;
    paint(side, z, side + long, z);
    if (i < 5) stop(side + 0.55, z - wide / 2, true);
  }
  // Nobody parks across the corner, since that's the way in.
  const corners: Spot[] = [
    [8.35, front],
    [8.35, front + long],
    [side + long * 0.7, front + long],
    [side + long, Z - 1.6],
  ];
  corners.slice(1).forEach((b, i) => {
    const a = corners[i] as Spot;
    if (i) paint(a[0], a[1], b[0], b[1]);
  });
  for (let i = 1; i < 6; i++) {
    const z = front + (i * long) / 6;
    paint(8.35, z, side + long * 0.72 + (1 - i / 6) * 0.9, z);
  }
  stop(11, front + 0.2, false);
  stop(14.4, front + 0.2, false);
  // A place kept for a chair, either side of that.
  for (const [x, z] of [
    [8.35 - wide / 2, front + 3.4],
    [side + 3.4, Z - 1.6 - wide / 2],
  ] as const) {
    p.box(1.35, 0.012, 1.35, { colour: 0x3b6fa6, at: [x, 0.016, z], keep: true });
    p.add(new THREE.RingGeometry(0.24, 0.31, 16).rotateX(-Math.PI / 2), {
      colour: FADED,
      at: [x, 0.027, z + 0.14],
      keep: true,
    });
    paint(x - 0.05, z - 0.42, x - 0.05, z + 0.08, 0.09);
    paint(x - 0.05, z + 0.05, x + 0.3, z + 0.12, 0.08);
  }
}

/** The little picnic shelter past the end of the lot: the same green roof, on four posts. */
function shelter(
  p: Pieces,
  x: number,
  z: number,
  { posts, edge }: { posts: number; edge: number },
): void {
  const [hx, hz, low, top] = [2.9, 2.3, 2.35, 3.5];
  const at = (a: number, y: number, b: number): At => [x + a, y, z + b];
  const ridge = 1;
  const slopes: Slope[] = [
    [at(-ridge, top, 0), at(ridge, top, 0), at(-hx, low, hz), at(hx, low, hz)],
    [at(ridge, top, 0), at(-ridge, top, 0), at(hx, low, -hz), at(-hx, low, -hz)],
    [at(ridge, top, 0), at(ridge, top, -0.01), at(hx, low, hz), at(hx, low, -hz)],
    [at(-ridge, top, -0.01), at(-ridge, top, 0), at(-hx, low, -hz), at(-hx, low, hz)],
  ];
  slopes.forEach((s, i) => {
    slab(p, s, 0.05, GREEN, SEAMS);
    if (i < 2) quilt(p, s, { deep: 0.2, bare: 0.8, seed: 50 + i, ragged: 0.25 });
  });
  p.box(hx * 2, 0.14, hz * 2, { colour: edge, at: at(0, low - 0.05, 0) });
  for (const a of [-2.1, 2.1])
    for (const b of [-1.6, 1.6]) p.box(0.17, low, 0.17, { colour: posts, at: at(a, low / 2, b) });
  p.box(1.8, 0.07, 0.8, { colour: 0x7b6047, pattern: PLANKS, at: at(0, 0.86, 0) });
  p.box(0.2, 0.86, 0.6, { colour: 0x6a543f, at: at(0, 0.43, 0) });
}

/** Two pumps under a flat roof with lights in it. */
function pumps(p: Pieces, lit: Pieces, glows: Glow[], posts: Landmark['posts']): void {
  const at = posts.filter((o) => o.is === 'pump');
  const xs = at.map((o) => o.x);
  const [first] = at;
  if (!first) return;
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const long = Math.max(...xs) - Math.min(...xs) + 4.4;
  const top = 4.4;
  p.box(long, 0.62, 5.6, { colour: 0xe9eae7, at: [mid, top + 0.31, first.z] });
  p.box(long + 0.04, 0.2, 5.64, { colour: GREEN, at: [mid, top + 0.26, first.z] });
  p.soft(long - 0.1, 0.4, 5.5, 0.16, { colour: WHITE, at: [mid, top + 0.76, first.z] }, 4);
  for (const o of at) {
    p.box(0.26, top, 0.26, { colour: 0xe0e2df, at: [o.x, top / 2, o.z] });
    p.box(1.3, 0.16, 2.2, { colour: CEMENT, at: [o.x, 0.08, o.z] });
    for (const s of [-1, 1]) {
      p.box(0.62, 1.5, 0.5, { colour: 0xe3e5e2, at: [o.x, 0.9, o.z + s * 0.5] });
      p.box(0.64, 0.3, 0.52, { colour: GREEN, at: [o.x, 1.6, o.z + s * 0.5] });
      p.box(0.4, 0.3, 0.02, { colour: 0x20262b, at: [o.x, 1.25, o.z + s * 0.76] });
      p.box(0.1, 0.34, 0.08, { colour: DARK, at: [o.x + 0.36, 1, o.z + s * 0.5] });
      lit.box(0.9, 0.05, 0.5, { colour: 0xfdf6e2, at: [o.x, top - 0.03, o.z + s * 1.3] });
      glows.push({ x: o.x, y: top - 0.2, z: o.z + s * 1.3, colour: 0xfff0cf, size: 1.6 });
    }
  }
}

/** One of the two sliding doors, its middle at the middle of the way in: the frame, and the glass in it. */
export function slidingDoor(store: GameData['store']): {
  frame: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
} {
  const { w, h } = store.way;
  const [wide, tall] = [w / 2 + 0.03, h - 0.02];
  const p = new Pieces();
  for (const s of [-1, 1])
    p.box(0.07, tall, 0.045, { colour: FRAME, at: [s * (wide / 2 - 0.035), tall / 2 + 0.02, 0] });
  for (const [y, high] of [
    [0.13, 0.22],
    [1.02, 0.09],
    [tall - 0.03, 0.09],
  ] as const)
    p.box(wide - 0.14, high, 0.04, { colour: FRAME, at: [0, y, 0] });
  // The sticker that keeps people from walking into it.
  p.box(0.3, 0.1, 0.012, { colour: 0xe8e4d4, at: [0, 1.5, 0.008] });
  p.box(0.27, 0.02, 0.016, { colour: 0xa8322b, at: [0, 1.5, 0.008] });
  const glass = new Pieces();
  glass.box(wide - 0.14, tall - 0.2, 0.01, { colour: 0xffffff, at: [0, tall / 2 + 0.05, 0] });
  return { frame: p.geometry(), glass: glass.geometry() };
}

/** The glass that doesn't move: every window by the door, as one sheet. */
export function windows({ w, d }: Landmark, store: GameData['store']): THREE.BufferGeometry {
  const p = new Pieces();
  const [X, Z] = [w / 2, d / 2];
  for (const { from, to } of gapsOf(store).panes)
    p.box(to - from, HEAD - SILL, 0.01, {
      colour: 0xffffff,
      at: [(from + to) / 2, (HEAD + SILL) / 2, Z - THICK / 2 + 0.02],
    });
  p.box(0.01, HEAD - 0.95, SIDE1 - SIDE0, {
    colour: 0xffffff,
    at: [X - THICK / 2 + 0.02, (HEAD + 0.95) / 2, Z - (SIDE0 + SIDE1) / 2],
  });
  return p.geometry();
}

/** How far back from the front the doors slide (m), just behind the frame. */
export const TRACK_M = THICK / 2 + 0.03;
