import type { GameData } from '../data';
import { onFoot } from './hop';
import type { GameState } from './state';
import { doorTo, type Inside, insideOf, storeIn } from './storeDoor';
import { type Place, toTown, toYard } from './town';
import type { Walker } from './walkabout';

// Walking through the store's doors, or the garage's at home. Out in the town and in there are two places with their own metres,
// so this carries somebody from one to the other without turning them or stopping them.

/** Somebody on their way through the doors: how far off the middle of them, which way, and how fast. */
export interface Through {
  aside: number;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
}

/** Turns what somebody was doing in one place's metres into another's, however the two are turned. */
function carry(from: Place, to: Place, p: Omit<Through, 'aside'>): Omit<Through, 'aside'> {
  const at = (x: number, z: number): { x: number; z: number } => toYard(to, toTown(from, { x, z }));
  const o = at(0, 0);
  const turn = (x: number, z: number): { x: number; z: number } => {
    const t = at(x, z);
    return { x: t.x - o.x, z: t.z - o.z };
  };
  const v = turn(p.vx, p.vz);
  const on = turn(Math.sin(p.yaw), -Math.cos(p.yaw));
  return { vx: v.x, vz: v.z, yaw: Math.atan2(on.x, -on.z), pitch: p.pitch };
}

/** How they came in, for whoever walked in through the doors, so inside carries straight on from outside. */
export function walkedIn(
  state: GameState,
  data: GameData,
  which: Inside = 'store',
): Through | null {
  const store = storeIn(data, which);
  if (!state.town || !doorTo(state, which)?.inside || !store) return null;
  const { place } = state.town;
  const at = toYard(store.place, toTown(place, state.player));
  return {
    aside: at.x - insideOf(data, which).way.x,
    ...carry(place, store.place, state.player),
  };
}

/** Puts somebody who walked in just inside the doors, still walking. */
export function walkIn(
  shopper: Walker,
  data: GameData,
  walked: Through,
  which: Inside = 'store',
): void {
  const { door, room } = insideOf(data, which);
  const { aside, ...going } = walked;
  const x = door.x + within(door.w, data, aside);
  Object.assign(shopper, going, { x, z: room.d / 2 - door.leaveM - 0.05 });
}

/** How they went out, for whoever was walking when they did. */
export const walkedOut = (
  state: GameState,
  data: GameData,
  s: Walker | null,
  which: Inside = 'store',
): Through | null =>
  s?.out && doorTo(state, which)?.inside
    ? { ...s, aside: s.x - insideOf(data, which).door.x }
    : null;

/** Puts them just outside the doors, still walking, once they've left the store. */
export function walkOut(
  state: GameState,
  data: GameData,
  walked: Through,
  which: Inside = 'store',
): void {
  const store = storeIn(data, which);
  if (!state.town || !store) return;
  const { way } = insideOf(data, which);
  const { place } = state.town;
  const x = way.x + within(way.w, data, walked.aside);
  const at = toYard(place, toTown(store.place, { x, z: store.frontM + way.throughM }));
  const p = Object.assign(state.player, at, carry(store.place, place, walked));
  p.y = state.snow.heightAt(p.x, p.z, true);
  onFoot(p);
  state.last = { ...state.last, yaw: p.yaw, pitch: p.pitch };
}

/** Keeps them clear of the sides of a doorway. */
function within(w: number, data: GameData, aside: number): number {
  const most = w / 2 - data.player.radiusM;
  return Math.min(most, Math.max(-most, aside));
}
