import type { Town } from '../data';
import { Rng } from './rng';
import { hillAt, lotAt, toTown } from './town';

/** A tree standing somewhere in the town. */
export interface Pine {
  x: number;
  z: number;
  /** How high the ground is there, up on a hill. */
  y: number;
  h: number;
  turn: number;
}

/** Where the trees are: scattered about, clear of every road and yard, and thick along the river. */
export function plant(town: Town): Pine[] {
  const { seed, areas, clearM, lawns } = town.woods;
  const { streets, others, landmarks, homes, pads, farms } = town;
  /** Their branches keep this far off anything paved (m). */
  const PAVED_M = 4;
  const kept = [
    ...homes.map((h) => ({ ...lotAt(town, h), r: 19 })),
    ...others.map((o) => ({ ...lotAt(town, o), r: 9.5 })),
    ...landmarks.map((l) => ({ ...lotAt(town, l), r: Math.max(l.w, l.d) / 2 + 3 })),
    ...landmarks.flatMap((l) =>
      l.posts.map((p) => ({ ...toTown(lotAt(town, l), p), r: p.r + 2.5 })),
    ),
  ];
  // Nobody has trees growing in a field, or up against the barn.
  const farmed = [
    ...(farms?.fields ?? []).map((f) => ({ ...f, by: 3 })),
    ...(farms?.buildings ?? []).map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.w, by: 5 })),
  ];
  const trees: Pine[] = [];
  areas.forEach((area, a) => {
    const { x: midX, z: midZ, w, d, perHa, beltZ = Infinity, beltPerHa = perHa, tall } = area;
    const rng = new Rng(a ? `${seed}-${a}` : seed);
    const n = Math.round((w * d * beltPerHa) / 10_000);
    for (let i = 0; i < n; i++) {
      const x = midX - w / 2 + rng.next() * w;
      const z = midZ - d / 2 + rng.next() * d;
      const [h, turn, luck] = [rng.range(5.5, 11), rng.range(0, 6), rng.next()];
      if (z <= beltZ && luck > perHa / beltPerHa) continue;
      const onRoad = streets.some(({ runs, at, from, to, halfM }) => {
        const [along, off] = runs === 'east' ? [x, z - at] : [z, x - at];
        const clear = clearM + halfM;
        return Math.abs(off) < clear && along > from - clear && along < to + clear;
      });
      if (onRoad || kept.some((k) => Math.hypot(x - k.x, z - k.z) < k.r)) continue;
      if (
        pads.some(
          (l) => Math.abs(x - l.x) < l.w / 2 + PAVED_M && Math.abs(z - l.z) < l.d / 2 + PAVED_M,
        )
      )
        continue;
      if (
        farmed.some((l) => Math.abs(x - l.x) < l.w / 2 + l.by && Math.abs(z - l.z) < l.d / 2 + l.by)
      )
        continue;
      if (lawns.some((l) => Math.abs(x - l.x) < l.w / 2 && Math.abs(z - l.z) < l.d / 2)) continue;
      trees.push({ x, z, y: hillAt(town, x, z), h: h * tall, turn });
    }
  });
  return trees;
}
