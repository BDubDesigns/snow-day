import type { GameData, RideId } from '../data';
import { type Motor, parkedAt, rideOf, standing } from './drive';
import { onFoot } from './hop';
import { houseOf } from './house';
import { begin } from './player';
import type { GameState } from './state';
import { lotAt, placeOf, type Spot, toTown, toYard } from './town';

/** Somewhere worth driving to, in the town's own metres. */
export interface Goal extends Spot {
  id: string;
  name: string;
}

/** Everywhere that's on the map: the houses with a job, and whatever else in town has a name. */
export function goalsIn(data: GameData): Goal[] {
  const { homes, landmarks } = data.town;
  return [
    ...homes.flatMap(({ house, before }) => {
      // That's on there already, under the same name.
      if (before !== undefined) return [];
      const { x, z } = placeOf(data, house);
      return { id: house, name: houseOf(data, house).name, x, z };
    }),
    ...landmarks.flatMap((m) => {
      const { x, z } = lotAt(data.town, m);
      return m.name === undefined ? [] : [{ id: m.id, name: m.name, x, z }];
    }),
  ];
}

/**
 * What a house goes by to somebody who works there: whose it is. Somewhere that's nobody's home goes by its own name. Null for
 * one that nobody ever calls from. It's whoever lives there, and not a road that's started on from out front.
 */
export function whoseIs({ career }: GameData, house: string): string | null {
  const { name } = career.neighbors.find((n) => n.house === house && !n.route) ?? {};
  if (name === undefined) return null;
  if (/^(Mr|Mrs|Ms|Miss|Dr)\b/.test(name)) return `${name}'s`;
  return /^The .*s$/.test(name) ? `${name}'` : name;
}

/** Where the car ends up in front of one of them, or whatever else they're driving. */
export function stopAt(data: GameData, id: string, is: RideId = 'car'): Motor {
  const mark = data.town.landmarks.find((m) => m.id === id);
  if (!mark) return parkedAt(data, id, is);
  const place = lotAt(data.town, mark);
  const { halfM = 0 } = data.town.streets.find((s) => s.id === mark.street) ?? {};
  const at = mark.stop ?? { x: 0, z: mark.frontM - halfM + data.drive.parked.offM };
  const spot = toTown(place, at);
  const ahead = { in: { x: 0, z: -1 }, out: { x: 0, z: 1 }, along: { x: -1, z: 0 } };
  const way = ahead[mark.stop?.nose ?? 'along'];
  const nose = toTown(place, { x: at.x + way.x, z: at.z + way.z });
  return standing(spot, Math.atan2(nose.x - spot.x, -(nose.z - spot.z)), is);
}

/** Which of them a car this far along has got to, if any. */
export function reached(data: GameData, m: Motor): string | null {
  let near: { id: string; far: number } | null = null;
  for (const { id } of goalsIn(data)) {
    const stop = stopAt(data, id);
    const far = Math.hypot(stop.x - m.x, stop.z - m.z);
    if (far < data.drive.thereM && far < (near?.far ?? Infinity)) near = { id, far };
  }
  return near?.id ?? null;
}

/** Where anything else of theirs is left at home, so many along: out on the street in front, clear of the driveway. */
export function spareAtHome(data: GameData, is: RideId, nth: number): Motor {
  const mark = data.town.landmarks.find((m) => m.id === 'home');
  if (!mark) throw new Error('There is no home');
  const { halfM = 0 } = data.town.streets.find((s) => s.id === mark.street) ?? {};
  const { x, offM, nextM } = data.drive.parked;
  const place = lotAt(data.town, mark);
  const z = mark.frontM - halfM + offM;
  const [at, nose] = [0, 1].map((on) => toTown(place, { x: x + nextM - nth * nextM - on, z })) as [
    Spot,
    Spot,
  ];
  return standing(at, Math.atan2(nose.x - at.x, -(nose.z - at.z)), is);
}

/** Whether something they aren't in stands where this would go. */
const taken = ({ others }: GameState, data: GameData, m: Motor): boolean =>
  others.some(
    (o) => Math.hypot(o.x - m.x, o.z - m.z) < (rideOf(data, o.is).d + rideOf(data, m.is).d) / 2,
  );

/** Puts them on their feet in the yard they're in now, ready to start, with what they drive out front of it. */
export function landIn(state: GameState, data: GameData, house: string): void {
  const { player: p, motor } = state;
  if (motor) state.motor = parkedAt(data, house, motor.is);
  const spawn = data.jobs[state.job.index]?.spawn ?? data.yard.spawn;
  const [yaw, pitch] = [spawn.yawDeg, spawn.pitchDeg].map((d) => (d * Math.PI) / 180) as [
    number,
    number,
  ];
  begin(p, 'none');
  p.load = 0;
  p.board = false;
  Object.assign(p, { x: spawn.x, z: spawn.z, vx: 0, vz: 0, yaw, pitch });
  p.y = state.snow.heightAt(p.x, p.z, true);
  onFoot(p);
  state.last = { ...state.last, yaw, pitch };
}

/** Takes them and their car straight to one of them. Whatever was on the shovel stays behind. */
export function goTo(state: GameState, data: GameData, id: string): void {
  const { town, player: p } = state;
  if (!town || !state.motor) return;
  let m = stopAt(data, id, state.motor.is);
  // Something else of theirs may be parked there already, so this goes a bit further along.
  if (data.town.homes.some((h) => h.house === id))
    for (let nth = 1; nth <= state.others.length && taken(state, data, m); nth++)
      m = parkedAt(data, id, m.is, nth);
  m.on = true;
  state.motor = m;
  begin(p, 'none');
  p.load = 0;
  p.board = false;
  const at = toYard(town.place, m);
  Object.assign(p, { x: at.x, z: at.z, y: 0, vx: 0, vz: 0 });
  state.events.push({ type: 'gotIn', is: m.is });
}
