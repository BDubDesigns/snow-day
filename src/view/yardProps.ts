import * as THREE from 'three';
import { atOnce } from '../core/atOnce';
import { Bumps, deepOf, fallenDepth, fencesOf, porchRails, RAIL_IN_M } from '../core/ground';
import { rails } from '../core/world';
import { Rng } from '../core/rng';
import type { Box, GameData, Steps, Yard } from '../data';
import {
  BARK,
  BRICK,
  BULBS,
  type Glow,
  Pieces,
  PLAIN,
  PLANKS,
  SHINGLES,
  SIDING,
  TRIM,
  type Walls,
  WHITE,
} from './propKit';
import { barrel, besideBrick, birdhouse, brickPorch, maple } from './brickPorch';
import { fountain, lantern, manor, topiary } from './grandHouse';
import { grange } from './grange';
import { barn } from './leaving/barn';
import { singleWide } from './singleWide';
import type { Hoist } from './flag';
import { trampoline } from './trampoline';
import { birch, bush, flagpole, hoistOn, marker, townHall } from './townHall';
import { Wire, wireFence, wireGate } from './wireFence';
import {
  bench,
  bins,
  boardGate,
  hedge,
  henhouse,
  oldMaple,
  sideDoor,
  woodpile,
  woodshed,
} from './yardThings';

const PINE = 0x2c5240;
const BARK_BROWN = 0x5a4638;
const FLAG = 0xc4322b;
const STEEL_TAB = 0xa7aeb5;

export interface YardModels {
  solid: THREE.BufferGeometry;
  /** Things that shine by themselves: windows and bulbs. */
  lit: THREE.BufferGeometry;
  glows: Glow[];
  chimney: THREE.Vector3;
  /** Where any flags fly. */
  flags: Hoist[];
  /** The wire in any chain-link fence. */
  wire?: THREE.BufferGeometry;
  /** What its walls are, if they need a material of their own. */
  walls?: Walls;
}

export interface HouseLook {
  wall: number;
  door: number;
  roof: number;
  seed: string;
  /** Near houses get lights, icicles and a wreath. Far ones don't need them. */
  detail: boolean;
  /** How high its brick base comes. */
  baseM?: number;
}

/** A gable roof running left to right, with a thick quilt of snow on it. */
function gable(p: Pieces, w: number, d: number, eave: number, rise: number, colour: number): void {
  const over = 0.45;
  const run = d / 2 + over;
  const slope = Math.atan2(rise, d / 2);
  const len = run / Math.cos(slope);
  for (const side of [1, -1]) {
    const midZ = (side * run) / 2;
    const midY = eave + rise - (Math.tan(slope) * run) / 2;
    p.box(w + over * 2, 0.16, len, {
      colour,
      pattern: SHINGLES,
      at: [0, midY + 0.02, midZ],
      turn: [side * slope, 0, 0],
    });
    p.soft(
      w + over * 2 + 0.1,
      0.42,
      len + 0.16,
      0.2,
      { colour: WHITE, at: [0, midY + 0.26, midZ + side * 0.04], turn: [side * slope, 0, 0] },
      8,
    );
  }
  p.soft(w + over * 2 + 0.06, 0.42, 0.9, 0.2, { colour: WHITE, at: [0, eave + rise + 0.2, 0] }, 6);
  // The triangle under each end.
  const tri = new THREE.BufferGeometry();
  tri.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, d / 2, 0, 0, -d / 2, 0, rise, 0], 3),
  );
  tri.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
  p.add(tri, { colour: TRIM, pattern: SIDING, at: [w / 2, eave, 0] });
  p.add(tri, { colour: TRIM, pattern: SIDING, at: [-w / 2, eave, 0], scale: [-1, 1, 1] });
}

export function windowAt(
  p: Pieces,
  lit: Pieces,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  warm: number,
): void {
  p.box(w + 0.2, h + 0.2, 0.08, { colour: TRIM, at: [x, y, z + 0.02] });
  lit.box(w, h, 0.02, { colour: warm, at: [x, y, z + 0.07] });
  p.box(0.045, h, 0.03, { colour: TRIM, at: [x, y, z + 0.09] });
  p.box(w, 0.045, 0.03, { colour: TRIM, at: [x, y + h * 0.08, z + 0.09] });
  // Curtains.
  for (const s of [-1, 1]) {
    lit.box(w * 0.2, h, 0.01, { colour: 0xc96f4a, at: [x + s * w * 0.4, y, z + 0.085] });
  }
  p.box(w + 0.32, 0.07, 0.18, { colour: TRIM, at: [x, y - h / 2 - 0.12, z + 0.08] });
  p.soft(w + 0.3, 0.13, 0.2, 0.06, { colour: WHITE, at: [x, y - h / 2 - 0.04, z + 0.1] }, 4);
}

/** A house facing +z, its front wall centred on the box's front. */
export function house(
  p: Pieces,
  lit: Pieces,
  box: Pick<Box, 'w' | 'd' | 'h'>,
  look: HouseLook,
  glows: Glow[],
): THREE.Vector3 {
  const { w, d } = box;
  const eave = 3.1;
  const rise = box.h - eave;
  const rng = new Rng(look.seed);
  p.box(w, eave, d, { colour: look.wall, pattern: SIDING, at: [0, eave / 2, 0] });
  const base = look.baseM ?? 0.35;
  p.box(w + 0.06, base, d + 0.06, {
    colour: 0x8d8f96,
    pattern: BRICK,
    at: [0, base / 2 - 0.005, 0],
  });
  for (const sx of [-1, 1]) {
    p.box(0.16, eave, 0.16, { colour: TRIM, at: [(sx * w) / 2, eave / 2, d / 2] });
  }
  gable(p, w, d, eave, rise, look.roof);
  const front = d / 2;
  p.box(w + 0.9, 0.16, 0.06, { colour: TRIM, at: [0, eave - 0.24, front + 0.42] });
  const chimney = new THREE.Vector3(w * 0.27, box.h + 0.75, -d * 0.12);
  p.box(0.8, 2.6, 0.7, {
    colour: 0x9a5a48,
    pattern: BRICK,
    at: [chimney.x, box.h - 0.55, chimney.z],
  });
  p.soft(0.95, 0.24, 0.85, 0.11, { colour: WHITE, at: [chimney.x, box.h + 0.83, chimney.z] });
  if (!look.detail) {
    for (const x of [-0.32, 0.05, 0.34]) windowAt(p, lit, x * w, 1.75, front, 1.1, 1.2, 0xffcf87);
    p.box(1, 2.05, 0.08, { colour: look.door, at: [-0.14 * w, 1.05, front + 0.02] });
    return chimney;
  }
  // Bulbs along the eave, and icicles between them.
  const z = front + 0.47;
  for (let x = -w / 2 - 0.3; x < w / 2 + 0.3; x += 0.42) {
    const colour = rng.pick(BULBS);
    const y = eave - 0.36 - Math.abs(Math.sin(x * 3.7)) * 0.07;
    bulb(lit, colour, [x, y, z]);
    glows.push({ x, y, z: z + 0.03, colour, size: 0.42 });
    for (let i = 0; i < 3; i++) {
      if (!rng.chance(0.55)) continue;
      const h = rng.range(0.1, 0.42);
      const off = rng.range(-0.18, 0.18);
      p.add(new THREE.ConeGeometry(0.028, h, p.far ? 3 : 5, 1, p.far), {
        colour: 0xcfe6fb,
        keep: true,
        at: [x + off, eave - 0.3 - h / 2, z - 0.07],
        turn: [Math.PI, 0, 0],
      });
    }
  }
  return chimney;
}

/** A bulb on a string of them. From another yard it's the least that can be round. */
function bulb(lit: Pieces, colour: number, at: [number, number, number]): void {
  if (lit.far) lit.add(new THREE.OctahedronGeometry(0.05), { colour, at, keep: true });
  else lit.ball(0.045, { colour, at }, 6);
}

function garage(p: Pieces, lit: Pieces, box: Box, glows: Glow[], wall = 0x86a3b5): void {
  const { w, d } = box;
  const eave = 2.65;
  const front = d / 2;
  p.box(w, eave, d, { colour: wall, pattern: SIDING, at: [0, eave / 2, 0] });
  gable(p, w, d, eave, box.h - eave, 0x4a4f5a);
  p.box(4.7, 2.3, 0.1, { colour: TRIM, at: [0, 1.15, front] });
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const o = {
        colour: 0xd5dbe2,
        at: [-1.65 + c * 1.1, 0.33 + r * 0.54, front + 0.06] as [number, number, number],
      };
      if (r === 3) lit.box(0.86, 0.32, 0.02, { colour: 0xf0b96f, at: o.at });
      else p.box(0.95, 0.42, 0.03, o);
    }
  }
  for (const s of [-1, 1]) {
    p.box(0.12, 0.26, 0.14, { colour: 0x2f3338, at: [s * 2.7, 2.02, front + 0.08] });
    lit.box(0.08, 0.16, 0.1, { colour: 0xffd9a0, at: [s * 2.7, 2.0, front + 0.11] });
    glows.push({ x: s * 2.7, y: 2, z: front + 0.2, colour: 0xffb765, size: 1.3 });
  }
  const rng = new Rng('garage');
  for (let x = -w / 2 - 0.3; x < w / 2 + 0.3; x += 0.42) {
    const colour = rng.pick(BULBS);
    bulb(lit, colour, [x, eave - 0.32, front + 0.47]);
    glows.push({ x, y: eave - 0.32, z: front + 0.5, colour, size: 0.42 });
  }
}

function porch(p: Pieces, lit: Pieces, box: Box, door: number, glows: Glow[], yard: Yard): void {
  const { w, d, h } = box;
  const back = -d / 2;
  p.box(w, h, d, { colour: 0x9c8f84, pattern: PLANKS, at: [0, h / 2, 0] });
  const front = d / 2 - RAIL_IN_M;
  const post = (x: number): void => {
    p.box(0.15, 2.3, 0.15, { colour: TRIM, at: [x, h + 1.15, front] });
  };
  for (const rail of porchRails(yard)) {
    const x = rail.x - box.x;
    for (const s of [-1, 1]) post(x + (s * rail.w) / 2);
    p.box(rail.w, 0.07, 0.08, { colour: TRIM, at: [x, h + 0.8, front] });
    p.soft(rail.w - 0.15, 0.1, 0.13, 0.045, { colour: WHITE, at: [x, h + 0.87, front] }, 4);
    const n = Math.round(rail.w / 0.23);
    for (let i = 1; i < n; i++)
      p.box(0.045, 0.75, 0.045, {
        colour: TRIM,
        at: [x + (i / n - 0.5) * rail.w, h + 0.4, front],
      });
    // What blew in lies along the foot of it.
    p.soft(rail.w, 0.09, 0.3, 0.04, { colour: WHITE, at: [x, h + 0.02, front - 0.02] }, 6);
  }
  p.box(w + 0.5, 0.14, d + 0.5, { colour: TRIM, at: [0, h + 2.36, 0.12] });
  p.soft(w + 0.62, 0.42, d + 0.62, 0.2, { colour: WHITE, at: [0, h + 2.62, 0.14] }, 8);
  // The front door, a wreath, and a light beside it.
  p.box(1.2, 2.2, 0.08, { colour: TRIM, at: [0, h + 1.05, back + 0.05] });
  p.box(0.98, 2.05, 0.08, { colour: door, at: [0, h + 1.0, back + 0.08] });
  p.ball(0.04, { colour: 0xd9b45a, at: [0.38, h + 0.95, back + 0.15] }, 8);
  p.add(new THREE.TorusGeometry(0.24, 0.085, 7, 18), {
    colour: 0x2f6b41,
    snow: 0.35,
    at: [0, h + 1.5, back + 0.16],
  });
  p.ball(0.075, { colour: 0xc8352f, at: [0, h + 1.28, back + 0.25] }, 8);
  lit.box(0.11, 0.2, 0.1, { colour: 0xffe0a8, at: [0.95, h + 1.6, back + 0.12] });
  glows.push({ x: 0.95, y: h + 1.6, z: back + 0.25, colour: 0xffb765, size: 1.7 });
}

/** Poured concrete steps, each with a worn lip, and an iron rail up one side, or up both. */
function flight(p: Pieces, data: GameData, steps: Steps): void {
  const { rises, riseM, treadM } = steps;
  // The snow's squares are cut a little inside the edge, so the stone stands there too.
  const inM = data.snow.cellM * 0.55;
  const w = steps.w - inM * 2;
  const long = deepOf(steps);
  const stone = data.look.ground.path;
  const lip = new THREE.Color(stone).multiplyScalar(1.14).getHex();
  const face = new THREE.Color(stone).multiplyScalar(0.72).getHex();
  for (let i = 0; i < rises; i++) {
    const back = -long;
    const front = -i * treadM - inM;
    const top = (i + 1) * riseM;
    p.box(w, riseM + 0.02, front - back, {
      colour: face,
      at: [0, top - riseM / 2 - 0.012, (front + back) / 2],
    });
    p.box(w + 0.012, 0.036, front - back + 0.012, {
      colour: lip,
      at: [0, top - 0.018, (front + back) / 2 + 0.006],
    });
  }
  const iron = { colour: 0x23272d };
  const high = 0.86;
  // Posts at the bottom, where the slope ends, and against the porch.
  const at = [-0.08, -(rises - 1) * treadM - 0.12, -long + 0.06];
  const up = (z: number): number => Math.min(rises, Math.floor(-z / treadM + 1e-6) + 1) * riseM;
  const span = (x: number, a: number, b: number, drop: number): void => {
    const [ya, yb] = [up(a) + high - drop, up(b) + high - drop];
    const len = Math.hypot(b - a, yb - ya);
    const turn: [number, number, number] = [Math.atan2(yb - ya, a - b), 0, 0];
    const mid: [number, number, number] = [x, (ya + yb) / 2, (a + b) / 2];
    p.soft(0.045, 0.03, len + 0.03, 0.012, { ...iron, at: mid, turn }, 2);
    if (drop) return;
    p.soft(0.05, 0.05, len, 0.022, { colour: WHITE, at: [x, mid[1] + 0.028, mid[2]], turn }, 3);
  };
  const [low, bend, top] = at as [number, number, number];
  for (const rail of rails(data)) {
    const x = rail.x - steps.x;
    for (const z of at) p.post(0.02, 0.02, high, { ...iron, at: [x, up(z) + high / 2, z] }, 8);
    for (const drop of [0, 0.42]) {
      span(x, low, bend, drop);
      span(x, bend, top, drop);
    }
  }
}

function fence(p: Pieces, box: Box, high: boolean): void {
  const long = Math.max(box.w, box.d);
  if (p.far && high) {
    // From another yard it's one long board, with snow along the top.
    const paint = { colour: 0x8d6f53, pattern: PLANKS };
    p.box(long, box.h * 0.97, 0.06, { ...paint, at: [0, box.h * 0.485, 0] });
    p.box(long, 0.1, 0.13, { colour: WHITE, at: [0, box.h + 0.03, 0] });
    return;
  }
  const n = Math.round(long / (high ? 0.155 : 0.2));
  const rng = new Rng(`fence${box.x}${box.z}`);
  const colour = high ? 0x9a7a5c : 0xf0f3f7;
  const put = (along: number, y: number): [number, number, number] => [along, y, 0];
  for (let i = 0; i <= n; i++) {
    const a = -long / 2 + (i / n) * long;
    const h = box.h * (high ? 0.97 + rng.next() * 0.05 : 0.93);
    p.box(high ? 0.14 : 0.09, h, 0.03, {
      colour,
      pattern: high ? PLANKS : PLAIN,
      at: put(a, h / 2),
    });
    const cap = 0.07 + rng.next() * 0.05;
    const on = { colour: WHITE, at: put(a, h + 0.03) };
    if (p.far) p.box(0.1, cap * 0.8, 0.09, on);
    else p.soft(high ? 0.14 : 0.1, cap, 0.1, 0.035, on, 2);
  }
  for (const y of [0.3, 0.8]) {
    p.box(long, 0.08, 0.06, { colour, at: [0, box.h * y, 0.045] });
    p.box(long, 0.08, 0.06, { colour, at: [0, box.h * y, -0.045] });
  }
  for (let a = -long / 2; a <= long / 2 + 0.01; a += long / Math.round(long / 2.4)) {
    p.box(0.13, box.h + 0.12, 0.13, { colour, at: put(a, box.h / 2 + 0.06) });
    p.soft(0.22, 0.2, 0.22, 0.09, { colour: WHITE, at: put(a, box.h + 0.2) }, 4);
  }
}

/**
 * How finely a pine is cut: as it is from close by, from over the road, or from down the street, where nobody
 * sees up under it. They all have the same outline, so one can take over from another.
 */
export type Finely = 'fine' | 'plain' | 'faint';

/** A drooping skirt of branches, jagged at the hem. */
function skirt(r: number, h: number, teeth: number, rng: Rng, how: Finely): THREE.BufferGeometry {
  const pos: number[] = [];
  const rings = 4;
  const round = teeth * 2;
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    for (let i = 0; i < round; i++) {
      const a = (i / round) * Math.PI * 2;
      const jag = i % 2 ? 1 : 1 - 0.3 * t * t;
      const rr = r * (0.02 + t ** 0.85) * jag * (1 + rng.range(-0.06, 0.06) * t);
      const droop = -h * t ** 1.35 - (i % 2 ? 0.12 * h * t * t : 0);
      pos.push(Math.cos(a) * rr, droop, Math.sin(a) * rr);
    }
  }
  /** Bands of it, from each of these rings to the next. With `tip`, the first ring is all but a point. */
  const bands = (at: readonly number[], tip: boolean): number[] => {
    const out: number[] = [];
    at.slice(1).forEach((to, n) => {
      const from = at[n] as number;
      const down = (to - from) * round;
      for (let i = 0; i < round; i++) {
        const a = from * round + i;
        const b = from * round + ((i + 1) % round);
        const point = tip && !n;
        if (!point) out.push(a, b, a + down);
        out.push(point ? a : b, b + down, a + down);
      }
    });
    return out;
  };
  const under = pos.length / 3;
  pos.push(0, -h * 0.55, 0);
  // Closes the underside, so you never see up inside it.
  const below: number[] = [];
  for (let i = 0; i < round; i++) {
    below.push(rings * round + i, rings * round + ((i + 1) % round), under);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex([...bands([0, 1, 2, 3, 4], false), ...below]);
  // However it's cut, it takes the light and holds the snow as it does cut finely.
  g.computeVertexNormals();
  if (how === 'plain') g.setIndex([...bands([0, rings - 1, rings], true), ...below]);
  if (how === 'faint') g.setIndex(bands([0, rings], true));
  return g;
}

export function pine(
  p: Pieces,
  h: number,
  seed: string,
  tiers = 7,
  teeth = 9,
  how: Finely = 'fine',
): void {
  const rng = new Rng(seed);
  p.post(
    h * 0.035,
    h * 0.012,
    h * 0.9,
    { colour: BARK_BROWN, pattern: BARK, at: [0, h * 0.42, 0] },
    how === 'faint' ? 3 : 7,
  );
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const r = h * (0.27 * (1 - t) ** 0.9 + 0.035);
    const tall = h * (0.24 - 0.09 * t);
    p.add(skirt(r, tall, teeth, rng, how), {
      colour: new THREE.Color(PINE).offsetHSL(0, 0, rng.range(-0.02, 0.025)).getHex(),
      snow: 0.95,
      at: [0, h * (0.32 + 0.68 * t), 0],
      turn: [0, rng.range(0, 6), 0],
    });
  }
}

export function bareTree(p: Pieces, h: number, seed: string): void {
  const rng = new Rng(seed);
  const limb = (
    from: THREE.Vector3,
    dir: THREE.Vector3,
    len: number,
    r: number,
    depth: number,
  ): void => {
    const to = from.clone().addScaledVector(dir, len);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    const mid = from.clone().lerp(to, 0.5);
    p.twig(
      r,
      r * 0.68,
      len * 1.03,
      { colour: 0x6a584c, snow: 0.9, pattern: BARK, at: mid.toArray(), turn: [e.x, e.y, e.z] },
      depth > 2 ? 9 : 5,
    );
    if (depth > 0 && Math.abs(dir.y) < 0.86) {
      // Snow lying along the top of a branch.
      p.twig(
        r * 0.85,
        r * 0.56,
        len * 0.92,
        { colour: WHITE, at: [mid.x, mid.y + r * 0.55, mid.z], turn: [e.x, e.y, e.z] },
        5,
      );
    }
    if (depth === 0) return;
    const kids = depth > 3 ? 4 : depth > 1 ? 3 : 2;
    for (let i = 0; i < kids; i++) {
      const a = (i / kids) * Math.PI * 2 + rng.range(-0.5, 0.5);
      const side = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const next = dir
        .clone()
        .multiplyScalar(0.75)
        .addScaledVector(side, rng.range(0.55, 0.95))
        .normalize();
      next.y = Math.max(next.y, 0.12);
      limb(
        from.clone().lerp(to, rng.range(0.72, 1)),
        next.normalize(),
        len * rng.range(0.55, 0.74),
        r * 0.56,
        depth - 1,
      );
    }
  };
  const up = new THREE.Vector3(0.04, 1, 0.02).normalize();
  limb(new THREE.Vector3(0, 0, 0), up, h * 0.36, 0.17, 4);
}

/**
 * Snow on a round-topped box: a loaf that's deepest along the middle and thins to nothing before the
 * sides get steep, so none of it hangs over.
 */
function loaf(r: number, long: number, deep: number): THREE.BufferGeometry {
  const bumps = new Bumps('mailbox');
  const [across, along] = [14, 18];
  const pos: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= along; j++) {
    const v = (j / along) * 2 - 1;
    const t = Math.sign(v) * (1 - (1 - Math.abs(v)) ** 1.7);
    const z = (t * long) / 2;
    const end = Math.sqrt(1 - Math.abs(t) ** 5);
    for (let i = 0; i <= across; i++) {
      const u = (i / across) * 2 - 1;
      // It holds to about 60 degrees round from the top.
      const a = u * 1.05;
      const thick = deep * (1 - Math.abs(u) ** 2.6) * end * (1 + 0.22 * bumps.at(u * 1.3, z * 7));
      pos.push(Math.sin(a) * r, Math.cos(a) * r + Math.max(0, thick) + 0.002, z);
    }
  }
  const w = across + 1;
  for (let j = 0; j < along; j++)
    for (let i = 0; i < across; i++) {
      const k = j * w + i;
      index.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A regular steel mailbox on a wooden post, with its door toward the street (+z). */
function mailbox(p: Pieces, snowM: number): void {
  const wood = { colour: 0x86725e, pattern: PLANKS };
  const [r, side, long] = [0.085, 0.12, 0.48];
  const floor = 1.08;
  if (p.far) {
    p.box(0.09, floor, 0.09, { ...wood, at: [0, floor / 2, -0.06] });
    p.box(r * 2, side + r, long, { colour: 0x3a5570, at: [0, floor + side * 0.8, 0] });
    p.box(r * 2, 0.08, long, { colour: WHITE, at: [0, floor + side + r + 0.02, 0] });
    return;
  }
  // The post, an arm for the box to sit on, and a brace under it.
  p.box(0.09, floor - 0.04, 0.09, { ...wood, at: [0, (floor - 0.04) / 2, -0.06] });
  p.box(0.09, 0.05, 0.42, { ...wood, at: [0, floor - 0.025, 0] });
  p.box(0.05, 0.3, 0.05, { ...wood, at: [0, floor - 0.15, 0.07], turn: [0.78, 0, 0] });
  /** A length of it: straight sides and a round top. */
  const shell = (l: number, z: number, colour: number, fat = 0): void => {
    const top = new THREE.CylinderGeometry(r + fat, r + fat, l, 20, 1, false, Math.PI / 2, Math.PI);
    top.rotateX(Math.PI / 2);
    p.add(top, { colour, at: [0, floor + side, z] });
    p.box((r + fat) * 2, side + fat, l, { colour, at: [0, floor + (side - fat) / 2, z] });
  };
  const steel = 0x3a5570;
  shell(long, 0, steel);
  shell(0.014, -long / 2 + 0.012, 0x334d67, 0.004);
  // The door, its lip, and the tab you pull.
  shell(0.02, long / 2, 0x334d67, 0.006);
  p.box(0.035, 0.022, 0.022, { colour: STEEL_TAB, at: [0, floor + side + 0.052, long / 2 + 0.02] });
  // The flag is down: a slim red arm along the side, with a small tab at the end.
  const x = r + 0.009;
  p.box(0.005, 0.014, 0.125, { colour: FLAG, at: [x, floor + 0.1, 0.1] });
  p.box(0.005, 0.036, 0.045, { colour: FLAG, at: [x, floor + 0.111, 0.035] });
  p.post(0.008, 0.008, 0.012, {
    colour: STEEL_TAB,
    at: [x, floor + 0.1, 0.158],
    turn: [0, 0, Math.PI / 2],
  });
  p.add(loaf(r, long - 0.03, 0.085), { colour: WHITE, at: [0, floor + side, -0.004] });
  // A little drift against the foot of the post.
  p.ball(0.21, { colour: WHITE, at: [0.01, snowM - 0.03, -0.06], scale: [1, 0.36, 1.1] }, 18);
}

/** The bendy orange markers people push in along an edge, so they can find it again under the snow. */
function stakes(
  p: Pieces,
  legs: Omit<Box, 'h'>[],
  how: GameData['jobs'][0]['stakes'],
  rng: Rng,
  /** Where something's about to drive, so none goes there. */
  keep: readonly Omit<Box, 'h'>[] = [],
): void {
  for (const area of legs) {
    const across = area.w > area.d;
    const [long, wide] = across ? [area.w, area.d] : [area.d, area.w];
    const gaps = Math.max(1, Math.round((long - 1) / how.everyM));
    for (let n = 0; n < 2 * (gaps + 1); n++) {
      const off = (n > gaps ? 1 : -1) * (wide / 2 + how.outM);
      const along = -long / 2 + 0.5 + ((long - 1) * (n % (gaps + 1))) / gaps;
      const x = area.x + (across ? along : off);
      const z = area.z + (across ? off : along);
      // Not where the walk turns a corner.
      const on = (l: Omit<Box, 'h'>): boolean =>
        Math.abs(x - l.x) < l.w / 2 + 0.05 && Math.abs(z - l.z) < l.d / 2 + 0.05;
      if (legs.some(on) || keep.some(on)) continue;
      const lean = new THREE.Euler(rng.range(-0.05, 0.05), rng.range(0, 6), rng.range(-0.05, 0.05));
      p.frame = new THREE.Matrix4().makeRotationFromEuler(lean).setPosition(x, 0, z);
      const h = how.highM * rng.range(0.94, 1.06);
      p.twig(0.011, 0.009, h, { colour: 0xf26a1b, at: [0, h / 2, 0] }, 6);
      p.twig(0.0125, 0.0125, 0.07, { colour: 0xf4f6f8, at: [0, h - 0.1, 0] }, 6);
      p.twig(0.0125, 0.0125, 0.03, { colour: 0xf4f6f8, at: [0, h - 0.19, 0] }, 6);
    }
  }
}

/** How each style of house looks from the front: its colours, its windows, and the bushes under them. */
const FRONTS: Record<
  Exclude<Yard['style'], 'single' | 'inn' | keyof typeof WHOLE>,
  {
    look: HouseLook;
    windows: [x: number, y: number, w: number, h: number][];
    tree: { x: number; y: number };
    shrubs: number[];
    /** What colour its garage is, if that isn't the usual blue. */
    garage?: number;
    /** Its end faces the street, with a window up in the point. Its own front, and the door, face west. */
    sideOn?: { doorZ: number; windows: [z: number, y: number, w: number, h: number][] };
  }
> = {
  gold: {
    look: {
      wall: 0xc9a35f,
      door: 0xa8322d,
      roof: 0x4b4a55,
      seed: 'home',
      detail: true,
      baseM: 0.48,
    },
    windows: [
      [-5.2, 1.75, 1.9, 1.35],
      [5.4, 1.75, 1.6, 1.35],
      [-0.95, 1.9, 0.9, 1.1],
      [2.45, 1.9, 0.9, 1.1],
    ],
    tree: { x: -5.2, y: 1.7 },
    shrubs: [-10.2, -9.1, -8.2, -7.2, 0.6, 1.6, 2.7],
  },
  blue: {
    look: {
      wall: 0x5f87a6,
      door: 0xd9a441,
      roof: 0x3f434d,
      seed: 'steps',
      detail: true,
      baseM: 0.64,
    },
    windows: [
      [4.3, 1.95, 2.1, 1.35],
      [1.4, 1.95, 1.2, 1.35],
      [-5.35, 1.95, 1.1, 1.3],
      [-3.35, 2.05, 0.8, 1.05],
      [-0.2, 2.05, 0.8, 1.05],
    ],
    tree: { x: 4.3, y: 1.9 },
    shrubs: [-10.3, -9.4, -2.9, -1.9, -0.8, 0.3, 1.4],
  },
  red: {
    look: {
      wall: 0x9a4a40,
      door: 0x2f5247,
      roof: 0x45424a,
      seed: 'drive',
      detail: true,
      baseM: 0.48,
    },
    windows: [
      [-5, 1.75, 2, 1.35],
      [4.6, 1.75, 2, 1.35],
      [-1.95, 1.9, 0.9, 1.1],
      [1.45, 1.9, 0.9, 1.1],
    ],
    tree: { x: 4.6, y: 1.7 },
    shrubs: [-10.1, -9.2, -8.1, -7.1, -0.9, 0.1, 1.2, 2.2],
    garage: 0x9a4a40,
  },
  sage: {
    look: { wall: 0x8c9f83, door: 0x8e3b2f, roof: 0x4a4640, seed: 'side', detail: true },
    windows: [
      [-3.1, 1.75, 1.9, 1.35],
      [2.5, 1.75, 2.1, 1.35],
      [0, 4.15, 0.95, 1.05],
    ],
    tree: { x: 2.5, y: 1.7 },
    shrubs: [-2.6, -1.6, 0.3, 1.2, 4.9, 5.8],
    sideOn: {
      doorZ: -4.1,
      windows: [
        [-1.5, 1.95, 0.9, 0.8],
        [-7.6, 1.95, 0.9, 0.8],
      ],
    },
  },
  white: {
    look: {
      wall: 0xe3e1d8,
      door: 0x7d2a2a,
      roof: 0x3d4a45,
      seed: 'ring',
      detail: true,
      baseM: 0.48,
    },
    windows: [
      [-5.1, 1.75, 1.5, 1.45],
      [5.1, 1.75, 1.5, 1.45],
      [-2.2, 1.9, 1, 1.25],
      [2.3, 1.9, 1, 1.25],
    ],
    tree: { x: 5.1, y: 1.65 },
    shrubs: [-6.1, -5.1, -4.2, 4.3, 5.2, 6.1],
  },
  butter: {
    look: {
      wall: 0xdcc88f,
      door: 0x35564a,
      roof: 0x4c4a4f,
      seed: 'hens',
      detail: true,
      baseM: 0.48,
    },
    windows: [
      [1.9, 1.75, 1.8, 1.4],
      [-2.7, 1.9, 0.8, 1.15],
      [0.45, 1.9, 0.8, 1.15],
    ],
    tree: { x: 1.9, y: 1.7 },
    shrubs: [-5.7, -4.7, -3.6],
  },
  slate: {
    look: {
      wall: 0x687683,
      door: 0xb8622c,
      roof: 0x393c44,
      seed: 'double',
      detail: true,
      baseM: 0.48,
    },
    windows: [
      [-3.9, 1.75, 2.1, 1.35],
      [4.85, 1.75, 1.5, 1.35],
      [-0.35, 1.9, 0.85, 1.15],
      [2.75, 1.9, 0.85, 1.15],
    ],
    tree: { x: -3.9, y: 1.7 },
    shrubs: [-10.2, -9.2, -8.1, -7, -0.4, 0.6, 1.4],
    garage: 0x687683,
  },
  cedar: {
    look: {
      wall: 0x8f6a4c,
      door: 0x2f5247,
      roof: 0x41433f,
      seed: 'shed',
      detail: true,
      baseM: 0.48,
    },
    windows: [
      [-3.8, 1.75, 1.9, 1.35],
      [4.8, 1.75, 1.5, 1.35],
      [-0.3, 1.9, 0.8, 1.15],
      [2.7, 1.9, 0.8, 1.15],
    ],
    tree: { x: -3.8, y: 1.7 },
    shrubs: [-9.2, -8.2, -7.1, -5.9, 0.6, 1.5],
  },
  farm: {
    look: { wall: 0xe4e2da, door: 0x6d2f2f, roof: 0x4f4a48, seed: 'farm', detail: true },
    windows: [
      [-3.2, 1.75, 1.7, 1.4],
      [2.6, 1.75, 1.7, 1.4],
    ],
    tree: { x: 2.6, y: 1.7 },
    shrubs: [-10.5, -9.6, -3, -2.2],
  },
};

/** The ones built whole from the yard's own numbers, steps, porch posts and all. */
const WHOLE = { hall: townHall, brick: brickPorch, manor, grange };

const SINGLE_SHRUBS = [-9.3, -7.4, -6.6, -5.1];

/**
 * Everything that stands in a yard, built from the same floor plan the rules use. With `far` it's the way
 * it looks from another one: the same things in the same places, with only what can be made out from there.
 */
export function buildYard(data: GameData, far = false): YardModels {
  return atOnce(buildingYard(data, far));
}

/** The same, a little at a time. */
export function* buildingYard(data: GameData, far = false): Generator<void, YardModels> {
  const { boxes, posts, steps } = data.yard;
  const { style } = data.yard;
  const isWhole = (s: Yard['style']): s is keyof typeof WHOLE => s in WHOLE;
  const whole = isWhole(style) ? WHOLE[style] : null;
  // The town has the bar already, with everything round it (mainStreet.ts).
  const front = style === 'single' || style === 'inn' || isWhole(style) ? null : FRONTS[style];
  const p = new Pieces(far);
  const lit = new Pieces(far);
  const glows: Glow[] = [];
  const flags: Hoist[] = [];
  const bumps = new Bumps(data.yard.seed);
  const place = (x: number, y: number, z: number, turn = 0): THREE.Matrix4 =>
    new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
  /** Builds something at the origin, then sets it down with its lights. */
  const at = (m: THREE.Matrix4, build: (own: Glow[]) => void): void => {
    p.frame = m;
    lit.frame = m;
    const own: Glow[] = [];
    build(own);
    const v = new THREE.Vector3();
    for (const g of own) {
      v.set(g.x, g.y, g.z).applyMatrix4(m);
      glows.push({ ...g, x: v.x, y: v.y, z: v.z });
    }
  };

  let chimney = new THREE.Vector3();
  const { house: home } = boxes;
  if (whole) {
    p.frame = lit.frame = new THREE.Matrix4();
    chimney = yield* whole(p, lit, data.yard, glows);
    if (style === 'brick') besideBrick(p);
  } else if (style === 'single' && boxes.porch) {
    const { porch: stoop } = boxes;
    at(place(home.x, 0, home.z), (own) => {
      chimney = singleWide(p, lit, home, stoop, own);
    });
  }
  yield;
  const sideOn = front?.sideOn;
  if (front && sideOn) {
    const turn = -Math.PI / 2;
    const box = { w: home.d, d: home.w, h: home.h };
    at(place(home.x, 0, home.z, turn), (own) => {
      chimney = house(p, lit, box, front.look, own).applyMatrix4(p.frame);
      for (const [z, y, w, h] of sideOn.windows)
        windowAt(p, lit, z - home.z, y, box.d / 2, w, h, 0xffd48c);
    });
    at(place(home.x - home.w / 2, 0, sideOn.doorZ, turn), (own) => {
      sideDoor(p, lit, front.look.door, own);
    });
  }
  at(place(home.x, 0, home.z), (own) => {
    if (!front) return;
    if (!sideOn) chimney = house(p, lit, home, front.look, own);
    const f = home.d / 2;
    for (const [x, y, w, h] of front.windows)
      windowAt(p, lit, x, y, f, w, h, w > 1 ? 0xffd48c : 0xffcf80);
    // A Christmas tree standing in the big window.
    for (let i = 0; i < 4; i++) {
      lit.add(new THREE.ConeGeometry(0.42 - i * 0.09, 0.4, 9), {
        colour: 0x2f6b3c,
        at: [front.tree.x, front.tree.y - 0.35 + i * 0.24, f + 0.02],
        scale: [1, 1, 0.18],
      });
    }
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4;
      const y = front.tree.y - 0.45 + i * 0.075;
      lit.ball(
        0.03,
        {
          colour: BULBS[i % 5] as number,
          at: [front.tree.x + Math.sin(a) * (0.36 - i * 0.027), y, f + 0.1],
        },
        5,
      );
    }
    front.windows
      .filter(([, , w]) => w > 1.5)
      .forEach(([x, y], i) => {
        own.push({ x, y: y - 0.05, z: f + 0.3, colour: 0xffb765, size: i ? 2.6 : 3 });
      });
  });
  if (!whole && !sideOn) chimney.add(new THREE.Vector3(home.x, 0, home.z));
  yield;
  const { garage: shed } = boxes;
  if (shed)
    at(place(shed.x, 0, shed.z), (own) => {
      garage(p, lit, shed, own, front?.garage);
    });
  const { porch: stand } = boxes;
  if (front && stand)
    at(place(stand.x, 0, stand.z), (own) => {
      porch(p, lit, stand, front.look.door, own, data.yard);
    });
  // The rest lay their own, in brick.
  if (steps && (!whole || style === 'grange'))
    at(place(steps.x, 0, steps.z), () => {
      flight(p, data, steps);
    });
  yield;
  // The ones up the sides are high.
  const wire = new Wire();
  const wired = data.yard.fence === 'wire';
  for (const f of fencesOf(data.yard)) {
    const high = f.d > f.w;
    at(place(f.x, 0, f.z, high ? Math.PI / 2 : 0), () => {
      if (wired) wireFence(p, wire, f);
      else fence(p, f, high);
    });
    yield;
  }
  for (const b of data.yard.blocks) {
    yield;
    if (b.is === 'hedge')
      // They're built along z, so one that runs along the street gets turned.
      at(place(b.x, 0, b.z, b.w > b.d ? Math.PI / 2 : 0), () => {
        hedge(p, b.w > b.d ? { ...b, w: b.d, d: b.w } : b);
      });
    else if (b.is === 'gate')
      at(place(b.x, 0, b.z), () => {
        boardGate(p, b);
      });
    else if (b.is === 'coop')
      at(place(b.x, 0, b.z), (own) => {
        henhouse(p, lit, b, own);
      });
    else if (b.is === 'woodshed')
      at(place(b.x, 0, b.z), (own) => {
        woodshed(p, lit, b, own);
      });
    else if (b.is === 'barn')
      at(place(b.x, 0, b.z), (own) => {
        barn(p, lit, b, own);
      });
    else if (b.is === 'bins')
      at(place(b.x, 0, b.z), () => {
        bins(p, b);
      });
    else if (b.is === 'woodpile')
      at(place(b.x, 0, b.z), () => {
        woodpile(p, b);
      });
    else if (b.is === 'bench')
      // Its back's to the fence, so it looks out at the yard.
      at(place(b.x, 0, b.z, b.x > 0 ? -Math.PI / 2 : Math.PI / 2), () => {
        bench(p, b.d, b.w, b.h);
      });
  }
  const { trampoline: mat } = data.yard;
  if (mat)
    at(place(mat.x, 0, mat.z), () => {
      trampoline(p, mat);
    });
  const { fenceSouthWest: before, fenceSouth: after } = boxes;
  if (wired && before && after) {
    // The gate stands wide open, folded back along the inside of the fence.
    const [from, to] = [before.x + before.w / 2, after.x - after.w / 2];
    at(place(to + 0.02, 0, after.z - 0.09, 0.07), () => {
      wireGate(p, wire, to - from - 0.06, after.h);
    });
  }
  for (const [i, t] of posts.entries()) {
    // Trees stand any way round. A mailbox faces the street.
    const tree = ['pine', 'bare', 'birch', 'maple'].includes(t.kind);
    // All those hanging twigs take longer than everything else in the yard.
    if (t.kind === 'birch') {
      p.frame = place(t.x, 0, t.z, i * 1.7);
      yield* birch(p, t.h, t.r);
      continue;
    }
    at(place(t.x, 0, t.z, tree ? i * 1.7 : 0), (own) => {
      const deep = fallenDepth(data.snow, bumps, t.x, t.z);
      if (t.kind === 'pine') pine(p, t.h, `pine${i}`, 8, 11, far ? 'plain' : 'fine');
      else if (t.kind === 'bare') bareTree(p, t.h, `bare${i}`);
      else if (t.kind === 'bush') bush(p, t.h, t.r);
      else if (t.kind === 'maple') maple(p, t.h, t.r);
      else if (t.kind === 'oldMaple') oldMaple(p, t.h, t.r);
      else if (t.kind === 'fountain') fountain(p, t.h, t.r);
      else if (t.kind === 'lantern') lantern(p, lit, t.h, t.r, own);
      else if (t.kind === 'topiary') topiary(p, t.h, t.r, `clipped${i}`, far ? undefined : lit);
      else if (t.kind === 'barrel') barrel(p, t.h, t.r);
      else if (t.kind === 'birdhouse') birdhouse(p, t.h);
      else if (t.kind === 'flagpole') {
        flagpole(p, t.h, t.r, deep);
        flags.push({ x: t.x, z: t.z, ...hoistOn(t.h, t.r) });
      } else if (t.kind === 'marker') marker(p, t.h, t.r);
      else if (t.kind === 'mailbox') mailbox(p, deep);
      // Columns come with the building they hold up.
    });
    yield;
  }
  // Whatever's in a barn comes straight out of it, and is a good deal wider than the two tracks its wheels go on.
  const keep = data.yard.blocks
    .filter((b) => b.is === 'barn')
    .map((b) => ({ x: b.x, z: b.z + 20, w: 2.5, d: 40 }));
  for (const { area, stakes: how, name, only } of data.jobs) {
    // Those are up already, for the whole of it. And out in the road there are only cars to go by, which drive off over it all.
    if (only || style === 'inn') continue;
    stakes(
      p,
      area === 'path' ? [data.yard.path, ...data.yard.legs] : [data.yard[area]],
      how,
      new Rng(name),
      keep,
    );
  }
  // Shrubs under the front windows, buried to their shoulders.
  const rng = new Rng('shrubs');
  p.frame = new THREE.Matrix4();
  const by = home.z + home.d / 2 + 0.55;
  for (const x of front?.shrubs ?? (style === 'single' ? SINGLE_SHRUBS : [])) {
    const r = rng.range(0.38, 0.55);
    p.ball(r, { colour: 0x37553a, snow: 1, at: [x, 0.45, by], scale: [1.1, 0.95, 0.85] }, 12);
    p.soft(r * 1.7, r * 0.7, r * 1.4, r * 0.34, { colour: WHITE, at: [x, 0.45 + r * 0.72, by] });
  }

  const walls = style === 'single' ? 'vinyl' : whole && style !== 'manor' ? 'boards' : undefined;
  const mesh = wire.geometry();
  yield;
  const solid = p.geometry();
  yield;
  return {
    solid,
    lit: lit.geometry(),
    glows,
    flags,
    chimney,
    ...(mesh && { wire: mesh }),
    ...(walls && { walls }),
  };
}
