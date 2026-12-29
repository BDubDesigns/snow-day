import type { Box, GameData, Yard } from '../data';
import { walkLegs } from './ground';
import { distToBox, type SnowField } from './snowField';
import { solidBoxes } from './world';

/** The squares it finds a way through (m), and what one costs to cross, straight or cornerwise. */
const STEP_M = 0.25;
const STRAIGHT = 5;
const ACROSS = 7;
/** Room for boots beside something solid (m). */
const ROOM_M = 0.28;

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
  const { walk } = yard;
  const cols = Math.floor((walk.maxX - walk.minX) / STEP_M) + 1;
  const rows = Math.floor((walk.maxZ - walk.minZ) / STEP_M) + 1;
  const kind = new Uint8Array(cols * rows).fill(1);
  const solids = solidBoxes(data);
  const legs = walkLegs(yard);
  for (let k = 0; k < kind.length; k++) {
    const x = walk.minX + (k % cols) * STEP_M;
    const z = walk.minZ + Math.floor(k / cols) * STEP_M;
    if (legs.some((l) => within(l, x, z) <= 0)) kind[k] = 2;
    if (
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

/**
 * The least there is still to dig, by whichever way round is best, from the far end of it back to the
 * walk. What's clear already costs nothing.
 */
function through({ cols, rows, kind, from }: Ground, clear: (k: number) => boolean): number {
  const best = new Uint16Array(cols * rows).fill(65535);
  // Squares to go on from, by what it took to get to them. It only ever looks at the cheapest.
  const due: number[][] = [];
  const reach = (k: number, cost: number): void => {
    if (cost >= (best[k] as number)) return;
    best[k] = cost;
    (due[cost] ??= []).push(k);
  };
  reach(from, clear(from) ? 0 : STRAIGHT);
  for (let cost = 0; cost < due.length; cost++) {
    const now = due[cost];
    if (!now) continue;
    // Squares with nothing on them go on this same list while it's read.
    for (const k of now) {
      if (best[k] !== cost) continue;
      if (kind[k] === 2) return cost;
      const [i, j] = [k % cols, Math.floor(k / cols)];
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const [ni, nj] = [i + di, j + dj];
          if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
          const n = nj * cols + ni;
          if (!kind[n]) continue;
          reach(n, cost + (kind[n] === 2 || clear(n) ? 0 : di && dj ? ACROSS : STRAIGHT));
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
  const clear = (k: number): boolean => {
    if (!seen[k]) {
      const x = x0 + (k % cols) * STEP_M;
      const z = z0 + Math.floor(k / cols) * STEP_M;
      seen[k] =
        snow.depthAt(x, z) < deepM &&
        snow.depthAt(x - r, z) < deepM &&
        snow.depthAt(x + r, z) < deepM &&
        snow.depthAt(x, z - r) < deepM &&
        snow.depthAt(x, z + r) < deepM
          ? 2
          : 1;
    }
    return seen[k] === 2;
  };
  return Math.max(0, 1 - through(ground, clear) / whole);
}
