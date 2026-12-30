import type { GameData } from '../data';
import { atDoor, besideBox, offBox, standsAt } from './drive';
import type { GameState, Input } from './state';
import { type Spot, toTown } from './town';

// The plow somebody's selling, out where they've left it, till it goes on the front of something.

/** Where it stands, in the town's own metres, and which way it faces. */
export interface PlowStand extends Spot {
  yaw: number;
  /** They have to let go of the button before it does anything again. */
  spent: boolean;
}

/** How far it goes back from the blade, with all that holds it on (m). */
export const STAND_D_M = 1.4;

export const plowStand = (data: GameData): PlowStand => ({
  ...standsAt(data, data.plow.sale.stands),
  spent: true,
});

const size = ({ plow }: GameData): { w: number; d: number } => ({ w: plow.blade.w, d: STAND_D_M });

/** They're on foot and up close to it, with their hands free and nothing nearer to get into. */
export function atPlow(state: GameState, data: GameData): boolean {
  const { sale, town, motor, player: p } = state;
  if (!sale || !town || motor?.on) return false;
  if (p.act.kind !== 'none' || p.load > 0 || p.board || atDoor(state, data)) return false;
  return offBox(sale, size(data), toTown(town.place, p)) < data.drive.reachM;
}

/** Keeps a round body out of it. */
export function besidePlow({ sale }: GameState, data: GameData, at: Spot, r: number): Spot {
  return sale ? besideBox(sale, size(data), at, r) : at;
}

/** One tick: they may ask about it. */
export function stepPlowSale(state: GameState, data: GameData, input: Input): void {
  const { sale } = state;
  if (!sale) return;
  if (!input.grab) sale.spent = false;
  else if (!sale.spent && !state.player.grabSpent && atPlow(state, data)) {
    sale.spent = state.player.grabSpent = true;
    state.events.push({ type: 'plowForSale' });
  }
}
