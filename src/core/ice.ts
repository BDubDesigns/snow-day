import type { GameData } from '../data';
import { aimAtSnow, bladeOf, isPushed } from './aim';
import { burn } from './purse';
import type { GameState, Player } from './state';

/** Where a chop or a shake of salt goes, from where they're looking. */
export function iceSpot(state: GameState, data: GameData): { x: number; y: number; z: number } {
  const { minReachM, reachM } = data.tools;
  return aimAtSnow(state, data, minReachM * 0.8, reachM);
}

/** There's bare ice close enough to where they're looking to be worth a chop. */
export function canChop(state: GameState, data: GameData): boolean {
  const { shovel } = state.player;
  if (!state.snow.icy || !shovel || isPushed(data.tools.shovels[shovel])) return false;
  const at = iceSpot(state, data);
  return state.snow.iceNear(at.x, at.z, data.ice.chop.missM) !== null;
}

/** The edge of a shovel comes down on the ice. Steel breaks plates loose, and plastic chips at it. */
export function chop(state: GameState, data: GameData): void {
  const p = state.player;
  const { snow } = state;
  const steel = p.shovel === 'steel';
  const { chop: chops, cracks, patch, plateM } = data.ice;
  const { r, takesM } = chops[steel ? 'steel' : 'red'];
  const { x, z } = p.digAt;
  let volume = steel ? snow.crack(x, z, r) : snow.chip(x, z, r, takesM);
  let cracked = 0;
  // Next to nothing left there, so it jars what's round the hole instead.
  if (volume < plateM ** 2 * patch.thickM * 0.2) {
    const jarred = snow.jar(x, z, cracks.by[steel ? 'steel' : 'red']);
    cracked = jarred.plates;
    volume += jarred.volume;
  }
  state.job.started = true;
  state.events.push({ type: 'chop', x, y: 0.02, z, volume, steel, cracked });
}

/**
 * Where a shovel should go in to get under ice, if there's a hole with an edge to it near where they're
 * looking: how far ahead (m). It starts back in the hole a little, to pick up the pieces on the way.
 */
export function edgeAhead(state: GameState, data: GameData, aimed: number): number | null {
  const { snow, player: p } = state;
  if (!snow.icy || !p.shovel) return null;
  const { minReachM, reachM } = data.tools;
  const { bladeW, strokeM } = bladeOf(state, data);
  const at = (reach: number): { x: number; z: number } => ({
    x: p.x + Math.sin(p.yaw) * reach,
    z: p.z - Math.cos(p.yaw) * reach,
  });
  let best: number | null = null;
  // A little past where a chop reaches, since that's where the far side of the hole is.
  for (let r = minReachM * 0.8; r <= reachM + 0.25; r += snow.cell * 0.8) {
    if (best !== null && Math.abs(r - aimed) > Math.abs(best - aimed)) break;
    const plates = snow.against(at(r), p.yaw, bladeW);
    if (plates.length && snow.holding(plates).open > 0) best = r;
  }
  if (best === null || Math.abs(best - aimed) > data.ice.pry.seesM) return null;
  // Never so far off that the arms can't push it on from there.
  let from = Math.min(best, reachM + 0.1 - strokeM);
  while (from > minReachM * 0.75 && best - from < 0.28) {
    const spot = at(from - snow.cell);
    if (snow.onIce(spot.x, spot.z)) break;
    from -= snow.cell;
  }
  return from;
}

/**
 * A shovel on the ground meets ice. At the edge of a hole it catches, and wiggles its way under until a
 * slab comes up onto the blade. Ice with no hole in it stops it dead. Anywhere else it slides on.
 */
export function pry(state: GameState, data: GameData, dt: number): 'free' | 'caught' | 'stopped' {
  const { snow, player: p } = state;
  const { digAt: at, scoop } = p;
  const { pry: how, patch } = data.ice;
  if (!snow.icy || !p.shovel) return 'free';
  const kind = p.shovel === 'steel' ? 'steel' : 'red';
  const { bladeW, liftM3 } = bladeOf(state, data);
  const { work } = scoop;
  work.sinceS += dt;
  const front = snow.against(at, p.yaw, bladeW);
  if (!front.length) {
    stopPrying(state);
    // Right on top of it, there's nothing to scrape and nothing to get under.
    if (!snow.onIce(at.x, at.z) || snow.worthIt(at, p.yaw, bladeW, how.seesM)) return 'free';
    state.events.push({ type: 'clunk', ...at });
    return 'stopped';
  }
  if (!work.on) work.plates = snow.slab(front, at, p.yaw, bladeW, how.slabM);
  const { plates } = work;
  const { open, m2, thickM, loose } = snow.holding(plates);
  if (open <= 0) {
    stopPrying(state);
    if (snow.worthIt(at, p.yaw, bladeW, how.seesM)) return 'free';
    state.events.push({ type: 'clunk', ...at });
    return 'stopped';
  }
  // A sliver comes up quicker than a slab, thin ice than thick, and a piece nothing else holds on to
  // quickest of all.
  const size = Math.min(1, m2 / (bladeW * how.slabM));
  const takes =
    how.s[kind] *
    Math.max(how.least, size) *
    Math.max(how.least, Math.min(1, thickM / patch.thickM)) *
    (1 - how.openSaves * open);
  if (!work.on) Object.assign(work, { on: true, s: 0, wiggle: 0, open });
  work.s += dt;
  work.loose = loose;
  snow.workLoose(plates, dt / takes, at, p.yaw, how.liftM);
  const was = Math.floor(work.wiggle);
  work.wiggle += how.hz[kind] * 2 * dt;
  if (Math.floor(work.wiggle) > was || was + work.s <= dt * 1.5)
    state.events.push({ type: 'wiggle', ...at, tool: kind, loose });
  if (loose + dt / takes < 1) return 'caught';
  const { ice, snow: lying } = snow.takeUp(plates);
  const room = Math.max(0, liftM3 - p.load);
  const slab = Math.min(room, ice * how.bulk + lying);
  // Slabs lie every which way with gaps between them, and those don't land with the ice.
  const solid = (ice + lying) / Math.max(1e-9, ice * how.bulk + lying);
  takeOn(state, data, slab, { wet: 0, broken: 1, packed: 0, solid });
  ride(p, slab, 0);
  state.events.push({
    type: 'pry',
    ...at,
    tool: kind,
    volume: ice,
    seconds: work.s,
    open: work.open,
    w: Math.sqrt(m2),
  });
  stopPrying(state);
  work.sinceS = 0;
  return 'caught';
}

/** The blade comes out from under, and the ice settles back. */
export function stopPrying(state: GameState): void {
  const { work } = state.player.scoop;
  if (!work.on) return;
  work.on = false;
  state.snow.lower();
}

/** One tick of shaking salt out over the ground ahead. Returns false if they can't pay for any more. */
export function spread(state: GameState, data: GameData, dt: number): boolean {
  const p = state.player;
  const { nearM, farM, r, perS, needs, lbPerS } = data.ice.salt;
  const at = aimAtSnow(state, data, nearM, farM);
  const pounds = lbPerS * dt;
  if (!burn(state, data, 'melt', pounds)) return false;
  p.digAt = at;
  const { ice, snow } = state.snow.scatter(at.x, at.z, r, perS * dt, needs);
  state.job.saltLb += pounds;
  if (ice + snow > 0) state.job.started = true;
  state.events.push({ type: 'salt', ...at, share: ice, onSnow: snow, pounds });
  return true;
}

/** Salt eats into the ice and leaves slush behind, and melts its way down through snow. */
export function stepIce(state: GameState, data: GameData, dt: number): void {
  const { snow } = state;
  const { everyTicks } = data.ice.melt;
  if (!snow.icy || state.ticks % everyTicks !== 0) return;
  const was = state.ice;
  const now = snow.melt(dt * everyTicks);
  const seen = now.shown > 0.05;
  // Said once, when most of what's left has turned.
  const slushy = now.slush > 0.35 && now.slush > now.left;
  state.ice = { ...now, seen: was.seen || seen, told: was.told || slushy };
  if (!was.seen && seen) state.events.push({ type: 'iceSeen' });
  if (!was.told && slushy) state.events.push({ type: 'slushy' });
  if (was.left > 0 && now.left === 0) state.events.push({ type: 'iceGone' });
}

/** Snow (m³) rides up onto the blade, on the `side` of it that caught it (-1 left to 1 right). */
export function ride(p: Player, volume: number, side: number): void {
  if (volume <= 0) return;
  p.lean = (p.lean * p.load + side * volume) / (p.load + volume);
  p.load += volume;
}

/** Snow taken onto a shovel brings along how wet it is, how much of it is broken ice, and how packed it is. */
export function takeOn(
  state: GameState,
  data: GameData,
  volume: number,
  took: { wet: number; broken: number; packed: number; solid?: number },
): void {
  const p = state.player;
  const all = p.load + volume;
  if (volume <= 0 || all <= 0) return;
  const share = Math.min(1, volume / all);
  if (p.load < bladeOf(state, data).liftM3 * 1e-4) {
    p.wet = p.broken = p.packed = 0;
    p.solid = 1;
  }
  p.wet += (took.wet - p.wet) * share;
  p.broken += (took.broken - p.broken) * share;
  p.packed += (took.packed - p.packed) * share;
  p.solid += ((took.solid ?? 1) - p.solid) * share;
}
