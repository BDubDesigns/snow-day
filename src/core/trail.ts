import type { Box, GameData, Yard } from '../data';
import { decksOf, walkLegs } from './ground';
import { distToBox, type SnowField } from './snowField';
import { solidBoxes } from './world';

/** The squares it finds a way through (m), and what one costs to cross, straight or cornerwise. */
const STEP_M = 0.25;
const STRAIGHT = 5;
const ACROSS = 7;
/** Room for boots beside something solid (m). */
const ROOM_M = 0.28;
/**
 * Where in a square to look for a way through it, from its middle (m). A path as wide as it has to be counts wherever
 * it lies, not only where it happens to go over the middles of squares.
 */
const LOOK_M = [0, -0.05, 0.05, -0.1, 0.1];

/** Everything about the ground that never changes: where a way can go, and how far it is with it all snowed in. */
interface Ground {
  cols: number;
  rows: number;
  x0: number;
  z0: number;
  /** 0 where nobody gets through, 1 on the lawn, 2 on the walk. */
  kind: Uint8Array;
  from: number;
  whole: number;
}

const known = new WeakMap<Yard, Ground>();

const within = (b: Omit<Box, 'h'>, x: number, z: number): number =>
  Math.max(Math.abs(x - b.x) - b.w / 2, Math.abs(z - b.z) - b.d / 2);

function groundOf(data: GameData, to: { x: number; z: number }): Ground {
  const { yard } = data;
  const had = known.get(yard);
  if (had) return had;
  const { walk, sidewalk } = yard;
  // Down to the street and back up the other side isn't a way there.
  const street = sidewalk ? sidewalk.z - sidewalk.d / 2 : walk.maxZ;
  const cols = Math.floor((walk.maxX - walk.minX) / STEP_M) + 1;
  const rows = Math.floor((walk.maxZ - walk.minZ) / STEP_M) + 1;
  const kind = new Uint8Array(cols * rows).fill(1);
  const solids = solidBoxes(data);
  // There's no snow on a porch, so it's as good as the walk.
  const legs = [...walkLegs(yard), ...decksOf(yard)];
  for (let k = 0; k < kind.length; k++) {
    const x = walk.minX + (k % cols) * STEP_M;
    const z = walk.minZ + Math.floor(k / cols) * STEP_M;
    if (legs.some((l) => within(l, x, z) <= 0)) kind[k] = 2;
    // Nothing to go on to past the outside squares, either.
    const [i, j] = [k % cols, Math.floor(k / cols)];
    if (
      !i ||
      !j ||
      i === cols - 1 ||
      j === rows - 1 ||
      z > street ||
      solids.some((b) => distToBox(b, x, z) < ROOM_M) ||
      yard.posts.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + ROOM_M)
    )
      kind[k] = 0;
  }
  const i = Math.round((to.x - walk.minX) / STEP_M);
  const j = Math.round((to.z - walk.minZ) / STEP_M);
  const ground = { cols, rows, x0: walk.minX, z0: walk.minZ, kind, from: j * cols + i, whole: 1 };
  ground.whole = through(ground, () => false);
  known.set(yard, ground);
  return ground;
}

/** What it took to get to each square, and the ones to go on from. Kept, so looking makes no rubbish. */
const best = { cost: new Uint16Array(0), due: [] as number[][] };

/**
 * The least there is still to dig, by whichever way round is best, from the far end of it back to the
 * walk. What's clear already costs nothing.
 */
function through({ cols, rows, kind, from }: Ground, clear: (k: number) => boolean): number {
  if (best.cost.length !== cols * rows) best.cost = new Uint16Array(cols * rows);
  const { cost, due } = best;
  cost.fill(65535);
  for (const list of due) list.length = 0;
  const first = clear(from) ? 0 : STRAIGHT;
  const next = (at: number, k: number): void => {
    while (due.length <= at) due.push([]);
    (due[at] as number[]).push(k);
  };
  cost[from] = first;
  // Squares to go on from, by what it took to get to them. It only ever looks at the cheapest.
  next(first, from);
  const round = [-1, 1, -cols, cols, -cols - 1, -cols + 1, cols - 1, cols + 1];
  for (let c = 0; c < due.length; c++) {
    // Squares with nothing on them go on this same list while it's read.
    for (const k of due[c] as number[]) {
      if (cost[k] !== c) continue;
      if (kind[k] === 2) return c;
      for (let w = 0; w < 8; w++) {
        const n = k + (round[w] as number);
        if (!kind[n] || (cost[n] as number) <= c) continue;
        const to = kind[n] === 2 || clear(n) ? c : c + (w < 4 ? STRAIGHT : ACROSS);
        if (to >= (cost[n] as number)) continue;
        cost[n] = to;
        next(to, n);
      }
    }
  }
  return Infinity;
}

/**
 * How much of a way through there is (0 to 1), from the walk to where the yard says it has to go. It's
 * theirs to choose which way it goes, and a square of it counts with less than `deepM` of snow for
 * `wideM` across.
 */
export function wayThrough(snow: SnowField, data: GameData, deepM: number): number {
  const { trail } = data.yard;
  if (!trail) return 1;
  const ground = groundOf(data, trail);
  const { cols, x0, z0, whole } = ground;
  const r = data.jobs[0].trail.wideM / 2;
  const seen = new Uint8Array(ground.kind.length);
  const roomAt = (x: number, z: number): boolean =>
    snow.depthAt(x, z) < deepM &&
    snow.depthAt(x - r, z) < deepM &&
    snow.depthAt(x + r, z) < deepM &&
    snow.depthAt(x, z - r) < deepM &&
    snow.depthAt(x, z + r) < deepM;
  const clear = (k: number): boolean => {
    if (!seen[k]) {
      const x = x0 + (k % cols) * STEP_M;
      const z = z0 + Math.floor(k / cols) * STEP_M;
      seen[k] = LOOK_M.some((dz) => LOOK_M.some((dx) => roomAt(x + dx, z + dz))) ? 2 : 1;
    }
    return seen[k] === 2;
  };
  return Math.max(0, 1 - through(ground, clear) / whole);
}
