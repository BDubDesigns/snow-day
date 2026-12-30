import type { GameData } from '../data';
import { onFoot } from './hop';
import type { GameState, Input } from './state';
import { lotAt, type Place, toTown, toYard } from './town';

// The store's front doors, and the garage door at home. They open by themselves for anybody who comes up to them, and walking
// on through them is going in. What's inside is another place altogether (store.ts and garage.ts), so this is only the way there and back.

/** The places in town they can go into. */
export type Inside = 'store' | 'home';

/** What there is to know about one of those: the way in from outside, and the room it opens on. */
export const insideOf = (data: GameData, which: Inside): GameData['store'] | GameData['garage'] =>
  which === 'store' ? data.store : data.garage;

/** The doors, as they are right now. */
export interface StoreDoor {
  /** How far apart they are (0 to 1), and whether they're on the way there. */
  open: number;
  opening: boolean;
  /** They've gone in, and haven't come out yet. */
  inside: boolean;
  /** They've only just come out, and are still walking on whichever way they were. That doesn't take them back in. */
  justOut: boolean;
}

export const shutDoor = (): StoreDoor => ({
  open: 0,
  opening: false,
  inside: false,
  justOut: false,
});

/** Where the store stands (or the house), and how far out in front of its middle the doors are. */
export function storeIn(
  { town }: GameData,
  which: Inside = 'store',
): { place: Place; frontM: number } | null {
  const mark = town.landmarks.find((m) => m.id === which);
  return mark ? { place: lotAt(town, mark), frontM: mark.d / 2 } : null;
}

/** How far it is to the store (or home) from wherever they are (m). */
export function storeAway(state: GameState, data: GameData, which: Inside = 'store'): number {
  const store = storeIn(data, which);
  if (!store || !state.town) return Infinity;
  const at = toTown(state.town.place, state.player);
  return Math.hypot(store.place.x - at.x, store.place.z - at.z);
}

/** The door to one of them, or null while there's no going in there. */
export const doorTo = ({ town }: GameState, which: Inside): StoreDoor | null =>
  (which === 'store' ? town?.door : town?.home) ?? null;

/** One tick of the doors: opening for whoever's there, and letting them in. */
export function stepStoreDoor(
  state: GameState,
  data: GameData,
  input: Input,
  dt: number,
  which: Inside = 'store',
): void {
  const { town, player: p, motor } = state;
  const door = doorTo(state, which);
  if (!town || !door || town.door.inside || town.home?.inside) return;
  const store = storeIn(data, which);
  if (!store) return;
  const { x, w, senseM, slideS, passAt, inM } = insideOf(data, which).way;
  const at = toYard(store.place, toTown(town.place, p));
  const [aside, ahead] = [Math.abs(at.x - x), at.z - store.frontM];
  // There's a button for the one at home on the visor.
  const comes = which === 'home' || !motor?.on;
  const there = comes && ahead > 0 && Math.hypot(aside, ahead) < senseM;
  if (there !== door.opening) {
    door.opening = there;
    state.events.push({ type: which === 'store' ? 'storeDoor' : 'garageDoor', open: there });
  }
  door.open = Math.min(1, Math.max(0, door.open + ((there ? 1 : -1) * dt) / slideS));
  // Turned round and walking up to them, they mean it.
  const next = { x: p.x + Math.sin(p.yaw), z: p.z - Math.cos(p.yaw) };
  const back = at.z - toYard(store.place, toTown(town.place, next)).z > 0.5 && input.moveZ > 0.1;
  if (Math.hypot(input.moveX, input.moveZ) < 0.1 || !there || back) door.justOut = false;
  if (
    door.justOut ||
    !there ||
    motor?.on ||
    door.open < passAt ||
    ahead > inM ||
    aside > w / 2 ||
    p.act.kind !== 'none'
  )
    return;
  door.inside = true;
  state.events.push({ type: 'wentIn', to: which });
}

/** Back out through the doors, facing the lot, with everything out there as they left it. */
export function leaveStore(state: GameState, data: GameData, which: Inside = 'store'): void {
  if (doorTo(state, which)?.inside) comeOut(state, data, which);
}

/** Puts them out in front of the store's doors, or the garage's, wherever they were. */
export function comeOut(state: GameState, data: GameData, which: Inside = 'store'): void {
  const { town, player: p } = state;
  const store = storeIn(data, which);
  const door = doorTo(state, which);
  if (!town || !store || !door) return;
  const { x, outM } = insideOf(data, which).way;
  const [at, on] = [outM, outM + 1].map((out) =>
    toYard(town.place, toTown(store.place, { x, z: store.frontM + out })),
  ) as [{ x: number; z: number }, { x: number; z: number }];
  Object.assign(p, at, { vx: 0, vz: 0, yaw: Math.atan2(on.x - at.x, at.z - on.z), pitch: 0 });
  p.y = state.snow.heightAt(p.x, p.z, true);
  onFoot(p);
  state.last = { ...state.last, yaw: p.yaw, pitch: 0 };
  // Still open behind them.
  Object.assign(door, { open: 1, opening: true, inside: false, justOut: true });
}
