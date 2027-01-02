import type { GameData, ToyId } from '../data';
import { eyeOf, landingAt, lookDir, releasePoint } from './aim';
import { type Hit, spawnBody, wreckSnowmen } from './bodies';
import { duck, standsAt } from './neighbors';
import { begin, powerLeft } from './player';
import { leftOf, useUp } from './purse';
import type { Body, GameState, Input } from './state';
import { openWay } from './world';

// Things to light and throw. Every lump of snow one of them digs up is real: it comes out of the yard, flies, and lies
// where it lands, so a hole in one place is a mess in another. No drawing in here, and the numbers are in data/toys.ts.

/** Slower than this it's done bouncing (m/s). */
const STILL_MPS = 0.9;
/** How much of it has sunk into the snow where it lies, as a share of its size. */
const SUNK = 0.4;
/** The hole starts this far above the top of the snow, at the most, for it to blow any away. */
const LOW_M = 0.02;

const sq = (n: number): number => n * n;

/** Whether one of their own is out there, about to go off. */
export const burning = ({ bodies }: GameState): boolean => bodies.some((b) => b.toy && !b.theirs);

/** With one in hand: press to light it, hold to wind up, and let go to throw. The other button pinches it out again. */
export function useToy(
  state: GameState,
  data: GameData,
  toy: ToyId,
  input: Input,
  dt: number,
): void {
  const { player: p } = state;
  const { act } = p;
  const t = data.toys[toy];
  const { windS, releaseS, recoverS } = data.throwing;
  const putOut = input.second && !p.secondSpent;
  switch (act.kind) {
    case 'none':
      if (!input.main || p.mainSpent) return;
      p.mainSpent = true;
      // One at a time. Half of the fun's in watching the last one.
      if (burning(state)) return;
      if (leftOf(state, toy) < 1) {
        state.events.push({ type: 'noneLeft', toy });
        return;
      }
      begin(p, 'light');
      state.events.push({ type: 'strike', toy });
      break;

    case 'light':
      if (putOut) {
        p.secondSpent = true;
        begin(p, 'none');
      } else if (act.s >= t.lightS) {
        p.lit = t.fuseS;
        p.power = 0;
        begin(p, 'wind');
        state.events.push({ type: 'lit', toy });
      }
      break;

    case 'wind':
      p.power = Math.min(powerLeft(p, data), p.power + dt / windS);
      if (putOut) {
        p.secondSpent = true;
        p.lit = null;
        p.power = 0;
        begin(p, 'none');
        state.events.push({ type: 'doused', toy });
      } else if (!input.main || (p.lit ?? 0) <= t.dropS) {
        // Nobody hangs on to it for long.
        p.mainSpent = true;
        begin(p, 'throw');
      }
      break;

    case 'throw':
      if (!act.done && act.s >= releaseS) {
        act.done = true;
        letFly(state, data, toy);
      }
      if (act.s >= recoverS) begin(p, 'none');
      break;
  }
}

/** It leaves their hand, with whatever's left of its fuse. */
function letFly(state: GameState, data: GameData, toy: ToyId): void {
  const { player: p } = state;
  if (p.lit === null) return;
  const { slowMps, fastMps, r } = data.toys[toy];
  const up = lookDir(p.yaw, p.pitch + (data.throwing.liftDeg * Math.PI) / 180);
  const at = releasePoint(state, data);
  // Never from the far side of a wall they're right up against.
  const open = openWay(data, p, at);
  at.x = p.x + (at.x - p.x) * open;
  at.z = p.z + (at.z - p.z) * open;
  const mps = slowMps + (fastMps - slowMps) * p.power;
  const v = { x: up.x * mps + p.vx * 0.5, y: up.y * mps, z: up.z * mps + p.vz * 0.5 };
  spawnBody(state, 'toy', at, v, { r, volume: 0, power: p.power, toy, fuseS: p.lit });
  p.lit = null;
  useUp(state, toy);
  state.events.push({ type: 'throw', power: p.power, toy });
}

/** One tick of the fuse of whatever's lit in their hand. Put down any other way, it's out. */
export function stepFuse(state: GameState, data: GameData, dt: number): void {
  const { player: p } = state;
  if (p.lit === null) return;
  const { toy } = p;
  if (!toy || (p.act.kind !== 'wind' && p.act.kind !== 'throw') || state.motor?.on) {
    p.lit = null;
    if (toy) state.events.push({ type: 'doused', toy });
    return;
  }
  p.lit -= dt;
  if (p.lit > 0) return;
  // Up in the air off a trampoline they can't let go of it. Serves them right.
  const at = eyeOf(state, data);
  const ahead = lookDir(p.yaw, 0);
  const near = { x: at.x + ahead.x * 0.5, y: at.y - 0.3, z: at.z + ahead.z * 0.5 };
  const { r } = data.toys[toy];
  spawnBody(state, 'toy', near, { x: 0, y: 0, z: 0 }, { r, volume: 0, toy, fuseS: 0 });
  useUp(state, toy);
  p.lit = null;
  begin(p, 'none');
}

/** It's landed on something: snow catches it, and anything harder bounces it. Returns true if it's used up, which it never is. */
export function landToy(
  state: GameState,
  data: GameData,
  b: Body,
  toy: ToyId,
  { nx, ny, nz, on }: Hit,
): boolean {
  const { bounce } = data.toys[toy];
  const speed = Math.hypot(b.vx, b.vy, b.vz);
  const plop = (): void => {
    if (speed > STILL_MPS)
      state.events.push({ type: 'plop', toy, on, speed, x: b.x, y: b.y, z: b.z });
  };
  const stop = (): void => {
    b.resting = true;
    b.vx = b.vy = b.vz = 0;
  };
  if (on === 'snow' && ny > 0.5) {
    plop();
    stop();
    b.y = state.snow.heightAt(b.x, b.z) + b.r * (1 - SUNK);
    return false;
  }
  // He's packed snow all the way through, so it goes in up to the fuse.
  if (on === 'snowman') {
    plop();
    stop();
    b.perched = b.inMan = true;
    return false;
  }
  plop();
  const into = b.vx * nx + b.vy * ny + b.vz * nz;
  if (into < 0) {
    b.vx = (b.vx - into * nx) * 0.7 - into * nx * bounce;
    b.vy = (b.vy - into * ny) * (ny > 0.5 ? 1 : 0.7) - into * ny * bounce;
    b.vz = (b.vz - into * nz) * 0.7 - into * nz * bounce;
  }
  // Back out of whatever it went into.
  b.x += nx * b.r;
  b.z += nz * b.r;
  if (ny > 0.5) {
    b.y += b.r * 0.5;
    if (Math.hypot(b.vx, b.vy, b.vz) < STILL_MPS) {
      stop();
      b.perched = on !== 'ground';
    }
  }
  return false;
}

/**
 * Bang. What was lying there goes up in lumps, and most of it comes down in a ring round the hole. In the other
 * player's game it's only a noise and a flash: the snow's theirs to move, and gets here with the rest of theirs.
 */
export function goOff(
  state: GameState,
  data: GameData,
  at: Pick<Body, 'x' | 'y' | 'z' | 'theirs'>,
  toy: ToyId,
): void {
  const { blast } = data.toys[toy];
  const { snow, player: p, car, rng } = state;
  const { x, y, z } = at;
  const theirs = at.theirs === true;
  const top = snow.heightAt(x, z);
  const deep = snow.holds(x, z) ? snow.depthAt(x, z) : 0;
  // Dry snow flies further than wet, and the higher up it goes off the less it reaches.
  const flies = Math.sqrt(snow.storm.toss.reach);
  const over = Math.max(0, y - top - LOW_M);
  const r = Math.sqrt(Math.max(0, sq(blast.r * flies) - sq(over)));
  const away = Math.hypot(x - p.x, z - p.z);
  let volume = 0;
  let wet = 0;
  if (!theirs && r > 0.1) {
    const full = r / (blast.r * flies);
    volume = snow.blast(x, z, r, blast.digM * full, rng.range(0, Math.PI * 2), blast.dusts);
    if (volume > 0) {
      ({ wet } = snow.took);
      // Some of it's only a cloud by now, and the wind has that.
      throwUp(state, data, { x, y: snow.heightAt(x, z), z }, volume * (1 - blast.mist), r, blast);
      if (!state.job.done) state.job.started = true;
      state.job.toyed = toy;
    }
    // Right under it the ice goes too, and lies there in bits for the next one to throw about.
    if (snow.icy) snow.crack(x, z, r * blast.cracks);
  }
  state.events.push({ type: 'bang', toy, x, y, z, volume, r, deep, wet, away, theirs });
  if (away < blast.shove.m && !state.motor?.on) {
    const hard = blast.shove.mps * (1 - away / blast.shove.m);
    const [dx, dz] = away > 0.05 ? [p.x - x, p.z - z] : [-Math.sin(p.yaw), Math.cos(p.yaw)];
    const k = hard / Math.max(0.05, Math.hypot(dx, dz));
    p.vx += dx * k;
    p.vz += dz * k;
  }
  for (const n of state.neighbors) {
    const where = standsAt(state, data, n);
    if (where && Math.hypot(where.x - x, where.z - z) < blast.startlesM) duck(state, data, n);
  }
  if (theirs) return;
  const { shape } = car;
  if (!shape.gone && shape.outside(x - shape.x, z - shape.z) < blast.car.m) {
    const shook = car.shake(x - shape.x, z - shape.z, shape.halfW + blast.car.m, blast.car.share);
    if (shook > 0) car.knock(x > shape.x ? 0 : 1);
  }
  wreckSnowmen(state, data, at, blast.snowman);
}

/** What was in the hole goes up in lumps, and every one of them is on its way to somewhere. */
function throwUp(
  state: GameState,
  data: GameData,
  from: { x: number; y: number; z: number },
  volume: number,
  r: number,
  blast: GameData['toys'][ToyId]['blast'],
): void {
  const { rng, snow } = state;
  const { clump, pieces } = { ...snow.storm.toss, ...snow.storm.air };
  const { gravity } = data.throwing;
  const { wet, broken, packed } = snow.took;
  const flies = Math.sqrt(snow.storm.toss.reach);
  const n = Math.max(6, Math.round((blast.clumps * (r / blast.r)) / Math.sqrt(clump)));
  const turn = rng.range(0, Math.PI * 2);
  for (let i = 0; i < n; i++) {
    // Evenly round it, near enough, so it's a ring and not a heap to one side.
    const way = turn + ((i + rng.range(0, 1)) / n) * Math.PI * 2 * 3;
    const [out, far] = blast.outM;
    const falls = i < n * blast.back;
    const goes = falls
      ? r * 0.9 * Math.sqrt(rng.next())
      : Math.sqrt(rng.range(sq(out), sq(far))) * flies;
    const start = Math.min(goes, r * rng.range(0.1, 0.5));
    const at = {
      x: from.x + Math.cos(way) * start,
      y: 0,
      z: from.z + Math.sin(way) * start,
    };
    at.y = landingAt(state, at.x, at.z) + 0.1;
    const up = rng.range(...blast.upMps) * (falls ? 0.8 : 1);
    const mps = (goes - start) / ((2 * up) / gravity);
    spawnBody(
      state,
      'clump',
      at,
      { x: Math.cos(way) * mps, y: up, z: Math.sin(way) * mps },
      {
        r: (0.035 + 0.045 * rng.next()) * pieces,
        volume: volume / n,
        ...{ wet, broken, packed },
      },
    );
  }
}
