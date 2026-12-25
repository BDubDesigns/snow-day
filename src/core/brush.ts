import type { GameData } from '../data';
import { eyeOf, lookDir, type Vec } from './aim';
import { spawnBody } from './bodies';
import type { Face } from './carSnow';
import type { GameState } from './state';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A spot on the car's skin: where it is in the yard, the way it faces, and which face it's on. */
export interface CarSpot extends Vec {
  nx: number;
  ny: number;
  nz: number;
  face: Face;
}

/** Puts a spot squarely on a face, from a place near it (measured from the car's middle). */
export function onFace(state: GameState, face: Face, x: number, y: number, z: number): CarSpot {
  const { shape } = state.car;
  const at = (lx: number, ly: number, lz: number, nx: number, ny: number, nz: number): CarSpot => {
    const n = Math.hypot(nx, ny, nz);
    return {
      x: lx + shape.x,
      y: ly,
      z: lz + shape.z,
      nx: nx / n,
      ny: ny / n,
      nz: nz / n,
      face,
    };
  };
  if (face === 'top') {
    // Never past the edge, where there's nothing to rest on.
    let lx = x;
    let lz = z;
    for (let i = 0; i < 30 && shape.edge(lx, lz) < 0.02; i++) {
      const out = shape.away(lx, lz);
      lx -= out.x * 0.02;
      lz -= out.z * 0.02;
    }
    const e = 0.05;
    const slope = (a: number, b: number): number => clamp((a - b) / (2 * e), -1, 1);
    return at(
      lx,
      shape.top(lx, lz),
      lz,
      -slope(shape.top(lx + e, lz), shape.top(lx - e, lz)) * (Math.abs(lx) < 0.45 ? 1 : 0),
      1,
      -slope(shape.top(lx, lz + e), shape.top(lx, lz - e)) *
        (Math.abs(lz) < shape.halfD - 0.25 ? 1 : 0),
    );
  }
  if (face === 'left' || face === 'right') {
    const s = face === 'left' ? 1 : -1;
    const lz = clamp(z, -shape.halfD + 0.3, shape.halfD - 0.3);
    const ly = clamp(y, 0.3, Math.max(shape.railY(lz), shape.deck(shape.beltX, lz)) - 0.03);
    const e = 0.03;
    const lean = clamp((shape.sideX(lz, ly - e) - shape.sideX(lz, ly + e)) / (2 * e), 0, 1.4);
    return at(s * shape.sideX(lz, ly), ly, lz, s, lean, 0);
  }
  const s = face === 'nose' ? 1 : -1;
  const lx = clamp(x, -0.6, 0.6);
  const ly = clamp(y, 0.3, 0.78);
  const back = ly > shape.data.bumper.y ? shape.setBack(s) : 0;
  return at(lx, ly, s * (shape.halfD - back), 0, 0, s);
}

/**
 * The spot on the car they're looking at, if it's in reach of the brush. The roof is about as high as
 * their eyes, so there the view's tilt picks how far across it to reach: a little up is a little farther.
 */
export function aimAtCar(state: GameState, data: GameData): CarSpot | null {
  const { shape } = state.car;
  const p = state.player;
  const { reachM, roofTilt } = data.tools.brush;
  const eye = eyeOf(state, data);
  const e = { x: eye.x - shape.x, y: eye.y, z: eye.z - shape.z };
  if (shape.outside(e.x, e.z) > reachM) return null;
  const flat = { x: Math.sin(p.yaw), z: -Math.cos(p.yaw) };
  const spot = (s: number): { x: number; z: number } => ({
    x: e.x + flat.x * s,
    z: e.z + flat.z * s,
  });
  // Where the car is along that line, and where it stands about eye height.
  let on = -1;
  let off = -1;
  let high = -1;
  let far = -1;
  for (let s = 0.05; s <= reachM; s += 0.03) {
    const { x, z } = spot(s);
    if (shape.edge(x, z) < 0.03) continue;
    if (on < 0) on = s;
    off = s;
    const { from, to } = shape.cabin;
    const roofed = z > from && z < to && Math.abs(x) < shape.railX(z);
    if (roofed && shape.top(x, z) > e.y - 0.36) {
      if (high < 0) high = s;
      far = s;
    }
  }
  const roof = (): CarSpot | null => {
    const start = spot(high);
    const lip = Math.atan2(shape.top(start.x, start.z) - e.y, high);
    const up = (p.pitch - lip) / roofTilt;
    if (up < 0 || up > 2.6) return null;
    const at = spot(high + (far - high) * Math.min(1, up));
    return onFace(state, 'top', at.x, 0, at.z);
  };
  if (high > 0) {
    const at = roof();
    if (at) return at;
  }
  const dir = lookDir(p.yaw, p.pitch);
  const level = Math.max(0.05, Math.hypot(dir.x, dir.z));
  for (let t = 0.1; t * level <= reachM && t < 3; t += 0.015) {
    const x = e.x + dir.x * t;
    const y = e.y + dir.y * t;
    const z = e.z + dir.z * t;
    if (y < 0.2) break;
    if (!shape.inside(x, y, z)) continue;
    const foot = shape.deck(shape.beltX, z);
    const { from, to } = shape.cabin;
    const ax = Math.abs(x);
    const beside = z > from && z < to && y > foot - 0.02 && ax > shape.railX(z) - 0.02;
    if (beside && shape.railY(z) - foot > 0.06) {
      return onFace(state, x > 0 ? 'left' : 'right', x, y, z);
    }
    if (ax > shape.halfW) return onFace(state, x > 0 ? 'left' : 'right', x, y, z);
    const out = shape.away(x, z);
    if (shape.top(x, z) - y < -shape.outside(x, z) && shape.edge(x, z) > 0) {
      return onFace(state, 'top', x, y, z);
    }
    if (Math.abs(out.x) > Math.abs(out.z)) {
      return onFace(state, x > 0 ? 'left' : 'right', x, y, z);
    }
    return onFace(state, z > 0 ? 'nose' : 'tail', x, y, z);
  }
  // Looking past it: as far that way as they can reach.
  if (on < 0 || p.pitch > 0.35 || p.pitch < -0.9) return null;
  const at = spot(off);
  return onFace(state, 'top', at.x, 0, at.z);
}

/** One tick of brushing: the head follows where they look, and whatever snow is there goes with it. */
export function sweep(state: GameState, data: GameData, dt: number): boolean {
  const p = state.player;
  const { car } = state;
  const { shape } = car;
  const b = data.tools.brush;
  const w = p.sweep;
  const goal = aimAtCar(state, data);
  if (!goal) {
    w.on = false;
    return false;
  }
  const first = !w.on;
  if (first) {
    Object.assign(w, { ...goal, on: true, hopS: b.hopS, scrub: 0, push: 0, speed: 0 });
    w.at = { x: goal.x, y: goal.y, z: goal.z };
  }
  const before = { ...w.at };
  const face = w.face;
  const gap = Math.hypot(goal.x - w.x, goal.y - w.y, goal.z - w.z);
  if (!first && goal.face !== w.face) {
    // Over an edge it stays in touch. Any farther, and it lifts, moves over and comes down again.
    w.face = goal.face;
    if (gap > 0.35) w.hopS = Math.max(w.hopS, b.hopS);
  }
  const weight = state.snow.storm.kgPerM3 / 130;
  const heavy = Math.min(1, (w.push * weight) / b.heavyM3);
  const most = b.moveMps * (1 - 0.62 * heavy) * dt;
  const go = Math.min(gap * (1 - Math.exp(-b.followPerS * dt)), most);
  const k = gap > 1e-5 ? go / gap : 0;
  const next = onFace(
    state,
    w.face,
    w.x + (goal.x - w.x) * k - shape.x,
    w.y + (goal.y - w.y) * k,
    w.z + (goal.z - w.z) * k - shape.z,
  );
  Object.assign(w, next);
  // Held still, the arm scrubs from side to side, so a tap still clears a patch.
  const pace = go / dt;
  const still = clamp(1 - pace / b.scrubUnderMps, 0, 1);
  w.scrubbing += (still - w.scrubbing) * (1 - Math.exp(-8 * dt));
  w.scrub += dt * b.scrubHz * Math.PI * 2;
  const wide = Math.sin(w.scrub) * b.scrubM * w.scrubbing;
  const at = onFace(
    state,
    w.face,
    w.x + Math.cos(p.yaw) * wide - shape.x,
    w.y,
    w.z + Math.sin(p.yaw) * wide - shape.z,
  );
  w.at = { x: at.x, y: at.y, z: at.z };
  const move = { x: at.x - before.x, y: at.y - before.y, z: at.z - before.z };
  const len = Math.hypot(move.x, move.y, move.z);
  w.speed += (len / dt - w.speed) * (1 - Math.exp(-18 * dt));
  if (len > 1e-4) {
    const ease = 1 - Math.exp(-len * 30);
    w.go = {
      x: w.go.x + (move.x / len - w.go.x) * ease,
      y: w.go.y + (move.y / len - w.go.y) * ease,
      z: w.go.z + (move.z / len - w.go.z) * ease,
    };
  }
  if (w.hopS > 0) {
    w.hopS -= dt;
    return true;
  }
  const lx = at.x - shape.x;
  const lz = at.z - shape.z;
  let volume = 0;
  if (w.face === 'top' || face === 'top') {
    volume = car.sweep(
      { x: before.x - shape.x, z: before.z - shape.z },
      { x: lx, z: lz },
      b.headW,
      b.headM,
      () => state.rng.range(-1, 1),
    );
  }
  if (w.face !== 'top' && w.face === face) {
    const along = w.face === 'left' || w.face === 'right' ? lz : lx;
    const off = car.wipe(w.face, along, at.y, b.headW * 0.46, len);
    // What clings is thin, but it still has to go somewhere.
    volume = off * b.clingM;
    if (volume > 0) car.shedAt(lx, lz, volume);
  }
  w.push += (volume / Math.max(len, 0.004) / 12 - w.push) * (1 - Math.exp(-9 * dt));
  const { mirror } = shape.data;
  for (const side of [0, 1] as const) {
    const mx = (side ? -1 : 1) * (shape.halfW + mirror.outM / 2);
    if (Math.hypot(lx - mx, at.y - mirror.y - 0.05, lz - mirror.z) > b.headW * 0.6 + 0.06) continue;
    const cap = car.knock(side);
    if (cap > 0) car.shedAt(mx, mirror.z, cap);
  }
  if (len > 1e-4) {
    state.events.push({
      type: 'sweep',
      x: at.x,
      y: at.y,
      z: at.z,
      volume,
      speed: w.speed,
      face: w.face,
      dir: { ...w.go },
    });
  }
  return true;
}

/** Snow slumps and slides off the car, and falls to the ground beside it as snow to shovel. */
export function stepCar(state: GameState, data: GameData): void {
  const { car } = state;
  const { shape } = car;
  car.settle();
  if (state.carDone && car.finishing) car.finish();
  const { everyTicks, doneShare } = data.car.snow;
  const { gravity } = data.throwing;
  for (const s of car.takeShed()) {
    // It leaves with just enough push to clear the doors and land beside them.
    const clear = shape.halfW + 0.1 + state.rng.range(0, 0.13);
    const drop = Math.max(0.12, s.y - 0.55);
    const t = Math.sqrt((2 * drop) / gravity);
    const side = Math.abs(s.nx) > 0.6;
    const need = side
      ? clear - Math.abs(s.x)
      : Math.max(0.1, 0.12 + state.rng.range(0, 0.12) - shape.outside(s.x, s.z));
    const v = Math.max(0.35, need / t);
    const r = clamp(Math.cbrt(s.volume) * 0.42, 0.022, 0.11);
    spawnBody(
      state,
      'clump',
      { x: s.x + shape.x + s.nx * 0.05, y: s.y + 0.05, z: s.z + shape.z + s.nz * 0.05 },
      { x: s.nx * v, y: 0.1, z: s.nz * v },
      { r, volume: s.volume },
    );
    state.events.push({
      type: 'shed',
      x: s.x + shape.x,
      y: s.y,
      z: s.z + shape.z,
      volume: s.volume,
    });
  }
  if (state.ticks % everyTicks !== 0) return;
  const { player } = state;
  const near =
    shape.outside(player.x - shape.x, player.z - shape.z) < data.tools.brush.reachM * 0.7;
  if (near && !state.byCar) state.events.push({ type: 'byCar' });
  state.byCar = near;
  state.carShare = car.share();
  if (!state.carDone && state.carShare >= doneShare) {
    state.carDone = true;
    car.finishing = true;
    state.events.push({ type: 'carClear' });
  }
}
