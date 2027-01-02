import type { GameData } from '../data';
import { bladeOf, isPushed } from './aim';
import type { CarSnow } from './carSnow';
import type { Dig } from './drift';
import { Fences } from './farms';
import { atHouse, houseIn } from './house';
import { Solids } from './solids';
import type { SnowField } from './snowField';
import { type Gps, noGps } from './gps';
import { fitCar } from './garage';
import { type Job, newJob } from './job';
import type { Kerb } from './lawns';
import { type Leaving, leaversOn } from './leaving';
import type { Park } from './parking';
import { type GameState, newGame } from './state';
import { shutDoor, type StoreDoor } from './storeDoor';
import { lotAt, type Place, placeOf, type Spot, toTown, toYard, turned } from './town';
import { TownSnow, type Unplowed } from './townSnow';

// Walking out of one yard, through the town and into another. The rules only ever play one yard at a time,
// in that yard's own metres. The rest keep whatever was done to them, and out in between nothing can be dug.

/** What belongs to a yard, and stays there when they walk off. */
type Theirs = Pick<
  GameState,
  'snow' | 'car' | 'carShare' | 'carDone' | 'byCar' | 'snowman' | 'stuckPiles' | 'ice' | 'job'
>;

/** Another yard, just as they left it, or as it lay this morning. */
export interface Kept extends Theirs {
  data: GameData;
  /** They've been in it, so something may have changed. */
  visited: boolean;
}

/** The town round the yard they're in. */
export interface Around {
  /** Whose yard it is, and where that is. */
  house: string;
  place: Place;
  readonly snow: TownSnow;
  readonly solids: Solids;
  /** The fences round the fields, as they've stood since this morning. */
  readonly fences: Fences;
  /** The sliding doors out at the store. */
  readonly door: StoreDoor;
  /** The garage door at home, while there's somebody whose home it is (Career). */
  home: StoreDoor | null;
  /** The yards that are ready to walk into, but for the one they're in. */
  readonly kept: Map<string, Kept>;
  /** They've made a way through the drift that shut the loop off, since they came. */
  opened: boolean;
  /** How they're doing at that, once they've been up to it. */
  dig: Dig | null;
  /** Whose yard they've been asked to do, while that's one yard and not all of them (Career). */
  asked: string | null;
  /** Which of that yard's jobs it is (house.ts, `jobIndex`), and whether there's ice in it for them. */
  which: number;
  icy: boolean;
  /** The way to wherever they're off to. */
  gps: Gps;
  /** And to wherever they've picked off the map themselves, for as long as that takes. The job's is still there. */
  own: Gps;
  /** Where they park for the job they've taken, and whether they have. */
  park: Park | null;
  /** How long they've been up against somebody's lawn at the wheel. */
  kerb: Kerb;
  /** Whoever's snowed in round town, or was. */
  leavers: Leaving[];
}

/** What's come of walking into another yard, for whatever holds on to where they are. */
export interface Crossed {
  from: string;
  to: string;
  data: GameData;
  /** How far round their own directions have turned (radians). */
  turn: number;
}

function theirs(from: Theirs): Theirs {
  const { snow, car, carShare, carDone, byCar, snowman, stuckPiles, ice, job } = from;
  return { snow, car, carShare, carDone, byCar, snowman, stuckPiles, ice, job };
}

/**
 * The town as it stands this morning. It takes a moment, and it's the same whichever yard it's asked from, but for
 * which of its roads are still `unplowed`.
 */
export function townOf(
  data: GameData,
  unplowed: Unplowed = false,
  solids = new Solids(data),
): Pick<Around, 'snow' | 'solids'> {
  return { snow: new TownSnow(data, unplowed), solids };
}

/** The yard whose own snow lies at a spot in the town, and where that is in its metres. Null out in between them. */
export function yardAt(
  { town, snow }: Pick<GameState, 'town' | 'snow'>,
  at: Spot,
): { snow: SnowField; place: Place; at: Spot; kept: Kept | null } | null {
  if (!town) return null;
  const here = toYard(town.place, at);
  if (snow.holds(here.x, here.z)) return { snow, place: town.place, at: here, kept: null };
  for (const kept of town.kept.values()) {
    const place = placeOf(kept.data, houseIn(kept.data).id);
    const there = toYard(place, at);
    if (kept.snow.holds(there.x, there.z)) return { snow: kept.snow, place, at: there, kept };
  }
  return null;
}

/** Opens the gate: from now on they can walk out of the yard they're in. */
export function letOut(
  state: GameState,
  data: GameData,
  { snow, solids }: Pick<Around, 'snow' | 'solids'>,
  leavers: Leaving[] = leaversOn(data),
): void {
  const { id } = houseIn(data);
  const door = shutDoor();
  const fences = new Fences(data);
  state.town = {
    house: id,
    place: placeOf(data, id),
    snow,
    solids,
    fences,
    door,
    home: null,
    kept: new Map(),
    opened: false,
    dig: null,
    asked: null,
    which: 0,
    icy: false,
    gps: noGps(),
    own: noGps(),
    park: null,
    kerb: { s: 0, toldS: -Infinity },
    leavers,
  };
  open(state.snow, state.town, state.town.place);
  snow.dawn(state.snow.under);
  // With snow to plow, there's something to get through a pile with.
  const { under } = state.snow;
  solids.gives = snow.roads && ((x, z) => snow.at(under, x, z).deep);
  snow.yards = (x, z) => {
    const yard = yardAt(state, { x, z });
    return yard && yard.snow.heightAt(yard.at.x, yard.at.z);
  };
}

/** Tells a yard's snow what lies past its edge: the next yard's, or the town's own. */
function open(snow: SnowField, town: Around, place: Place): void {
  snow.beyond = (x, z, packed) => {
    const at = toTown(place, { x, z });
    for (const [, k] of town.kept) {
      const there = toYard(placeOf(k.data, houseIn(k.data).id), at);
      if (k.snow !== snow && k.snow.holds(there.x, there.z))
        return k.snow.heightAt(there.x, there.z, packed);
    }
    const { deep, road, swept } = town.snow.at(snow.under, at.x, at.z);
    return packed && !swept ? deep * (1 - snow.under.packSquash * (1 - road)) : deep;
  };
}

/**
 * Another yard is ready to be walked into, with this snow on it. In a career only one of them is the job, so
 * without `everyYard` nobody's marking a clipboard there.
 */
export function ready(
  state: GameState,
  data: GameData,
  snow: SnowField,
  car: CarSnow,
  everyYard: boolean,
): Kept | null {
  const { town } = state;
  if (!town) return null;
  const { id } = houseIn(data);
  const theirJob = town.asked === id;
  const which = theirJob ? town.which : 0;
  if (theirJob) snow.freezeFor(which, town.icy);
  const fresh = theirs(newGame(data, `yard-${id}`, snow, car, state.tools, which));
  fresh.job.off = !everyYard && town.asked !== id;
  const kept = { ...fresh, data, visited: false };
  town.kept.set(id, kept);
  open(snow, town, placeOf(data, id));
  catchUp(town, placeOf(data, id), snow);
  return kept;
}

/**
 * They've been asked to do this yard, and none of the others. It's wherever it is in the town, just as it lies, and its
 * clipboard starts over. Nobody has to be anywhere near it yet, or have it ready. It may be only the front walk (`which`),
 * and somebody who's just bought the shovel for it finds there's ice on it after all.
 */
export function ask(
  state: GameState,
  data: GameData,
  house: string | null,
  which = 0,
  icy = state.snow.icy,
): void {
  const { town } = state;
  if (!town) return;
  Object.assign(town, { asked: house, which, icy });
  for (const yard of [state, ...town.kept.values()]) yard.job.off = true;
  if (house === null) return;
  const yard = town.house === house ? state : town.kept.get(house);
  if (!yard) return;
  yard.job = newJob(atHouse(data, house), state.tools, which);
  if (icy !== yard.snow.icy) yard.ice = { ...yard.ice, left: icy ? 1 : 0, shown: 0, slush: 0 };
  yard.snow.freezeFor(which, icy);
}

/** The clipboard for the yard they were asked to do. Null till that's been got ready, or with nobody asking. */
export function askedJob(state: GameState): Job | null {
  const { town } = state;
  if (!town?.asked) return null;
  return town.asked === town.house ? state.job : (town.kept.get(town.asked)?.job ?? null);
}

/** What they have along has changed, so the car's on that clipboard, or off it. */
export function refit(state: GameState, data: GameData): void {
  const { town } = state;
  const job = askedJob(state);
  if (town?.asked && job) fitCar(job, atHouse(data, town.asked), state.tools);
}

/**
 * On a slow machine somebody can plow past a yard before that's ready. What the blade did there so far is on the road's
 * own snow, so the yard's gets to lie the same.
 */
function catchUp({ snow: { roads } }: Around, place: Place, snow: SnowField): void {
  if (!roads) return;
  const { n, cell } = roads;
  for (const { a, b, high, moved, touched } of roads.chunks.values()) {
    if (!touched) continue;
    for (let k = 0; k < high.length; k++) {
      if (!moved[k]) continue;
      const at = { x: (a * n + (k % n)) * cell, z: (b * n + Math.floor(k / n)) * cell };
      const { x, z } = toYard(place, at);
      if (!snow.holds(x, z)) continue;
      const more = (high[k] ?? 0) - snow.heightAt(x, z);
      if (Math.abs(more) > 0.004) snow.pour(x, z, cell, more * cell * cell);
      snow.plowed = true;
    }
  }
}

/** Whose yard they've walked into, if it isn't the one they were in. Their hands have to be free first. */
export function crossing(state: GameState, data: GameData): string | null {
  const { town, player: p } = state;
  if (!town || p.act.kind !== 'none' || state.snow.holds(p.x, p.z)) return null;
  const at = toTown(town.place, p);
  for (const home of data.town.homes) {
    if (home.house === town.house) continue;
    const there = toYard(lotAt(data.town, home), at);
    if (inYard(data, home, there)) return home.house;
  }
  return null;
}

/** Whether a spot in a yard's own metres is on its ground: up to the middle of a wide road, or all across a narrow one. */
function inYard(data: GameData, home: { frontM: number }, { x, z }: { x: number; z: number }) {
  const { cols, rows, cellM, midZM } = data.snow;
  const half = ((rows - 1) * cellM) / 2;
  return (
    Math.abs(x) < ((cols - 1) * cellM) / 2 &&
    z > midZM - half &&
    z < Math.min(midZM + half, home.frontM)
  );
}

/** How far it is to the nearest ground of another yard (m, in the town), for getting that one ready in time. */
export function yardsNear(state: GameState, data: GameData): { house: string; m: number }[] {
  const { town, player: p } = state;
  if (!town) return [];
  const at = toTown(town.place, p);
  return data.town.homes
    .filter((h) => h.house !== town.house)
    .map((h) => {
      const { x, z } = lotAt(data.town, h);
      return { house: h.house, m: Math.hypot(x - at.x, z - at.z) };
    })
    .sort((a, b) => a.m - b.m);
}

/**
 * Walks them into a yard that's been got ready: puts away the one they were in, and carries over them,
 * whatever's in their hands, and anything still in the air.
 */
export function cross(state: GameState, to: string): Crossed | null {
  const { town } = state;
  const next = town?.kept.get(to);
  if (!town || !next) return null;
  const from = town.house;
  const was = town.place;
  const { data } = next;
  town.kept.set(from, { ...theirs(state), data: atHouse(data, from), visited: true });
  town.kept.delete(to);
  town.house = to;
  town.place = placeOf(data, to);
  Object.assign(state, theirs(next));
  const now = town.place;
  const spot = <T extends { x: number; z: number }>(at: T): T =>
    Object.assign(at, toYard(now, toTown(was, at)));
  /** The same way, as this yard has it. */
  const way = (x: number, z: number): { x: number; z: number } =>
    turned(now, {
      x: x * was.faces.z + z * was.faces.x,
      z: z * was.faces.z - x * was.faces.x,
    });
  const north = way(0, -1);
  const turn = Math.atan2(north.x, -north.z);
  const p = state.player;
  for (const at of [p, p.digAt, p.tossTo]) spot(at);
  ({ x: p.vx, z: p.vz } = way(p.vx, p.vz));
  p.yaw += turn;
  p.scoop.yaw += turn;
  p.blow.yaw += turn;
  p.shove.refused = false;
  // So did a push down a step, which goes by where the step was.
  if (p.scoop.drop) {
    p.scoop.drop = null;
    p.act = { kind: 'none', s: 0, done: false };
  }
  // A pusher or a snowblower that was working stopped at the line. With the button still down, it goes on over here.
  if (p.shovel && isPushed(bladeOf(state, data)) && p.load <= 0) p.mainSpent = false;
  state.last = { ...state.last, yaw: state.last.yaw + turn };
  for (const b of state.bodies) {
    spot(b);
    ({ x: b.vx, z: b.vz } = way(b.vx, b.vz));
    Object.assign(b, (({ x, z }) => ({ fromX: x, fromZ: z }))(spot({ x: b.fromX, z: b.fromZ })));
  }
  for (const s of state.shovels) {
    spot(s);
    s.yaw += turn;
  }
  return { from, to, data: atHouse(data, to), turn };
}
