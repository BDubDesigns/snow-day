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
function storeIn({ town }: GameData): { place: Place; frontM: number } | null {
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
  if (Math.hypot(input.moveX, input.moveZ) < 0.1 || !there) door.justOut = false;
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
export function walkedIn(state: GameState, data: GameData): Through | null {
  const store = storeIn(data);
  if (!state.town?.door.inside || !store) return null;
  const { place } = state.town;
  const at = toYard(store.place, toTown(place, state.player));
  return { aside: at.x - data.store.way.x, ...carry(place, store.place, state.player) };
}

/**
 * Back out through the doors, with everything out there as they left it: still walking the way they were if they
 * walked out, or else standing facing the lot.
 */
export function leaveStore(state: GameState, data: GameData, walked: Through | null = null): void {
  const { town, player: p } = state;
  const store = storeIn(data);
  if (!town?.door.inside || !store) return;
  const { x, w, outM, throughM } = data.store.way;
  const [at, on] = [outM, outM + 1].map((out) =>
    toYard(town.place, toTown(store.place, { x, z: store.frontM + out })),
  ) as [{ x: number; z: number }, { x: number; z: number }];
  Object.assign(p, at, { vx: 0, vz: 0, yaw: Math.atan2(on.x - at.x, at.z - on.z), pitch: 0 });
  if (walked) {
    const most = w / 2 - data.player.radiusM;
    const aside = Math.min(most, Math.max(-most, walked.aside));
    const by = toYard(
      town.place,
      toTown(store.place, { x: x + aside, z: store.frontM + throughM }),
    );
    Object.assign(p, by, carry(store.place, town.place, walked));
  }
  p.y = state.snow.heightAt(p.x, p.z, true);
  state.last = { ...state.last, yaw: p.yaw, pitch: p.pitch };
  // Still open behind them.
  Object.assign(town.door, { open: 1, opening: true, inside: false, justOut: true });
}
