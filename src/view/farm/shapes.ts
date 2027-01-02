import * as THREE from 'three';
import type { Farms } from '../../data';
import { BARK, Pieces, PLANKS, WHITE } from '../propKit';

// What there's a lot of on a farm, one of each: a length of board fence, a round bale, and a stalk of corn. The far ones have
// next to nothing to them.

type Fence = Farms['fence'];

/** Boards that have been out in the rain for thirty years, the posts they're nailed to, and where they broke. */
const GREY = 0x8b857c;
const POST = 0x776c60;
const SPLIT = 0xd3b184;
const HAY = 0xae9468;
const HAY_END = 0xa48a60;

/** How wide and thick a board is, and how high up each of them is as a share of the fence (m). */
const BOARD = { wideM: 0.145, thickM: 0.032, at: [0.33, 0.63, 0.92] };

/** One side of the wood faces the post, so that's where the board is off the middle of the fence (m). */
const offM = ({ postM }: Fence): number => postM + BOARD.thickM / 2;

/** The boards from one post to the next, a metre long along +x from the origin, to be stretched. `near` has last night's snow on. */
export function boards(fence: Fence, near: boolean): THREE.BufferGeometry {
  const p = new Pieces();
  const z = offM(fence);
  BOARD.at.forEach((share, i) => {
    const y = fence.highM * share;
    p.box(1, BOARD.wideM, BOARD.thickM, { colour: GREY, snow: 0.6, at: [0.5, y, z] });
    if (!near) return;
    // It lies along the top of every board, and deepest on the highest.
    const deep = i === 2 ? 0.07 : 0.035;
    p.add(ridge(BOARD.thickM * (i === 2 ? 1.15 : 0.8), deep), {
      ...{ colour: WHITE, at: [0, y + BOARD.wideM / 2 - 0.004, z] },
    });
  });
  return p.geometry();
}

/** Snow lying along the top of a board, a metre of it along +x: this wide to each side, and this deep. */
function ridge(half: number, deep: number): THREE.BufferGeometry {
  const over = [
    [-half, 0],
    [-half * 0.72, deep * 0.72],
    [half * 0.1, deep],
    [half * 0.85, deep * 0.55],
    [half, 0],
  ] as const;
  const g = new THREE.BufferGeometry();
  const pos = over.flatMap(([z, y]) => [0, y, z, 1, y, z]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex([0, 1, 2, 3].flatMap((n) => [0, 2, 1, 1, 2, 3].map((k) => n * 2 + k)));
  g.computeVertexNormals();
  return g;
}

/** A post, standing at the origin. */
export function post(fence: Fence, near: boolean): THREE.BufferGeometry {
  const p = new Pieces();
  const w = fence.postM * 2;
  const high = fence.highM * 1.06;
  p.box(w, high, w, { colour: POST, snow: 0.5, pattern: BARK, at: [0, high / 2, 0] });
  if (near) {
    p.soft(w * 1.25, 0.11, w * 1.25, 0.05, { colour: WHITE, at: [0, high + 0.035, 0] }, 3);
    // What's blown up against the foot of it.
    p.ball(0.2, { colour: WHITE, at: [0.02, 0.08, 0.02], scale: [1.2, 0.95, 1.1] }, 9);
  } else p.box(w * 1.2, 0.08, w * 1.2, { colour: WHITE, at: [0, high + 0.04, 0] });
  return p.geometry();
}

/** Half of a board, as it comes off: a metre long with its middle at the origin, and the wood still pale where it broke. */
export function splinter(): THREE.BufferGeometry {
  const p = new Pieces();
  const { wideM: w, thickM: t } = BOARD;
  p.box(1, w, t, { colour: GREY, snow: 0.35 });
  for (const [y, long] of [
    [0.046, 0.16],
    [0, 0.09],
    [-0.046, 0.2],
  ] as const)
    p.add(new THREE.ConeGeometry(0.026, long, 4), {
      ...{ colour: SPLIT, at: [0.5 + long / 2 - 0.01, y, 0], turn: [0, 0, -Math.PI / 2] },
    });
  p.box(0.012, w * 0.96, t * 0.96, { colour: SPLIT, at: [0.5, 0, 0] });
  return p.geometry();
}

/** A post that's snapped off, with its middle at the origin. */
export function stump(fence: Fence): THREE.BufferGeometry {
  const p = new Pieces();
  const w = fence.postM * 2;
  const long = fence.highM * 0.92;
  p.box(w, long, w, { colour: POST, snow: 0.35, pattern: BARK });
  p.add(new THREE.ConeGeometry(w * 0.55, 0.22, 4), {
    ...{ colour: SPLIT, at: [0, -long / 2 - 0.1, 0], turn: [Math.PI, Math.PI / 4, 0] },
  });
  return p.geometry();
}

/**
 * A round bale lying on its side, with its flat ends along x and its middle over the origin. There's a thick cap of snow on it, and a
 * drift round the foot of it.
 */
export function bale({ r, wideM }: Farms['bale'], near: boolean): THREE.BufferGeometry {
  const p = new Pieces();
  const sides = near ? 26 : 9;
  const half = wideM / 2;
  const on: [number, number, number] = [0, 0, Math.PI / 2];
  p.add(new THREE.CylinderGeometry(r, r, wideM, sides, 1, true), {
    ...{ colour: HAY, pattern: near ? BARK : PLANKS, snow: 0.35, at: [0, r, 0], turn: on },
  });
  for (const s of [-1, 1]) {
    // Wound up like a carpet, so its ends are rings, each a little further in or out than the last.
    const rings = near ? 7 : 1;
    for (let i = 0; i < rings; i++) {
      const [out, inner] = [r * (1 - i / rings), r * (1 - (i + 1) / rings)];
      const shade = new THREE.Color(HAY_END).multiplyScalar(i % 2 ? 0.74 : 1.06).getHex();
      p.add(new THREE.RingGeometry(inner, out, sides, 1), {
        ...{ colour: shade, pattern: near ? BARK : 0, at: [s * half, r, 0] },
        turn: [0, (s * Math.PI) / 2, 0],
      });
    }
  }
  p.add(cap(r, half, near), { colour: WHITE, at: [0, r, 0] });
  p.add(new THREE.SphereGeometry(1, near ? 14 : 7, near ? 5 : 3, 0, Math.PI * 2, 0, Math.PI / 2), {
    ...{ colour: WHITE, scale: [half + 0.5, 0.3, r * 0.95 + 0.2], at: [0.06, 0, 0.1] },
  });
  return p.geometry();
}

/** The snow over the top of one: thick in the middle, and rounded off at its edges. */
function cap(r: number, half: number, near: boolean): THREE.BufferGeometry {
  const [across, along] = near ? [14, 7] : [5, 2];
  const wide = 1.12;
  const pos: number[] = [];
  const index: number[] = [];
  const round = (t: number): number => Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 3.2));
  for (let i = 0; i <= along; i++) {
    const u = (i / along) * 2 - 1;
    for (let j = 0; j <= across; j++) {
      const v = (j / across) * 2 - 1;
      const a = v * wide;
      const lumps = 1 + 0.1 * Math.sin(u * 5 + v * 3) + 0.08 * Math.sin(v * 9 + 1);
      const high = 0.26 * round(u) * round(v) * lumps * Math.cos(a * 0.75);
      // The edge of it hangs a hand over the end.
      const x = u * (half + 0.035 * Math.cos(a));
      pos.push(x, Math.cos(a) * (r + high - 0.015), Math.sin(a) * (r + high - 0.015));
    }
  }
  const w = across + 1;
  for (let i = 0; i < along; i++)
    for (let j = 0; j < across; j++) {
      const k = i * w + j;
      index.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** What the combine left of a stalk of corn: a cut stem a metre tall, with a dead leaf or two hanging off it. */
export function stalk(): THREE.BufferGeometry {
  const p = new Pieces();
  const o = { colour: 0xd9c6a2, snow: 0.15, keep: true };
  p.add(new THREE.CylinderGeometry(0.014, 0.021, 1, 3, 1, true), { ...o, at: [0, 0.5, 0] });
  const leaf = new THREE.BufferGeometry();
  const pos = [0, 0.97, -0.01, 0, 0.91, 0.01, 0.08, 0.86, 0, 0.1, 0.42, 0.02, 0, 0.72, 0.01, 0, 0.66, -0.01, -0.07, 0.6, 0.02, -0.08, 0.22, 0]; // prettier-ignore
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // Both sides of it, each lit as if it faced the sky: thin dry leaves let the light through, so neither side is ever dark.
  const side = [0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7];
  leaf.setIndex([...side, ...[...side].reverse()]);
  leaf.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => +(i % 3 === 1)), 3)); // prettier-ignore
  p.add(leaf, { ...o, colour: 0xc9b38e });
  return p.geometry();
}
