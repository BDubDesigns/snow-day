import type { GameData } from '../data';
import { aimAtSnow, bladeOf } from './aim';
import type { GameState } from './state';

/** Where a chop or a shake of salt goes, from where they're looking. */
export function iceSpot(state: GameState, data: GameData): { x: number; y: number; z: number } {
  const { minReachM, reachM } = data.tools;
  return aimAtSnow(state, data, minReachM * 0.8, reachM);
}

/** There's bare ice close enough to where they're looking to be worth a chop. */
export function canChop(state: GameState, data: GameData): boolean {
  const { shovel } = state.player;
  if (!state.snow.icy || !shovel || data.tools.shovels[shovel].push) return false;
  const at = iceSpot(state, data);
  return state.snow.iceNear(at.x, at.z, data.ice.chop.missM) !== null;
}

/** The edge of a shovel comes down on the ice. Steel breaks plates loose, and plastic chips at it. */
export function chop(state: GameState, data: GameData): void {
  const p = state.player;
  const { snow } = state;
  const steel = p.shovel === 'steel';
  const { r, takesM } = data.ice.chop[steel ? 'steel' : 'red'];
  const { x, z } = p.digAt;
  const volume = steel ? snow.crack(x, z, r) : snow.chip(x, z, r, takesM);
  state.events.push({ type: 'chop', x, y: 0.02, z, volume, steel });
}

/** One tick of shaking salt out over the ground ahead. */
export function spread(state: GameState, data: GameData, dt: number): void {
  const p = state.player;
  const { nearM, farM, r, perS, needs } = data.ice.salt;
  const at = aimAtSnow(state, data, nearM, farM);
  p.digAt = at;
  const share = state.snow.scatter(at.x, at.z, r, perS * dt, needs);
  state.events.push({ type: 'salt', ...at, share });
}

/** Salt eats into the ice and leaves slush behind. */
export function stepIce(state: GameState, data: GameData, dt: number): void {
  const { snow } = state;
  const { everyTicks } = data.ice.melt;
  if (!snow.icy || state.ticks % everyTicks !== 0) return;
  const was = state.ice;
  const now = snow.melt(dt * everyTicks);
  state.ice = now;
  if (!was.seen && now.shown > 0.05) state.events.push({ type: 'iceSeen' });
  now.seen = was.seen || now.shown > 0.05;
  now.told = was.told;
  // Said once, when most of what's left has turned.
  if (!was.told && now.slush > 0.35 && now.slush > now.left) {
    now.told = true;
    state.events.push({ type: 'slushy' });
  }
  if (was.left > 0 && now.left === 0) state.events.push({ type: 'iceGone' });
}

/** Snow taken onto a shovel brings along how wet it is, and how much of it is broken ice. */
export function takeOn(
  state: GameState,
  data: GameData,
  volume: number,
  took: { wet: number; broken: number },
): void {
  const p = state.player;
  const all = p.load + volume;
  if (volume <= 0 || all <= 0) return;
  const share = Math.min(1, volume / all);
  if (p.load < bladeOf(state, data).liftM3 * 1e-4) p.wet = p.broken = 0;
  p.wet += (took.wet - p.wet) * share;
  p.broken += (took.broken - p.broken) * share;
}
