import type { GameData, Yard } from '../data';
import { blowerOf } from './blower';
import { type GameState, type Input, newHop, type Player } from './state';

// Getting off the ground: a small hop, and a trampoline. It only ever takes them up. What they can walk through, climb
// or get past is the same in the air as it is on foot, so there's nowhere a hop gets anybody that walking wouldn't. The
// one thing it's good for getting up on is the trampoline.

type Mat = NonNullable<Yard['trampoline']>;
type Spot = { x: number; z: number };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** How stiff their knees are (per second), and how much of a landing goes into them. */
const KNEES = { perS: 14, takes: 0.7 };
/** With their boots no further under the ground than this on the way up, it's only a slope they're hopping up (m). */
const SLOPE_M = 0.08;
/** The most a mat stiffens for somebody who's late with the button. */
const LATE = 2;

/** They're off the ground, or as good as, so their hands wait. */
export const aloft = ({ hop }: Player): boolean => hop.at !== 'ground';

/** The trampoline a spot's on, if it's on one. `matOnly` leaves its frame out. */
export function matAt(data: GameData, { x, z }: Spot, matOnly = false): Mat | null {
  const { trampoline: t } = data.yard;
  return t && Math.hypot(x - t.x, z - t.z) < (matOnly ? t.matR : t.r) ? t : null;
}

/** How high a step up onto a trampoline is from where their feet are, or null if there's none that way (m). */
export function stepUp(state: GameState, data: GameData, to: Spot): number | null {
  const p = state.player;
  if (matAt(data, p) || !matAt(data, to)) return null;
  return state.snow.heightAt(to.x, to.z, true) - (p.y + Math.max(0, p.up));
}

/** Keeps somebody on the ground from walking in under one that's too high to step up on. */
export function besideMat(state: GameState, data: GameData, at: Spot): Spot {
  const { trampoline: t } = data.yard;
  const p = state.player;
  if (!t || matAt(data, p)) return at;
  const wheels = blowerOf(state, data) !== null;
  const room = t.r + data.player.radiusM * 0.6;
  const [dx, dz] = [at.x - t.x, at.z - t.z];
  const d = Math.hypot(dx, dz);
  if (d >= room || d < 1e-6) return at;
  const [nx, nz] = [dx / d, dz / d];
  const rim = { x: t.x + nx * (t.r - 0.12), z: t.z + nz * (t.r - 0.12) };
  if (!wheels && (stepUp(state, data, rim) ?? 0) <= data.player.climbM) return at;
  return { x: t.x + nx * room, z: t.z + nz * room };
}

/** Puts them back on their feet, wherever they've just been put. */
export function onFoot(p: Player): void {
  p.up = 0;
  p.hop = newHop();
}

/** Whether hopping's something they do at all, as they are: on foot, with nothing too heavy in their hands. */
export const hops = (state: GameState, data: GameData): boolean =>
  !state.motor?.on && !state.player.board && blowerOf(state, data) === null;

/** Whether they could get off the ground right now. Halfway through a scoop or a throw, they finish that first. */
export function canHop(state: GameState, data: GameData): boolean {
  const { hop, act } = state.player;
  return hop.at === 'ground' && act.kind === 'none' && hops(state, data);
}

/**
 * One tick of it. `stand` is how high the snow holds them where they are now. Returns whether their feet are on the
 * ground, so whoever's walking knows to leave tracks.
 */
export function stepHop(
  state: GameState,
  data: GameData,
  input: Input,
  stand: number,
  dt: number,
): boolean {
  const p = state.player;
  const { hop: h } = p;
  const { hop, bounce, deepM } = data.player;
  if (!input.jump) h.spent = false;
  onto(state, data);
  const springs = h.clear !== null && h.clear >= bounce.clearShare;

  if (h.at === 'air') {
    h.mps -= hop.gravity * dt;
    h.y += h.mps * dt;
    // Going up, their boots may still be in the mat, or a slope may be coming up under them. More than that is a step.
    const up = h.mps > 0 ? -Math.max(SLOPE_M, -p.up) : 0;
    if (h.y - stand > up) {
      p.y = stand;
      p.up = h.y - stand;
      return false;
    }
    return land(state, data, stand, springs);
  }
  if (h.at === 'mat') {
    if (h.clear !== null) {
      give(state, data, input, stand, dt);
      return false;
    }
    // Off the side of it on the way down.
    p.y += p.up;
    p.up = 0;
    h.at = 'ground';
  }

  if (input.jump && !h.spent && canHop(state, data)) {
    h.spent = true;
    h.at = 'air';
    h.bounces = 0;
    h.y = p.y + p.up;
    p.y = stand;
    p.up = h.y - stand;
    const deep = hop.deepTakes * clamp(p.sunkM / deepM, 0, 1);
    h.mps = springs ? bounce.firstMps : hop.upMps * (1 - deep);
    state.events.push({ type: 'hop', x: p.x, y: stand, z: p.z });
    return false;
  }
  knees(p, springs ? -bounce.standsM : 0, dt);
  return true;
}

/** Notes what they've stepped onto, or off. */
function onto(state: GameState, data: GameData): void {
  const { player: p, snow } = state;
  const mat = matAt(data, p, true);
  if (!mat) {
    p.hop.clear = null;
    return;
  }
  const { clear: was } = p.hop;
  if (was !== null && state.ticks % 20 !== 0) return;
  const { thinM, clearShare } = data.player.bounce;
  const clear = snow.clearRound(mat.x, mat.z, mat.matR, thinM);
  p.hop.clear = clear;
  const springs = clear >= clearShare;
  if (was === null || springs !== was >= clearShare)
    state.events.push({ type: 'onMat', clear, springs });
}

/** Their knees bend a little as they land, and the mat gives under them as they stand. No faster than either would. */
function knees(p: Player, to: number, dt: number): void {
  const { hop: h } = p;
  const { perS } = KNEES;
  h.mps += (-(perS ** 2) * (p.up - to) - 2 * perS * h.mps) * dt;
  p.up += h.mps * dt;
}

/** Feet down. Returns whether that's the end of it. */
function land(state: GameState, data: GameData, stand: number, springs: boolean): boolean {
  const { player: p, snow } = state;
  const { hop: h } = p;
  const { bounce, step } = data.player;
  const speed = Math.max(0, -h.mps);
  const at = { x: p.x, y: stand, z: p.z };
  // Up onto something, they're not all the way up on it yet.
  p.y = Math.min(stand, h.y);
  p.up = 0;
  const mat = h.clear === null ? null : matAt(data, p, true);
  if (mat && speed > bounce.restMps) {
    h.at = 'mat';
    h.stiff = bounce.sagPerS;
    h.asked = false;
    h.bounces++;
    const volume = springs ? shakeOff(state, data, mat, speed / bounce.mostMps) : 0;
    h.clear = snow.clearRound(mat.x, mat.z, mat.matR, bounce.thinM);
    // They're a little way into it already.
    p.y = stand;
    p.up = Math.min(0, h.y - stand);
    state.events.push({
      type: 'bounce',
      ...at,
      speed,
      times: h.bounces,
      muffled: !springs,
      volume,
    });
    return false;
  }
  h.at = 'ground';
  h.mps = -speed * KNEES.takes;
  h.bounces = 0;
  // Both boots at once, and no harder than either lands on a walk.
  const [cos, sin] = [Math.cos(p.yaw), Math.sin(p.yaw)];
  for (const side of [-step.sideM, step.sideM])
    snow.press(p.x + cos * side, p.z + sin * side, step.radiusM, step.pack);
  p.strideM = 0;
  state.events.push({ type: 'landed', ...at, speed, deep: p.sunkM });
  return true;
}

/** Down in the mat: it slows them, stops them, and throws them back up as hard as they've earned. */
function give(state: GameState, data: GameData, input: Input, stand: number, dt: number): void {
  const p = state.player;
  const { hop: h } = p;
  const { bounce: b } = data.player;
  p.y = stand;
  const was = h.mps;
  const springs = h.clear !== null && h.clear >= b.clearShare;
  h.mps -= h.stiff ** 2 * p.up * dt;
  p.up += h.mps * dt;
  // How fast they came down shows in how far it gave.
  const push = (much: number): void => {
    h.stiff = Math.min(b.sagPerS * LATE, Math.sqrt(Math.max(0, much ** 2 - h.mps ** 2)) / -p.up);
  };
  const more = (from: number): number => clamp(from + b.gainMps, b.firstMps, b.mostMps);
  if (was < 0 && h.mps >= 0 && p.up < 0) {
    const down = -p.up * b.sagPerS;
    h.asked = input.jump && springs;
    const up = h.asked ? more(down) : down * (springs ? b.keeps : b.muffled);
    if (up < b.restMps) {
      // Too little left to leave the mat.
      h.at = 'ground';
      h.mps = 0;
      h.bounces = 0;
      return;
    }
    push(up);
  } else if (h.mps > 0 && !h.asked && input.jump && springs && p.up < -0.02) {
    // A moment late still counts.
    h.asked = true;
    push(more(h.mps));
  }
  if (p.up < 0 || h.mps <= 0) return;
  p.up = 0;
  h.y = stand;
  h.at = 'air';
  h.spent = input.jump;
}

/** What's left on the mat jumps off it, over the side. */
function shakeOff(state: GameState, data: GameData, mat: Mat, hard: number): number {
  const { snow, rng } = state;
  const { shakes } = data.player.bounce;
  const volume = snow.liftRound(mat.x, mat.z, mat.r, shakes * clamp(hard * 1.4, 0.3, 1));
  const N = 5;
  if (volume < 1e-5) return 0;
  const from = rng.range(0, Math.PI * 2);
  for (let i = 0; i < N; i++) {
    const a = from + (i / N) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const out = mat.r + rng.range(0.25, 0.7);
    snow.add(mat.x + Math.cos(a) * out, mat.z + Math.sin(a) * out, 0.16, volume / N);
  }
  return volume;
}
