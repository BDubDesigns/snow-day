import type { GameData } from '../data';
import {
  aimAtSnow,
  bladeOf,
  eyeOf,
  isPushed,
  landingAt,
  lookDir,
  releasePoint,
  tossReach,
  wayTo,
} from './aim';
import { belt, inHand, isToy, lastTool, nextTool, type ToolId } from './belt';
import {
  blowerOf,
  blowOn,
  bringAlong,
  startBlow,
  steerBlower,
  takeHold,
  walkBehind,
} from './blower';
import { sweep } from './brush';
import { canChop, chop, edgeAhead, iceSpot, pry, ride, spread, stopPrying, takeOn } from './ice';
import { jobOn, sign } from './job';
import { aloft, besideMat, matAt, stepHop, stepUp } from './hop';
import { useToy } from './toys';
import { heave, inTheWay, offWall, shove, startShove, turnBlade } from './pusher';
import { heaviness, spawnBody } from './bodies';
import { noWork, type ActKind, type GameState, type Input, type Player } from './state';
import { pushedOff, pushStep, startDrop, stepBelow } from './treads';
import { slideAlong } from './walls';
import { openWay, pushOut } from './world';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function begin(p: Player, kind: ActKind): void {
  p.act = { kind, s: 0, done: false };
}

/**
 * How much of their speed the snow round their feet takes: more the deeper they're in it, and more the heavier it is.
 * Snowshoes keep them on top of it. Digging, or shoving the pusher on, it's only ever how deep it is, whatever's on their
 * feet, so every tool feels the same with them and without. Backing off with the pusher is just walking.
 */
function wading(state: GameState, data: GameData, { moveZ }: Input): number {
  const { act, sunkM } = state.player;
  const { deepSlow, deepM, wadeMost } = data.player;
  if (act.kind === 'dig' || (moveZ > 0 && (act.kind === 'shove' || act.kind === 'heave')))
    return deepSlow * clamp(sunkM / deepM, 0, 1);
  if (state.snowshoes) return 0;
  const { slow, sinkM } = state.snow.storm.wade;
  return Math.min(wadeMost, (slow * sunkM) / sinkM);
}

/** Walking: slower in deep snow and uphill, and every step packs the snow into a trail. */
export function walk(state: GameState, data: GameData, input: Input, dt: number): void {
  const p = state.player;
  const d = data.player;
  p.yaw = input.yaw;
  p.pitch = clamp(input.pitch, (d.pitchMinDeg * Math.PI) / 180, (d.pitchMaxDeg * Math.PI) / 180);

  const push = Math.min(1, Math.hypot(input.moveX, input.moveZ));
  const s = d.stamina;
  const blower = blowerOf(state, data) !== null;
  const running = input.run && push > 0.5 && p.stamina > 0.02 && p.act.kind !== 'dig' && !blower;
  const sin = Math.sin(p.yaw);
  const cos = Math.cos(p.yaw);
  let wx = 0;
  let wz = 0;
  if (push > 0) {
    const len = Math.hypot(input.moveX, input.moveZ);
    const mx = input.moveX / len;
    const mz = input.moveZ / len;
    wx = mx * cos + mz * sin;
    wz = mx * sin - mz * cos;
  }
  let speed = (running ? d.runMps : d.walkMps) * push;
  speed *= 1 - wading(state, data, input);
  if (p.act.kind === 'dig') {
    const blade = bladeOf(state, data);
    speed *= blade.digWalk * (1 - p.load / blade.liftM3 / 3);
  }
  if (p.load > 0 || p.act.kind === 'sweep') speed *= 0.85;
  // With the blade caught under ice, walking on only leans on it. They don't walk up over it either, so
  // it stays out where they can see it work.
  if (p.act.kind === 'dig' && input.moveZ > 0 && (p.scoop.work.on || p.scoop.under)) {
    const { walkShare, nearM } = data.ice.pry;
    if (p.scoop.work.on) speed *= walkShare;
    if (p.scoop.work.on || !p.act.done) speed *= clamp((p.scoop.reach - nearM) / 0.3, 0, 1);
  }
  // Pushing snow down a step, they stay up behind the blade till it's gone, and come down after it.
  if (p.act.kind === 'dig' && p.scoop.drop && input.moveZ > 0)
    speed *= clamp((p.scoop.reach - data.tools.steps.walkM) / 0.15, 0, 1);
  // With the button still down, they take the next one at a walk.
  else if (p.act.kind === 'none' && typeof p.scoop.onward === 'number')
    speed *= bladeOf(state, data).digWalk;
  if (p.act.kind === 'wind') speed *= 0.75;
  // Behind the pusher, the pile in front sets the pace. Stepping back or aside is free.
  const { push: pusher } = bladeOf(state, data);
  // It's still in front of them as the pusher comes up.
  if (pusher && (p.act.kind === 'shove' || p.act.kind === 'heave'))
    speed *= 1 - (1 - pusher.walkShare * (1 - p.shove.strain)) * Math.max(0, input.moveZ);
  else if (pusher && input.moveZ > 0) speed *= 1 - inTheWay(state, data, input.main) * input.moveZ;

  if (blower) {
    // Wheeled about it's slow going, and working, it sets the pace.
    const behind = walkBehind(state, data, input, { x: wx, z: wz, speed });
    ({ x: wx, z: wz, speed } = behind);
  }
  const here = state.snow.heightAt(p.x, p.z, true);
  if (speed > 0) {
    const to = { x: p.x + wx * d.probeM, z: p.z + wz * d.probeM };
    // The side of a trampoline is something to hop up on, or to go round.
    const onto = stepUp(state, data, to);
    const rise = onto ?? state.snow.heightAt(to.x, to.z, true) - here;
    if (rise > 0) speed *= 1 - d.climbSlow * clamp(rise / d.climbM, 0, 1);
    if (rise > d.climbM && onto === null) speed = 0;
    if (aloft(p) && matAt(data, p)) speed *= d.bounce.walkShare;
  }
  const ease = 1 - Math.exp(-d.accelPerS * dt);
  const go = { x: wx * speed, z: wz * speed };
  // The pusher's up against a wall, and that holds them off it too.
  const off = pusher && speed > 0 ? offWall(state, data) : null;
  const into = off ? Math.min(0, go.x * off.x + go.z * off.z) : 0;
  if (off && into < 0) {
    go.x -= off.x * into;
    go.z -= off.z * into;
  }
  p.vx += (go.x - p.vx) * ease;
  p.vz += (go.z - p.vz) * ease;
  const out = pushOut(state, data, p.x + p.vx * dt, p.z + p.vz * dt, d.radiusM);
  const beside = besideMat(state, data, out);
  const next = blower ? bringAlong(state, data, beside) : beside;
  const moved = Math.hypot(next.x - p.x, next.z - p.z);
  p.x = next.x;
  p.z = next.z;

  // Feet rest on the snow as a boot packs it. The eyes ease to that height.
  const stand = state.snow.heightAt(p.x, p.z, true);
  const down = stepHop(state, data, input, stand, dt);
  if (down) p.y += (stand - p.y) * (1 - Math.exp(-d.heightPerS * dt));
  const { snow } = state;
  // On steps, only the snow counts: the next one up isn't something to wade through.
  const on = snow.stepped ? stand - snow.footing(p.x, p.z, 0, 0) : stand;
  p.sunkM = Math.max(0, snow.depthAt(p.x + p.vx * 0.12, p.z + p.vz * 0.12) - on);

  if (down) p.strideM += moved;
  if (p.strideM > (running ? d.step.runStrideM : d.step.strideM)) {
    p.strideM = 0;
    p.leftFoot = !p.leftFoot;
    const side = (p.leftFoot ? -1 : 1) * d.step.sideM;
    const x = p.x + cos * side;
    const z = p.z + sin * side;
    state.events.push({ type: 'step', x, y: stand, z, deep: p.sunkM, run: running });
    state.snow.press(x, z, d.step.radiusM, d.step.pack);
  }

  if (running && moved > 0) {
    p.stamina = Math.max(0, p.stamina - s.runPerS * dt);
    p.restS = 0;
  } else rest(p, data, dt);
  if (blower) steerBlower(state, data, input, dt);
}

/** Gets their breath back: whenever they aren't running, and sitting in the car or indoors as well. */
export function rest(p: Player, { player }: GameData, dt: number): void {
  const { regenDelayS, regenPerS } = player.stamina;
  p.restS += dt;
  if (p.restS > regenDelayS && p.act.kind !== 'wind')
    p.stamina = Math.min(1, p.stamina + regenPerS * dt);
}

/** The strongest throw the stamina left can pay for. */
export function powerLeft(p: Player, data: GameData): number {
  const { throwSoft, throwHard } = data.player.stamina;
  return clamp((p.stamina - throwSoft) / (throwHard - throwSoft), 0, 1);
}

/** Settles where a load is going, from where they look right now. */
function aimToss(state: GameState, data: GameData): void {
  const p = state.player;
  const { minM, gentleM } = data.tools.toss;
  const at = aimAtSnow(state, data, minM, tossReach(state, data), true);
  const far = Math.hypot(at.x - p.x, at.z - p.z);
  p.tossTo = {
    ...at,
    gentle: clamp((gentleM - far) / (gentleM - minM) + 0.35, 0, far < gentleM ? 1 : 0),
  };
}

/** Lets a load go: it flies to `to` as a few clumps, spread across the blade. */
function release(
  state: GameState,
  data: GameData,
  to: { x: number; y: number; z: number },
  gentle = 0,
  side: -1 | 0 | 1 = 0,
): void {
  const p = state.player;
  const { toss, clump } = data.tools;
  const how = state.snow.storm.toss;
  const { pieces } = state.snow.storm.air;
  const n = clamp(Math.round(p.load / (clump.m3Each * how.clump)), 1, clump.max);
  // Lumps come apart in the air, where loose snow holds together in one soft heap.
  const apart = Math.max(how.scatter, 1 + (clump.heavyScatter - 1) * heaviness(p)) * clump.scatterM;
  const eye = eyeOf(state, data);
  const ahead = lookDir(p.yaw, 0);
  const right = lookDir(p.yaw + Math.PI / 2, 0);
  // Tipped out close by, it slides off a low blade. Thrown, it leaves at the top of the heave.
  const out = side ? data.tools.dump.aheadM : p.shovel ? 1.25 - 0.3 * gentle : 0.6;
  const drop = side ? 0.62 : 0.36 + 0.5 * gentle;
  const wide = bladeOf(state, data).bladeW * 0.4;
  // Tipped sideways, it slides off the edge of the blade, all along its length.
  const spread = side ? { x: ahead.x, z: ahead.z } : { x: right.x, z: right.z };
  const g = data.throwing.gravity;
  for (let i = 0; i < n; i++) {
    const off = state.rng.range(-wide, wide);
    const from = {
      x: p.x + ahead.x * out + right.x * side * 0.4 + spread.x * off,
      y: eye.y - drop + state.rng.range(-0.04, 0.08),
      z: p.z + ahead.z * out + right.z * side * 0.4 + spread.z * off,
    };
    // Beside a tall pile, it leaves the blade over the top of it.
    if (side) from.y = Math.max(from.y, landingAt(state, from.x, from.z) + 0.08);
    // Nor does it leave from the far side of a wall, or a hedge.
    const open = openWay(data, p, from);
    from.x = p.x + (from.x - p.x) * open;
    from.z = p.z + (from.z - p.z) * open;
    // Right up against the car, it starts from this side of the doors.
    const { shape } = state.car;
    for (let k = 0; k < 24 && shape.inside(from.x - shape.x, from.y, from.z - shape.z, 0.08); k++) {
      from.x -= ahead.x * 0.05;
      from.z -= ahead.z * 0.05;
    }
    const tx = to.x + spread.x * off * 0.7 + state.rng.range(-1, 1) * apart;
    const tz = to.z + spread.z * off * 0.7 + state.rng.range(-1, 1) * apart;
    const far = Math.hypot(tx - from.x, tz - from.z);
    const t = (toss.flightS + toss.flightPerM * far) * how.flight * (1 - 0.25 * gentle) + i * 0.014;
    spawnBody(
      state,
      'clump',
      from,
      { x: (tx - from.x) / t, y: (to.y - from.y) / t + (g * t) / 2, z: (tz - from.z) / t },
      {
        r: (0.04 + 0.035 * state.rng.next()) * pieces,
        volume: (p.load * p.solid) / n,
        wet: p.wet,
        broken: p.broken,
        packed: p.packed,
      },
    );
  }
  state.events.push(
    side
      ? { type: 'dump', volume: p.load, tool: p.shovel ?? 'hands', side }
      : { type: 'toss', volume: p.load, gentle },
  );
  p.load = 0;
}

/** Rolls the shovel over, and the load slides off to one side. */
function tipOut(state: GameState, data: GameData): void {
  const p = state.player;
  const { asideM, aheadM } = data.tools.dump;
  const ahead = lookDir(p.yaw, 0);
  const right = lookDir(p.yaw + Math.PI / 2, 0);
  const x = p.x + ahead.x * aheadM + right.x * asideM * p.dumpTo;
  const z = p.z + ahead.z * aheadM + right.z * asideM * p.dumpTo;
  release(state, data, { x, y: landingAt(state, x, z), z }, 1, p.dumpTo);
}

/** Lets go of whatever loose snow is in hand, at the feet. */
function dropSnow(state: GameState, data: GameData): void {
  const p = state.player;
  if (p.load > 0) release(state, data, aimAtSnow(state, data, 0.7, 0.7));
  if (p.ball) {
    if (p.pocket < data.throwing.pocket) p.pocket++;
    p.ball = false;
  }
}

/** Finds a handful of snow near the feet: straight ahead first, then the deepest spot close by. */
function handful(state: GameState, data: GameData): { x: number; z: number } | null {
  const p = state.player;
  const t = data.throwing;
  const need = 0.05;
  const ahead = lookDir(p.yaw, 0);
  const first = { x: p.x + ahead.x * t.nearM, z: p.z + ahead.z * t.nearM };
  // Never from under the car, or the far side of a hedge.
  const { shape } = state.car;
  const open = (x: number, z: number): boolean =>
    shape.outside(x - shape.x, z - shape.z) > 0.16 && state.snow.sees(p.x, p.z, x, z);
  if (open(first.x, first.z) && state.snow.depthAt(first.x, first.z) > need) return first;
  let best: { x: number; z: number } | null = null;
  let most = need;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const x = p.x + Math.cos(a) * t.nearSearchM;
    const z = p.z + Math.sin(a) * t.nearSearchM;
    const h = state.snow.depthAt(x, z);
    if (h > most && open(x, z)) {
      most = h;
      best = { x, z };
    }
  }
  return best;
}

function startBall(state: GameState, data: GameData): void {
  const p = state.player;
  p.mainSpent = true;
  const carried = p.pocket > 0;
  const spot = p.source === 'carried' && carried ? null : handful(state, data);
  if (spot) {
    p.digAt = { x: spot.x, y: state.snow.heightAt(spot.x, spot.z), z: spot.z };
    begin(p, 'gather');
  } else if (carried) {
    begin(p, 'draw');
    p.pocket--;
    state.events.push({ type: 'draw' });
  } else {
    state.events.push({ type: 'noSnow' });
  }
}

/** The arm starts forward. The ball leaves the hand a moment later, at the top of the swing. */
function startThrow(state: GameState, data: GameData): void {
  const p = state.player;
  const { throwSoft, throwHard } = data.player.stamina;
  p.stamina = Math.max(0, p.stamina - (throwSoft + (throwHard - throwSoft) * p.power));
  p.restS = 0;
  begin(p, 'throw');
}

function letGo(state: GameState, data: GameData): void {
  const p = state.player;
  const t = data.throwing;
  const eye = eyeOf(state, data);
  const up = lookDir(p.yaw, p.pitch + (t.liftDeg * Math.PI) / 180);
  const from = releasePoint(state, data);
  // The hand is off to one side, so aim it to cross the line of sight a throw's length away.
  const cross = 9;
  const to = { x: eye.x + up.x * cross, y: eye.y + up.y * cross, z: eye.z + up.z * cross };
  const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const speed = t.slowMps + (t.fastMps - t.slowMps) * p.power;
  spawnBody(
    state,
    'ball',
    from,
    {
      x: ((to.x - from.x) / len) * speed + p.vx * 0.5,
      y: ((to.y - from.y) / len) * speed,
      z: ((to.z - from.z) / len) * speed + p.vz * 0.5,
    },
    { r: t.ballR, volume: t.ballM3, power: p.power },
  );
  p.ball = false;
  state.events.push({ type: 'throw', power: p.power });
}

/** The blade goes in just short of where they look, so the push carries it through that spot. */
function startScoop(state: GameState, data: GameData, down = stepBelow(state, data)): void {
  const p = state.player;
  const tl = data.tools;
  const blade = bladeOf(state, data);
  const at = aimAtSnow(state, data, tl.minReachM, tl.reachM);
  const aimed = Math.hypot(at.x - p.x, at.z - p.z);
  const far = blade.strokeM > 0 ? tl.reachM - blade.strokeM : 1.05;
  p.scoop = {
    reach: clamp(aimed - blade.strokeM * 0.45, tl.minReachM * 0.9, far),
    arm: 0,
    pushed: 0,
    entry: 0,
    spill: 0,
    yaw: p.yaw,
    pitch: p.pitch,
    restS: 0,
    bumped: false,
    under: null,
    work: noWork(),
  };
  if (down) {
    begin(p, 'dig');
    startDrop(state, down);
    return;
  }
  // Facing the car or a wall, it goes in short of it, with a little room left to push.
  {
    const least = p.shovel ? SHORT_M : 0.45;
    const full = p.scoop.reach;
    let clear = full;
    const at = (reach: number): boolean =>
      fitBlade(state, data, spotAhead(p, reach), p.yaw).back < 0.002;
    while (clear > least && !at(clear)) clear -= 0.03;
    if (clear < full || !at(full + blade.strokeM * 0.5))
      p.scoop.reach = clamp(clear - Math.max(0, blade.strokeM) * 0.45, least, full);
    // Up against anything else, it goes in on this side of it.
    const way = wayTo(state.snow, p, p.yaw, p.scoop.reach);
    if (way < p.scoop.reach) p.scoop.reach = Math.max(BOOTS_M, way - 0.04);
  }
  // Looking at a step, it goes in at one edge of that step, so there's all of it to go across: the near one for a shovel,
  // and the far one for a hand, which pulls.
  if (state.snow.stepped) {
    const high = (reach: number): number => {
      const spot = spotAhead(p, reach);
      return state.snow.footing(spot.x, spot.z, p.yaw, acrossOf(p.yaw, blade));
    };
    const way = Math.sign(blade.strokeM);
    const on = high(aimed);
    let edge = aimed;
    while (edge > SHORT_M && Math.abs(aimed - edge) < 0.45 && high(edge - 0.02 * way) === on)
      edge -= 0.02 * way;
    if (on > 0) p.scoop.reach = edge;
  }
  // Looking at the edge of a hole in the ice, it goes in there.
  const under = edgeAhead(state, data, aimed);
  if (under !== null) {
    p.scoop.reach = under;
    p.scoop.under = spotAhead(p, under);
  }
  begin(p, 'dig');
  if (p.shovel) state.job.started = true;
  const { x, z } = fitBlade(state, data, spotAhead(p, p.scoop.reach), p.yaw);
  p.digAt = { x, y: state.snow.heightAt(x, z), z };
}

/**
 * How much of a blade's width goes by the height of a step (m). Its corners can run a little way into the next one up, so
 * nothing gets left along the foot of it. Working along a step, which is hardly as deep as a blade is wide, only the middle counts.
 */
const acrossOf = (yaw: number, { bladeW }: { bladeW: number }): number =>
  bladeW * (Math.abs(Math.sin(yaw)) > 0.6 ? 0.1 : 0.5);

/** How far ahead of a blade's edge the front of a step counts as touching it (m). */
const RISER_M = 0.05;

/** The nearest a blade ever goes in: just past the boots. */
const SHORT_M = 0.62;

/** As close to their boots as a blade ever goes in, with something solid right there (m). */
const BOOTS_M = 0.2;

const spotAhead = (p: Player, reach: number): { x: number; z: number } => ({
  x: p.x + Math.sin(p.yaw) * reach,
  z: p.z - Math.cos(p.yaw) * reach,
});

/**
 * Where a blade ends up if it's pushed to a spot by the car or a wall: it slides along a tyre, a bumper or
 * the side of a hedge, and never through one. `back` is how much of its way forward it lost, and `shut` is
 * when there's no room for it there at all.
 */
export function fitBlade(
  state: GameState,
  data: GameData,
  at: { x: number; z: number },
  yaw: number,
  bladeL = bladeOf(state, data).bladeL,
): { x: number; z: number; back: number; shut: boolean } {
  const { shape } = state.car;
  const { bladeW } = bladeOf(state, data);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const clear = slideAlong(state.snow.walls, { ...at, yaw, w: bladeW, l: bladeL });
  let x = clear.x - shape.x;
  let z = clear.z - shape.z;
  if (shape.outsideLow(x, z) < bladeW + bladeL) {
    for (let turn = 0; turn < 6; turn++) {
      let deep = 0;
      let push = { x: 0, z: 0 };
      for (const [u, v] of RIM) {
        const side = (u * bladeW) / 2 + Math.sign(u) * 0.006;
        const px = x + cos * side - sin * v * bladeL;
        const pz = z + sin * side + cos * v * bladeL;
        const d = shape.outsideLow(px, pz);
        if (d >= deep) continue;
        deep = d;
        push = shape.awayLow(px, pz);
      }
      if (deep > -0.0005) break;
      x -= push.x * deep;
      z -= push.z * deep;
    }
  }
  const fit = { x: x + shape.x, z: z + shape.z };
  const { x: px, z: pz } = state.player;
  const shut = clear.stuck || !state.snow.sees(px, pz, fit.x, fit.z);
  return { ...fit, shut, back: Math.max(0, -((fit.x - at.x) * sin - (fit.z - at.z) * cos)) };
}

/** Points round a blade's rim: across (-1 to 1), and back from its front edge (0 to 1). */
const RIM: readonly (readonly [number, number])[] = [
  [-1, 0],
  [-0.5, 0],
  [0, 0],
  [0.5, 0],
  [1, 0],
  [-1, 0.33],
  [1, 0.33],
  [-1, 0.66],
  [1, 0.66],
  [-1, 1],
  [1, 1],
];

/** Less snow than this and the ground shows through. */
const BARE_M = 0.03;

/** Snow that slides off both sides of a blade and lies along the edge of its cut. Returns what stays on. */
function rollOff(
  state: GameState,
  at: { x: number; z: number },
  yaw: number,
  w: number,
  volume: number,
  spread: number,
): number {
  let kept = 0;
  const off = w / 2 + spread * 1.25;
  for (const side of [-off, off]) {
    const x = at.x + Math.cos(yaw) * side;
    const z = at.z + Math.sin(yaw) * side;
    // Beside a wall, or ground that's already clear, it stays on the blade: no fresh mess to chase.
    const shut = state.snow.blocked(x, z) || !state.snow.sees(at.x, at.z, x, z);
    if (shut || state.snow.depthAt(x, z) < BARE_M) kept += volume / 2;
    else state.snow.add(x, z, spread, volume / 2);
  }
  return kept;
}

/** The short way round from one heading to another (radians). */
const angleTo = (from: number, to: number): number => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

/** One tick of a scoop. The load comes only from snow the blade has moved through. */
function scoop(state: GameState, data: GameData, held: boolean, dt: number): void {
  const p = state.player;
  const { act, scoop: s } = p;
  const tl = data.tools;
  const { snow } = state;
  const { dig } = snow.storm;
  const blade = bladeOf(state, data);
  const tool = p.shovel ?? 'hands';
  const across = acrossOf(p.yaw, blade);
  const spot = (reach: number): { x: number; z: number } => ({
    x: p.x + Math.sin(p.yaw) * reach,
    z: p.z - Math.cos(p.yaw) * reach,
  });
  /** The same, in line with a blade that a wall has pushed over to one side. */
  const along = (reach: number): { x: number; z: number } => {
    const [way, on] = [spot(s.reach), spot(reach)];
    const fit = fitBlade(state, data, way, p.yaw);
    const over = { x: fit.x - way.x, z: fit.z - way.z };
    if (Math.hypot(over.x, over.z) < 1e-6) return on;
    return { x: on.x + over.x, z: on.z + over.z };
  };
  // Snow bunched up in front of it doesn't lift the blade: it goes by the ground past that.
  const goal = (at: { x: number; z: number }): number => {
    const past = { x: at.x + Math.sin(p.yaw) * 0.3, z: at.z - Math.cos(p.yaw) * 0.3 };
    const h = snow.heightAt(at.x, at.z);
    const on = p.shovel && act.done ? Math.min(h, snow.heightAt(past.x, past.z)) : h;
    return Math.max(snow.footing(at.x, at.z, p.yaw, across), on - blade.biteM);
  };
  if (act.s < blade.plungeS) {
    // Walking up to a hole in the ice, it still goes in where they were looking.
    if (s.under) {
      const far = (s.under.x - p.x) * Math.sin(p.yaw) - (s.under.z - p.z) * Math.cos(p.yaw);
      s.reach = Math.max(SHORT_M * 0.7, far);
    }
    const { x, z } = fitBlade(state, data, spot(s.reach), p.yaw);
    p.digAt = { x, y: snow.heightAt(x, z), z };
    return;
  }
  const from = { x: p.digAt.x, z: p.digAt.z };
  if (!act.done) {
    act.done = true;
    p.digAt = { ...from, y: goal(from) };
    state.events.push({ type: 'stab', ...p.digAt, tool });
    // It came in at a slant, so it leaves a ramp behind it, narrowing up to the surface. That's
    // also what lets the shaft lie low without passing through the snow.
    if (blade.strokeM > 0) {
      const { entryM } = tl;
      const parts = 8;
      for (let i = 0; i < parts; i++) {
        const near = i / parts;
        const a = along(s.reach - entryM * near);
        const b = along(s.reach - (entryM * (i + 1)) / parts);
        const low = p.digAt.y + blade.biteM * near;
        const took = snow.shave(a, b, p.yaw, blade.bladeW * (1 - 0.6 * near), low, 1);
        takeOn(state, data, took, snow.took);
        // Half of that rides up onto the blade as it pushes on, and half gets shoved aside.
        const all = (s.entry ?? 0) + took / 2;
        if (all > 0) {
          const was = (s.entryLean ?? 0) * (s.entry ?? 0);
          // The ramp narrows, so go by the whole blade's width.
          s.entryLean = (was + (snow.took.side * (1 - 0.6 * near) * took) / 2) / all;
        }
        s.entry = all;
        ride(p, rollOff(state, b, p.yaw, blade.bladeW, took / 2, 0.09), s.entryLean ?? 0);
      }
    }
  }
  // Swinging the view round slowly steers the blade. Looking up or away means: enough, lift it.
  const back = 1 - Math.exp(-2.5 * dt);
  s.yaw += angleTo(s.yaw, p.yaw) * back;
  const away =
    p.pitch - s.pitch > (tl.lookUpDeg * Math.PI) / 180 ||
    Math.abs(angleTo(s.yaw, p.yaw)) > (tl.turnDeg * Math.PI) / 180;
  const ice = pry(state, data, dt);
  if (ice !== 'free') {
    // The blade stays where it is while the body leans in.
    s.reach = Math.max(
      SHORT_M * 0.7,
      (from.x - p.x) * Math.sin(p.yaw) - (from.z - p.z) * Math.cos(p.yaw),
    );
    s.restS = 0;
    if (ice === 'stopped' || !held || away || p.load >= blade.liftM3 * 0.999) {
      stopPrying(state);
      finishScoop(state, data);
    }
    return;
  }
  const full = p.load / blade.liftM3;
  const way = Math.sign(blade.strokeM);
  const whole = Math.abs(blade.strokeM);
  // The arms get going, then slow as the load builds. Past their reach, walking carries the blade on.
  const ease = Math.min(1, 0.35 + (act.s - blade.plungeS) * 7);
  // The pile riding in front of it gets heavier to shove as it grows.
  const kg = p.shovel
    ? snow.ahead(p.digAt, p.yaw, blade.bladeW, tl.bunchM * 2).m3 * snow.storm.kgPerM3
    : 0;
  const drag = Math.min(0.75, (kg / tl.bunchKg) ** 1.5);
  const pace = blade.pushMps * ease * (1 - dig.fullSlow * full) * (1 - drag);
  const ds = Math.min(whole - s.arm, pace * dt);
  s.arm += ds;
  s.reach += ds * way;
  const fit = fitBlade(state, data, spot(s.reach), p.yaw);
  s.reach -= fit.back;
  // Square on, it stops dead against the car. At a slant, it slides along.
  const stopped = fit.back > 0.002 && fit.back > (ds + Math.hypot(p.vx, p.vz) * dt) * 0.55;
  if (stopped && !s.bumped) {
    s.bumped = true;
    state.events.push({ type: 'bump', x: fit.x, y: p.digAt.y + 0.06, z: fit.z });
  }
  // The front of the next step stops it too. The load comes up from there.
  const riser =
    snow.footing(
      fit.x + Math.sin(p.yaw) * way * RISER_M,
      fit.z - Math.cos(p.yaw) * way * RISER_M,
      p.yaw,
      across,
    ) >
    p.digAt.y + 0.05;
  if (riser) {
    s.reach = Math.max(
      SHORT_M * 0.7,
      (from.x - p.x) * Math.sin(p.yaw) - (from.z - p.z) * Math.cos(p.yaw),
    );
    if (!s.bumped) {
      s.bumped = true;
      state.events.push({ type: 'bump', x: from.x, y: p.digAt.y + 0.06, z: from.z });
      const low = snow.footing(from.x, from.z, p.yaw, across);
      if (p.shovel && way > 0 && p.digAt.y - low < 0.01) {
        const more = snow.scraps(from, p.yaw, blade.bladeW, s.arm + 0.05, low);
        takeOn(state, data, more, { wet: 0, broken: 0, packed: 0 });
        ride(p, Math.min(more, blade.liftM3 - p.load), 0);
      }
    }
  }
  // The last of it, right in the corner, comes along too.
  const to = riser
    ? { x: from.x + Math.sin(p.yaw) * way * 0.045, z: from.z - Math.cos(p.yaw) * way * 0.045 }
    : { x: fit.x, z: fit.z };
  const moved = Math.hypot(to.x - from.x, to.z - from.z);
  const on = ((to.x - from.x) * Math.sin(p.yaw) - (to.z - from.z) * Math.cos(p.yaw)) * way;
  s.pushed += Math.max(0, on);
  // The snow it cut going in slides on with the first of the push, a little at a time.
  const slid =
    (s.entry ?? 0) * Math.min(1, Math.max(0, on) / Math.max(1e-6, tl.slideOnM - s.pushed + on));
  s.entry = (s.entry ?? 0) - slid;
  ride(p, slid, s.entryLean ?? 0);
  // It keeps its level, and follows the snow only gently, so a mound ahead fills it faster.
  const ahead = spot(s.reach + way * 0.06);
  const y = clamp(goal(ahead), p.digAt.y - tl.followDown * moved, p.digAt.y + tl.followUp * moved);
  const wall = stopped || riser || fit.shut || snow.blocked(to.x, to.z);
  const thin = snow.depthAt(ahead.x, ahead.z) < 0.06;
  // With a step just ahead, there's no room in front for a pile.
  const close =
    snow.stepped &&
    snow.footing(to.x + Math.sin(p.yaw) * 0.2, to.z - Math.cos(p.yaw) * 0.2, p.yaw, across) >
      p.digAt.y + 0.05;
  const spill = thin ? 0 : tl.spill * dig.spill;
  let cut = 0;
  if (!wall || stopped || riser) {
    p.digAt = { ...(riser ? from : to), y };
    if (on > 0)
      cut = snow.shave(from, to, p.yaw, blade.bladeW, y, (blade.liftM3 - p.load) / (1 - spill));
  }
  if (cut > 1e-7) {
    const { firm } = snow.took;
    takeOn(state, data, cut, snow.took);
    ride(p, cut * (1 - spill), snow.took.side);
    s.spill += cut * spill;
    // Some of it rides ahead instead, and less as the blade fills, so the last of it goes on top.
    if (p.shovel && !thin && !close) {
      const back = cut * dig.bunch * (1 - full * full);
      p.load -= back;
      // What there's no room for, right up against something, stays on the blade.
      p.load += snow.bunch(p.digAt, p.yaw, blade.bladeW, back, tl.bunchM, () => state.rng.next());
    }
    // The loose bits fly up on the side that's cutting.
    const beside = (snow.took.side * blade.bladeW) / 2;
    state.events.push({
      type: 'cut',
      x: p.digAt.x + Math.cos(p.yaw) * beside,
      y: p.digAt.y,
      z: p.digAt.z + Math.sin(p.yaw) * beside,
      volume: cut,
      full,
      tool,
      bare: y - snow.footing(to.x, to.z, p.yaw, across) < 0.01,
      firm,
    });
  } else if (moved > 0.002) state.events.push({ type: 'scrape', ...p.digAt, tool });
  s.restS = on > 0.001 ? 0 : s.restS + dt;
  const some = p.load >= blade.liftM3 * 0.05;
  const least = s.arm >= whole * tl.leastStroke;
  const done =
    wall ||
    p.load >= blade.liftM3 * 0.999 ||
    (least && (!held || away)) ||
    (s.arm >= whole - 1e-6 && (blade.strokeM < 0 || (s.restS > tl.restS && some)));
  // What rolls off the sides leaves a little ridge along each edge of the cut.
  if (s.spill > 0.0003 || (done && s.spill > 0)) {
    p.load += rollOff(state, p.digAt, p.yaw, blade.bladeW, s.spill, 0.065);
    s.spill = 0;
  }
  if (!done) return;
  // Lifting, the blade scoops up what it can of the pile in front of it.
  if (p.shovel && some && !wall && !close) {
    // After a short push there's hardly a pile yet, so a quick tap stays a small scoop.
    const pile = tl.bunchM * Math.min(1, s.pushed / tl.slideOnM);
    const more = snow.shave(
      p.digAt,
      along(s.reach + pile),
      p.yaw,
      blade.bladeW,
      p.digAt.y,
      blade.liftM3 - p.load,
    );
    takeOn(state, data, more, snow.took);
    ride(p, more, snow.took.side);
  }
  finishScoop(state, data);
}

/** Up it comes, with whatever's on it. */
function finishScoop(state: GameState, data: GameData): void {
  const p = state.player;
  // Up early, and what hadn't slid on yet falls off beside it.
  if (p.scoop.entry) {
    p.load += rollOff(state, p.digAt, p.yaw, bladeOf(state, data).bladeW, p.scoop.entry, 0.065);
    p.scoop.entry = 0;
  }
  // A scrape off bare ground isn't a load. The last crumbs scatter, so there's no chasing them.
  if (p.load < bladeOf(state, data).liftM3 * 0.05) {
    p.load = 0;
    begin(p, 'none');
    return;
  }
  if (p.shovel && !state.job.done) state.job.liftedM3 += p.load;
  state.events.push({ type: 'lift', volume: p.load, tool: p.shovel ?? 'hands' });
  begin(p, 'lift');
}

/** The nearest shovel in reach that isn't in hand. */
export function shovelInReach(state: GameState, data: GameData) {
  if (!data.tools.putsDown) return null;
  const p = state.player;
  let best = null;
  let near = data.tools.grabM;
  for (const s of state.shovels) {
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    if (!s.held && d < near) {
      near = d;
      best = s;
    }
  }
  return best;
}

function putDown(state: GameState, data: GameData): void {
  const p = state.player;
  const item = state.shovels.find((s) => s.id === p.shovel);
  if (!item) return;
  const ahead = lookDir(p.yaw, 0);
  const right = lookDir(p.yaw + Math.PI / 2, 0);
  const m = data.tools.putDownM;
  // Off to the side, out of the way of a throw.
  const spot = pushOut(
    state,
    data,
    p.x + ahead.x * m + right.x * 0.5,
    p.z + ahead.z * m + right.z * 0.5,
    0.1,
  );
  item.x = spot.x;
  item.z = spot.z;
  item.y = state.snow.heightAt(spot.x, spot.z);
  item.yaw = p.yaw;
  item.held = false;
  p.shovel = null;
  state.events.push({ type: 'putDown', shovel: item.id });
}

/** Puts away what's in hand and takes out something else they carry. */
function changeTool(
  state: GameState,
  data: GameData,
  to: ToolId,
  by: 'step' | 'last' | 'wheel',
): void {
  const p = state.player;
  const from = inHand(state);
  const all = belt(state);
  if (to === from || !all.includes(to)) return;
  p.hadTool = from;
  dropSnow(state, data);
  p.sweep.on = false;
  p.brush = to === 'brush';
  p.salting = to === 'salt';
  p.toy = isToy(to) ? to : null;
  p.shovel = to === 'brush' || to === 'hands' || to === 'salt' || isToy(to) ? null : to;
  begin(p, 'none');
  takeHold(state, data);
  state.events.push({ type: 'tool', to, by, of: all.length });
}

/** Whether the shovel in hand could tip a load out to one side: it's filling, or loaded, with its button held. */
export function dumps(state: GameState, data: GameData, held: boolean): boolean {
  const p = state.player;
  if (!p.shovel || isPushed(bladeOf(state, data)) || !held) return false;
  const { kind } = p.act;
  return kind === 'dig' || (p.load > 0 && (kind === 'none' || kind === 'lift'));
}

/** Hands and tools. One press does one job, and what it does follows from what you hold. */
/**
 * The clipboard. One button brings it up and puts it away. While it's up the big button signs it, once
 * there's nothing left to do, and until then any button for the hands puts it away again. Returns true
 * while the hands are busy with it.
 */
function useBoard(
  state: GameState,
  data: GameData,
  input: Input,
  free: boolean,
  dt: number,
): boolean {
  const { player: p } = state;
  const job = jobOn(state);
  const { signS, awayS } = data.jobs[0];
  if (input.sign) sign(state, 1, job);
  const asked = input.board && !p.boardSpent;
  p.boardSpent ||= asked;
  if (asked && job.off && !p.board) {
    state.events.push({ type: 'notMine' });
    return false;
  }
  // Asked for with a load up or mid-swing, it comes once that's done. Asked again, it doesn't.
  if (asked && !p.board) p.boardDue = !p.boardDue;
  const show = (up: boolean): void => {
    p.board = up;
    p.boardDue = false;
    // Whatever's pressed right now has had its turn.
    p.mainSpent ||= input.main;
    p.secondSpent ||= input.second;
    p.grabSpent ||= input.grab;
    p.swapSpent ||= input.swap;
    p.toolSpent ||= input.tool || input.toolBack;
    p.pickDue = null;
    p.sweep.on = false;
    begin(p, 'none');
    state.events.push({ type: 'board', up });
  };
  if (!p.board) {
    if (!p.boardDue || !free) return false;
    show(true);
    return true;
  }
  const signing = job.ready && !job.done;
  // Signed for, it goes away by itself, just after the wind gets up.
  const over = job.done && job.sinceS >= awayS && job.sinceS - dt < awayS;
  const other =
    (input.second && !p.secondSpent) ||
    (input.grab && !p.grabSpent) ||
    (input.swap && !p.swapSpent) ||
    ((input.tool || input.toolBack) && !p.toolSpent);
  if (asked || over || other || (input.main && !p.mainSpent && !signing)) {
    show(false);
    return false;
  }
  if (signing && input.main && !p.mainSpent) {
    sign(state, dt / signS, job);
    // The press that signed it doesn't go on to put it away.
    if (job.done) p.mainSpent = true;
  }
  return true;
}

export function useHands(state: GameState, data: GameData, input: Input, dt: number): void {
  const p = state.player;
  const t = data.throwing;
  const tl = data.tools;
  if (!input.main) {
    p.mainSpent = false;
    p.scoop.onward = null;
  }
  if (!input.second) p.secondSpent = false;
  if (!input.grab) p.grabSpent = false;
  if (!input.swap) p.swapSpent = false;
  if (!input.pick) p.pickSpent = false;
  else if (!p.pickSpent) {
    p.pickSpent = true;
    p.pickDue = input.pick;
  }
  if (!input.source) p.sourceSpent = false;
  if (!input.tool && !input.toolBack) p.toolSpent = false;
  const tip = input.dumpLeft || input.dumpRight;
  if (!tip) p.dumpSpent = false;
  if (!input.board) p.boardSpent = false;
  const act = p.act;
  act.s += dt;
  // Up in the air there's nothing to brace against, so whatever they've asked for waits for the ground.
  if (aloft(p)) {
    // Signing off in a panel takes no hands.
    if (input.sign) sign(state, 1, jobOn(state));
    return;
  }
  const free =
    act.kind === 'none' || act.kind === 'sweep' || (act.kind === 'throw' && act.s >= t.recoverS);
  if (free && act.kind === 'throw') begin(p, 'none');
  if (useBoard(state, data, input, free && p.load <= 0, dt)) return;

  // Tipping a load out comes ahead of everything else those buttons do. Asked for while the blade's
  // still filling or coming up, it happens as soon as it can.
  if (tip && !p.dumpSpent) {
    p.dumpSpent = true;
    if (dumps(state, data, input.main)) {
      p.secondSpent = p.toolSpent = p.swapSpent = p.grabSpent = true;
      p.dumpTo = input.dumpLeft ? -1 : 1;
      p.dumpDue = true;
    }
  }
  if (p.dumpDue && act.kind !== 'dig') {
    const up = act.kind !== 'lift' || act.s >= bladeOf(state, data).liftS * tl.toss.afterLift;
    if (p.load <= 0) p.dumpDue = false;
    else if (up) {
      p.dumpDue = false;
      begin(p, 'dump');
      return;
    }
  }

  turnBlade(state, data, input, dt);
  const change = (input.tool || input.toolBack) && !p.toolSpent;
  // With nothing to put down, the button for it changes tools as well.
  const next = !tl.putsDown && input.grab && !p.grabSpent;
  const last = input.swap && !p.swapSpent;
  if (free && (change || next || last || p.pickDue)) {
    const picked = p.pickDue;
    p.toolSpent = p.swapSpent = p.grabSpent = true;
    p.pickDue = null;
    if (picked) changeTool(state, data, picked, 'wheel');
    else if (change || next)
      changeTool(state, data, nextTool(state, change && input.toolBack ? -1 : 1), 'step');
    else changeTool(state, data, lastTool(state), 'last');
    return;
  }
  if (free && input.grab && !p.grabSpent) {
    p.grabSpent = true;
    const near = shovelInReach(state, data);
    // The brush goes back on the belt if there's a shovel to pick up, and stays put if there isn't.
    if (!near && (p.brush || p.salting || p.toy)) return;
    if (near || p.shovel) dropSnow(state, data);
    p.brush = p.salting = false;
    p.toy = null;
    // There's room for another, so picking one up leaves the rest where they are.
    if (!near && p.shovel) putDown(state, data);
    if (near) {
      near.held = true;
      p.shovel = near.id;
      state.events.push({ type: 'grab', shovel: near.id });
    }
    begin(p, 'none');
    return;
  }
  if (free && input.source && !p.sourceSpent && inHand(state) === 'hands') {
    p.sourceSpent = true;
    p.source = p.source === 'near' ? 'carried' : 'near';
  }

  const mainNew = input.main && !p.mainSpent;
  // One button does the whole job with a shovel: hold to push and fill, let go to throw.
  const letGoOfLoad = p.shovel !== null && p.load > 0 && !input.main;
  const toss = (): void => {
    aimToss(state, data);
    begin(p, 'toss');
  };
  const secondNew = input.second && !p.secondSpent;
  // Out in the town there's nothing to dig, so whatever they've got only waves about.
  const work =
    p.shovel !== null || p.salting || p.toy
      ? mainNew
      : secondNew || (mainNew && p.source === 'near');
  if (work && p.load <= 0 && !p.ball && p.act.kind === 'none' && !state.snow.holds(p.x, p.z)) {
    p.mainSpent ||= input.main;
    p.secondSpent ||= input.second;
    if (state.town) state.events.push({ type: 'noYard' });
    return;
  }
  if (p.toy) {
    useToy(state, data, p.toy, input, dt);
    return;
  }
  if (p.salting) {
    if (!input.main) begin(p, 'none');
    else {
      if (p.act.kind !== 'salt') {
        if (!mainNew) return;
        begin(p, 'salt');
      }
      if (p.act.s > 0.18 && !spread(state, data, dt)) {
        // Out of money. They have to let go and try again to be told again.
        p.mainSpent = true;
        begin(p, 'none');
      }
    }
    return;
  }
  if (p.brush) {
    p.sweep.on &&= input.main;
    if (!input.main) begin(p, 'none');
    else if (sweep(state, data, dt)) {
      if (p.act.kind !== 'sweep') begin(p, 'sweep');
      p.mainSpent = true;
    } else {
      if (!p.mainSpent) state.events.push({ type: 'noCar' });
      p.mainSpent = true;
      if (p.act.kind !== 'none') begin(p, 'none');
    }
    return;
  }
  switch (p.act.kind) {
    case 'none':
      if (letGoOfLoad) toss();
      else if (typeof p.scoop.onward === 'number' && p.load <= 0) {
        // On down the steps, for as long as it's held.
        const next = stepBelow(state, data, p.scoop.onward);
        if (next) startScoop(state, data, next);
      } else if (p.load > 0) {
        if (mainNew && !p.shovel) {
          p.mainSpent = true;
          toss();
        } else if (secondNew && !p.shovel) {
          p.secondSpent = true;
          if (p.pocket >= t.pocket) state.events.push({ type: 'pocketFull' });
          else begin(p, 'pack');
        }
      } else if (p.shovel) {
        if (mainNew) {
          p.mainSpent = true;
          const { push, blow } = bladeOf(state, data);
          if (push) startShove(state, data);
          else if (blow) startBlow(state);
          else startScoop(state, data);
        } else if (input.second && !p.secondSpent && canChop(state, data)) {
          // The button that tips a load out chops too, but never with the same press.
          p.digAt = iceSpot(state, data);
          begin(p, 'chop');
        }
      } else if (mainNew) {
        if (p.ball) {
          p.mainSpent = true;
          p.power = 0;
          begin(p, 'wind');
        } else startBall(state, data);
      } else if (secondNew) {
        p.secondSpent = true;
        if (!p.ball) startScoop(state, data);
        else if (p.pocket < t.pocket) {
          p.pocket++;
          p.ball = false;
          state.events.push({ type: 'packed', pocket: p.pocket });
        } else state.events.push({ type: 'pocketFull' });
      }
      break;

    case 'dig':
      if (p.scoop.drop) {
        if (!pushStep(state, data, dt)) break;
        // Left halfway, it's over, and the next press starts afresh.
        p.scoop.onward = input.main && pushedOff(p.scoop.drop) ? p.scoop.drop.y : null;
        p.scoop.drop = null;
        begin(p, 'none');
        break;
      }
      scoop(state, data, p.shovel ? input.main && !p.dumpDue : input.second, dt);
      break;

    case 'chop': {
      const { hitS, doneS } = data.ice.chop;
      if (p.act.s < hitS * 0.6) p.digAt = iceSpot(state, data);
      if (p.act.s >= hitS && !p.act.done) {
        p.act.done = true;
        chop(state, data);
      }
      // Held down, it keeps chopping.
      if (p.act.s >= doneS) begin(p, 'none');
      break;
    }

    case 'shove':
      shove(state, data, input.main, input.run && input.moveZ > 0 && p.stamina > 0.02, dt);
      break;

    case 'heave':
      heave(state, data);
      break;

    case 'blow':
      blowOn(state, data, input.main, dt);
      break;

    case 'lift': {
      const { liftS } = bladeOf(state, data);
      if (letGoOfLoad && !p.dumpDue) {
        if (act.s >= liftS * tl.toss.afterLift) toss();
      } else if (mainNew && !p.shovel && act.s >= liftS * 0.65) {
        // Late in the lift the next press already counts.
        p.mainSpent = true;
        toss();
      } else if (act.s >= liftS) begin(p, 'none');
      break;
    }

    case 'toss':
      if (!act.done && act.s >= tl.toss.releaseS) {
        act.done = true;
        release(state, data, p.tossTo, p.shovel ? p.tossTo.gentle : 0);
      }
      if (mainNew && p.shovel && act.s >= tl.toss.againS) {
        p.mainSpent = true;
        startScoop(state, data);
      } else if (act.s >= tl.toss.totalS) begin(p, 'none');
      break;

    case 'dump': {
      const { tipS, againS, totalS } = tl.dump;
      if (!act.done && act.s >= tipS) {
        act.done = true;
        tipOut(state, data);
      }
      if (mainNew && act.s >= againS) {
        p.mainSpent = true;
        startScoop(state, data);
      } else if (act.s >= totalS) begin(p, 'none');
      break;
    }

    case 'gather':
      if (!act.done && act.s >= t.scoopS) {
        act.done = true;
        const r = 0.17;
        state.snow.cut({ x: p.digAt.x, z: p.digAt.z, yaw: 0, w: r, l: r }, 0.3, t.ballM3);
        state.events.push({ type: 'gather', ...p.digAt });
      }
      if (act.s >= t.gatherS) {
        p.ball = true;
        p.power = 0;
        begin(p, input.main ? 'wind' : 'none');
      }
      break;

    case 'draw':
      if (act.s >= t.drawS) {
        p.ball = true;
        p.power = 0;
        begin(p, input.main ? 'wind' : 'none');
      }
      break;

    case 'wind': {
      const most = powerLeft(p, data);
      const before = p.power;
      p.power = Math.min(most, p.power + dt / t.windS);
      if (p.power === most && before < most && most < 1) state.events.push({ type: 'tired' });
      if (secondNew) {
        p.secondSpent = true;
        p.mainSpent = true;
        p.power = 0;
        begin(p, 'none');
      } else if (!input.main) startThrow(state, data);
      break;
    }

    case 'pack':
      if (act.s >= t.packS) {
        const made = clamp(Math.floor(p.load / t.ballM3), 1, t.pocket - p.pocket);
        p.pocket += made;
        p.load = Math.max(0, p.load - made * t.ballM3);
        if (p.load > 0) release(state, data, aimAtSnow(state, data, 0.7, 0.7));
        state.events.push({ type: 'packed', pocket: p.pocket });
        begin(p, 'none');
      }
      break;

    case 'throw':
      if (!act.done && act.s >= t.releaseS) {
        act.done = true;
        letGo(state, data);
      }
      break;
  }
}
