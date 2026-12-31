import type { GameData } from '../data';
import type { Motor } from './drive';
import { onFoot } from './hop';
import type { GameState, Input } from './state';
import { lotAt, type Place, toTown, toYard } from './town';

// The store's front doors, and the garage door at home. The store's open by themselves for anybody who comes up to
// them. The one at home has a button, and an opener in whatever they drive. Walking on through either is going in.
// What's inside is another place altogether (store.ts and garage.ts), so this is only the way there and back.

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
  /** The button for it has been pressed, and hasn't been let go of yet. */
  spent: boolean;
  /** They were at the wheel the last time anybody looked. */
  drives: boolean;
}

export const shutDoor = (): StoreDoor => ({
  open: 0,
  opening: false,
  inside: false,
  justOut: false,
  spent: false,
  drives: false,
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

/** Where they are from the front of one of them, in its own metres: along it, and how far out from it. */
function outFront(
  { town, player }: GameState,
  data: GameData,
  which: Inside,
): { x: number; ahead: number } | null {
  const store = storeIn(data, which);
  if (!town || !store) return null;
  const at = toYard(store.place, toTown(town.place, player));
  return { x: at.x, ahead: at.z - store.frontM };
}

/** Whether another step the way they're facing brings them closer to the front of one of them. */
function faces({ town, player: p }: GameState, data: GameData, which: Inside): boolean {
  const store = storeIn(data, which);
  if (!town || !store) return false;
  const z = (at: { x: number; z: number }): number => toYard(store.place, toTown(town.place, at)).z;
  return z(p) - z({ x: p.x + Math.sin(p.yaw), z: p.z - Math.cos(p.yaw) }) > 0.5;
}

/**
 * What the button for the garage door at home would do, for somebody who can get at one: on foot in front of the door and
 * facing it with their hands free, or at the wheel somewhere near. Null for anybody else.
 */
export function atGarage(state: GameState, data: GameData): 'open' | 'shut' | null {
  const { town, motor, player: p } = state;
  const at =
    town?.home && !town.home.inside && !town.door.inside ? outFront(state, data, 'home') : null;
  if (!at || !town?.home || at.ahead <= 0) return null;
  const { room, opening, button } = data.garage;
  const aside = Math.max(0, Math.abs(at.x - room.x - opening.x) - opening.w / 2);
  const far = Math.hypot(aside, at.ahead);
  if (motor?.on) {
    if (far > button.openerM) return null;
  } else if (
    far > button.reachM ||
    p.act.kind !== 'none' ||
    p.load > 0 ||
    p.board ||
    !faces(state, data, 'home')
  )
    return null;
  if (town.home.opening) return 'shut';
  // It's for getting out and walking in, so it waits till they've stopped.
  return motor?.on && !stopped(data, motor) ? null : 'open';
}

const stopped = ({ garage }: GameData, m: Motor): boolean =>
  Math.hypot(m.vx, m.vz) < garage.button.stopMps;

/** One tick of the button for the garage door, before the same press can do anything else. */
export function stepGarageDoor(state: GameState, data: GameData, input: Input): void {
  const { town, motor, player: p } = state;
  const door = town?.home;
  if (!door) return;
  const pressed = motor?.on ? input.opener : input.grab;
  if (!pressed) door.spent = false;
  else if (!door.spent && (motor?.on || !p.grabSpent)) {
    const does = atGarage(state, data);
    if (!does) return;
    door.spent = true;
    if (!motor?.on) p.grabSpent = true;
    door.opening = does === 'open';
    state.events.push({ type: 'garageDoor', open: door.opening });
  }
}

/** Rolls the garage door at home on toward up or down. It does that by itself, whether they're in there or outside. */
export function rollHome(door: StoreDoor, { garage }: GameData, dt: number): void {
  const by = dt / garage.way.slideS;
  door.open = Math.min(1, Math.max(0, door.open + (door.opening ? by : -by)));
}

/** Whether it's up far enough to walk out under. */
export const isUp = (door: StoreDoor | null | undefined, { garage }: GameData): boolean =>
  (door?.open ?? 1) >= garage.way.passAt;

/** One tick of the doors: opening for whoever's there, or rolling to where the button sent them, and letting them in. */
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
  const at = outFront(state, data, which);
  if (!at) return;
  const { ahead } = at;
  const aside = Math.abs(at.x - x);
  const far = Math.hypot(aside, ahead);
  const there = ahead > 0 && far < senseM;
  if (which === 'home') {
    // Getting in rolls it down behind them, and so does driving on after it's been opened from in there.
    const wheel = motor?.on === true;
    const off = wheel && (!door.drives || !stopped(data, motor));
    door.drives = wheel;
    if (door.opening && off && far < senseM * 2) {
      door.opening = false;
      state.events.push({ type: 'garageDoor', open: false });
    }
    // Nobody leaves it open all day. It's too far off by then to be heard.
    if (far > data.garage.button.shutM) door.opening = false;
  } else if ((there && !motor?.on) !== door.opening) {
    door.opening = !door.opening;
    state.events.push({ type: 'storeDoor', open: door.opening });
  }
  door.open = Math.min(1, Math.max(0, door.open + ((door.opening ? 1 : -1) * dt) / slideS));
  // Turned round and walking up to them, they mean it.
  const back = faces(state, data, which) && input.moveZ > 0.1;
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
  const { x, outM, passAt } = insideOf(data, which).way;
  const [at, on] = [outM, outM + 1].map((out) =>
    toYard(town.place, toTown(store.place, { x, z: store.frontM + out })),
  ) as [{ x: number; z: number }, { x: number; z: number }];
  Object.assign(p, at, { vx: 0, vz: 0, yaw: Math.atan2(on.x - at.x, at.z - on.z), pitch: 0 });
  p.y = state.snow.heightAt(p.x, p.z, true);
  onFoot(p);
  state.last = { ...state.last, yaw: p.yaw, pitch: 0 };
  // Still open behind them, or still on its way up.
  const open = door.open < passAt ? 1 : door.open;
  Object.assign(door, { open, opening: true, inside: false, justOut: true });
}
