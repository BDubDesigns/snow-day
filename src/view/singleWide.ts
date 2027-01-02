import * as THREE from 'three';
import { Bumps } from '../core/ground';
import { Rng } from '../core/rng';
import type { Box } from '../data';
import { BULBS, type Glow, LAPS, Pieces, PLANKS, RIBS, SHINGLES, TRIM, WHITE } from './propKit';

// A little mobile home, built the way they are: a long narrow box up on blocks, vinyl siding with real
// laps in it, ribbed skirting down to the ground, a low roof, and wooden steps up to the door.

const WALL = 0x9fb8a4;
const DOOR = 0x7c2a26;
const ROOF = 0x4a4744;
const SKIRT = 0xcfcdc6;
const SHUTTER = 0x2f4038;
const WOOD = 0x96826c;
const STEEL = 0xa7aeb5;
const FLUE = 0x8b9299;
const DARK = 0x33383d;

/** The floor's height, and the wall's. */
const FLOOR = 0.74;
const EAVE = 3.02;
/** How far the roof hangs over at the front and back, and at the ends. */
const OVER = { front: 0.24, end: 0.16 };

type At = [number, number, number];

/** What a window has behind it: curtains, half-drawn blinds, or a Christmas tree and curtains. */
type Behind = 'curtains' | 'blinds' | 'tree';
interface Pane {
  x: number;
  y: number;
  w: number;
  h: number;
  behind: Behind;
  shutters?: boolean;
}

/** The front windows, by where they are along the wall from its middle. */
const FRONT: Pane[] = [
  { x: -5.55, y: 1.98, w: 1.15, h: 1.05, behind: 'blinds', shutters: true },
  { x: -3.1, y: 2.2, w: 0.62, h: 0.62, behind: 'curtains' },
  { x: -0.85, y: 2.02, w: 1.3, h: 0.98, behind: 'curtains', shutters: true },
  { x: 4.55, y: 1.94, w: 2, h: 1.18, behind: 'tree', shutters: true },
];
const BACK: Pane[] = [
  { x: -5, y: 2, w: 1.1, h: 1, behind: 'blinds' },
  { x: -1.2, y: 2.2, w: 0.7, h: 0.6, behind: 'curtains' },
  { x: 3.4, y: 2, w: 1.3, h: 1, behind: 'blinds' },
];

/** A quilt of snow over a low roof: thick, rounded where it hangs over the edge, and a little uneven. */
function quilt(long: number, run: number, tall: number, slope: number): THREE.BufferGeometry {
  const bumps = new Bumps('single-roof');
  const cols = 72;
  const rows = 22;
  const pos: number[] = [];
  const index: number[] = [];
  // More cuts toward the edges, where it curves.
  const gather = (t: number, by: number): number => Math.sign(t) * (1 - (1 - Math.abs(t)) ** by);
  for (let i = 0; i <= cols; i++) {
    const u = gather((i / cols) * 2 - 1, 1.5);
    const end = Math.sqrt(1 - (1 - Math.min(1, ((1 - Math.abs(u)) * long) / 2 / 0.2)) ** 2);
    const x = (u * long) / 2;
    for (let j = 0; j <= rows; j++) {
      const v = gather((j / rows) * 2 - 1, 2);
      // It creeps out over the gutter further in some places than others.
      const z = v * (run + 0.05 + 0.05 * bumps.at(x * 0.9 + 4, Math.sign(v) * 3));
      const lip = (1 - Math.abs(v) ** 9) ** 0.45;
      const thick = tall * (1 + 0.16 * bumps.at(x * 0.5, z * 0.7) + 0.05 * bumps.at(x * 2, z * 2));
      const under = -slope * Math.sqrt(z * z + 0.09);
      pos.push(x, under + thick * lip * end - 0.03 * (1 - lip), z);
    }
  }
  const w = rows + 1;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const k = i * w + j;
      index.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A vinyl window in a wall that faces +z at z = 0. Its frame stands proud, with the glass set back in it. */
function pane(p: Pieces, lit: Pieces, { x, y, w, h, behind, shutters }: Pane): void {
  const bar = (bw: number, bh: number, at: At, d = 0.075): void => {
    p.box(bw, bh, d, { colour: TRIM, at: [at[0], at[1], at[2] + d / 2] });
  };
  const rim = 0.065;
  for (const s of [-1, 1]) {
    bar(rim, h + rim * 2, [x + s * (w / 2 + rim / 2), y, 0]);
    bar(w, rim, [x, y + s * (h / 2 + rim / 2), 0]);
  }
  // The two sashes: the lower one sits in front.
  bar(w, 0.045, [x, y + 0.02, 0.012], 0.045);
  if (w > 1.6) for (const s of [-1, 1]) bar(0.05, h, [x + (s * w) / 4, y, 0], 0.055);
  lit.box(w, h, 0.004, { colour: 0xffcf86, at: [x, y, 0.008] });
  // Brighter up by the lamp, dimmer low down.
  lit.box(w * 0.5, h * 0.42, 0.004, { colour: 0xffdf9f, at: [x + w * 0.08, y + h * 0.24, 0.0095] });
  lit.box(w, h * 0.16, 0.004, { colour: 0xe6a860, at: [x, y - h * 0.42, 0.0095] });
  if (behind === 'blinds') {
    const slats = Math.round((h * 0.62) / 0.05);
    for (let i = 0; i < slats; i++)
      lit.box(w, 0.036, 0.004, {
        colour: i % 2 ? 0xf0c78c : 0xe9bd80,
        at: [x, y + h / 2 - 0.03 - i * 0.05, 0.014],
      });
  } else {
    // Curtains hang in folds.
    const each = 0.055;
    const n = Math.max(3, Math.round((w * 0.24) / each));
    for (const s of [-1, 1])
      for (let i = 0; i < n; i++)
        lit.box(each, h, 0.004, {
          colour: [0xc77a55, 0xb0633f, 0xd68d66][i % 3] as number,
          at: [x + s * (w / 2 - each * (i + 0.5)), y, 0.014],
        });
  }
  if (behind === 'tree') {
    for (let i = 0; i < 5; i++)
      lit.add(new THREE.ConeGeometry(0.4 - i * 0.07, 0.34, 9), {
        colour: i % 2 ? 0x2b6138 : 0x336f41,
        at: [x - 0.1, y - 0.36 + i * 0.19, 0.014],
        scale: [1, 1, 0.02],
      });
    for (let i = 0; i < 14; i++)
      lit.ball(
        0.02,
        {
          colour: BULBS[i % BULBS.length] as number,
          at: [x - 0.1 + Math.sin(i * 2.4) * (0.32 - i * 0.021), y - 0.46 + i * 0.066, 0.03],
        },
        5,
      );
  }
  bar(w + 0.22, 0.05, [x, y - h / 2 - rim - 0.02, 0], 0.11);
  p.soft(w + 0.18, 0.1, 0.13, 0.045, { colour: WHITE, at: [x, y - h / 2 - 0.045, 0.075] }, 4);
  if (!shutters) return;
  // Louvred shutters, screwed to the wall.
  for (const s of [-1, 1]) {
    const sx = x + s * (w / 2 + rim + 0.17);
    p.box(0.3, h + 0.1, 0.022, { colour: SHUTTER, at: [sx, y, 0.018] });
    for (const e of [-1, 1])
      p.box(0.035, h + 0.1, 0.036, { colour: SHUTTER, at: [sx + e * 0.133, y, 0.026] });
    const n = Math.round(h / 0.075);
    for (let i = 0; i < n; i++)
      p.box(0.24, 0.05, 0.012, {
        colour: SHUTTER,
        at: [sx, y - h / 2 + 0.03 + (i + 0.5) * ((h - 0.06) / n), 0.034],
        turn: [0.5, 0, 0],
      });
  }
}

/** The door, with a light beside it. */
function doorway(p: Pieces, lit: Pieces, x: number, glows: Glow[]): void {
  const h = 2.02;
  const y = FLOOR + h / 2;
  for (const s of [-1, 1])
    p.box(0.08, h + 0.08, 0.09, { colour: TRIM, at: [x + s * 0.5, y + 0.02, 0.03] });
  p.box(1.08, 0.08, 0.09, { colour: TRIM, at: [x, FLOOR + h + 0.03, 0.03] });
  p.box(0.92, h, 0.05, { colour: DOOR, at: [x, y, 0.015] });
  // Pressed panels below, and a small lit window above.
  for (const s of [-1, 1])
    p.box(0.3, 0.62, 0.016, { colour: 0x8a332e, at: [x + s * 0.2, FLOOR + 0.5, 0.044] });
  p.box(0.6, 0.6, 0.03, { colour: TRIM, at: [x, FLOOR + 1.5, 0.04] });
  lit.box(0.5, 0.5, 0.006, { colour: 0xffce84, at: [x, FLOOR + 1.5, 0.056] });
  p.box(0.022, 0.5, 0.012, { colour: TRIM, at: [x, FLOOR + 1.5, 0.062] });
  p.box(0.5, 0.022, 0.012, { colour: TRIM, at: [x, FLOOR + 1.5, 0.062] });
  p.box(0.92, 0.04, 0.12, { colour: STEEL, at: [x, FLOOR + 0.01, 0.05] });
  p.ball(0.034, { colour: 0xd9b45a, at: [x + 0.37, FLOOR + 0.95, 0.085] }, 10);
  p.ball(0.022, { colour: 0xd9b45a, at: [x + 0.37, FLOOR + 1.12, 0.05] }, 8);
  p.add(new THREE.TorusGeometry(0.19, 0.06, 8, 22), {
    colour: 0x2f6b41,
    snow: 0.35,
    at: [x, FLOOR + 1.5, 0.12],
  });
  p.ball(0.055, { colour: 0xc8352f, at: [x, FLOOR + 1.32, 0.18] }, 8);
  // The light: a jelly jar on a round plate.
  const lx = x + 0.78;
  p.post(0.06, 0.06, 0.03, { colour: DARK, at: [lx, 2.3, 0.015], turn: [Math.PI / 2, 0, 0] }, 12);
  p.box(0.09, 0.05, 0.12, { colour: DARK, at: [lx, 2.36, 0.07] });
  lit.post(0.036, 0.042, 0.13, { colour: 0xffe2ac, at: [lx, 2.27, 0.09] }, 10);
  glows.push({ x: lx, y: 2.27, z: 0.2, colour: 0xffb765, size: 1.5 });
}

/** How far the porch roof slopes, and how high it is where it meets the wall. */
const TILT = 0.2;
const MEETS = 2.99;
/** It goes this far past the bottom step, so there's never any snow on the way up (Brandon's playtest, Jan 1). */
const PAST = 0.2;
/** How far back from the front of the steps its posts stand, in line with the rails. */
const BACK_M = 0.12;

/** The metal roof over the steps, on two posts at the foot of the rails. Faces +z from a wall at z = 0, with the door at `x`. */
function porchRoof(p: Pieces, x: number, { w, d }: Box): void {
  const deep = d + PAST;
  const wide = w + 0.26;
  const turn: At = [TILT, 0, 0];
  const y = (z: number): number => MEETS - z * Math.tan(TILT);
  const long = deep / Math.cos(TILT);
  p.box(wide, 0.03, long, { colour: TRIM, at: [x, y(deep / 2), deep / 2], turn });
  // Ribbed underneath, the way those are, with a strip along every edge.
  const ribs = 10;
  for (let i = 0; i < ribs; i++)
    p.box(0.02, 0.014, long, {
      colour: 0xd5dbe2,
      at: [x - wide / 2 + ((i + 0.5) * wide) / ribs, y(deep / 2) - 0.02, deep / 2],
      turn,
    });
  p.box(wide + 0.02, 0.11, 0.025, { colour: TRIM, at: [x, y(deep) - 0.03, deep] });
  for (const s of [-1, 1])
    p.box(0.02, 0.08, long, {
      colour: TRIM,
      at: [x + (s * wide) / 2, y(deep / 2) - 0.02, deep / 2],
      turn,
    });
  // A beam across the two posts, and a short brace up to it from each.
  const z = d - BACK_M;
  const under = y(z) - 0.03;
  p.box(w + 0.06, 0.09, 0.06, { colour: TRIM, at: [x, under - 0.045, z] });
  for (const s of [-1, 1]) {
    const px = x + s * (w / 2 - 0.045);
    p.box(0.075, under, 0.075, { colour: TRIM, at: [px, under / 2, z] });
    p.box(0.03, 0.3, 0.03, {
      colour: TRIM,
      at: [px - s * 0.11, under - 0.19, z],
      turn: [0, 0, -s * 0.78],
    });
  }
  p.soft(
    wide + 0.06,
    0.18,
    long + 0.06,
    0.085,
    { colour: WHITE, at: [x, y(deep / 2) + 0.08, deep / 2], turn },
    7,
  );
}

/** Wooden steps and a landing with a rail on both sides, all of it dry under its roof. `box` is all of it, and its back is the wall. */
function stoop(p: Pieces, box: Box): void {
  const { w, d, h } = box;
  const rng = new Rng('stoop');
  const treads = 3;
  const tread = 0.26;
  const rise = h / (treads + 1);
  const wood = (shade = 0): number =>
    new THREE.Color(WOOD).offsetHSL(0, -0.03 * rng.next(), shade + rng.range(-0.03, 0.03)).getHex();
  const landing = d - treads * tread;
  const board = (y: number, z: number, deep: number): void => {
    p.box(w, 0.036, deep - 0.009, {
      colour: wood(0.04),
      at: [0, y - 0.018, z],
    });
  };
  // Closed in underneath, with a board for every riser.
  for (let i = 0; i <= treads; i++) {
    const y = h - i * rise;
    const front = -d / 2 + landing + i * tread;
    p.box(w - 0.05, y - 0.036, front - 0.03 + d / 2, {
      colour: 0x7b6b5a,
      pattern: PLANKS,
      at: [0, (y - 0.036) / 2, (front - 0.03 - d / 2) / 2],
    });
    if (i) for (const n of [0, 1]) board(y, front - tread * (n ? 0.25 : 0.75) + 0.012, tread / 2);
  }
  const boards = 7;
  for (let i = 0; i < boards; i++)
    board(h, -d / 2 + ((i + 0.5) * (landing + 0.012)) / boards, landing / boards);
  p.box(0.72, 0.014, 0.42, { colour: 0x3c4038, at: [0, h + 0.008, -d / 2 + 0.36] });
  // The rails: posts, a sloping top board, and square balusters.
  const high = 0.9;
  const top = -d / 2 + landing - 0.05;
  const foot = d / 2 - BACK_M;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.045);
    p.box(0.09, high + h, 0.09, { colour: wood(), at: [x, (high + h) / 2, top] });
    p.box(0.07, high, 0.05, { colour: wood(), at: [x, h + high / 2, -d / 2 + 0.03] });
    const rail = (z0: number, y0: number, z1: number, y1: number): void => {
      const len = Math.hypot(z1 - z0, y1 - y0);
      const turn: At = [Math.atan2(y0 - y1, z1 - z0), 0, 0];
      const at = (up: number): At => [x, (y0 + y1) / 2 + up, (z0 + z1) / 2];
      p.box(0.12, 0.036, len + 0.09, { colour: wood(0.03), at: at(0), turn });
      p.box(0.04, 0.07, len, { colour: wood(), at: at(-0.72), turn });
      const n = Math.round(len / 0.13);
      for (let i = 1; i < n; i++) {
        const t = i / n;
        const y = y0 + (y1 - y0) * t - 0.38;
        p.box(0.034, 0.74, 0.034, { colour: wood(), at: [x, y, z0 + (z1 - z0) * t] });
      }
    };
    rail(-d / 2 + 0.03, h + high, top, h + high);
    rail(top, h + high, foot, rise + high);
  }
}

/** Builds it facing +z, with the middle of its box at the origin. Returns the top of its flue. */
export function singleWide(
  p: Pieces,
  lit: Pieces,
  box: Box,
  porch: Box,
  glows: Glow[],
): THREE.Vector3 {
  const { w, d, h } = box;
  const front = d / 2;
  const base = p.frame.clone();
  const rng = new Rng('single');
  /** Sets the frame so that a wall at some turn faces +z at z = 0. */
  const wall = (turn: number, out: number): void => {
    const m = new THREE.Matrix4()
      .makeRotationY(turn)
      .multiply(new THREE.Matrix4().makeTranslation(0, 0, out));
    p.frame = lit.frame = base.clone().multiply(m);
  };

  // The box, its skirting, and the white trim that covers every edge.
  p.box(w, EAVE - FLOOR, d, { colour: WALL, pattern: LAPS, at: [0, (EAVE + FLOOR) / 2, 0] });
  p.box(w - 0.07, FLOOR, d - 0.07, { colour: SKIRT, pattern: RIBS, at: [0, FLOOR / 2, 0] });
  p.box(w + 0.035, 0.075, d + 0.035, { colour: TRIM, at: [0, FLOOR - 0.01, 0] });
  p.box(w + 0.03, 0.1, d + 0.03, { colour: TRIM, at: [0, EAVE - 0.05, 0] });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      p.box(0.11, EAVE - FLOOR, 0.11, {
        colour: TRIM,
        at: [sx * (w / 2 - 0.04), (EAVE + FLOOR) / 2, sz * (front - 0.04)],
      });

  // A low roof.
  const rise = h - EAVE;
  const slope = rise / front;
  const lean = Math.atan(slope);
  const run = front + OVER.front;
  const roofL = w + OVER.end * 2;
  for (const s of [-1, 1]) {
    p.box(roofL, 0.07, run / Math.cos(lean), {
      colour: ROOF,
      pattern: SHINGLES,
      at: [0, h - (slope * run) / 2 + 0.03, (s * run) / 2],
      turn: [s * lean, 0, 0],
    });
    // Soffit, fascia and gutter.
    const low = h - slope * run;
    p.box(roofL, 0.02, OVER.front, { colour: TRIM, at: [0, low - 0.09, s * (front + 0.12)] });
    p.box(roofL, 0.15, 0.03, { colour: TRIM, at: [0, low - 0.025, s * (run - 0.015)] });
    p.box(roofL, 0.09, 0.085, { colour: TRIM, at: [0, low - 0.01, s * (run + 0.04)] });
    p.box(roofL, 0.022, 0.03, { colour: 0xd5dbe2, at: [0, low + 0.03, s * (run + 0.08)] });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, front, 0, 0, -front, 0, rise, 0], 3),
    );
    tri.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
    p.add(tri, {
      colour: WALL,
      pattern: LAPS,
      at: [(s * w) / 2, EAVE, 0],
      scale: [s, 1, 1],
    });
    for (const z of [-1, 1])
      p.box(0.03, 0.15, run / Math.cos(lean), {
        colour: TRIM,
        at: [s * (roofL / 2 - 0.01), h - (slope * run) / 2 - 0.02, (z * run) / 2],
        turn: [z * lean, 0, 0],
      });
    wall((s * Math.PI) / 2, w / 2);
    p.box(0.36, 0.2, 0.03, { colour: TRIM, at: [0, EAVE + 0.16, 0.012] });
    for (let i = 0; i < 4; i++)
      p.box(0.3, 0.03, 0.012, {
        colour: 0xb9c0c8,
        at: [0, EAVE + 0.095 + i * 0.043, 0.032],
        turn: [0.6, 0, 0],
      });
    p.frame = lit.frame = base;
  }
  p.add(quilt(roofL + 0.08, run + 0.06, 0.3, slope), {
    colour: WHITE,
    at: [0, h + 0.09, 0],
  });

  // Front, back, and the end you see from the driveway.
  const doorX = porch.x - box.x;
  wall(0, front);
  for (const o of FRONT) pane(p, lit, o);
  doorway(p, lit, doorX, glows);
  porchRoof(p, doorX, porch);
  const big = FRONT.at(-1) as Pane;
  glows.push({ x: big.x, y: big.y, z: front + 0.3, colour: 0xffb765, size: 2.6 });
  glows.push({ x: FRONT[2]?.x ?? 0, y: 2, z: front + 0.3, colour: 0xffb765, size: 1.8 });
  // Vents in the skirting, so it stays dry under there.
  for (let x = -w / 2 + 1.5; x < w / 2; x += 2.8) {
    if (Math.abs(x - doorX) < porch.w / 2 + 0.3) continue;
    p.box(0.4, 0.2, 0.02, { colour: 0xb9b8b2, at: [x, 0.5, -0.03] });
    for (let i = 0; i < 4; i++)
      p.box(0.34, 0.012, 0.012, { colour: 0x4b4d4e, at: [x, 0.44 + i * 0.04, -0.018] });
  }
  // A downspout at the west corner.
  const spout = -w / 2 + 0.24;
  const pipe = (y0: number, z0: number, y1: number, z1: number): void => {
    const len = Math.hypot(y1 - y0, z1 - z0) + 0.04;
    p.box(0.075, len, 0.055, {
      colour: TRIM,
      at: [spout, (y0 + y1) / 2, (z0 + z1) / 2],
      turn: [Math.atan2(z0 - z1, y0 - y1), 0, 0],
    });
  };
  pipe(EAVE - 0.1, OVER.front + 0.03, EAVE - 0.3, 0.05);
  pipe(EAVE - 0.3, 0.05, 0.24, 0.05);
  pipe(0.24, 0.05, 0.12, 0.26);
  // Lights along the gutter, on a wire that dips between its clips, and icicles.
  const z = OVER.front + 0.1;
  for (let x = -w / 2; x <= w / 2; x += 0.34) {
    const y = EAVE - 0.17 - 0.05 * Math.abs(Math.sin((x * Math.PI) / 1.36));
    const colour = rng.pick(BULBS);
    p.box(0.35, 0.008, 0.008, { colour: 0x22402c, at: [x, y + 0.045, z] });
    p.post(0.012, 0.012, 0.03, { colour: 0x22402c, at: [x, y + 0.035, z] }, 6);
    lit.ball(0.028, { colour, at: [x, y, z], scale: [1, 1.5, 1] }, 7);
    glows.push({ x, y, z: front + z + 0.03, colour, size: 0.34 });
    if (Math.abs(x - doorX) < 1 || !rng.chance(0.6)) continue;
    const tall = rng.range(0.07, 0.34);
    p.add(new THREE.ConeGeometry(0.018 + tall * 0.03, tall, 6), {
      colour: 0xcfe6fb,
      at: [x + rng.range(0.08, 0.26), EAVE - 0.1 - tall / 2, z - 0.05],
      turn: [Math.PI, 0, 0],
    });
  }
  wall(Math.PI, front);
  for (const o of BACK) pane(p, lit, o);
  wall(Math.PI / 2, w / 2);
  pane(p, lit, { x: -0.7, y: 2.02, w: 0.85, h: 0.95, behind: 'curtains', shutters: true });
  // The electric meter, with its pipe up through the eave.
  const meter = 1.45;
  p.box(0.26, 0.4, 0.12, { colour: STEEL, at: [meter, 1.5, 0.06] });
  p.add(new THREE.SphereGeometry(0.09, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), {
    colour: 0xd7e2ea,
    at: [meter, 1.56, 0.12],
    turn: [Math.PI / 2, 0, 0],
  });
  p.post(0.024, 0.024, EAVE - 1.7, { colour: STEEL, at: [meter, (EAVE + 1.7) / 2, 0.05] }, 8);
  p.post(0.018, 0.018, 1.3, { colour: STEEL, at: [meter, 0.65, 0.05] }, 8);
  p.frame = lit.frame = base;

  // On the roof: the furnace flue, a plumbing vent, and a satellite dish.
  const top = (x: number, zz: number): At => [x, h + 0.09 - slope * Math.abs(zz) + 0.28, zz];
  const [fx, fy, fz] = top(w * 0.21, -0.5);
  p.post(0.1, 0.1, 0.62, { colour: FLUE, at: [fx, fy + 0.18, fz] }, 14);
  p.post(0.17, 0.02, 0.1, { colour: FLUE, snow: 1, at: [fx, fy + 0.6, fz] }, 14);
  p.post(0.125, 0.125, 0.05, { colour: FLUE, at: [fx, fy + 0.51, fz] }, 14);
  const [vx, vy, vz] = top(-w * 0.2, 0.6);
  p.post(0.045, 0.045, 0.34, { colour: 0xdfe3e6, at: [vx, vy + 0.05, vz] }, 10);
  const [sx, sy, sz] = top(-w * 0.41, 0.6);
  p.post(0.022, 0.022, 0.5, { colour: STEEL, at: [sx, sy + 0.12, sz] }, 8);
  // Its hollow side looks south and up. Both sides of it can be seen.
  const dish = new THREE.SphereGeometry(0.62, 22, 6, 0, Math.PI * 2, 0, 0.5);
  dish.translate(0, -0.62, 0);
  const hollow = dish.clone();
  const n = hollow.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  (hollow.index as THREE.BufferAttribute).array.reverse();
  for (const [g, colour] of [
    [dish, STEEL],
    [hollow, 0xc9ced3],
  ] as const)
    p.add(g, { colour, at: [sx, sy + 0.4, sz], turn: [-2.21, 0, 0] });
  p.box(0.02, 0.02, 0.42, { colour: DARK, at: [sx, sy + 0.32, sz + 0.24], turn: [-0.35, 0, 0] });
  p.box(0.06, 0.07, 0.1, { colour: DARK, at: [sx, sy + 0.42, sz + 0.44] });

  // The steps.
  const off = new THREE.Matrix4().makeTranslation(doorX, 0, porch.z - box.z);
  p.frame = base.clone().multiply(off);
  stoop(p, porch);
  p.frame = base;
  return new THREE.Vector3(fx, fy + 0.7, fz);
}
