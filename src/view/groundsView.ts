import * as THREE from 'three';
import { hedgesOf, type Run } from '../core/town';
import { Rng } from '../core/rng';
import type { GameData } from '../data';
import { evergreen, ROUGH } from './grandHouse';
import { type Glow, Pieces, STONES, WHITE } from './propKit';
import { words } from './lettering';

// What's round the grounds on Rosewater Ln: a tall hedge of arborvitae shoulder to shoulder, an iron fence in front of
// that, and one gate, standing open with the snow up round it and the name of the road over the top.

const IRON = 0x1f2226;
const GREENS = [0x4c6b4e, 0x435f47, 0x567254] as const;
/** The hedge is one mesh for every so much of it (m), so only what's near enough to see gets drawn. */
const BIT_M = 27;
/** How far apart the bars of the fence are, and its posts (m). */
const BARS = { everyM: 0.34, postM: 8.6 };

type Grounds = GameData['town']['grounds'][number];

/** One piece of it, built in the town's own metres. */
export interface Bit {
  solid: Pieces;
  lit: Pieces;
  glows: Glow[];
}

/** Everything round some grounds, in pieces to be drawn when they're near enough. */
export function groundsRound(town: GameData['town'], grounds: Grounds): Bit[] {
  const { runs, posts } = hedgesOf(town, grounds);
  return [...runs.flatMap((r) => alongside(r, grounds)), gate(town, grounds, posts)];
}

const blank = (): Bit => ({ solid: new Pieces(), lit: new Pieces(), glows: [] });

function alongside(run: Run, { hedge, fence }: Grounds): Bit[] {
  const east = run.out.x === 0;
  const long = east ? run.w : run.d;
  const many = Math.max(1, Math.round(long / BIT_M));
  const each = long / many;
  return Array.from({ length: many }, (_, n) => {
    const bit = blank();
    const p = bit.solid;
    const mid = -long / 2 + (n + 0.5) * each;
    // Along it is x, and out is +z.
    const turn = Math.atan2(run.out.x, run.out.z);
    const base = new THREE.Matrix4().makeRotationY(turn).setPosition(run.x, 0, run.z);
    const rng = new Rng(`hedge ${String(run.x)} ${String(run.z)} ${String(n)}`);
    const trees = Math.round(each / hedge.everyM);
    for (let i = 0; i < trees; i++) {
      const at = mid - each / 2 + ((i + 0.5) / trees) * each;
      p.frame = base.clone().multiply(new THREE.Matrix4().makeTranslation(at, 0, rng.range(-0.09, 0.09))); // prettier-ignore
      const h = hedge.highM * rng.range(0.92, 1.06);
      evergreen(p, h, hedge.wideM * 0.52, `tree${String(i)}`, 6, 5, rng.pick([...GREENS]));
    }
    const out = fence.outM;
    p.frame = base;
    const iron = { colour: IRON };
    for (const y of [0.35, fence.highM - 0.2])
      p.box(each, 0.045, 0.03, { ...iron, at: [mid, y, out] });
    p.box(each, 0.035, 0.05, { colour: WHITE, at: [mid, fence.highM - 0.16, out] });
    const bars = Math.round(each / BARS.everyM);
    const bar = new THREE.CylinderGeometry(0.003, 0.017, fence.highM, 3, 1, true);
    for (let i = 0; i < bars; i++)
      p.add(bar, {
        ...iron,
        at: [mid - each / 2 + (i + 0.5) * (each / bars), fence.highM / 2, out],
      });
    const stakes = Math.round(each / BARS.postM);
    for (let i = 0; i < stakes; i++) {
      const x = mid - each / 2 + (i + 0.5) * (each / stakes);
      p.box(0.09, fence.highM + 0.14, 0.09, { ...iron, at: [x, fence.highM / 2 + 0.07, out] });
      p.soft(0.17, 0.12, 0.17, 0.055, { colour: WHITE, at: [x, fence.highM + 0.18, out] }, 3);
    }
    return bit;
  });
}

function gate(town: GameData['town'], grounds: Grounds, posts: { x: number; z: number }[]): Bit {
  const bit = blank();
  const [first, second] = posts;
  const way = town.streets.find((s) => s.id === grounds.street);
  if (!first || !second || !way) return bit;
  const { solid: p, lit, glows } = bit;
  const { sideM: side, highM: high } = grounds.posts;
  const mid = { x: (first.x + second.x) / 2, z: (first.z + second.z) / 2 };
  // Seen from outside, its two posts are along x, and out is +z.
  const outward = way.runs === 'south' ? { x: 0, z: Math.sign(mid.z - grounds.z) } : { x: Math.sign(mid.x - grounds.x), z: 0 }; // prettier-ignore
  const base = new THREE.Matrix4()
    .makeRotationY(Math.atan2(outward.x, outward.z))
    .setPosition(mid.x, 0, mid.z);
  p.frame = lit.frame = base;
  const apart = Math.hypot(second.x - first.x, second.z - first.z) / 2;
  const iron = { colour: IRON };
  for (const s of [-1, 1]) {
    const x = s * apart;
    p.box(side, high, side, { colour: ROUGH, pattern: STONES, at: [x, high / 2, 0] });
    p.box(side + 0.3, 0.2, side + 0.3, { colour: 0xbfbaad, at: [x, high + 0.08, 0] });
    p.soft(side + 0.26, 0.3, side + 0.26, 0.14, { colour: WHITE, at: [x, high + 0.28, 0] }, 6);
    // A lantern on each.
    lit.box(0.34, 0.52, 0.34, { colour: 0xffe3b0, at: [x, high + 0.72, 0] });
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      // prettier-ignore
      p.box(0.045, 0.56, 0.045, { ...iron, at: [x + a * 0.2, high + 0.72, b * 0.2] });
    p.add(new THREE.ConeGeometry(0.4, 0.32, 4), { ...iron, snow: 0.9, at: [x, high + 1.15, 0], turn: [0, Math.PI / 4, 0] }); // prettier-ignore
    const lamp = new THREE.Vector3(x, high + 0.72, 0).applyMatrix4(base);
    glows.push({ ...lampAt(lamp), colour: 0xffb765, size: 4.2 });
    // A wreath on the front of it.
    p.add(new THREE.TorusGeometry(0.36, 0.11, 7, 20), { colour: 0x2f6b41, snow: 0.4, at: [x, high * 0.68, side / 2 + 0.06] }); // prettier-ignore
    p.ball(0.1, { colour: 0xc8352f, at: [x, high * 0.68 - 0.34, side / 2 + 0.16] }, 8);
    leaf(p, base, x - s * (side / 2 + 0.05), s, grounds.gapM / 2 - 0.12, high * 0.82);
    p.frame = base;
  }
  arch(p, apart - side / 2, high, grounds.name.toUpperCase());
  return bit;
}

const lampAt = ({ x, y, z }: THREE.Vector3): { x: number; y: number; z: number } => ({ x, y, z });

/** Half of the gate, swung back into the grounds. */
function leaf(p: Pieces, base: THREE.Matrix4, x: number, s: number, w: number, h: number): void {
  // From its hinge, along x and up to an arch in the middle of the two of them.
  p.frame = base
    .clone()
    .multiply(new THREE.Matrix4().makeTranslation(x, 0, -0.1))
    .multiply(new THREE.Matrix4().makeRotationY(s * (Math.PI / 2 - 0.12)))
    .multiply(new THREE.Matrix4().makeScale(-s, 1, 1));
  const iron = { colour: IRON };
  const top = (u: number): number => h * (0.8 + 0.2 * u * u);
  const bars = 13;
  for (let i = 0; i <= bars; i++) {
    const u = i / bars;
    const edge = i === 0 || i === bars;
    p.twig(edge ? 0.045 : 0.018, edge ? 0.045 : 0.012, top(u), { ...iron, at: [u * w, top(u) / 2, 0] }, 6); // prettier-ignore
  }
  for (const y of [0.25, h * 0.45]) p.box(w, 0.06, 0.05, { ...iron, at: [w / 2, y, 0] });
  for (let i = 0; i < 6; i++) {
    const [a, b] = [i / 6, (i + 1) / 6];
    const [ya, yb] = [top(a) - 0.12, top(b) - 0.12];
    const o = { ...iron, at: [((a + b) / 2) * w, (ya + yb) / 2, 0] as [number, number, number], turn: [0, 0, Math.atan2(yb - ya, w / 6)] as [number, number, number] }; // prettier-ignore
    p.box(Math.hypot(w / 6, yb - ya) + 0.02, 0.06, 0.05, o);
  }
}

/** The iron arch from one post to the other, with the name of the road on it. */
function arch(p: Pieces, reach: number, from: number, name: string): void {
  const iron = { colour: IRON };
  const rise = 0.95;
  const steps = 18;
  const y = (u: number, low: number): number => from - low + rise * (1 - u * u);
  for (const [low, thick] of [
    [0.02, 0.09],
    [0.82, 0.07],
  ] as const)
    for (let i = 0; i < steps; i++) {
      const [a, b] = [(i / steps) * 2 - 1, ((i + 1) / steps) * 2 - 1];
      const [ya, yb] = [y(a, low), y(b, low)];
      const step = (b - a) * reach;
      const turn: [number, number, number] = [0, 0, Math.atan2(yb - ya, step)];
      const at: [number, number, number] = [((a + b) / 2) * reach, (ya + yb) / 2, 0];
      p.box(Math.hypot(step, yb - ya) + 0.03, thick, 0.09, { ...iron, at, turn });
      if (low < 0.5)
        p.soft(Math.hypot(step, yb - ya) + 0.03, 0.12, 0.15, 0.05, { colour: WHITE, at: [at[0], at[1] + 0.08, 0], turn }, 2); // prettier-ignore
    }
  // The letters stand on the lower bar, a little apart, each at the height that has there.
  const size = 0.5;
  const wide = reach * 1.62;
  Array.from(name).forEach((letter, i) => {
    if (letter === ' ') return;
    const u = ((i + 0.5) / name.length) * 2 - 1;
    const x = (u * wide) / 2;
    const at = y(x / reach, 0.82) + 0.09;
    words(p, letter, [x, at + size / 2], size, 0.05, IRON);
  });
}
