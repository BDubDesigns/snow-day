import type { Box, GameData, Route } from '../data';
import type { RoadSnow } from './roadSnow';
import type { GameState } from './state';
import type { Spot } from './town';
import { pileReach } from './townSnow';

// The long drift that shuts the loop off. A blade can't shift it. The big blower chews a lane through it, and then either
// makes that wider or digs another, whichever they like. This looks how they're getting on.

type Pile = GameData['town']['closed'][number];

/** Getting nowhere against it for this long (s), they want telling what it takes. */
const LEANS_S = 1.2;
/** Less far than this is nowhere (m). */
const NOWHERE_M = 0.4;
/** This near all of it is through (0 to 1). */
const THROUGH = 0.995;

/** How they're doing at getting through it. */
export interface Dig {
  /** How wide the widest gap is in each row of it, one row for every corner of the road's snow (m). */
  readonly gaps: Float32Array;
  /** And how wide all of them come to, if there's more than one. */
  readonly sums: Float32Array;
  /** Which of those gets looked at next. */
  next: number;
  /** There's a way through for one car. */
  through: boolean;
  /** How long they've been up against it with the wrong thing on the front (s). */
  leansS: number;
  /** Where they were when they last got anywhere. */
  was: Spot | null;
}

const theDrift = ({ town }: GameData): Pile | undefined => town.closed.find((p) => p.gives);

/** The drift that a spot is at, if it's at one. */
export function driftAt(data: GameData, { x, z }: Spot): Pile | null {
  const p = theDrift(data);
  if (!p) return null;
  const { x: w, z: d } = pileReach(p);
  return Math.abs(x - p.x) < w + 1 && Math.abs(z - p.z) < d + 1 ? p : null;
}

export function newDig(data: GameData): Dig {
  const p = theDrift(data);
  const long = p ? (alongZ(p) ? p.d : p.w) : 0;
  const rows = Math.floor(long / data.plow.cellM) + 1;
  return {
    ...{ gaps: new Float32Array(rows), sums: new Float32Array(rows) },
    ...{ next: 0, through: false, leansS: 0, was: null },
  };
}

const alongZ = ({ faces }: Pile): boolean => faces === 'north' || faces === 'south';

/** Every gap there is in one row of it, from one side to the other: where each is, off the middle of the road (m). */
function gapsIn(p: Pile, roads: RoadSnow, row: number, halfM: number, overM: number): Gap[] {
  const { cell } = roads;
  const down = alongZ(p);
  const v = -(down ? p.d : p.w) / 2 + row * cell;
  const all: Gap[] = [];
  let on: Gap | null = null;
  for (let u = -halfM; u <= halfM + 1e-6; u += cell) {
    const high = down ? roads.heightAt(p.x + u, p.z + v) : roads.heightAt(p.x + v, p.z + u);
    if (high === null || high >= overM) on = null;
    else if (on) on.to = u;
    else all.push((on = { from: u, to: u }));
  }
  return all;
}

interface Gap {
  from: number;
  to: number;
}
const wideOf = ({ from, to }: Gap, cell: number): number => to - from + cell;

const shareOf = (all: Float32Array, wideM: number): number => {
  let sum = 0;
  for (const gap of all) sum += Math.min(1, gap / wideM);
  return all.length ? sum / all.length : 0;
};

/** How much of it is `wideM` clear, all the way through, in one lane or in several put together (0 to 1). */
export const dugShare = ({ sums }: Dig, wideM: number): number => shareOf(sums, wideM);

/** How far to either side of the middle of the road there's room to dig, which is from one gatepost to the other (m). */
const reachOf = ({ town }: GameData, { streets }: Route): number =>
  (town.grounds.find((g) => streets.includes(g.street))?.gapM ?? 7) / 2;

/** A truck that's stood in a lane swings out this far past the edge of it to turn (m). */
const ELBOW_M = 0.6;

/**
 * What has to come down once it's signed for, so the way in is clear for a plow: the road, and out past the
 * furthest lane on either side of it. Across the road, off the middle of the drift (m).
 */
export function wayIn(data: GameData, roads: RoadSnow, route: Route): (Box & Gap) | null {
  const p = theDrift(data);
  const { gate } = route;
  const street = data.town.streets.find((s) => route.streets.includes(s.id));
  if (!p || !gate || !street) return null;
  let [from, to] = [-street.halfM, street.halfM];
  const reach = reachOf(data, route);
  for (let row = newDig(data).gaps.length - 1; row >= 0; row--)
    for (const gap of gapsIn(p, roads, row, reach, gate.overM)) {
      if (wideOf(gap, roads.cell) < gate.leastM) continue;
      from = Math.max(-reach, Math.min(from, gap.from - ELBOW_M));
      to = Math.min(reach, Math.max(to, gap.to + ELBOW_M));
    }
  const { x: px, z: pz } = pileReach(p);
  const [mid, w] = [(from + to) / 2, to - from];
  return alongZ(p)
    ? { from, to, x: p.x + mid, z: p.z, w, d: pz * 2, h: p.h }
    : { from, to, x: p.x, z: p.z + mid, w: px * 2, d: w, h: p.h };
}

/** One tick: looks at a few more rows of it, and says so when there's a way through, and when it's good and wide. */
export function stepDrift(state: GameState, data: GameData, dt: number): void {
  const { town, motor, plow, thrower } = state;
  const roads = town?.snow.roads;
  const p = theDrift(data);
  const route = data.routes.find((r) => r.gate);
  const gate = route?.gate;
  if (!town || !p || !gate || !town.snow.drifted || town.opened || !motor) return;
  const at = driftAt(data, motor);
  const dig = (town.dig ??= newDig(data));
  if (!at) {
    dig.leansS = 0;
    return;
  }
  leans(state, dig, dt, plow !== null, thrower !== null);
  if (!thrower || !roads) return;
  const rows = dig.gaps.length;
  const { everyTicks } = data.routes[0] as Route;
  const reach = reachOf(data, route);
  for (let n = Math.ceil(rows / everyTicks); n > 0; n--) {
    const wide = gapsIn(p, roads, dig.next, reach, gate.overM).map((g) => wideOf(g, roads.cell));
    const most = Math.max(0, ...wide);
    dig.gaps[dig.next] = most;
    // A sliver's no use to anybody, however many of them there are.
    const sum = wide.reduce((all, w) => all + (w < gate.leastM ? 0 : w), 0);
    dig.sums[dig.next] = Math.max(most, sum);
    dig.next = (dig.next + 1) % rows;
  }
  if (state.ticks % everyTicks !== 0) return;
  if (!dig.through && shareOf(dig.gaps, gate.laneM) >= THROUGH) {
    dig.through = true;
    state.events.push({ type: 'through' });
  }
  if (dugShare(dig, gate.wideM) < gate.doneShare) return;
  town.opened = true;
  state.events.push({ type: 'opened' });
}

/** Up against it with a plow, or with nothing, they get told once what would do it. */
function leans(state: GameState, dig: Dig, dt: number, plow: boolean, thrower: boolean): void {
  const { motor: m } = state;
  if (thrower || !m?.on) return;
  // Pushing at it, the truck jogs back and forth, so it goes by how far it's really got.
  const near = dig.was && Math.hypot(m.x - dig.was.x, m.z - dig.was.z) < NOWHERE_M;
  if (!near) dig.was = { x: m.x, z: m.z };
  const nowhere = m.gas > 0.4 && near;
  const was = dig.leansS;
  dig.leansS = nowhere ? was + dt : was < LEANS_S ? 0 : was;
  if (was < LEANS_S && dig.leansS >= LEANS_S) state.events.push({ type: 'tooDeep', plow });
}
