import type { GameData } from '../data';
import type { GameState, Input } from './state';
import { lotAt, type Place, toTown, toYard } from './town';

// The store's front doors. They slide open by themselves for anybody on foot, and walking on through them is
// going in. What's inside is another place altogether (store.ts), so this is only the way there and back.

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

/** Where the store stands, and how far out in front of its middle the doors are. */
export function storeIn({ town }: GameData): { place: Place; frontM: number } | null {
  const mark = town.landmarks.find((m) => m.id === 'store');
  return mark ? { place: lotAt(town, mark), frontM: mark.d / 2 } : null;
}

/** How far it is to the store from wherever they are (m). */
export function storeAway(state: GameState, data: GameData): number {
  const store = storeIn(data);
  if (!store || !state.town) return Infinity;
  const at = toTown(state.town.place, state.player);
  return Math.hypot(store.place.x - at.x, store.place.z - at.z);
}

/** One tick of the doors: opening for whoever's there, and letting them in. */
export function stepStoreDoor(state: GameState, data: GameData, input: Input, dt: number): void {
  const { town, player: p, motor } = state;
  if (!town || town.door.inside) return;
  const { door } = town;
  const store = storeIn(data);
  if (!store) return;
  const { x, w, senseM, slideS, passAt, inM } = data.store.way;
  const at = toYard(store.place, toTown(town.place, p));
  const [aside, ahead] = [Math.abs(at.x - x), at.z - store.frontM];
  const there = !motor?.on && ahead > 0 && Math.hypot(aside, ahead) < senseM;
  if (there !== door.opening) {
    door.opening = there;
    state.events.push({ type: 'storeDoor', open: there });
  }
  door.open = Math.min(1, Math.max(0, door.open + ((there ? 1 : -1) * dt) / slideS));
  // Turned round and walking up to them, they mean it.
  const next = { x: p.x + Math.sin(p.yaw), z: p.z - Math.cos(p.yaw) };
  const back = at.z - toYard(store.place, toTown(town.place, next)).z > 0.5 && input.moveZ > 0.1;
  if (Math.hypot(input.moveX, input.moveZ) < 0.1 || !there || back) door.justOut = false;
  if (
    door.justOut ||
    !there ||
    door.open < passAt ||
    ahead > inM ||
    aside > w / 2 ||
    p.act.kind !== 'none'
  )
    return;
  door.inside = true;
  state.events.push({ type: 'wentIn' });
}

/** Back out through the doors, facing the lot, with everything out there as they left it. */
export function leaveStore(state: GameState, data: GameData): void {
  if (state.town?.door.inside) comeOut(state, data);
}

/** Puts them out in front of the store's doors, wherever they were. */
export function comeOut(state: GameState, data: GameData): void {
  const { town, player: p } = state;
  const store = storeIn(data);
  if (!town || !store) return;
  const { x, outM } = data.store.way;
  const [at, on] = [outM, outM + 1].map((out) =>
    toYard(town.place, toTown(store.place, { x, z: store.frontM + out })),
  ) as [{ x: number; z: number }, { x: number; z: number }];
  Object.assign(p, at, { vx: 0, vz: 0, yaw: Math.atan2(on.x - at.x, at.z - on.z), pitch: 0 });
  p.y = state.snow.heightAt(p.x, p.z, true);
  state.last = { ...state.last, yaw: p.yaw, pitch: 0 };
  // Still open behind them.
  Object.assign(town.door, { open: 1, opening: true, inside: false, justOut: true });
}
