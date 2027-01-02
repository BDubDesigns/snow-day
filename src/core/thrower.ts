import type { GameData, RideId } from '../data';
import type { Motor } from './drive';
import { driftAt } from './drift';
import { down, knockOff, offRoad, onFront, settleRoads } from './plow';
import type { BladeAt } from './roadSnow';
import type { GameState, Input } from './state';
import { type Spot, toYard } from './town';

/**
 * The big snowblower on the front of something they drive. It eats everything in its way down to the road, however high
 * that stands, at a pace the snow sets, and throws it off to one side out of a chute.
 */
export interface Thrower {
  /** What it's on, and how far ahead of the middle of that its mouth is (m). */
  readonly on: RideId;
  readonly aheadM: number;
  /** Whether they want it down and turning, and how far up it is (0 to 1). */
  down: boolean;
  up: number;
  /** Which way they want it to throw, and how far round the chute has got (radians from dead ahead). */
  way: -1 | 1;
  chute: number;
  /** How fast it lets them go (m/s), how hard it's working (0 to 1), and what's coming out of it (m³ a second). */
  mps: number;
  strain: number;
  flow: number;
  /** How high the snow stands in front of it (m), and how far what comes out goes (m). */
  high: number;
  farM: number;
  /** What it has eaten and not thrown yet (m³), how long till that goes (s), and what's in the air. */
  held: number;
  dueS: number;
  flying: { x: number; z: number; volume: number; inS: number }[];
  /** They're at the wheel behind it, and up against somebody's lawn with it. */
  manned: boolean;
  leans: boolean;
  /** How far it's gone while it was eating (m), and how much it's moved (m³). */
  went: number;
  moved: number;
  /** Where its mouth was a tick ago. */
  was: BladeAt | null;
  spent: { blade: boolean; left: boolean; right: boolean };
}

const RAD = Math.PI / 180;
/** Up this little, it's on the road. */
const ON_ROAD = 0.12;
/** It can't have gone this far in a tick, so somebody's moved the truck (m). */
const JUMP_M = 1.5;
/** How far ahead of its mouth the snow is weighed, and how far apart across that (m). */
const LOOK_M = [0.3, 0.6];
const ACROSS = [-0.42, -0.21, 0, 0.21, 0.42];
/** Less than this in front of it is nothing (m). */
const FILM_M = 0.03;
/** It can only be slowed down so hard (m/s²). */
const SLOWS = 12;
/** Snow is got ready for it this far round where it is, and where it throws to (m). */
const READY_M = 18;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function newThrower(data: GameData, on: RideId): Thrower {
  const mount = data.thrower.mounts[on];
  if (!mount) throw new Error(`There is no blower made for the ${on}`);
  return {
    ...{ on, aheadM: mount.aheadM, down: false, up: 1 },
    ...{ way: 1, chute: data.thrower.chute.aroundDeg * RAD },
    ...{ mps: data.thrower.pace.mps, strain: 0, flow: 0, high: 0, farM: 0 },
    ...{ held: 0, dueS: 0, flying: [], manned: false, leans: false, went: 0, moved: 0, was: null },
    spent: { blade: true, left: true, right: true },
  };
}

/** Where its mouth is on the ground of the town. */
export function mouthAt(
  m: Pick<Motor, 'x' | 'z' | 'yaw'>,
  { aheadM }: Pick<Thrower, 'aheadM'>,
): BladeAt {
  return { x: m.x + Math.sin(m.yaw) * aheadM, z: m.z - Math.cos(m.yaw) * aheadM, yaw: m.yaw };
}

/** Where the snow leaves the chute, and the way it goes, with the blower up as far as it is. */
export function chuteAt(
  { thrower: { chute, liftsM } }: GameData,
  m: Pick<Motor, 'x' | 'y' | 'z' | 'yaw'>,
  t: Thrower,
): Spot & { y: number; yaw: number } {
  const [s, c] = [Math.sin(m.yaw), Math.cos(m.yaw)];
  const on = t.aheadM - chute.backM;
  const yaw = m.yaw + t.chute;
  return { x: m.x + s * on, y: chute.upM + t.up * liftsM, z: m.z - c * on, yaw };
}

/** Everything it does in one tick, once whatever it's on has moved. */
export function stepThrower(state: GameState, data: GameData, input: Input, dt: number): void {
  const { thrower: t, town } = state;
  const m = onFront(state, t);
  if (!t || !m || !town) return;
  const { w, leavesM, stands } = data.thrower;
  const works = t.up <= ON_ROAD;
  settleRoads(state, data, m, stands, t.was && works ? { ...t.was, w } : null, t.aheadM);
  if (m.on && !t.manned) state.events.push({ type: 'throwerReady', down: t.down });
  t.manned = m.on;
  steer(state, data, input, m, t, dt);
  if (m.on) {
    // Turning, it goes into any snow there is, and up it stops where the truck would.
    t.leans = knockOff(state, data, m, mouthAt(m, t), w, dt, works);
    readyFor(state, data, m, t);
  }
  land(state, data, t, dt);
  const at = mouthAt(m, t);
  const { was } = t;
  t.was = at;
  const speed = m.vx * Math.sin(m.yaw) - m.vz * Math.cos(m.yaw);
  const soon = 1 - Math.exp(-6 * dt);
  let took = 0;
  if (was && works && speed > 0.02 && Math.hypot(at.x - was.x, at.z - was.z) < JUMP_M) {
    took = offRoad(state, data, { w, leavesM }, was, at);
    if (took > 0) t.went += speed * dt;
  }
  t.moved += took;
  t.held += took;
  t.flow += (took / dt - t.flow) * soon;
  if (works && m.on) pace(state, data, m, t, at, dt);
  else t.strain *= 1 - soon;
  settleRoads(state, data, m, null, null, 0);
  throwOut(state, data, m, t, dt);
}

/** Up or down, and the chute round to the other side, as they ask. */
function steer(
  state: GameState,
  data: GameData,
  input: Input,
  m: Motor,
  t: Thrower,
  dt: number,
): void {
  const { liftS, chute } = data.thrower;
  const pressed = (which: keyof Thrower['spent'], held: boolean): boolean => {
    const fresh = held && !t.spent[which] && m.on;
    t.spent[which] = held;
    return fresh;
  };
  if (pressed('blade', input.blade)) {
    t.down = !t.down;
    state.events.push({ type: 'intake', down: t.down });
  }
  const [left, right] = [pressed('left', input.bladeLeft), pressed('right', input.bladeRight)];
  const way = left ? -1 : right ? 1 : t.way;
  if (way !== t.way) {
    t.way = way;
    state.events.push({ type: 'spout', way });
  }
  const most = chute.swingDegPerS * RAD * dt;
  t.chute += clamp(way * chute.aroundDeg * RAD - t.chute, -most, most);
  t.up = clamp(t.up + ((t.down ? -1 : 1) * dt) / liftS, 0, 1);
}

/** How heavy the snow is there (kg/m³): what's drifted is old, and packed by the wind. */
function weighs(state: GameState, data: GameData, at: Spot): number {
  const { kgPerM3 } = state.snow.storm;
  const { drift } = data.thrower;
  if (!state.town?.snow.shut || !driftAt(data, at)) return kgPerM3;
  return kgPerM3 * drift.fresh + drift.kgPerM3 * (1 - drift.fresh);
}

/** What stands in front of it sets how fast they can go. The engine bogs down in the deep parts, and picks up again. */
function pace(
  state: GameState,
  data: GameData,
  m: Motor,
  t: Thrower,
  at: BladeAt,
  dt: number,
): void {
  const { town, snow } = state;
  if (!town) return;
  const { w, pace: p } = data.thrower;
  const [s, c] = [Math.sin(at.yaw), Math.cos(at.yaw)];
  let sum = 0;
  for (const ahead of LOOK_M)
    for (const along of ACROSS) {
      const [x, z] = [at.x + c * along * w + s * ahead, at.z + s * along * w - c * ahead];
      const high = town.snow.yards(x, z) ?? town.snow.at(snow.under, x, z).deep;
      sum += Math.max(0, high - FILM_M);
    }
  t.high = sum / (LOOK_M.length * ACROSS.length);
  const kg = t.high * w * weighs(state, data, at);
  const want = Math.max(p.creepMps, p.mps / (1 + (kg / p.halfKg) ** p.hardness));
  t.mps += (want - t.mps) * (1 - Math.exp(-dt / p.easeS));
  const works = t.flow > 0.02 ? 1 - want / p.mps : 0;
  t.strain += (clamp(works, 0, 1) - t.strain) * (1 - Math.exp(-5 * dt));
  if (t.high < FILM_M) return;
  const speed = m.vx * s - m.vz * c;
  if (speed <= t.mps) return;
  const slower = Math.min(speed - t.mps, SLOWS * dt);
  m.vx -= s * slower;
  m.vz += c * slower;
}

/** How far it throws snow like this (m). */
function throwsTo(state: GameState, data: GameData, at: Spot): number {
  const { farM, halfKgPerM3 } = data.thrower.out;
  return farM / (1 + (weighs(state, data, at) / halfKgPerM3) ** 2);
}

/** Another lump of it leaves the chute, as often as they're due. */
function throwOut(state: GameState, data: GameData, m: Motor, t: Thrower, dt: number): void {
  const { out } = data.thrower;
  const from = chuteAt(data, m, t);
  t.farM = throwsTo(state, data, mouthAt(m, t));
  t.dueS -= dt;
  if (t.held < 1e-6 || t.dueS > 0) return;
  t.dueS = out.everyS;
  const { rng } = state;
  const far = t.farM * rng.range(0.84, 1.08);
  const aside = rng.range(-1, 1) * out.scatterM;
  t.flying.push({
    x: from.x + Math.sin(from.yaw) * far + Math.cos(from.yaw) * aside,
    z: from.z - Math.cos(from.yaw) * far + Math.sin(from.yaw) * aside,
    volume: t.held * out.packs,
    inS: out.flightS + out.flightPerM * far,
  });
  t.held = 0;
}

/** What's been in the air for long enough comes down, on the snow by the road or in somebody's yard. */
function land(state: GameState, data: GameData, t: Thrower, dt: number): void {
  for (const f of t.flying) f.inS -= dt;
  while (t.flying[0] && t.flying[0].inS <= 0) {
    const { x, z, volume } = t.flying.shift() as Thrower['flying'][number];
    down(state, data, { x, z }, data.thrower.out.wideM, volume);
  }
}

/** Gets the snow ready where it's headed, and where it's throwing, so there's no hitch when that's first touched. */
function readyFor(state: GameState, data: GameData, m: Motor, t: Thrower): void {
  const roads = state.town?.snow.roads;
  if (!roads) return;
  const { x, z, yaw } = chuteAt(data, m, t);
  const far = data.thrower.out.farM * (state.ticks % 2 ? 1 : 0);
  roads.ready(x + Math.sin(yaw) * far, z - Math.cos(yaw) * far, far ? READY_M / 2 : READY_M);
}

/** Where its mouth is in the yard they're in, for anything that's told in those metres. */
export function mouthIn(state: GameState): Spot | null {
  const { thrower: t, town } = state;
  const m = onFront(state, t);
  return t && m && town ? toYard(town.place, mouthAt(m, t)) : null;
}
