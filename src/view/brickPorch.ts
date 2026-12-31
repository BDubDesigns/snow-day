import * as THREE from 'three';
import { Bumps } from '../core/ground';
import { Rng } from '../core/rng';
import type { Box, Steps, Yard } from '../data';
import {
  type At,
  board,
  cut,
  nosing,
  PAINTED,
  quilt,
  SHADY,
  slab,
  type Slope,
  type Spot,
  stand,
} from './houseKit';
import {
  BARK,
  BRICK,
  BULBS,
  type Glow,
  LAID,
  type Pieces,
  PLANKS,
  SHINGLES,
  WAVY,
  WHITE,
} from './propKit';

// One floor, blue-gray, with a wide point to the street and a wing off to the left. Along the front runs a
// deep brick porch under a low roof of its own, on thin iron posts.

const WALL = 0x6b7787;
/** What was built on later, painted a shade darker, and the smooth wall at the back of the porch. */
const LATER = 0x4f5c70;
const SMOOTH = 0x8c8d90;
const ROOF = 0x4a4d53;
const GUTTER = 0x202327;
const IRON = 0x24282c;
const RED = 0x8c4a3c;
const STONE = 0x8a8d90;
const CREAM = 0xe6e3d6;
const NAVY = 0x202a3c;
const WICKER = 0x2f2724;

/** Heights (m): where each roof meets its wall. */
const MAIN = { eave: 2.95, side: 0.36, front: 0.42 };
const WING = { eave: 2.72, over: 0.42 };
const LEAN = { high: 2.86, low: 2.42, over: 0.3 };
/** The porch roof: along the wall, along its eave, how far that hangs out, and half as long as its ridge. */
const LID = { high: 3.42, low: 2.68, over: 0.36, ridge: 1.22 };

interface Pane {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Bars across it: a slider's middle one, or a sash window's. */
  bar?: 'up' | 'across';
  dim?: boolean;
}

/** A plain window with curtains, in a wall facing +z at z = 0. */
function pane(p: Pieces, lit: Pieces, { x, y, w, h, bar, dim }: Pane): void {
  const rim = 0.075;
  const frame = (bw: number, bh: number, bx: number, by: number, d: number): void => {
    p.box(bw, bh, d, { colour: PAINTED, at: [bx, by, d / 2] });
  };
  for (const s of [-1, 1]) {
    frame(rim, h + rim * 2, x + s * (w / 2 + rim / 2), y, 0.05);
    frame(w, rim, x, y + s * (h / 2 + rim / 2), 0.05);
  }
  frame(w + rim * 2 + 0.05, 0.03, x, y - h / 2 - rim, 0.085);
  if (bar === 'up') frame(0.05, h, x, y, 0.03);
  if (bar === 'across') frame(w, 0.05, x, y, 0.035);
  const glass = (colour: number): number =>
    dim ? new THREE.Color(colour).multiply(new THREE.Color(0.4, 0.48, 0.64)).getHex() : colour;
  lit.box(w, h, 0.004, { colour: glass(0xf3b565), at: [x, y, 0.006] });
  lit.box(w, h * 0.3, 0.004, { colour: glass(0xdf9d52), at: [x, y - h * 0.35, 0.0075] });
  drapes(lit, x, y, w, h, 0.26, glass);
  p.soft(w + 0.16, 0.08, 0.09, 0.036, { colour: WHITE, at: [x, y - h / 2 - 0.035, 0.075] }, 3);
}

/** Curtains down both sides of a window, in folds. `share` is how much of it each one covers. */
function drapes(
  lit: Pieces,
  x: number,
  y: number,
  w: number,
  h: number,
  share: number,
  tint: (colour: number) => number = (c) => c,
): void {
  const n = Math.max(3, Math.round((w * share) / 0.055));
  const each = (w * share) / n;
  for (const s of [-1, 1])
    for (let i = 0; i < n; i++)
      lit.box(each, h, 0.004, {
        colour: tint([0xf4e2bd, 0xe2cb9c, 0xfbecca][i % 3] as number),
        at: [x + s * (w / 2 - each * (i + 0.5)), y, 0.012],
      });
}

/** The big front window: one sheet of glass, a lamp by it, and the Christmas tree. */
function picture(p: Pieces, lit: Pieces, x: number, y: number, w: number, h: number): void {
  const rim = 0.09;
  for (const s of [-1, 1]) {
    p.box(rim, h + rim * 2, 0.07, { colour: CREAM, at: [x + s * (w / 2 + rim / 2), y, 0.035] });
    p.box(w, rim, 0.07, { colour: CREAM, at: [x, y + s * (h / 2 + rim / 2), 0.035] });
  }
  p.box(w + 0.26, 0.04, 0.12, { colour: CREAM, at: [x, y - h / 2 - rim - 0.01, 0.06] });
  // The panel under it.
  const foot = y - h / 2 - rim - 0.03;
  const [top, low] = [foot, 0.56];
  for (const bx of [-w / 2, 0, w / 2])
    p.box(0.045, top - low, 0.025, { colour: CREAM, at: [x + bx, (top + low) / 2, 0.012] });
  lit.box(w, h, 0.004, { colour: 0xefb062, at: [x, y, 0.006] });
  lit.box(w, h * 0.32, 0.004, { colour: 0xce8c48, at: [x, y - h * 0.34, 0.0075] });
  lit.box(w * 0.62, h * 0.4, 0.004, { colour: 0xf9c67f, at: [x - w * 0.08, y + h * 0.18, 0.0085] });
  // A lamp on a stand.
  const lx = x - w * 0.23;
  lit.box(0.025, h * 0.55, 0.004, { colour: 0x7a4c2a, at: [lx, y - h * 0.22, 0.01] });
  lit.add(
    cut(
      [
        [-0.2, -0.15],
        [0.2, -0.15],
        [0.13, 0.15],
        [-0.13, 0.15],
      ],
      0,
    ),
    { colour: 0xfff0c8, at: [lx, y + h * 0.14, 0.012] },
  );
  const tx = x + w * 0.17;
  for (let i = 0; i < 6; i++)
    lit.add(new THREE.ConeGeometry(0.46 - i * 0.068, 0.36, 10), {
      colour: i % 2 ? 0x2a5f37 : 0x336d40,
      at: [tx, y - h * 0.33 + i * 0.175, 0.013],
      scale: [1, 1, 0.015],
    });
  lit.ball(0.05, { colour: 0xfff0a0, at: [tx, y + h * 0.41, 0.02], scale: [1, 1, 0.3] }, 6);
  for (let i = 0; i < 20; i++)
    lit.ball(
      0.021,
      {
        colour: BULBS[i % BULBS.length] as number,
        at: [tx + Math.sin(i * 2.4) * (0.4 - i * 0.017), y - h * 0.42 + i * 0.048, 0.03],
      },
      5,
    );
  drapes(lit, x, y, w, h, 0.1);
}

/** A white door with a fan of light at the top and four dark panels, in a black frame. */
function door(p: Pieces, lit: Pieces, x: number, y: number): void {
  const [w, h] = [0.84, 2.03];
  for (const s of [-1, 1])
    p.box(0.055, h + 0.06, 0.06, { colour: GUTTER, at: [x + s * (w / 2 + 0.03), y + h / 2, 0.03] });
  p.box(w + 0.11, 0.06, 0.06, { colour: GUTTER, at: [x, y + h + 0.03, 0.03] });
  p.box(w, h, 0.03, { colour: 0xeef0f0, at: [x, y + h / 2, 0.012] });
  // The fan, with its bars.
  const arch: Spot[] = Array.from({ length: 13 }, (_, i): Spot => {
    const a = (i / 12) * Math.PI;
    return [Math.cos(a) * 0.27, Math.sin(a) * 0.25];
  });
  const fy = y + h - 0.42;
  lit.add(cut(arch, 0), { colour: 0xffcf86, at: [x, fy, 0.03] });
  for (const a of [0.25, 0.5, 0.75]) {
    const [c, s] = [Math.cos(a * Math.PI), Math.sin(a * Math.PI)];
    board(p, [x, fy], [x + c * 0.27, fy + s * 0.25], 0.014, 0.008, 0.034, 0xeef0f0);
  }
  for (const s of [-1, 1])
    for (const [from, tall] of [
      [h - 0.79, 0.29],
      [0.2, 0.94],
    ] as const) {
      p.box(0.25, tall, 0.012, { colour: NAVY, at: [x + s * 0.17, y + from + tall / 2, 0.024] });
      for (const e of [-1, 1])
        p.box(0.012, tall + 0.02, 0.022, {
          colour: 0xdfe2e3,
          at: [x + s * 0.17 + e * 0.13, y + from + tall / 2, 0.026],
        });
    }
  p.ball(0.032, { colour: IRON, at: [x - w / 2 + 0.07, y + 0.93, 0.075] }, 8);
  p.box(0.62, 0.016, 0.4, { colour: 0x4b4f48, at: [x, y + 0.008, 0.34] });
}

/** One of the porch's posts: thin iron bars with scrolls between them. A corner one has two such sides. */
function ironPost(p: Pieces, x: number, z: number, y: number, top: number, back: boolean): void {
  const wide = 0.2;
  const o = { colour: IRON };
  const side = (turn: number): void => {
    const was = p.frame;
    p.frame = was.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z));
    for (const bx of turn ? [wide] : [0, wide])
      p.box(0.024, top - y, 0.024, { ...o, at: [bx - wide / 2, (top + y) / 2, 0] });
    for (const t of [0.012, 0.42, 0.58, 0.985])
      p.box(wide, 0.018, 0.018, { ...o, at: [0, y + (top - y) * t, 0] });
    // Scrolls in the shape of an S, each turned over from the one under it.
    const r = 0.046;
    const curl = new THREE.TorusGeometry(r, 0.0065, 4, 10, Math.PI * 1.5);
    for (const [from, to] of [
      [0.03, 0.4],
      [0.6, 0.97],
    ] as const)
      for (let i = 0; i < 3; i++) {
        const cy = y + (top - y) * (from + ((i + 0.5) * (to - from)) / 3);
        const over = i % 2 ? -1 : 1;
        for (const s of [-1, 1])
          p.add(curl, { ...o, at: [0, cy + s * r * 1.35, 0], scale: [s * over, s * 1.35, 1] });
      }
    p.frame = was;
  };
  side(0);
  if (back) side(Math.PI / 2);
}

/** The iron rail up each side of the steps. */
function stepRails(p: Pieces, steps: Steps, top: number): void {
  const o = { colour: IRON };
  const front = steps.z - 0.05;
  const back = steps.z - steps.treadM - steps.topM + 0.03;
  const high = 0.82;
  for (const s of [-1, 1]) {
    const x = steps.x + s * (steps.w / 2 - 0.05);
    const [y0, y1] = [steps.riseM, top];
    p.post(0.017, 0.017, high + 0.1, { ...o, at: [x, y0 + (high + 0.1) / 2, front] }, 7);
    p.ball(0.032, { ...o, at: [x, y0 + high + 0.12, front] }, 8);
    p.post(0.015, 0.015, high, { ...o, at: [x, y1 + high / 2, back] }, 7);
    const long = Math.hypot(back - front, y1 - y0);
    const turn: At = [Math.atan2(y1 - y0, front - back), 0, 0];
    for (const up of [high, 0.1])
      p.box(0.032, 0.014, long, {
        ...o,
        at: [x, (y0 + y1) / 2 + up, (front + back) / 2],
        turn,
      });
    p.soft(
      0.036,
      0.034,
      long * 0.9,
      0.015,
      { colour: WHITE, at: [x, (y0 + y1) / 2 + high + 0.02, (front + back) / 2], turn },
      3,
    );
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      p.box(0.011, high - 0.1, 0.011, {
        ...o,
        at: [x, y0 + (y1 - y0) * t + (high + 0.1) / 2, front + (back - front) * t],
      });
    }
  }
}

/** A wicker chair, facing the street, with its back at z = 0. */
function chair(p: Pieces, x: number, y: number, z: number, turn: number): void {
  const was = p.frame;
  const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
  p.frame = was.clone().multiply(m);
  const o = { colour: WICKER, pattern: PLANKS };
  p.soft(0.58, 0.16, 0.5, 0.05, { ...o, at: [0, 0.34, 0.27] }, 3);
  p.soft(0.46, 0.07, 0.42, 0.03, { colour: 0xb7b2a8, at: [0, 0.45, 0.28] }, 3);
  p.soft(0.6, 0.56, 0.08, 0.04, { ...o, at: [0, 0.68, 0.03], turn: [-0.14, 0, 0] }, 4);
  for (const s of [-1, 1]) {
    p.soft(0.08, 0.07, 0.5, 0.03, { ...o, at: [s * 0.29, 0.62, 0.25] }, 3);
    p.box(0.045, 0.6, 0.045, { ...o, at: [s * 0.28, 0.3, 0.48] });
    p.box(0.045, 0.3, 0.045, { ...o, at: [s * 0.28, 0.15, 0.04] });
  }
  p.frame = was;
}

/** A black pipe down a wall from the gutter, with a bend at each end. The wall faces +z at z = 0. */
function spout(p: Pieces, x: number, from: number, out: number, colour = GUTTER): void {
  const o = { colour };
  const r = 0.034;
  const bend = 0.26;
  p.post(
    r,
    r,
    Math.hypot(bend, out) + 0.04,
    { ...o, at: [x, from - bend / 2, out / 2 + r], turn: [Math.atan2(out, bend), 0, 0] },
    7,
  );
  p.post(r, r, from - bend - 0.16, { ...o, at: [x, (from - bend + 0.16) / 2, r] }, 7);
  p.post(r, r, 0.3, { ...o, at: [x, 0.13, 0.15], turn: [1.15, 0, 0] }, 7);
}

/** Small bulbs along an eave, on a wire that dips between its clips, with icicles among them. */
function lights(
  p: Pieces,
  lit: Pieces,
  [x0, x1]: Spot,
  y: number,
  z: number,
  rng: Rng,
  glows: Glow[],
): void {
  for (let x = x0; x <= x1; x += 0.36) {
    const by = y - 0.045 * Math.abs(Math.sin((x * Math.PI) / 1.44));
    const colour = rng.pick(BULBS);
    p.box(0.37, 0.008, 0.008, { colour: 0x22402c, at: [x, by + 0.04, z] });
    lit.ball(0.028, { colour, at: [x, by, z], scale: [1, 1.5, 1] }, 6);
    glows.push({ x, y: by, z: z + 0.03, colour, size: 0.34 });
    if (!rng.chance(0.5)) continue;
    const tall = rng.range(0.06, 0.26);
    p.add(new THREE.ConeGeometry(0.016 + tall * 0.03, tall, 5), {
      colour: 0xcfe6fb,
      at: [x + rng.range(0.08, 0.28), y + 0.05 - tall / 2, z - 0.03],
      turn: [Math.PI, 0, 0],
    });
  }
}

/** Builds all of it, in the yard's own metres. Returns the top of its flue. */
export function* brickPorch(
  p: Pieces,
  lit: Pieces,
  yard: Yard,
  glows: Glow[],
): Generator<void, THREE.Vector3> {
  const { house } = yard.boxes;
  const [wing, later, seats] = yard.blocks as unknown as [Box, Box, Box];
  const [deck] = yard.decks as unknown as [Box];
  const posts = yard.posts.filter((c) => c.kind === 'column');
  const { steps } = yard;
  const home = new THREE.Matrix4();
  const rng = new Rng('brick');
  const mid = house.x;
  const half = house.w / 2;
  const front = house.z + house.d / 2;
  const back = house.z - house.d / 2;

  // The main part.
  const walls = (box: Box, eave: number, colour: number): void => {
    p.box(box.w, eave, box.d, { colour, pattern: WAVY, at: [box.x, eave / 2, box.z] });
    p.box(box.w + 0.04, 0.26, box.d + 0.04, { colour: STONE, at: [box.x, 0.12, box.z] });
  };
  walls(house, MAIN.eave, WALL);
  const pitch = (house.h - MAIN.eave) / half;
  const point: Spot[] = [
    [-half, MAIN.eave],
    [half, MAIN.eave],
    [0, house.h],
  ];
  for (const [z, turn] of [
    [front, 0],
    [back, Math.PI],
  ] as const) {
    stand(p, lit, mid, z, turn);
    p.add(cut(point, 0), { colour: WALL, pattern: WAVY });
  }
  p.frame = lit.frame = home;
  const reach = half + MAIN.side;
  const eave = house.h - pitch * reach;
  const [gz, bz] = [front + MAIN.front, back - 0.3];
  for (const s of [-1, 1]) {
    const slope: Slope = [
      [mid, house.h, gz],
      [mid, house.h, bz],
      [mid + s * reach, eave, gz],
      [mid + s * reach, eave, bz],
    ];
    slab(p, slope, 0.06, ROOF);
    quilt(p, slope, { deep: 0.2, bare: 0.3, ragged: 0.2, seed: 3 + s });
  }
  // Its gutter on the open side, as far as what was built on.
  const open = later.z + later.d / 2;
  p.box(0.1, 0.1, gz - open, {
    colour: GUTTER,
    at: [mid + reach + 0.04, eave - 0.01, (gz + open) / 2],
  });
  // White boards up both sides of the point, with a dark edge along the top of them.
  stand(p, lit, mid, gz, 0);
  for (const s of [-1, 1]) {
    board(p, [0, house.h - 0.13], [s * reach, eave - 0.13], 0.19, 0.045, -0.02);
    board(p, [0, house.h - 0.005], [s * (reach + 0.02), eave - 0.02], 0.06, 0.075, -0.005, GUTTER);
  }
  yield;

  // The front wall, under the porch roof: smooth, with the big window and the door.
  stand(p, lit, mid, front, 0);
  p.box(house.w - 0.1, LID.low - deck.h + 0.2, 0.02, {
    colour: SMOOTH,
    at: [0, (LID.low + deck.h + 0.2) / 2, 0.006],
  });
  p.box(0.14, MAIN.eave, 0.05, { colour: PAINTED, at: [half - 0.05, MAIN.eave / 2, 0.02] });
  const inset = new THREE.Matrix4().makeTranslation(0, 0, 0.016);
  p.frame = lit.frame = p.frame.clone().multiply(inset);
  const glass = { x: -0.73, y: 1.86, w: 2.42, h: 1.36 };
  picture(p, lit, glass.x, glass.y, glass.w, glass.h);
  const way = 2.02;
  door(p, lit, way, deck.h);
  // A letter box between them, and a lamp over it.
  const lx = (glass.x + glass.w / 2 + way - 0.42) / 2 + 0.03;
  p.box(0.23, 0.33, 0.09, { colour: 0xe9ebea, at: [lx, 1.58, 0.045] });
  p.box(0.25, 0.03, 0.11, { colour: 0xd9dcdc, at: [lx, 1.75, 0.055] });
  p.box(0.14, 0.014, 0.004, { colour: 0x6b7074, at: [lx, 1.49, 0.092] });
  p.box(0.1, 0.17, 0.02, { colour: IRON, at: [lx, 2.18, 0.01] });
  p.box(0.13, 0.025, 0.14, { colour: IRON, at: [lx, 2.235, 0.075] });
  p.box(0.08, 0.02, 0.09, { colour: IRON, at: [lx, 2.255, 0.07] });
  lit.box(0.085, 0.12, 0.09, { colour: 0xffe2ac, at: [lx, 2.16, 0.075] });
  p.frame = lit.frame = home;
  const wall = front + 0.35;
  glows.push({ x: mid + lx, y: 2.12, z: front + 0.22, colour: 0xffb765, size: 1.5 });
  glows.push({ x: mid + glass.x, y: glass.y, z: wall, colour: 0xffb765, size: 3 });
  yield;

  // The porch: a brick floor and front, the steps up to it, and the low roof over it.
  const lip = deck.z + deck.d / 2;
  const [dl, dr] = [deck.x - deck.w / 2, deck.x + deck.w / 2];
  p.box(deck.w - 0.04, deck.h - 0.06, deck.d - 0.05, {
    colour: RED,
    pattern: BRICK,
    at: [deck.x, (deck.h - 0.06) / 2, deck.z],
  });
  p.box(deck.w - 0.03, 0.06, deck.d - 0.03, {
    colour: RED,
    pattern: LAID,
    at: [deck.x, deck.h - 0.033, deck.z - 0.015],
  });
  nosing(p, dl, dr, lip + 0.03, deck.h, rng, RED);
  if (steps) {
    const { x, w, riseM, treadM, topM } = steps;
    [0, 1].forEach((i) => {
      const [z1, z0] = [steps.z - i * treadM, steps.z - treadM - topM];
      const top = (i + 1) * riseM;
      p.box(w - 0.03, top - 0.05, z1 - z0 - 0.04, {
        colour: RED,
        pattern: BRICK,
        at: [x, (top - 0.05) / 2, (z1 + z0) / 2 - 0.02],
      });
      p.box(w - 0.02, 0.05, z1 - z0 - 0.02, {
        colour: RED,
        pattern: LAID,
        at: [x, top - 0.028, (z1 + z0) / 2 - 0.01],
      });
      nosing(p, x - w / 2, x + w / 2, z1, top, rng, RED);
    });
    stepRails(p, steps, deck.h);
  }
  const edge = lip + LID.over;
  const beam = posts[0]?.h ?? 2.5;
  const [pl, pr] = [mid - half - 0.02, mid + half - 0.02];
  p.box(pr - pl - 0.1, 0.03, edge - front - 0.1, {
    colour: SHADY,
    pattern: PLANKS,
    at: [mid, beam + 0.1, (edge + front) / 2],
  });
  const pz = posts[0]?.z ?? lip;
  p.box(pr - pl - 0.3, 0.13, 0.14, { colour: CREAM, at: [mid, beam + 0.05, pz] });
  for (const x of [pl + 0.22, pr - 0.22])
    p.box(0.14, 0.13, pz - front, { colour: CREAM, at: [x, beam + 0.05, (pz + front) / 2] });
  const rim: [At, At, At, At] = [
    [pl - 0.16, LID.low, front],
    [pl - 0.16, LID.low, edge],
    [pr + 0.16, LID.low, edge],
    [pr + 0.16, LID.low, front],
  ];
  const ridge: [At, At] = [
    [mid - LID.ridge, LID.high, front],
    [mid + LID.ridge, LID.high, front],
  ];
  const lids: Slope[] = [
    [ridge[0], ridge[0], rim[0], rim[1]],
    [ridge[0], ridge[1], rim[1], rim[2]],
    [ridge[1], ridge[1], rim[2], rim[3]],
  ];
  lids.forEach((f, i) => {
    slab(p, f, 0.04, ROOF);
    quilt(p, f, { deep: 0.17, bare: 0.14, ragged: 0.12, seed: 20 + i });
  });
  const gutter = (x0: number, x1: number, y: number, z: number): void => {
    p.box(x1 - x0, 0.11, 0.1, { colour: GUTTER, at: [(x0 + x1) / 2, y, z] });
  };
  gutter(pl - 0.2, pr + 0.2, LID.low - 0.01, edge + 0.03);
  for (const x of [pl - 0.18, pr + 0.18])
    p.box(0.08, 0.1, edge - front, { colour: GUTTER, at: [x, LID.low - 0.01, (edge + front) / 2] });
  posts.forEach((c, i) => {
    ironPost(p, c.x, c.z, deck.h, beam, i !== 1);
  });
  lights(p, lit, [pl - 0.1, pr + 0.1], LID.low - 0.13, edge + 0.05, rng, glows);
  // Two chairs, and a small table between them.
  for (const s of [-1, 1])
    chair(p, seats.x + s * (seats.w / 2 - 0.32), deck.h, seats.z - seats.d / 2 + 0.05, s * -0.1);
  p.post(0.2, 0.2, 0.025, { colour: WICKER, at: [seats.x, deck.h + 0.46, seats.z] }, 12);
  for (const a of [0, 2.1, 4.2])
    p.box(0.02, 0.46, 0.02, {
      colour: IRON,
      at: [seats.x + Math.sin(a) * 0.13, deck.h + 0.23, seats.z + Math.cos(a) * 0.13],
    });
  yield;

  // Down the right side: a window, and what was built on at the back under its own low roof.
  stand(p, lit, mid + half, house.z, Math.PI / 2);
  pane(p, lit, { x: house.z - (front - 2.1), y: 1.72, w: 0.68, h: 1.2, bar: 'across' });
  p.frame = lit.frame = home;
  const lw = later.x + later.w / 2;
  walls(later, LEAN.low, LATER);
  const lz = later.z + later.d / 2;
  const lb = later.z - later.d / 2;
  const far = later.w + LEAN.over;
  const drop = (LEAN.high - LEAN.low) / later.w;
  const inner = mid + half;
  stand(p, lit, inner, lz, 0);
  const wedge: Spot[] = [
    [0, LEAN.low],
    [later.w, LEAN.low],
    [0, LEAN.high],
  ];
  p.add(cut(wedge, 0), { colour: LATER, pattern: WAVY, at: [0, 0, 0.001] });
  pane(p, lit, { x: 0.92, y: 1.82, w: 0.78, h: 0.6, bar: 'up' });
  p.box(0.12, LEAN.low, 0.05, { colour: PAINTED, at: [later.w - 0.05, LEAN.low / 2, 0.02] });
  board(p, [0, LEAN.high - 0.05], [far, LEAN.high - 0.05 - drop * far], 0.17, 0.045, 0.3);
  p.frame = lit.frame = home;
  const shed: Slope = [
    [inner - 0.1, LEAN.high + 0.06, lz + 0.32],
    [inner - 0.1, LEAN.high + 0.06, lb - 0.2],
    [inner + far, LEAN.high + 0.04 - drop * far, lz + 0.32],
    [inner + far, LEAN.high + 0.04 - drop * far, lb - 0.2],
  ];
  slab(p, shed, 0.05, ROOF);
  quilt(p, shed, { deep: 0.2, bare: 0.16, ragged: 0.12, seed: 31 });
  stand(p, lit, lw, later.z, Math.PI / 2);
  pane(p, lit, { x: -1.6, y: 1.6, w: 0.9, h: 0.9, bar: 'up', dim: true });
  spout(p, -later.d / 2 + 0.16, LEAN.low, 0.24);
  p.frame = lit.frame = home;
  yield;

  // The wing, whose roof runs along the street until it meets the big one.
  walls(wing, WING.eave, WALL);
  const [wl, wz] = [wing.x - wing.w / 2, wing.z + wing.d / 2];
  const lean = (wing.h - WING.eave) / (wing.d / 2);
  const run = wing.d / 2 + WING.over;
  const low = wing.h - lean * run;
  const meets = mid - (house.h - wing.h) / pitch + 0.1;
  const joins = mid - Math.min(reach, (house.h - low) / pitch) + 0.1;
  for (const s of [1, -1]) {
    const slope: Slope = [
      [wl - 0.3, wing.h, wing.z],
      [meets, wing.h, wing.z],
      [wl - 0.3, low, wing.z + s * run],
      [joins, low, wing.z + s * run],
    ];
    slab(p, slope, 0.06, ROOF);
    quilt(p, slope, { deep: 0.2, bare: 0.3, ragged: 0.24, seed: 14 + s });
    gutter(wl - 0.32, joins - 0.1, low - 0.01, wing.z + s * (run + 0.04));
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
    { colour: WALL, pattern: WAVY },
  );
  for (const s of [-1, 1]) board(p, [0, wing.h - 0.1], [s * run, low - 0.1], 0.17, 0.045, 0.27);
  pane(p, lit, { x: 1.7, y: 1.75, w: 0.95, h: 1.05, bar: 'across', dim: true });
  stand(p, lit, 0, wz, 0);
  pane(p, lit, { x: mid - 5.05, y: 1.92, w: 1.12, h: 0.96 });
  for (const x of [wl + 0.05, mid - half + 0.02])
    p.box(0.1, WING.eave, 0.04, { colour: x < -4 ? PAINTED : WALL, at: [x, WING.eave / 2, 0.018] });
  // The pipe from the porch's gutter comes down in the corner.
  spout(p, mid - half - 0.12, LID.low - 0.03, 0.3);
  p.frame = lit.frame = home;
  glows.push({ x: mid - 5.05, y: 1.9, z: wz + 0.3, colour: 0xffb765, size: 2 });
  yield;

  // A flue, and a vent pipe on the near side of the ridge.
  const on = (x: number): number => house.h - pitch * Math.abs(x - mid) + 0.18;
  const [fx, fz] = [mid + 0.75, front - 5.4];
  p.post(0.09, 0.09, 0.9, { colour: 0x7f868c, at: [fx, on(fx) + 0.25, fz] }, 12);
  p.post(0.16, 0.03, 0.1, { colour: 0x7f868c, at: [fx, on(fx) + 0.78, fz] }, 12);
  p.post(0.14, 0.04, 0.07, { colour: WHITE, at: [fx, on(fx) + 0.84, fz] }, 12);
  p.post(
    0.04,
    0.04,
    0.4,
    { colour: 0x3a3d40, at: [mid + 1.5, on(mid + 1.5) + 0.08, front - 2.6] },
    8,
  );
  return new THREE.Vector3(fx, on(fx) + 0.9, fz);
}

/** What stands beyond this yard: clipped evergreens along next door's side, and a shed and a carport on the other. */
export function besideBrick(p: Pieces): void {
  const rng = new Rng('hedge');
  const green = new THREE.Color();
  const bumps = new Bumps('hedge');
  // Each is a tall egg, fattest low down, with a ragged face.
  const shape = [
    [0, 0.3],
    [0.12, 0.44],
    [0.32, 0.48],
    [0.55, 0.43],
    [0.76, 0.32],
    [0.91, 0.18],
    [1, 0.03],
  ] as const;
  for (let i = 0; i < 11; i++) {
    const h = rng.range(2, 2.45);
    const [x, z] = [13 + rng.range(-0.06, 0.06), -0.6 - i * 0.86];
    const tall = new THREE.LatheGeometry(
      shape.map(([y, r]) => new THREE.Vector2(r, y * h)),
      13,
    );
    const at = tall.getAttribute('position');
    for (let k = 0; k < at.count; k++) {
      const [vx, vy, vz] = [at.getX(k), at.getY(k), at.getZ(k)];
      const out = 1 + 0.2 * bumps.at(Math.atan2(vz, vx) * 2.4 + i * 9, vy * 4.2);
      // The seam's two edges have to stay together.
      const fat = k < shape.length || k >= at.count - shape.length ? 1 : out;
      at.setXYZ(k, vx * fat, vy, vz * fat);
    }
    tall.computeVertexNormals();
    green.set(0x39552f).offsetHSL(0, 0, rng.range(-0.025, 0.02));
    p.add(tall, { colour: green.getHex(), snow: 1, at: [x, 0, z], turn: [0, rng.range(0, 6), 0] });
    p.ball(0.19, { colour: WHITE, at: [x, h * 0.95, z], scale: [1, 0.8, 1] }, 9);
  }
  // The shed: upright tan boards.
  const [sx, sz] = [-16.4, 0.4];
  p.box(4.6, 2.15, 2.4, { colour: 0xb7a88c, pattern: PLANKS, at: [sx, 1.07, sz] });
  p.box(4.72, 0.12, 2.5, { colour: PAINTED, at: [sx, 2.15, sz] });
  p.soft(4.8, 0.3, 2.6, 0.13, { colour: WHITE, at: [sx, 2.33, sz] }, 6);
  // The carport behind it: a metal roof on thin legs.
  const [cx, cz, cw, cd] = [-19.2, -7, 5.2, 11];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++)
      p.box(0.07, 2.9, 0.07, {
        colour: 0xd5d8da,
        at: [cx + (s * cw) / 2, 1.45, cz - cd / 2 + (i * cd) / 5],
      });
    const slope: Slope = [
      [cx, 3.75, cz + cd / 2 + 0.2],
      [cx, 3.75, cz - cd / 2 - 0.2],
      [cx + s * (cw / 2 + 0.25), 2.85, cz + cd / 2 + 0.2],
      [cx + s * (cw / 2 + 0.25), 2.85, cz - cd / 2 - 0.2],
    ];
    slab(p, slope, 0.04, 0xcfc8b6);
    quilt(p, slope, { deep: 0.17, bare: 0.1, ragged: 0.1, seed: 40 + s });
    p.box(0.05, 0.9, cd, {
      colour: 0xc9c3b3,
      at: [cx + (s * cw) / 2, 2.4, cz],
    });
  }
}

/** Half a whiskey barrel with last summer's flowers under the snow. */
export function barrel(p: Pieces, h: number, r: number): void {
  p.post(r * 0.86, r, h, { colour: 0x7c6a58, pattern: PLANKS, at: [0, h / 2, 0] }, 16);
  for (const [y, k] of [
    [0.22, 0.93],
    [0.8, 1.0],
  ] as const)
    p.post(r * k, r * (k + 0.015), 0.05, { colour: 0x7d8387, at: [0, h * y, 0] }, 16);
  const rng = new Rng('barrel');
  for (let i = 0; i < 14; i++) {
    const a = rng.range(0, 6.3);
    const rr = rng.range(0, r * 0.75);
    p.box(0.012, rng.range(0.16, 0.3), 0.012, {
      colour: 0x6a5744,
      at: [Math.cos(a) * rr, h + 0.12, Math.sin(a) * rr],
      turn: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4],
    });
  }
  p.ball(r * 0.96, { colour: WHITE, at: [0, h - 0.01, 0], scale: [1, 0.42, 1] }, 16);
}

/** A bird house on a cedar post. */
export function birdhouse(p: Pieces, h: number): void {
  const cedar = 0x8a5a3a;
  const floor = h - 0.36;
  p.box(0.1, floor, 0.1, { colour: cedar, pattern: PLANKS, at: [0, floor / 2, 0] });
  p.box(0.34, 0.025, 0.3, { colour: cedar, at: [0, floor, 0] });
  p.box(0.2, 0.2, 0.2, { colour: 0x9c6d49, pattern: PLANKS, at: [0, floor + 0.11, 0] });
  const gable: Spot[] = [
    [-0.1, 0],
    [0.1, 0],
    [0, 0.1],
  ];
  p.add(cut(gable, 0.2), { colour: 0x9c6d49, at: [0, floor + 0.21, -0.1] });
  p.post(0.028, 0.028, 0.012, {
    colour: GUTTER,
    at: [0, floor + 0.14, 0.1],
    turn: [Math.PI / 2, 0, 0],
  });
  for (const s of [-1, 1]) {
    const o = { turn: [0, 0, s * -0.785] as At };
    p.box(0.2, 0.018, 0.27, {
      ...o,
      colour: 0x5f4634,
      pattern: SHINGLES,
      at: [s * 0.065, floor + 0.265, 0],
    });
    p.soft(0.19, 0.055, 0.27, 0.025, { ...o, colour: WHITE, at: [s * 0.085, floor + 0.295, 0] }, 3);
  }
}

/** An old Japanese maple, wide and low, with a few of its dark red leaves still on. */
export function maple(p: Pieces, h: number, r: number): void {
  const rng = new Rng('maple');
  const up = new THREE.Vector3(0, 1, 0);
  const tips: THREE.Vector3[] = [];
  const limb = (
    from: THREE.Vector3,
    way: THREE.Vector3,
    len: number,
    thick: number,
    deep: number,
  ): void => {
    const to = from.clone().addScaledVector(way, len);
    const e = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(up, way),
      'YXZ',
    );
    const at = from.clone().lerp(to, 0.5);
    const turn: At = [e.x, e.y, e.z];
    const o = { colour: 0x6b6058, snow: 0.85, pattern: BARK, turn };
    p.twig(
      thick,
      thick * 0.72,
      len * 1.05,
      { ...o, at: at.toArray() },
      deep > 3 ? 9 : deep > 1 ? 5 : 3,
    );
    if (deep > 1 && way.y < 0.85)
      p.twig(
        thick * 0.8,
        thick * 0.55,
        len * 0.95,
        { colour: WHITE, at: [at.x, at.y + thick * 0.55, at.z], turn },
        4,
      );
    if (!deep) {
      tips.push(to);
      return;
    }
    const kids = deep > 1 ? 3 : 2;
    const round = rng.range(0, 6.3);
    for (let i = 0; i < kids; i++) {
      const a = round + (i / kids) * Math.PI * 2 + rng.range(-0.4, 0.4);
      const next = way
        .clone()
        .addScaledVector(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), rng.range(0.55, 0.95));
      // It levels off as it goes out, in flat layers.
      next.y = next.y * 0.72 + 0.1;
      limb(
        from.clone().lerp(to, rng.range(0.7, 1)),
        next.normalize(),
        len * rng.range(0.6, 0.8),
        Math.max(0.0055, thick * 0.53),
        deep - 1,
      );
    }
  };
  // A short trunk that splits near the ground.
  p.post(r * 1.25, r, 0.7, { colour: 0x6b6058, pattern: BARK, at: [0, 0.3, 0] }, 10);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + rng.range(-0.25, 0.25);
    const way = new THREE.Vector3(Math.cos(a) * 0.72, 1, Math.sin(a) * 0.72).normalize();
    limb(
      new THREE.Vector3(Math.cos(a) * r * 0.4, 0.5, Math.sin(a) * r * 0.4),
      way,
      h * 0.33,
      r * 0.52,
      4,
    );
  }
  const leaf = p.far ? new THREE.CircleGeometry(0.075, 3) : new THREE.CircleGeometry(0.034, 5);
  for (let i = 0; i < (p.far ? 140 : 420); i++) {
    const t = rng.pick(tips);
    p.add(leaf, {
      colour: [0x7a2320, 0x8f2f25, 0x5f1c1f, 0xa03e2b][i % 4] as number,
      keep: true,
      at: [
        t.x + rng.range(-0.16, 0.16),
        t.y + rng.range(-0.18, 0.05),
        t.z + rng.range(-0.16, 0.16),
      ],
      turn: [rng.range(-1.2, 1.2), rng.range(0, 6.3), rng.range(-0.8, 0.8)],
    });
  }
}
