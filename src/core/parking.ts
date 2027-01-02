import type { GameData } from '../data';
import { headFor, pullUp } from './gps';
import { stopAt } from './places';
import { routeOf } from './route';
import type { GameState, Input } from './state';
import { type Spot, toTown } from './town';

// A job starts once they've pulled up for it: there's a spot marked out by the road, and they stop in that. Till then nobody's
// shoveling, and the driveway's shut to anything with wheels. From then on it's open.

/** The job they're off to, and where they park for it. In the town's own metres. */
export interface Park {
  /** Whose yard it's at, or which road. */
  to: string;
  /** It's a road they clear from the wheel, so there's no walking up to it. */
  road: boolean;
  /** One of the story's, and not a regular job. It's what colour all of it is. */
  mission: boolean;
  x: number;
  z: number;
  yaw: number;
  /** How long they've been stopped in it (s), and whether they've parked. */
  stillS: number;
  started: boolean;
}

/** The spot for a job: in front of the house by the road, or where a road's work starts. */
export function spotFor(data: GameData, to: string): Spot & { yaw: number } {
  const { x, z } = pullUp(data, to);
  if (!data.routes.some((r) => r.id === to)) return { x, z, yaw: stopAt(data, to).yaw };
  return { x, z, yaw: (routeOf(data, to).start.yawDeg * Math.PI) / 180 };
}

/** They've taken this job, so it's there they have to park first. Null, and there's no job to park for. */
export function parkFor(
  { town }: GameState,
  data: GameData,
  to: string | null,
  mission = false,
): void {
  if (!town) return;
  const road = data.routes.some((r) => r.id === to);
  town.park =
    to === null
      ? null
      : { ...{ to, road, mission, stillS: 0, started: false }, ...spotFor(data, to) };
}

/** They've a job on, and haven't parked for it yet. */
export const toPark = ({ town }: Pick<GameState, 'town'>): Park | null =>
  town?.park && !town.park.started ? town.park : null;

/** What a job's road line, its spot and its house are drawn in: green for a mission, and orange for a regular job. */
export const jobColour = ({ gps: { dye } }: GameData, mission: boolean): number =>
  mission ? dye.colour : dye.regular;

/** How far over from the middle of the spot something is, and how far along it (m). */
function from(park: Park, at: Spot): { across: number; along: number } {
  const [dx, dz] = [at.x - park.x, at.z - park.z];
  const [s, c] = [Math.sin(park.yaw), Math.cos(park.yaw)];
  return { across: Math.abs(dx * c + dz * s), along: Math.abs(dx * s - dz * c) };
}

/** Something they drive is in there, near enough. */
export function inSpot({ parking: { room } }: GameData, park: Park, m: Spot): boolean {
  const { across, along } = from(park, m);
  return across < room.acrossM && along < room.alongM;
}

/** One tick: whether they've pulled up in it. On their own two feet they only have to step in. */
export function stepPark(state: GameState, data: GameData, dt: number): void {
  const park = toPark(state);
  const { town, motor } = state;
  if (!park || !town) return;
  const { spot, room, stopS, stillMps } = data.parking;
  const walks = !motor?.on;
  const there = ((): boolean => {
    if (motor && inSpot(data, park, motor) && Math.hypot(motor.vx, motor.vz) < stillMps)
      return true;
    // However they got here, and whatever's become of the car. A road wants what's on the front of the truck.
    if (!walks || park.road) return false;
    const { across, along } = from(park, toTown(town.place, state.player));
    return across < spot.w / 2 + room.footM && along < spot.d / 2 + room.footM;
  })();
  park.stillS = there ? park.stillS + dt : 0;
  if (park.stillS < (walks ? 0 : stopS) || !there) return;
  park.started = true;
  state.events.push({ type: 'parked', at: park.to, mission: park.mission });
  if (town.gps.to !== park.to) return;
  headFor(state, null);
  state.events.push({ type: 'arrived', at: park.to });
}

/**
 * Till they've parked nobody works in that yard, with whatever they have in their hands. They can still walk about, look at
 * it and throw snowballs. A press gets them told why.
 */
export function handsOff(state: GameState, input: Input): Input {
  const park = toPark(state);
  if (!park || park.road || !input.main || state.town?.house !== park.to) return input;
  if (!state.last.main) state.events.push({ type: 'parkFirst' });
  return { ...input, main: false };
}
