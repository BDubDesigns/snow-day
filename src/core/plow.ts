import type { GameData, PlowMount, RideId } from '../data';
import { type Motor, rideOf } from './drive';
import { houseIn } from './house';
import { throughFence } from './farms';
import { offLawn } from './lawns';
import type { BladeAt, Whose } from './roadSnow';
import { yardAt } from './roam';
import { level, meet, type Side } from './seam';
import type { GameState, Input } from './state';
import { type Place, placeOf, type Spot, toYard } from './town';

/**
 * A blade on the front of something they drive. It takes the snow in its way, which rolls along it to the side
 * it's angled to and off the end, and all that's still in front of it holds them back.
 */
export interface Plow {
  /** What it's on, where it goes on that, and how heavy that is. */
  readonly on: RideId;
  readonly mount: PlowMount;
  /** Whether they want it down, and how far up it is (0 to 1). */
  down: boolean;
  up: number;
  /** Which way they want it to throw: left (-1), straight ahead or right (1). And how far round it is (radians). */
  way: -1 | 0 | 1;
  angle: number;
  /** What's in front of each piece of it, from its left end (m³, as it lies packed there). */
  readonly load: Float32Array;
  /** How heavy all of that is (kg), and how hard it's holding them back (m/s²). */
  kg: number;
  holds: number;
  /** How much is coming off the road, and rolling off the left end and the right (m³ a second). */
  takes: number;
  off: [number, number];
  /** How far out from the middle of the blade that comes down, at each end (m). */
  lands: [number, number];
  /** How long it's been getting nowhere (s), and whether they've been told. */
  stuckS: number;
  stuck: boolean;
  /** They're at the wheel behind it, and up against somebody's lawn with it. */
  manned: boolean;
  leans: boolean;
  /** How far it's been pushed while it was down (m), and how much it's moved (m³). */
  went: number;
  moved: number;
  /** Where it was a tick ago. */
  was: BladeAt | null;
  /** They have to let go of a button before it does anything again. */
  spent: { blade: boolean; left: boolean; right: boolean };
}

/** Puts one on, up and out of the way. The curb's on the right, so that's where it throws to begin with. */
export function newPlow(data: GameData, on: RideId): Plow {
  const mount = data.plow.mounts[on];
  if (!mount) throw new Error(`There is no blade made for the ${on}`);
  return {
    ...{ on, mount },
    down: false,
    up: 1,
    way: 1,
    angle: (data.plow.blade.angleDeg * Math.PI) / 180,
    load: new Float32Array(data.plow.blade.pieces),
    ...{
      kg: 0,
      holds: 0,
      takes: 0,
      off: [0, 0],
      lands: [0, 0],
      stuckS: 0,
      stuck: false,
      went: 0,
      moved: 0,
    },
    manned: false,
    leans: false,
    was: null,
    spent: { blade: true, left: true, right: true },
  };
}

/** Up this little, its edge is on the road. */
const ON_ROAD = 0.12;
/** Snow goes along an angled blade at least as if they were doing this, once they're moving at all (m/s). */
const TUMBLES_MPS = 3;
/** Turned any less than this, it isn't throwing to a side (radians). */
const SQUARE = 0.2;
/** It's pushed back to a bit less steep than it could stand, so none comes off it after. */
const LEANS = 0.9;
/** Backing off any faster than this leaves the load behind (m/s). */
const BACKS_MPS = 0.12;
/** It can't have been pushed this far in a tick, so somebody's moved the car (m). */
const JUMP_M = 1.5;
/** How packed what it leaves in a yard is (0 to 1). */
const PACKED = 0.8;
/** How far ahead snow is got ready for it (m). */
const AHEAD_M = 20;
/** How far in from its ends it's kept out of things, and how far off them (m). */
const KEEPS = { inM: 0.15, r: 0.16 };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Everything there's a blade made for. */
export const plowRides = ({ plow }: GameData): RideId[] => Object.keys(plow.mounts) as RideId[];

/** What something's on the front of, wherever that's been left, or null if it isn't in the town. */
export function onFront(
  { motor, others }: Pick<GameState, 'motor' | 'others'>,
  gear: { on: RideId } | null,
): Motor | null {
  if (!gear) return null;
  return motor?.is === gear.on ? motor : (others.find((m) => m.is === gear.on) ?? null);
}

/** The same for the blade. */
export const wearsPlow = (state: GameState): Motor | null => onFront(state, state.plow);

/** Where the blade is on the ground of the town. */
export function bladeAt(m: Pick<Motor, 'x' | 'z' | 'yaw'>, plow: Plow): BladeAt {
  const { aheadM } = plow.mount;
  return {
    x: m.x + Math.sin(m.yaw) * aheadM,
    z: m.z - Math.cos(m.yaw) * aheadM,
    yaw: m.yaw + plow.angle,
  };
}

/** A spot by the blade: this far along it from its middle, to the right, and this far out in front of it (m). */
function by(at: BladeAt, along: number, ahead: number): Spot {
  const [s, c] = [Math.sin(at.yaw), Math.cos(at.yaw)];
  return { x: at.x + c * along + s * ahead, z: at.z + s * along - c * ahead };
}

/** How high the snow stands in front of one piece of it (m). */
export function pileHigh({ plow: { slope, blade } }: GameData, volume: number): number {
  return Math.sqrt((2 * slope * Math.max(0, volume)) / (blade.w / blade.pieces));
}

/**
 * What's too steep on the roads slides, with something this wide on the front of what they drive (`holds`) in its way, and
 * cut edges standing as steep as `stands`. The roads and the yards beside them are kept level where they meet. Without
 * `stands` it's only that, after whatever's on the front has been through both of them.
 */
export function settleRoads(
  state: GameState,
  data: GameData,
  m: Motor,
  stands: number | null,
  holds: (BladeAt & { w: number }) | null,
  aheadM: number,
): void {
  const { town } = state;
  if (!town) return;
  const { roads } = town.snow;
  const its = whose(state, data);
  const sides = sidesOf(state, town);
  if (stands === null) {
    if (roads) level(sides, roads, its, m, false);
    return;
  }
  // A bank beside them leans on whatever they're driving, and only comes down on the lane once that's gone by.
  const beside = holds && {
    ...{ x: m.x, z: m.z, yaw: m.yaw },
    ...{ w: rideOf(data, m.is).w, long: aheadM * 2 },
  };
  roads?.settle(state.snow.under, its, stands, holds, beside);
  if (roads) level(sides, roads, its, m, true);
  for (const { snow } of town.kept.values()) if (snow.plowed) snow.settle();
  meet(sides);
}

/** Everything the blade does in one tick, once whatever it's on has moved. */
export function stepPlow(state: GameState, data: GameData, input: Input, dt: number): void {
  const { plow, town } = state;
  const m = wearsPlow(state);
  if (!m || !plow || !town) return;
  const { w } = data.plow.blade;
  const holds = plow.was && plow.up <= ON_ROAD ? { ...plow.was, w } : null;
  settleRoads(state, data, m, data.plow.off.stands, holds, plow.mount.aheadM);
  plow.takes = plow.off[0] = plow.off[1] = 0;
  if (m.on && !plow.manned) state.events.push({ type: 'plowReady', down: plow.down });
  plow.manned = m.on;
  steer(state, data, input, m, plow, dt);
  if (m.on) {
    plow.leans = knockOff(state, data, m, bladeAt(m, plow), data.plow.blade.w, dt);
    const ahead = m.vx * 0.8;
    town.snow.roads?.ready(m.x + ahead, m.z + m.vz * 0.8, AHEAD_M);
  }
  const at = bladeAt(m, plow);
  const was = plow.was;
  plow.was = at;
  if (!was || Math.hypot(at.x - was.x, at.z - was.z) > JUMP_M) {
    plow.load.fill(0);
    weigh(state, data, plow);
    return;
  }
  const speed = m.vx * Math.sin(m.yaw) - m.vz * Math.cos(m.yaw);
  if (plow.up > ON_ROAD || speed < -BACKS_MPS) leave(state, data, plow, was);
  else {
    if (speed > 0.02) {
      const leans = lean(state, data, plow, was, at, speed);
      plow.takes = (take(state, data, plow, was, at) + leans) / dt;
      plow.moved += plow.takes * dt;
      plow.went += speed * dt;
    }
    roll(state, data, plow, at, Math.max(0, speed), dt);
    brace(state, data, at);
  }
  // The blade itself has been through both of them, so there's nothing to hand over for that.
  settleRoads(state, data, m, null, null, 0);
  // Where two yards meet, neither may go on leaning on snow that the blade has just taken from the other.
  if (plow.takes > 0) meet(sidesOf(state, town), true);
  weigh(state, data, plow);
  if (m.on) hold(state, data, m, plow, speed, dt);
}

/** Every yard in town there's snow for, and where each one is. */
function sidesOf({ snow }: GameState, town: NonNullable<GameState['town']>): Side[] {
  const rest = [...town.kept.values()].map((k) => ({
    snow: k.snow,
    place: placeOf(k.data, houseIn(k.data).id),
  }));
  return [{ snow, place: town.place }, ...rest];
}

/** Up or down, and round to one side or the other, as they ask. */
function steer(
  state: GameState,
  data: GameData,
  input: Input,
  m: Motor,
  plow: Plow,
  dt: number,
): void {
  const { angleDeg, swingDegPerS, liftS } = data.plow.blade;
  const pressed = (which: keyof Plow['spent'], held: boolean): boolean => {
    const fresh = held && !plow.spent[which] && m.on;
    plow.spent[which] = held;
    return fresh;
  };
  if (pressed('blade', input.blade)) {
    plow.down = !plow.down;
    state.events.push({ type: 'blade', down: plow.down });
  }
  const over =
    Number(pressed('right', input.bladeRight)) - Number(pressed('left', input.bladeLeft));
  const way = clamp(plow.way + over, -1, 1) as Plow['way'];
  if (way !== plow.way) {
    plow.way = way;
    state.events.push({ type: 'angle', way });
  }
  const want = (way * angleDeg * Math.PI) / 180;
  const most = ((swingDegPerS * Math.PI) / 180) * dt;
  plow.angle += clamp(want - plow.angle, -most, most);
  plow.up = clamp(plow.up + ((plow.down ? -1 : 1) * dt) / liftS, 0, 1);
}

/** Takes what's in the way between where it was and where it is, onto the blade. */
function take(state: GameState, data: GameData, plow: Plow, was: BladeAt, at: BladeAt): number {
  const { blade, packs } = data.plow;
  const { load } = plow;
  const n = load.length;
  let all = 0;
  const put = (volume: number, along: number): void => {
    const piece = clamp(Math.floor((along + 0.5) * n), 0, n - 1);
    load[piece] = (load[piece] as number) + volume;
    all += volume;
  };
  offRoad(state, data, blade, was, at, (volume, along, moved, wide) => {
    if (!wide) {
      put(moved ? volume : volume * packs, along);
      return;
    }
    for (let i = 0; i < n; i++) put((volume * packs) / n, along + ((i + 0.5) / n - 0.5) * wide);
  });
  return all;
}

/**
 * Takes all there is between two places down to `leavesM`, `w` wide, off the road and out of any yard it reaches. `each`
 * gets what came off (m³), how far along that was (-0.5 to 0.5), and whether it had been moved before. What's out of a
 * yard comes all at once, spread over this much of the width (`wide`). Returns how much it was (m³).
 */
export function offRoad(
  state: GameState,
  data: GameData,
  { w, leavesM }: { w: number; leavesM: number },
  was: BladeAt,
  at: BladeAt,
  each?: (volume: number, along: number, moved: boolean, wide: number) => void,
): number {
  let all = 0;
  state.town?.snow.roads?.scrape(
    was,
    at,
    w,
    leavesM,
    whose(state, data),
    (volume, along, moved) => {
      all += volume;
      each?.(volume, along, moved, 0);
    },
  );
  for (const { snow, place } of yardsAt(state, w, was, at)) {
    const yaw = at.yaw + turnOf(place);
    const took = snow.shave(
      toYard(place, was),
      toYard(place, at),
      yaw,
      w,
      leavesM,
      Infinity,
      false,
    );
    if (took <= 0) continue;
    snow.plowed = true;
    all += took;
    // It says which side of the blade that was on, so it goes on as much of it as that leaves.
    const { side } = snow.took;
    each?.(took, side / 2, false, 1 - Math.abs(side));
  }
  return all;
}

/**
 * The end that throws leans on the bank beside it, and shoves over whatever's too steep to stay up there. Cut off
 * sheer, it'd come down on the lane as soon as they'd gone by. A yard's own snow stands up well enough without.
 */
function lean(
  state: GameState,
  data: GameData,
  plow: Plow,
  was: BladeAt,
  at: BladeAt,
  speed: number,
): number {
  const { blade, off, packs } = data.plow;
  const roads = state.town?.snow.roads;
  if (!roads || Math.abs(plow.angle) < SQUARE) return 0;
  const end = plow.angle > 0 ? 1 : 0;
  const s = end ? 1 : -1;
  const w = off.leanM;
  const beside = (b: BladeAt): BladeAt => ({ ...by(b, ((blade.w + w) / 2) * s, 0), yaw: b.yaw });
  let all = 0;
  roads.scrape(
    beside(was),
    beside(at),
    w,
    // As high as it can stand that far out from the lane.
    (along) => blade.leavesM + (along * s + 0.5) * w * off.cut * LEANS,
    whose(state, data),
    (volume, _, moved) => {
      all += moved ? volume : volume * packs;
    },
  );
  if (all <= 0) return 0;
  const past = blade.w / 2 + w + pastBank(state, at, end, data, speed);
  down(state, data, by(at, past * s, 0.1), off.wideM, all);
  return all;
}

/** How far apart along the blade it looks for whose yard it's in (m). */
const FEEL_M = 0.25;

/** Every yard any of the blade is in, in any of these places. It may only just catch the corner of one. */
function yardsAt(state: GameState, w: number, ...places: BladeAt[]): Yard[] {
  const found: Yard[] = [];
  const n = Math.ceil(w / FEEL_M);
  for (const at of places)
    for (let i = 0; i <= n; i++) {
      const yard = yardAt(state, by(at, (i / n - 0.5) * w, 0));
      if (yard && !found.some((y) => y.snow === yard.snow)) found.push(yard);
    }
  return found;
}
type Yard = NonNullable<ReturnType<typeof yardAt>>;

/** Nothing that's ahead of the blade slides through it in a yard, either. */
function brace(state: GameState, { plow: { blade } }: GameData, at: BladeAt): void {
  for (const { snow, place } of yardsAt(state, blade.w, at))
    snow.brace(toYard(place, at), at.yaw + turnOf(place), blade.w, THICK_M / 2);
}

const turnOf = ({ faces }: Place): number => Math.atan2(faces.x, faces.z);

/** What's in front of it works its way along to the end that's further back, and off it. */
function roll(
  state: GameState,
  data: GameData,
  plow: Plow,
  at: BladeAt,
  speed: number,
  dt: number,
): void {
  const { blade, rolls, spillsAt, spillPerS, off } = data.plow;
  const { load } = plow;
  const n = load.length;
  const each = blade.w / n;
  // Shares of a piece that go on to the next in this tick, to the right.
  // Up against a tall bank they only crawl, and what's piled up still tumbles off the end about as quickly.
  const tumbles = Math.max(speed, Math.min(TUMBLES_MPS, speed * 3));
  const over = clamp((tumbles * Math.sin(plow.angle) * rolls * dt) / each, -0.9, 0.9);
  const moving = Math.min(1, speed / 1.2);
  const gone: [number, number] = [0, 0];
  if (over !== 0) {
    const right = over > 0;
    const share = Math.abs(over);
    for (let i = 0; i < n; i++) {
      // From the far end back, so nothing goes on twice.
      const from = right ? n - 1 - i : i;
      const goes = (load[from] as number) * share;
      load[from] = (load[from] as number) - goes;
      const to = from + (right ? 1 : -1);
      if (to >= 0 && to < n) load[to] = (load[to] as number) + goes;
      else gone[right ? 1 : 0] += goes;
    }
  }
  // A heap levels itself out along the blade, and too high a one spills round both ends.
  for (let i = 0; i < n - 1; i++) {
    const by2 = ((load[i] as number) - (load[i + 1] as number)) * Math.min(0.45, 26 * moving * dt);
    load[i] = (load[i] as number) - by2;
    load[i + 1] = (load[i + 1] as number) + by2;
  }
  for (const end of [0, 1] as const) {
    const i = end ? n - 1 : 0;
    const past = pileHigh(data, load[i] as number) / (blade.h * spillsAt) - 1;
    if (past <= 0) continue;
    const goes = (load[i] as number) * Math.min(0.5, past * spillPerS * moving * dt);
    load[i] = (load[i] as number) - goes;
    gone[end] += goes;
  }
  for (const end of [0, 1] as const) {
    if (gone[end] <= 1e-7) continue;
    plow.off[end] = gone[end] / dt;
    const past =
      blade.w / 2 + off.pastM + off.perMps * speed + pastBank(state, at, end, data, speed);
    plow.lands[end] = past;
    down(
      state,
      data,
      by(at, end ? past : -past, 0.1),
      off.wideM + off.perMps * speed * 0.4,
      gone[end],
    );
  }
}

/**
 * How much further over it comes down, with a bank there already (m). It tumbles over the top and down the far
 * side, or it'd slide back under their wheels.
 */
function pastBank(
  state: GameState,
  at: BladeAt,
  end: 0 | 1,
  data: GameData,
  speed: number,
): number {
  const { town, snow } = state;
  const { blade, off } = data.plow;
  if (!town) return 0;
  const from = blade.w / 2 + off.pastM + off.perMps * speed;
  let on = 0;
  for (; on < off.overM; on += 0.15) {
    const { x, z } = by(at, (from + on) * (end ? 1 : -1), 0.1);
    const lies = town.snow.yards(x, z) ?? town.snow.at(snow.under, x, z).deep;
    if (lies < (on ? 0.1 : off.bankM) + on * snow.under.slopeLoose) break;
  }
  return on;
}

/** Snow comes to rest on the road, or in whoever's yard that is. */
export function down(
  state: GameState,
  data: GameData,
  at: Spot,
  wide: number,
  volume: number,
): void {
  const yard = yardAt(state, at);
  if (yard) {
    const { snow } = yard;
    // Packed snow stands lower there than there is of it.
    const stands = 1 - snow.under.packSquash * PACKED;
    snow.add(yard.at.x, yard.at.z, wide, volume / stands, 0, PACKED);
    snow.plowed = true;
    return;
  }
  state.town?.snow.roads?.drop(at.x, at.z, wide, volume, whose(state, data));
}

/** It's come up, or they've backed off, and all that was in front of it stays where it was. */
function leave(state: GameState, data: GameData, plow: Plow, at: BladeAt): void {
  const { load } = plow;
  const { w } = data.plow.blade;
  // A few pieces together, so it doesn't take longer than the push did.
  const some = 3;
  for (let i = 0; i < load.length; i += some) {
    const part = load.subarray(i, i + some);
    const volume = part.reduce((sum, v) => sum + v, 0);
    if (volume <= 1e-6) continue;
    const along = ((i + part.length / 2) / load.length - 0.5) * w;
    const high = pileHigh(data, volume / part.length);
    down(state, data, by(at, along, 0.15 + high * 0.45), 0.24 + high * 0.35, volume);
  }
  load.fill(0);
}

function weigh(state: GameState, data: GameData, plow: Plow): void {
  const all = plow.load.reduce((sum, v) => sum + v, 0);
  plow.kg = (all * state.snow.storm.kgPerM3) / data.plow.packs;
}

/** The load, throwing it aside and the road itself all hold back whatever's pushing. */
function hold(
  state: GameState,
  data: GameData,
  m: Motor,
  plow: Plow,
  speed: number,
  dt: number,
): void {
  const { drag, stuck, packs } = data.plow;
  const onRoad = plow.up <= ON_ROAD;
  // On a blade that's angled, what's past a full load slides along it and off the end, and hardly holds them back.
  const share = Math.min(1, Math.abs(plow.angle) / ((data.plow.blade.angleDeg * Math.PI) / 180));
  const past = Math.max(0, plow.kg - drag.fullKg);
  const pushed = plow.kg - past * drag.angledEases * share;
  const kgPerS = (plow.takes * state.snow.storm.kgPerM3) / packs;
  plow.holds = onRoad
    ? (drag.scrape + (pushed / 100) * drag.per100kg + (kgPerS * drag.throwing * speed) / 10) /
      plow.mount.heavy
    : 0;
  // Still in deep snow itself, it can only crawl. What it could push on a clear road doesn't stop it there.
  const { pullMps2, deep } = rideOf(data, m.is).goes;
  if (m.deep > 0 && speed < deep.creepMps && plow.holds < pullMps2 * 0.9)
    plow.holds = Math.min(plow.holds, deep.creepMps2 * 0.55);
  const [fx, fz] = [Math.sin(m.yaw), -Math.cos(m.yaw)];
  if (speed > 0) {
    const slower = Math.min(speed, plow.holds * dt);
    m.vx -= fx * slower;
    m.vz -= fz * slower;
  }
  const going = m.gas > 0.4 && !m.slide;
  const nowhere = onRoad && going && speed < stuck.mps && plow.kg > 0;
  plow.stuckS = nowhere ? plow.stuckS + dt : 0;
  if (plow.stuckS > stuck.s && !plow.stuck) {
    plow.stuck = true;
    state.events.push({ type: 'plowStuck', kg: plow.kg });
  } else if (plow.stuck && (plow.kg < 1 || speed > stuck.mps * 3)) plow.stuck = false;
}

/**
 * Whatever's on the front, this wide and there, stops at things too, further out than the bumper does. One that `digs`
 * isn't stopped by snow, however deep that is. Returns whether it's up against somebody's lawn.
 */
export function knockOff(
  state: GameState,
  data: GameData,
  m: Motor,
  at: BladeAt,
  w: number,
  dt: number,
  digs = false,
): boolean {
  const { solids, place } = state.town as NonNullable<GameState['town']>;
  const half = w / 2 - KEEPS.inM;
  // It's been moved over for one end of it by the time the next is looked at.
  const from = { x: m.x, z: m.z };
  const end = (along: number): Spot =>
    by({ ...at, x: at.x + m.x - from.x, z: at.z + m.z - from.z }, along, 0);
  let leans = false;
  for (const along of [-half, 0, half]) {
    throughFence(state, data, m, end(along), KEEPS.r);
    leans = offLawn(state, data, m, end(along), KEEPS.r, dt) || leans;
    const { x, z } = end(along);
    const kept = solids.keepOut(x, z, KEEPS.r, undefined, digs);
    const [dx, dz] = [kept.x - x, kept.z - z];
    const off = Math.hypot(dx, dz);
    if (off < 1e-5) continue;
    m.x += dx;
    m.z += dz;
    const [nx, nz] = [dx / off, dz / off];
    const into = m.vx * nx + m.vz * nz;
    if (into >= 0) continue;
    m.vx -= nx * into;
    m.vz -= nz * into;
    if (into < -1.2)
      state.events.push({ type: 'knock', speed: -into, ...toYard(place, { x, z }), y: m.y + 0.4 });
  }
  return leans;
}

/** How thick a blade is to somebody on foot (m). */
const THICK_M = 0.3;

/** How far the big blower goes back from its mouth (m). */
const BLOWER_M = 1.1;

/** Keeps a round body out of whatever's on the front of a truck, when nobody's driving it. */
export function besideFront(state: GameState, data: GameData, at: Spot, r: number): Spot {
  const { plow, thrower } = state;
  const m = onFront(state, plow ?? thrower);
  if (!m || m.on) return at;
  if (plow) return besideThick(bladeAt(m, plow), data.plow.blade.w, THICK_M, at, r);
  if (!thrower) return at;
  const on = thrower.aheadM - BLOWER_M / 2;
  const middle = { x: m.x + Math.sin(m.yaw) * on, z: m.z - Math.cos(m.yaw) * on, yaw: m.yaw };
  return besideThick(middle, data.thrower.w, BLOWER_M, at, r);
}

function besideThick(b: BladeAt, w: number, thick: number, at: Spot, r: number): Spot {
  const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
  const [dx, dz] = [at.x - b.x, at.z - b.z];
  const [along, ahead] = [dx * c + dz * s, dx * s - dz * c];
  const [ends, front] = [w / 2 + r - Math.abs(along), thick / 2 + r - Math.abs(ahead)];
  if (ends <= 0 || front <= 0) return at;
  return front <= ends
    ? by(b, along, Math.sign(ahead || 1) * (thick / 2 + r))
    : by(b, Math.sign(along || 1) * (w / 2 + r), ahead);
}

/** Which corners of the road's snow are its own, and which only meet a yard's. */
export function whose(state: GameState, { plow: { cellM } }: GameData): Whose {
  const inYard = (x: number, z: number): boolean => yardAt(state, { x, z }) !== null;
  return (x, z) => {
    if (!inYard(x, z)) return 'road';
    for (const [dx, dz] of [
      [cellM, 0],
      [-cellM, 0],
      [0, cellM],
      [0, -cellM],
    ] as const)
      if (!inYard(x + dx, z + dz)) return 'edge';
    return null;
  };
}
