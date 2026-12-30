import type { Fitted, GameData } from '../data';
import { atDoor, besideBox, offBox, standsAt } from './drive';
import type { GameState, Input } from './state';
import { type Spot, toTown } from './town';

// What somebody's selling for the front of a truck, out where they've left it, till it goes on one.

/** Where it stands, in the town's own metres, and which way it faces. */
export interface GearStand extends Spot {
  readonly what: Fitted;
  yaw: number;
  /** They have to let go of the button before it does anything again. */
  spent: boolean;
}

/** How far each goes back from its front, with all that holds it on (m). */
export const STAND_D_M: Record<Fitted, number> = { plow: 1.4, thrower: 1.7 };

export const gearStand = (data: GameData, what: Fitted): GearStand => ({
  what,
  ...standsAt(data, data[what].sale.stands),
  spent: true,
});

export const gearSize = (data: GameData, what: Fitted): { w: number; d: number } => ({
  w: what === 'plow' ? data.plow.blade.w : data.thrower.w,
  d: STAND_D_M[what],
});

/** They're on foot and up close to it, with their hands free and nothing nearer to get into. */
export function atGear(state: GameState, data: GameData): Fitted | null {
  const { sale, town, motor, player: p } = state;
  if (!sale || !town || motor?.on) return null;
  if (p.act.kind !== 'none' || p.load > 0 || p.board || atDoor(state, data)) return null;
  const off = offBox(sale, gearSize(data, sale.what), toTown(town.place, p));
  return off < data.drive.reachM ? sale.what : null;
}

/** Keeps a round body out of it. */
export function besideGear({ sale }: GameState, data: GameData, at: Spot, r: number): Spot {
  return sale ? besideBox(sale, gearSize(data, sale.what), at, r) : at;
}

/** One tick: they may ask about it. */
export function stepGearSale(state: GameState, data: GameData, input: Input): void {
  const { sale } = state;
  if (!sale) return;
  if (!input.grab) sale.spent = false;
  else if (!sale.spent && !state.player.grabSpent && atGear(state, data)) {
    sale.spent = state.player.grabSpent = true;
    state.events.push({ type: 'gearForSale', what: sale.what });
  }
}
