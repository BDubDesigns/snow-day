import type { GameData, ToyId } from '../data';
import { atGear } from './gearSale';
import { atDoor } from './drive';
import { type Leaving, trunkOf } from './leaving';
import type { GameState, Input } from './state';
import { type Spot, toTown } from './town';

// What somebody sells out of the trunk of their car, once it's dark. leavers.ts says who, and where it's parked.

export interface Trunk extends Spot {
  /** Which way the car's pointing. This is the spot behind it, where they'd stand to be served. */
  yaw: number;
  sells: ToyId;
}

/** Who's selling something tonight, if it's night and he's there. */
export function openTrunk(data: GameData, all: readonly Leaving[], dark: boolean): Trunk | null {
  const sells = all.find((l) => l.who.sells !== undefined && l.is === 'later')?.who.sells;
  const at = dark && sells !== undefined ? trunkOf(data, all) : null;
  return at && sells !== undefined ? { ...at, sells } : null;
}

/** They're on foot and right behind it, with their hands free and nothing nearer to get into. */
export function atTrunk(state: GameState, data: GameData): ToyId | null {
  const { trunk, town, motor, player: p } = state;
  if (!trunk || !town || motor?.on) return null;
  if (p.act.kind !== 'none' || p.load > 0 || p.board) return null;
  if (atDoor(state, data) || atGear(state, data)) return null;
  const at = toTown(town.place, p);
  return Math.hypot(at.x - trunk.x, at.z - trunk.z) < data.drive.reachM ? trunk.sells : null;
}

/** One tick: they may ask what he's got. */
export function stepTrunk(state: GameState, data: GameData, input: Input): void {
  if (!input.grab || state.player.grabSpent) return;
  const sells = atTrunk(state, data);
  if (!sells) return;
  state.player.grabSpent = true;
  state.events.push({ type: 'trunk', sells });
}
