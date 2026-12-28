import type { Town } from '../data';
import { Rng } from './rng';
import { lotAt } from './town';

/** A tree standing somewhere in the town. */
export interface Pine {
  x: number;
  z: number;
  h: number;
  turn: number;
}

/** Where the trees are: scattered through the town, clear of every road and yard, and thick along the river. */
export function plant(town: Town): Pine[] {
  const { seed, perHa, beltPerHa, clearM, lawns } = town.woods;
  const { streets, others, landmarks, homes, seenM } = town;
  const south = streets.filter((s) => s.runs === 'south');
  const east = streets.filter((s) => s.runs === 'east');
  const ends = (all: typeof streets): [number, number] => [
    Math.min(...all.map((s) => s.at)),
    Math.max(...all.map((s) => s.at)),
  ];
  const [x0, x1] = ends(south);
  const [z0, z1] = ends(east);
  // As far past the last street on every side as anybody can see.
  const [w, d] = [x1 - x0 + seenM * 2, z1 - z0 + seenM * 2];
  const rng = new Rng(seed);
  const kept = [
    ...homes.map((h) => ({ ...lotAt(town, h), r: 19 })),
    ...others.map((o) => ({ ...lotAt(town, o), r: 9.5 })),
    ...landmarks.map((l) => ({ ...lotAt(town, l), r: Math.max(l.w, l.d) / 2 + 3 })),
  ];
  const trees: Pine[] = [];
  const n = Math.round((w * d * beltPerHa) / 10_000);
  for (let i = 0; i < n; i++) {
    const x = x0 - seenM + rng.next() * w;
    const z = z0 - seenM + rng.next() * d;
    const [h, turn, luck] = [rng.range(5.5, 11), rng.range(0, 6), rng.next()];
    const belt = z > z1 + clearM * 2;
    if (!belt && luck > perHa / beltPerHa) continue;
    const onRoad = streets.some(({ runs, at, from, to, halfM }) => {
      const [along, off] = runs === 'east' ? [x, z - at] : [z, x - at];
      const clear = clearM + halfM;
      return Math.abs(off) < clear && along > from - clear && along < to + clear;
    });
    if (onRoad || kept.some((k) => Math.hypot(x - k.x, z - k.z) < k.r)) continue;
    if (lawns.some((l) => Math.abs(x - l.x) < l.w / 2 && Math.abs(z - l.z) < l.d / 2)) continue;
    trees.push({ x, z, h, turn });
  }
  return trees;
}
