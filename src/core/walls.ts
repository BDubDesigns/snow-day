// What a blade can't go into, and neither can it reach the snow behind: houses, porches, hedges, sheds, fences,
// trees. The car has a shape of its own (carShape.ts).

interface Spot {
  x: number;
  z: number;
}
/** As far as snow's concerned, anything that stands in a yard is a box or round. */
export type Wall = (Spot & { w: number; d: number }) | (Spot & { r: number });

/** A blade lying on the ground: the middle of its front edge, the way it faces, how wide it is and how far back it goes. */
export interface Flat extends Spot {
  yaw: number;
  w: number;
  l: number;
}

/** As close as a blade gets to one (m). */
const GAP_M = 0.006;
/** A blade slips round something that's this far in from its end, as a share of half its width, and past that it's held up. */
const SLIPS = 0.6;
/** Mostly forward, or mostly back. */
const MOSTLY = 0.7;
/** Snow right up against a wall can still be seen along it (m). */
const GRAZE_M = 0.01;

const inside = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Whether anything here comes within `r` of a spot. */
export const nearWall = (wall: Wall, { x, z }: Spot, r: number): boolean => {
  const [w, d] = 'r' in wall ? [wall.r, wall.r] : [wall.w / 2, wall.d / 2];
  return Math.abs(x - wall.x) < w + r && Math.abs(z - wall.z) < d + r;
};

/** The shortest good way out of a wall for a blade that's in it, or null if it isn't. */
function wayOut(wall: Wall, blade: Flat): (Spot & { m: number }) | null {
  const [sin, cos] = [Math.sin(blade.yaw), Math.cos(blade.yaw)];
  const [ahead, right] = [
    { x: sin, z: -cos },
    { x: cos, z: sin },
  ];
  const half = blade.w / 2;
  let best: (Spot & { m: number }) | null = null;
  let least = Infinity;
  /** One way out: which way it goes, and how far. False if there's already a gap that way. */
  const offer = (way: Spot, m: number): boolean => {
    const far = m + GAP_M;
    if (far <= 0) return false;
    const on = way.x * ahead.x + way.z * ahead.z;
    // Over to one side, if only its end caught on something. Or else the shortest way, but hardly ever further on.
    const slips = Math.abs(on) < MOSTLY && far <= half * SLIPS;
    const costs = (on > MOSTLY ? far * 3 : far) + (slips ? 0 : 9);
    if (costs < least) {
      least = costs;
      best = { ...way, m: far };
    }
    return true;
  };
  if ('r' in wall) {
    // Where the middle of it is, across the blade and ahead of its edge.
    const [dx, dz] = [wall.x - blade.x, wall.z - blade.z];
    const u = dx * right.x + dz * right.z;
    const v = dx * ahead.x + dz * ahead.z;
    const [cu, cv] = [inside(u, -half, half), inside(v, -blade.l, 0)];
    const off = Math.hypot(u - cu, v - cv);
    if (off >= wall.r + GAP_M) return null;
    const side = u > 0 ? -1 : 1;
    // All the way clear of it or not at all, so it never flicks from one way out to the other.
    offer({ x: right.x * side, z: right.z * side }, half - Math.abs(u) + wall.r);
    offer({ x: -ahead.x, z: -ahead.z }, Math.sqrt(wall.r ** 2 - (u - cu) ** 2) - v);
    return best;
  }
  const [hw, hd] = [wall.w / 2, wall.d / 2];
  const [mx, mz] = [blade.x - (ahead.x * blade.l) / 2, blade.z - (ahead.z * blade.l) / 2];
  for (const way of [
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 0, z: 1 },
    { x: 0, z: -1 },
    right,
    { x: -right.x, z: -right.z },
    ahead,
    { x: -ahead.x, z: -ahead.z },
  ]) {
    const reach =
      Math.abs(way.x * right.x + way.z * right.z) * half +
      Math.abs(way.x * ahead.x + way.z * ahead.z) * (blade.l / 2) +
      Math.abs(way.x) * hw +
      Math.abs(way.z) * hd;
    if (!offer(way, reach - ((mx - wall.x) * way.x + (mz - wall.z) * way.z))) return null;
  }
  return best;
}

/**
 * Where a blade ends up if it's pushed to a spot among these: it slides along the side of a wall, stops dead square
 * on to one, and never goes into it. `stuck` is when there's no room for it anywhere near.
 */
export function slideAlong(walls: readonly Wall[], blade: Flat): Spot & { stuck: boolean } {
  const near = walls.filter((w) => nearWall(w, blade, blade.w + blade.l));
  const at = { ...blade };
  for (let turn = 0; turn < 8 && near.length; turn++) {
    let worst: (Spot & { m: number }) | null = null;
    for (const wall of near) {
      const out = wayOut(wall, at);
      if (out && out.m > (worst?.m ?? 1e-5)) worst = out;
    }
    if (!worst) break;
    if (turn === 7) return { x: at.x, z: at.z, stuck: true };
    at.x += worst.x * worst.m;
    at.z += worst.z * worst.m;
  }
  return { x: at.x, z: at.z, stuck: false };
}

/** Whether a wall comes into a box, `w` and `d` out from its middle each way, by more than a graze. */
export const grazes = (wall: Wall, x: number, z: number, w: number, d: number): boolean =>
  !('r' in wall) &&
  Math.abs(x - wall.x) <= w + wall.w / 2 - GRAZE_M + 1e-6 &&
  Math.abs(z - wall.z) <= d + wall.d / 2 - GRAZE_M + 1e-6;

/** Whether one of these boxes stands between two spots. It's asked for every square under a blade, so it makes nothing. */
export function between(
  walls: readonly Wall[],
  x0: number,
  z0: number,
  x1: number,
  z1: number,
): boolean {
  const [bx, bz] = [x1 - x0, z1 - z0];
  for (const wall of walls) {
    if ('r' in wall) continue;
    const [hw, hd] = [wall.w / 2 - GRAZE_M, wall.d / 2 - GRAZE_M];
    const [ax, az] = [x0 - wall.x, z0 - wall.z];
    let into = 0;
    let out = 1;
    if (Math.abs(bx) < 1e-9) {
      if (Math.abs(ax) > hw) continue;
    } else {
      const [a, c] = [(-hw - ax) / bx, (hw - ax) / bx];
      into = Math.max(into, Math.min(a, c));
      out = Math.min(out, Math.max(a, c));
    }
    if (Math.abs(bz) < 1e-9) {
      if (Math.abs(az) > hd) continue;
    } else {
      const [a, c] = [(-hd - az) / bz, (hd - az) / bz];
      into = Math.max(into, Math.min(a, c));
      out = Math.min(out, Math.max(a, c));
    }
    if (into <= out) return true;
  }
  return false;
}
