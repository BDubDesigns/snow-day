import type { GameData, Tool } from '../data';
import { bladeOf, landingAt, wayTo } from './aim';
import { spawnBody } from './bodies';
import { distToBox } from './snowField';
import { fencesOf } from './ground';
import { begin } from './player';
import { burn, canBurn } from './purse';
import type { Blow, GameState, Input } from './state';
import { slideAlong } from './walls';

// The snowblower. It pulls itself along at a pace the snow sets, eats everything down to a thin film, and throws
// it out of a chute that can point left, right or straight on. It slows down and never sticks.

const RAD = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The short way round from one heading to another (radians). */
const angleTo = (from: number, to: number): number =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

type Blows = NonNullable<Tool['blow']>;
type Spot = { x: number; z: number };

/** The snowblower's numbers, if that's what they have in front of them. */
export function blowerOf(state: Pick<GameState, 'player'>, data: GameData): Blows | null {
  const { shovel } = state.player;
  return (shovel && data.tools.shovels[shovel].blow) ?? null;
}

/** As close as it gets to the car (m). */
const CAR_M = 0.02;

/** How far the hood at the top of the chute sticks out over the way it throws (m). */
const LIP_M = 0.17;

/** Points along the mouth, across (half widths). */
const ACROSS = [-1, -0.5, 0, 0.5, 1];

/** Whether there's room for the whole machine with its mouth here: clear of every wall and of the car. */
function fits(state: GameState, data: GameData, yaw: number, spot: Spot): boolean {
  const { snow, car } = state;
  const { bladeW, bladeL } = bladeOf(state, data);
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const { shape } = car;
  const open = [0, bladeL].every((back) =>
    ACROSS.every((u) => {
      const x = spot.x - sin * back + (cos * bladeW * u) / 2;
      const z = spot.z + cos * back + (sin * bladeW * u) / 2;
      // Past the edge of a yard there's more of the town, unless this yard's all there is. And it's too tall to go in
      // under a bumper.
      const off = !state.town && snow.past(x, z);
      return !off && shape.outside(x - shape.x, z - shape.z) > CAR_M;
    }),
  );
  if (!open) return false;
  const at = slideAlong(snow.walls, { ...spot, yaw, w: bladeW, l: bladeL });
  return !at.stuck && at.x === spot.x && at.z === spot.z;
}

/** Whether they can stand here with it pointing this way, however close in they hold it. */
function room(state: GameState, data: GameData, blow: Blows, yaw: number, feet: Spot): boolean {
  const r = blow.closeM;
  const spot = { x: feet.x + Math.sin(yaw) * r, z: feet.z - Math.cos(yaw) * r };
  return fits(state, data, yaw, spot) && state.snow.sees(feet.x, feet.z, spot.x, spot.z);
}

/** The way it can point that's nearest to the way they're looking: that way itself, unless there's something there. */
function clearYaw(state: GameState, data: GameData, blow: Blows): number {
  const { player: p } = state;
  for (let turn = 0; turn <= 180; turn += 5)
    for (const yaw of [p.yaw + turn * RAD, p.yaw - turn * RAD])
      if (room(state, data, blow, yaw, p)) return yaw;
  return p.yaw;
}

/**
 * Where they get to with it, if they meant to step from where they are to `to`: no further than there's room for the
 * machine in front of them. Along a wall it slides, and they can always pull it back out.
 */
export function bringAlong(state: GameState, data: GameData, to: Spot): Spot {
  const { player: p } = state;
  const blow = blowerOf(state, data);
  const { yaw } = p.blow;
  const ok = (at: Spot): boolean => !blow || room(state, data, blow, yaw, at);
  if (ok(to) || !ok(p)) return to;
  return (
    [
      { x: to.x, z: p.z },
      { x: p.x, z: to.z },
    ].find(ok) ?? { x: p.x, z: p.z }
  );
}

/** Where the middle of its mouth can be, as near as it gets to `most` ahead of the feet, and what stops it there. */
function mouthAt(
  state: GameState,
  data: GameData,
  blow: Blows,
  yaw: number,
  most: number,
): Spot & { reach: number; blocked: Blow['blocked'] } {
  const { player: p, snow } = state;
  const { bladeW } = bladeOf(state, data);
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const at = (r: number): Spot => ({ x: p.x + sin * r, z: p.z - cos * r });
  const feet = snow.footing(p.x, p.z, yaw, bladeW * 0.5);
  // The machine's too long to stand any nearer than this, whatever's there.
  const way = Math.max(blow.closeM, wayTo(snow, p, yaw, most));
  let blocked: Blow['blocked'] = way < most ? 'wall' : null;
  for (let r = way; ; r -= 0.03) {
    const spot = at(r);
    const open = fits(state, data, yaw, spot);
    const step = Math.abs(snow.footing(spot.x, spot.z, yaw, bladeW) - feet) > blow.stepM;
    if (open && !step) return { ...spot, reach: r, blocked };
    blocked ??= step ? 'step' : 'wall';
    if (r <= blow.closeM) return { ...spot, reach: r, blocked };
  }
}

/** Takes hold of it, pointing the way they're looking. */
export function takeHold(state: GameState, data: GameData): void {
  const p = state.player;
  const blow = blowerOf(state, data);
  if (!blow) return;
  const b = p.blow;
  // With a wall right there, it stands beside them instead.
  b.yaw = clearYaw(state, data, blow);
  b.chute = b.way * blow.chute.aroundDeg * RAD;
  const { reach, blocked } = mouthAt(state, data, blow, b.yaw, blow.nearM);
  Object.assign(b, { reach, blocked, mps: 0, strain: 0, flow: 0, held: 0 });
}

/** How they walk with it: which way, and how fast (m/s). Working, it sets the pace and they steer. */
export function walkBehind(
  state: GameState,
  data: GameData,
  input: Input,
  walk: { x: number; z: number; speed: number },
): { x: number; z: number; speed: number } {
  const p = state.player;
  const blow = blowerOf(state, data);
  if (!blow) return walk;
  const b = p.blow;
  const [sin, cos] = [Math.sin(b.yaw), Math.cos(b.yaw)];
  const back = Math.max(0, -input.moveZ);
  if (p.act.kind === 'blow' && back < 0.3) {
    // Leaning sideways walks it over a little.
    const aside = clamp(input.moveX, -1, 1) * blow.asideShare * b.mps;
    const [x, z] = [sin * b.mps + cos * aside, -cos * b.mps + sin * aside];
    const speed = Math.hypot(x, z);
    return speed > 1e-6 ? { x: x / speed, z: z / speed, speed } : { x: sin, z: -cos, speed: 0 };
  }
  let speed = Math.min(walk.speed * blow.walkShare, back > 0.3 ? blow.backMps : Infinity);
  // It won't go up a step, or through a wall, however they lean on it.
  if (b.blocked && b.reach < blow.nearM - blow.givesM && walk.x * sin - walk.z * cos > 0) speed = 0;
  return { ...walk, speed };
}

/** Swings the machine and its chute round, and says where its mouth is now. Every tick they have it, working or not. */
export function steerBlower(state: GameState, data: GameData, input: Input, dt: number): void {
  const p = state.player;
  const blow = blowerOf(state, data);
  if (!blow) return;
  const b = p.blow;
  const { chute } = blow;
  const pressed = (which: 'left' | 'right', held: boolean): number => {
    const fresh = held && !b.spent[which];
    b.spent[which] = held;
    return Number(fresh);
  };
  const over = pressed('right', input.chuteRight) - pressed('left', input.chuteLeft);
  const way = clamp(b.way + over, -1, 1) as Blow['way'];
  if (way !== b.way) {
    b.way = way;
    state.events.push({ type: 'chute', way });
  }
  const swing = chute.swingDegPerS * RAD * dt;
  b.chute += clamp(way * chute.aroundDeg * RAD - b.chute, -swing, swing);

  const most = (p.act.kind === 'blow' ? blow.turnDegPerS : blow.wheelDegPerS) * RAD * dt;
  // Quick to begin with, and it eases in as it comes round.
  const swung = (to: number): number =>
    b.yaw + clamp(angleTo(b.yaw, to) * (1 - Math.exp(-9 * dt)), -most, most);
  const yaw = swung(p.yaw);
  // It doesn't swing into a wall, and if it's ever in one it comes straight back out.
  if (!room(state, data, blow, b.yaw, p)) b.yaw = swung(clearYaw(state, data, blow));
  else if (room(state, data, blow, yaw, p)) b.yaw = yaw;
  const at = mouthAt(state, data, blow, b.yaw, Math.min(blow.nearM, b.reach + blow.easeMps * dt));
  b.reach = at.reach;
  // Back out at arm's length, whatever it was is behind them.
  b.blocked = at.blocked ?? (at.reach < blow.nearM - 0.05 ? b.blocked : null);
  if (p.act.kind !== 'blow') p.digAt = { ...at, y: state.snow.footing(at.x, at.z, b.yaw, 0.5) };
}

export function startBlow(state: GameState): void {
  const p = state.player;
  if (!canBurn(state, 'gas')) {
    state.events.push({ type: 'broke', what: 'gas' });
    return;
  }
  Object.assign(p.blow, { mps: 0, wentM: 0, moved: 0, dueS: 0 });
  state.job.started = true;
  begin(p, 'blow');
  state.events.push({ type: 'blows', on: true });
}

/** One tick of it working: what's in its mouth goes in, and what's in it comes out of the chute. */
export function blowOn(state: GameState, data: GameData, held: boolean, dt: number): void {
  const p = state.player;
  const { snow } = state;
  const blow = blowerOf(state, data);
  const b = p.blow;
  if (!blow || !held || !snow.holds(p.x, p.z) || !burn(state, data, 'gas', dt)) {
    throwOut(state, data, dt, true);
    const { moved: volume, wentM: metres } = b;
    state.events.push({ type: 'blows', on: false, volume, seconds: p.act.s, metres });
    if (!state.job.done) state.job.liftedM3 += b.moved;
    Object.assign(b, { mps: 0, flow: 0, strain: 0 });
    begin(p, 'none');
    return;
  }
  if (!state.job.done) state.job.blownS += dt;
  const { bladeW } = bladeOf(state, data);
  const from = { x: p.digAt.x, z: p.digAt.z };
  const [sin, cos] = [Math.sin(b.yaw), Math.cos(b.yaw)];
  const at = { x: p.x + sin * b.reach, z: p.z - cos * b.reach };
  const y = snow.footing(at.x, at.z, b.yaw, bladeW);
  p.digAt = { ...at, y };

  // What's just ahead sets the pace: twice as much of it is a good deal slower.
  const LOOK_M = 0.25;
  const kg = (snow.ahead(at, b.yaw, bladeW, LOOK_M).m3 / LOOK_M) * snow.storm.kgPerM3;
  const pace = blow.paceMps / (1 + (kg / blow.halfKg) ** blow.hardness);
  const stopped = b.blocked !== null && b.reach < blow.nearM - blow.givesM;
  if (stopped && !p.act.done && b.blocked)
    state.events.push({ type: 'blowerStops', why: b.blocked });
  p.act.done = stopped;
  const want = stopped ? 0 : Math.max(blow.creepMps, pace);
  const easeS = want > b.mps ? blow.startS : blow.stopS;
  b.mps += (want - b.mps) * (1 - Math.exp(-dt / easeS));

  const went = (at.x - from.x) * sin - (at.z - from.z) * cos;
  const moved = Math.hypot(at.x - from.x, at.z - from.z);
  let took = 0;
  if (went > -0.001 && moved < 0.5 && wayTo(snow, p, b.yaw, b.reach) >= b.reach) {
    took = snow.shave(from, at, b.yaw, bladeW, y + blow.filmM, Infinity, false);
    b.wentM += Math.max(0, went);
  }
  if (took > 0) {
    const all = b.held + took;
    for (const of of ['wet', 'broken', 'packed'] as const)
      b[of] = (b[of] * b.held + snow.took[of] * took) / all;
    b.held = all;
    b.moved += took;
  }
  const soon = 1 - Math.exp(-7 * dt);
  b.flow += (took / dt - b.flow) * soon;
  const works = took > 0 ? 1 - pace / blow.paceMps : 0;
  b.strain += (clamp(works, 0, 1) - b.strain) * soon;
  throwOut(state, data, dt, false);
}

/** Where the snow comes out, and the way it goes. */
export function spoutOf(
  state: Pick<GameState, 'player' | 'snow'>,
  data: GameData,
): { x: number; y: number; z: number; yaw: number } | null {
  const blow = blowerOf(state, data);
  if (!blow) return null;
  const { player: p, snow } = state;
  const b = p.blow;
  const r = b.reach - blow.chute.backM;
  const x = p.x + Math.sin(b.yaw) * r;
  const z = p.z - Math.cos(b.yaw) * r;
  const y = snow.footing(x, z, b.yaw, 0.4) + blow.chute.upM;
  const yaw = b.yaw + b.chute;
  return { x: x + Math.sin(yaw) * LIP_M, y, z: z - Math.cos(yaw) * LIP_M, yaw };
}

/** How far it can throw that way: heavy snow drops short, and a fence catches it on this side. */
function throwsTo(state: GameState, data: GameData, blow: Blows, from: Spot, yaw: number): number {
  const { farM, halfKgPerM3, fenceM } = blow.out;
  const free = farM / (1 + (state.snow.storm.kgPerM3 / halfKgPerM3) ** 2);
  const far = state.snow.reachOver(from, yaw, free);
  const fences = fencesOf(data.yard);
  for (let r = 0.1; r < far + fenceM; r += 0.1) {
    const [x, z] = [from.x + Math.sin(yaw) * r, from.z - Math.cos(yaw) * r];
    if (fences.some((f) => distToBox(f, x, z) < 0.06))
      return Math.max(0.3, Math.min(far, r - fenceM));
  }
  return far;
}

/** A lump of what it's holding leaves the chute, as often as they're due. `all` empties it. */
function throwOut(state: GameState, data: GameData, dt: number, all: boolean): void {
  const b = state.player.blow;
  const blow = blowerOf(state, data);
  const from = spoutOf(state, data);
  if (!blow || !from) return;
  b.farM = throwsTo(state, data, blow, from, from.yaw);
  b.dueS -= dt;
  if (b.held < 1e-6 || (b.dueS > 0 && !all)) return;
  const { out } = blow;
  b.dueS = out.everyS;
  const { rng } = state;
  const { pieces } = state.snow.storm.air;
  const far = b.farM * rng.range(0.86, 1.04);
  const aside = rng.range(-1, 1) * out.scatterM;
  const x = from.x + Math.sin(from.yaw) * far + Math.cos(from.yaw) * aside;
  const z = from.z - Math.cos(from.yaw) * far + Math.sin(from.yaw) * aside;
  const t = out.flightS + out.flightPerM * far;
  const g = data.throwing.gravity;
  const y = landingAt(state, x, z);
  spawnBody(
    state,
    'clump',
    from,
    { x: (x - from.x) / t, y: (y - from.y) / t + (g * t) / 2, z: (z - from.z) / t },
    {
      r: out.pieceM * pieces,
      volume: b.held,
      wet: b.wet,
      broken: b.broken,
      packed: b.packed,
      blown: true,
    },
  );
  b.held = 0;
}
