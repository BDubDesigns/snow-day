import type { GameData, Route } from '../data';
import type { RoadSnow } from './roadSnow';
import type { GameState } from './state';
import type { Spot } from './town';
import { pileReach } from './townSnow';

// The long drift that shuts the loop off. A blade can't shift it. The big blower chews a lane through it, once in and
// once more beside that to make it wide enough, and this looks how they're getting on.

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
  return { gaps: new Float32Array(rows), next: 0, through: false, leansS: 0, was: null };
}

const alongZ = ({ faces }: Pile): boolean => faces === 'north' || faces === 'south';

/** The widest gap there is in one row of it, on the road (m). */
function gapIn(p: Pile, roads: RoadSnow, row: number, halfM: number, overM: number): number {
  const { cell } = roads;
  const down = alongZ(p);
  const v = -(down ? p.d : p.w) / 2 + row * cell;
  let [run, most] = [0, 0];
  for (let u = -halfM; u <= halfM; u += cell) {
    const high = down ? roads.heightAt(p.x + u, p.z + v) : roads.heightAt(p.x + v, p.z + u);
    run = high !== null && high < overM ? run + cell : 0;
    most = Math.max(most, run);
  }
  return most;
}

/** How much of it is `wideM` clear, all the way through (0 to 1). */
export function dugShare({ gaps }: Dig, wideM: number): number {
  let sum = 0;
  for (const gap of gaps) sum += Math.min(1, gap / wideM);
  return gaps.length ? sum / gaps.length : 0;
}

/** How far to either side of the middle of the road it looks for a way through (m). */
const LOOKS_M = 3.4;

/** One tick: looks at a few more rows of it, and says so when there's a way through, and when it's good and wide. */
export function stepDrift(state: GameState, data: GameData, dt: number): void {
  const { town, motor, plow, thrower } = state;
  const roads = town?.snow.roads;
  const p = theDrift(data);
  const gate = data.routes.find((r) => r.gate)?.gate;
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
  for (let n = Math.ceil(rows / everyTicks); n > 0; n--) {
    dig.gaps[dig.next] = gapIn(p, roads, dig.next, LOOKS_M, gate.overM);
    dig.next = (dig.next + 1) % rows;
  }
  if (state.ticks % everyTicks !== 0) return;
  if (!dig.through && dugShare(dig, gate.laneM) >= THROUGH) {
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
