import type { GameData } from '../data';
import { besideBox, besideCar } from './drive';
import { there as isThere } from './leaving';
import { besideFront } from './plow';
import { besideGear } from './gearSale';
import type { Surface } from './events';
import { deepOf, fencesOf, porchRails } from './ground';
import { houseIn } from './house';
import { always, outToday } from './neighbors';
import { shapeOf } from './snowman';
import type { GameState } from './state';
import { toTown, toYard } from './town';

/** Solid boxes and what they're made of, from the yard's floor plan. The car has a shape of its own. */
export function solidBoxes(
  data: GameData,
): { x: number; z: number; w: number; d: number; h: number; on: Surface }[] {
  const b = data.yard.boxes;
  return [
    { ...b.house, on: 'wall' },
    ...(b.porch && !b.porch.open ? [{ ...b.porch, on: 'wood' as const }] : []),
    // A car that's stuck is as round as any other (leaving.ts), and it isn't always there.
    ...data.yard.blocks.filter((k) => k.is !== 'stuck'),
    ...(b.garage ? [{ ...b.garage, on: 'wall' as const }] : []),
    ...fencesOf(data.yard).map((f) => ({ ...f, on: 'wood' as const })),
  ];
}

/**
 * How much of the way from one spot to another is open (0 to 1), before something too tall to throw over:
 * a house, or a hedge. A garden fence isn't.
 */
export function openWay(
  data: GameData,
  from: { x: number; z: number },
  to: { x: number; z: number },
): number {
  const room = 0.09;
  let open = 1;
  for (const b of solidBoxes(data)) {
    if (b.h <= data.tools.toss.overM) continue;
    // Where the way goes into the box, and where it comes out again.
    let [into, out] = [0, 1];
    for (const [at, by, half] of [
      [from.x - b.x, to.x - from.x, b.w / 2 + room],
      [from.z - b.z, to.z - from.z, b.d / 2 + room],
    ] as const) {
      if (Math.abs(by) < 1e-9) {
        if (Math.abs(at) > half) into = 2;
        continue;
      }
      const [a, c] = [(-half - at) / by, (half - at) / by];
      into = Math.max(into, Math.min(a, c));
      out = Math.min(out, Math.max(a, c));
    }
    if (into <= out) open = Math.min(open, into);
  }
  return open;
}

/** Everything to hold on to: the handrails, and a porch's railing. They stop a person, and let thrown snow by. */
export const railings = (data: GameData): { x: number; z: number; w: number; d: number }[] => [
  ...rails(data),
  ...porchRails(data.yard),
];

/** The handrails up any steps, the west one first. */
export function rails(data: GameData): { x: number; z: number; w: number; d: number }[] {
  const { steps } = data.yard;
  if (!steps || steps.rails === 'none') return [];
  const d = deepOf(steps);
  return (steps.rails === 'both' ? [-1, 1] : [-1]).map((s) => ({
    x: steps.x + s * (steps.w / 2 - 0.05),
    z: steps.z - d / 2,
    w: 0.05,
    d,
  }));
}

/** Whoever's always standing out on the porch of this house, and how much room they take up. */
export const outOn = (data: GameData): { x: number; z: number; r: number }[] =>
  data.people.onPorch
    .filter((n) => n.house === houseIn(data).id && always(n))
    .map(({ x, z }) => ({ x, z, r: data.people.manners.bodyM }));

/** How far past the side of a driveway's end they can be and still be nudged onto it (m). */
const OUT_M = 0.4;
/** Between the plough's banks, no further to the side than this and it's a brush with one of them (m). */
const BRUSH_M = 0.1;

const pair = ({ x, z }: { x: number; z: number }): [number, number] => [x, z];

/** Pushes a round body out of everything solid, and keeps it in the yard, or in the town. */
export function pushOut(
  state: GameState,
  data: GameData,
  x: number,
  z: number,
  r: number,
): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (const b of [...solidBoxes(data), ...railings(data)]) {
    const dx = px - b.x;
    const dz = pz - b.z;
    const nx = Math.max(-b.w / 2, Math.min(b.w / 2, dx));
    const nz = Math.max(-b.d / 2, Math.min(b.d / 2, dz));
    const ox = dx - nx;
    const oz = dz - nz;
    const d = Math.hypot(ox, oz);
    if (d >= r) continue;
    if (d > 1e-6) {
      px = b.x + nx + (ox / d) * r;
      pz = b.z + nz + (oz / d) * r;
    } else if (b.w / 2 - Math.abs(dx) < b.d / 2 - Math.abs(dz)) {
      px = b.x + Math.sign(dx || 1) * (b.w / 2 + r);
    } else {
      pz = b.z + Math.sign(dz || 1) * (b.d / 2 + r);
    }
  }
  // The car: a body keeps arm's length from it, and a thing just stays out of it.
  const { shape } = state.car;
  const gapM = r >= data.player.radiusM ? data.car.standoffM : r + 0.05;
  for (let i = 0; i < 3; i++) {
    const near = shape.outside(px - shape.x, pz - shape.z);
    if (near >= gapM - 1e-4) break;
    const out = shape.away(px - shape.x, pz - shape.z);
    px += out.x * (gapM - near);
    pz += out.z * (gapM - near);
  }
  const man = state.snowman;
  const his = shapeOf(data);
  const rounds = [
    ...data.yard.posts.map((p) => ({ x: p.x, z: p.z, r: p.r })),
    ...(man && his ? [{ x: man.x, z: man.z, r: his.base.r * 0.85 }] : []),
    ...outOn(data),
    ...outToday(state, data),
    ...(state.friend ? [{ ...state.friend, r: data.coop.friend.radiusM }] : []),
  ];
  for (const c of rounds) {
    const dx = px - c.x;
    const dz = pz - c.z;
    const d = Math.hypot(dx, dz);
    const gap = c.r + r;
    if (d >= gap) continue;
    const s = d > 1e-6 ? gap / d : 0;
    px = d > 1e-6 ? c.x + dx * s : c.x + gap;
    pz = d > 1e-6 ? c.z + dz * s : c.z;
  }
  const { town } = state;
  if (town) {
    // Past the gate it's the town that's in their way, as far as the edge of it.
    const there = pair(toTown(town.place, { x: px, z: pz }));
    const past = town.solids.keepOut(...there, r, town.house, false, true);
    let at = past;
    for (const m of state.motor ? [state.motor, ...state.others] : state.others)
      at = besideCar(m, data, at, r);
    for (const l of town.leavers) if (isThere(l)) at = besideBox(l.m, l.who.size, at, r);
    at = besideGear(state, data, besideFront(state, data, at, r), r);
    const { minX, maxX, minZ, maxZ } = data.town.walk;
    return toYard(town.place, {
      x: Math.min(maxX, Math.max(minX, at.x)),
      z: Math.min(maxZ, Math.max(minZ, at.z)),
    });
  }
  const { walk: w, apron, onRoad } = data.yard;
  const beside = apron ? Math.abs(px - apron.x) - apron.w / 2 : Infinity;
  // Out on the road there's room to go along it, up to the plough's bank.
  const { z: road, halfM, shoulderM, bank } = data.street;
  const curb = road - halfM - shoulderM;
  if (apron && onRoad && (pz >= curb || (pz > curb - bank.offM + shoulderM && beside > BRUSH_M))) {
    return {
      x: Math.min(onRoad.maxX, Math.max(onRoad.minX, px)),
      z: Math.min(apron.toZ, Math.max(curb, pz)),
    };
  }
  // Out past the sidewalk, only down the end of the driveway.
  if (apron && pz > w.maxZ && beside < OUT_M) {
    const side = Math.sign(px - apron.x) * Math.max(0, beside);
    return { x: px - side, z: Math.min(apron.toZ, pz) };
  }
  return {
    x: Math.min(w.maxX, Math.max(w.minX, px)),
    z: Math.min(w.maxZ, Math.max(w.minZ, pz)),
  };
}
