import type { GameData } from '../data';
import type { Motor } from './drive';
import { atHouse } from './house';
import type { GameState } from './state';
import { lotAt, type Place, type Spot, toTown } from './town';

// Where nobody drives: everybody's lawn, and the walks and sidewalks across it. Driveways are left out of that, a bit wider than
// they look, and so are the lots and the roads. Somebody at the wheel comes to a gentle stop at the edge of it, and can
// always back away. It's nothing to anybody on foot. All of it's in the town's own metres.

/** A piece of it, from one side to the other. `house` is whose driveway it is, for one that's only shut for now. */
export interface Bed {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  house?: string;
}

/** A driveway that isn't there is put down the road somewhere (houses.ts). */
const NONE_Z = 30;
/** Less of it than this is nothing (m). */
const SLIVER_M = 0.05;

const box = (place: Place, x0: number, x1: number, z0: number, z1: number): Bed => {
  const [a, b] = [toTown(place, { x: x0, z: z0 }), toTown(place, { x: x1, z: z1 })];
  return {
    ...{ x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x) },
    ...{ z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) },
  };
};

/** What's left of one with a hole cut in it, in up to four pieces. */
function less(b: Bed, hole: Bed): Bed[] {
  const [x0, x1] = [Math.max(b.x0, hole.x0), Math.min(b.x1, hole.x1)];
  const [z0, z1] = [Math.max(b.z0, hole.z0), Math.min(b.z1, hole.z1)];
  if (x1 <= x0 || z1 <= z0) return [b];
  return [
    { ...b, x1: x0 },
    { ...b, x0: x1 },
    { ...b, x0, x1, z1: z0 },
    { ...b, x0, x1, z0: z1 },
  ].filter((p) => p.x1 - p.x0 > SLIVER_M && p.z1 - p.z0 > SLIVER_M);
}

/** The driveway at a house with room to spare at its sides, and its mouth, wider again. Null where there isn't one. */
function driveOf(data: GameData, house: string): { place: Place; drive: Bed; mouth: Bed } | null {
  const { yard, street } = atHouse(data, house);
  const home = data.town.homes.find((h) => h.house === house);
  const on = yard.driveway.z < NONE_Z ? yard.driveway : yard.apron;
  if (!home || !on) return null;
  const { besideM, mouthM } = data.parking.lawn;
  const place = lotAt(data.town, home);
  const edge = street.z - street.halfM;
  const half = on.w / 2;
  const { offM, wideM } = data.town.sidewalk;
  return {
    place,
    drive: box(place, on.x - half - besideM, on.x + half + besideM, on.z - on.d / 2, edge),
    mouth: box(
      ...([place, on.x - half - mouthM, on.x + half + mouthM] as const),
      ...([edge - offM - wideM / 2, edge] as const),
    ),
  };
}

const made = new WeakMap<GameData['town'], { lawns: Bed[]; drives: Bed[] }>();

/** Every lawn in town, and every driveway that can be shut. Worked out once. */
export function lawnsOf(data: GameData): { lawns: readonly Bed[]; drives: readonly Bed[] } {
  const { town, snow, parking } = data;
  const there = made.get(town);
  if (there) return there;
  const { vergeM, snowedM, besideM, roundM } = parking.lawn;
  const halfX = ((snow.cols - 1) * snow.cellM) / 2;
  const back = snow.midZM - ((snow.rows - 1) * snow.cellM) / 2;
  const roads = town.streets.map(({ runs, at, from, to, halfM, snowed }): Bed => {
    const out = halfM + (snowed ? snowedM : vergeM);
    return runs === 'east'
      ? { x0: from - out, x1: to + out, z0: at - out, z1: at + out }
      : { x0: at - out, x1: at + out, z0: from - out, z1: to + out };
  });
  const lots = town.pads.map(({ x, z, w, d }): Bed => ({
    ...{ x0: x - w / 2 - besideM, x1: x + w / 2 + besideM },
    ...{ z0: z - d / 2 - besideM, z1: z + d / 2 + besideM },
  }));
  const ways = town.homes.flatMap(({ house }) => {
    const way = driveOf(data, house);
    return way ? [{ ...way, house }] : [];
  });
  const cut = (beds: Bed[], holes: readonly Bed[]): Bed[] =>
    holes.reduce((left, hole) => left.flatMap((b) => less(b, hole)), beds);
  const grounds = [
    ...town.homes.map((h) => box(lotAt(town, h), -halfX, halfX, back, h.frontM)),
    // The great big ones are off behind their own trees, and the loop past them is for plowing.
    ...town.others
      .filter((o) => !o.grand)
      .map((o) => {
        const [w, d] = [o.w / 2 + roundM, o.d / 2 + roundM];
        return box(lotAt(town, o), -w, w, -d, o.frontM);
      }),
  ];
  const all = {
    lawns: cut(grounds, [...roads, ...lots, ...ways.flatMap((w) => [w.drive, w.mouth])]),
    drives: ways.flatMap(({ house, drive }) => cut([{ ...drive, house }], roads)),
  };
  made.set(town, all);
  return all;
}

/** How a round part of something they drive stands to the nearest lawn: which way off it is, and how much room there's left (m). */
export interface Edge {
  nx: number;
  nz: number;
  /** Less than nothing when it's on it. */
  gapM: number;
}

/** Everything of it that a round thing is on, or nearly (`withinM`). `shut` is the house whose driveway isn't open yet. */
export function lawnBy(
  data: GameData,
  { x, z }: Spot,
  r: number,
  withinM: number,
  shut: string | null = null,
): Edge[] {
  const { lawns, drives } = lawnsOf(data);
  const reach = r + withinM;
  const out: Edge[] = [];
  const look = (b: Bed): void => {
    if (x < b.x0 - reach || x > b.x1 + reach || z < b.z0 - reach || z > b.z1 + reach) return;
    const [dx, dz] = [x - Math.min(b.x1, Math.max(b.x0, x)), z - Math.min(b.z1, Math.max(b.z0, z))];
    const far = Math.hypot(dx, dz);
    if (far > 1e-6) {
      if (far < reach) out.push({ nx: dx / far, nz: dz / far, gapM: far - r });
      return;
    }
    // Its middle's over the edge already, so it's whichever side is nearest.
    const sides = [
      { nx: -1, nz: 0, in: x - b.x0 },
      { nx: 1, nz: 0, in: b.x1 - x },
      { nx: 0, nz: -1, in: z - b.z0 },
      { nx: 0, nz: 1, in: b.z1 - z },
    ].sort((p, q) => p.in - q.in);
    const near = sides[0] as (typeof sides)[number];
    out.push({ nx: near.nx, nz: near.nz, gapM: -near.in - r });
  };
  for (const b of lawns) look(b);
  if (shut !== null) for (const b of drives) if (b.house === shut) look(b);
  return out;
}

/** Being up against somebody's lawn at the wheel: how long they've kept at it (s), and when they were last told. */
export interface Kerb {
  s: number;
  toldS: number;
}

/** This near the spot for a job they still have to park for, that goes first (m). */
const NEAR_M = 32;
/** Looks this far past the edge of anything for a lawn (m), and it's up against one this near (m). */
const LOOK_M = 4.5;
const TOUCH_M = 0.14;
/** It's only ever moved over this much in a tick (m). */
const OVER_M = 0.25;

/**
 * Keeps a round part of what they drive off everybody's lawn. It slows them over the last of the way, and stops them at the edge
 * with no bump, and only ever takes what's going towards it. Returns whether they're leaning on it.
 */
export function offLawn(
  state: GameState,
  data: GameData,
  m: Motor,
  at: Spot,
  r: number,
  dt: number,
): boolean {
  const { easeS, mostMps2 } = data.parking.lawn;
  const { town } = state;
  if (!town) return false;
  const { park } = town;
  let [leans, moved] = [false, { x: 0, z: 0 }];
  const [fx, fz] = [Math.sin(m.yaw), -Math.cos(m.yaw)];
  for (const { nx, nz, gapM } of town.solids.lawnBy(
    at,
    r,
    LOOK_M,
    park && !park.started ? park.to : null,
  )) {
    // The last one may have moved it clear of this.
    const gap = gapM + moved.x * nx + moved.z * nz;
    const into = -(m.vx * nx + m.vz * nz);
    // Gently, from as far off as it takes at this speed, and ever more slowly over the last of it.
    const most = Math.min(Math.max(0, gap) / easeS, Math.sqrt(1.6 * mostMps2 * Math.max(0, gap)));
    if (into > most) {
      const less = gap <= 0 ? into : Math.min(into - most, mostMps2 * dt);
      m.vx += nx * less;
      m.vz += nz * less;
    }
    if (gap < 0) {
      const by = Math.min(OVER_M, -gap);
      m.x += nx * by;
      m.z += nz * by;
      moved = { x: moved.x + nx * by, z: moved.z + nz * by };
    }
    const wants = m.gas * -(fx * nx + fz * nz);
    leans ||= gap < TOUCH_M && wants > 0.25;
  }
  return leans;
}

/** One tick at the wheel: they're told about the lawn once they've kept at it for a bit, and then not again for a good while. */
export function stepKerb(
  state: GameState,
  data: GameData,
  m: Motor,
  leans: boolean,
  dt: number,
): void {
  const { town } = state;
  if (!town) return;
  const { kerb } = town;
  kerb.s = leans ? kerb.s + dt : 0;
  const { tellS, againS } = data.parking;
  if (kerb.s < tellS || state.elapsedS - kerb.toldS < againS) return;
  kerb.toldS = state.elapsedS;
  // That's only worth saying with the spot right there to park in.
  const { park } = town;
  const near = park && Math.hypot(park.x - m.x, park.z - m.z) < NEAR_M;
  state.events.push({ type: 'keepOff', first: near === true && !park.started });
}
