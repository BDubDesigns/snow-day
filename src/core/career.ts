import type {
  GameData,
  Hour,
  Neighbor,
  Recipe,
  RideId,
  Storm,
  ToolId,
  VehicleId,
  Ware,
} from '../data';
import { bestShovel, drives, loadFor, packs, takeHome } from './garage';
import { houseOf } from './house';
import { stormOf } from './storm';

// Career's own rules, apart from how shoveling works and with no drawing in them: the day, the jobs on
// offer, the pay, and what they own. Nothing here changes a career in place. Each step makes the next one.

/** A job they've been out on today, finished (100) or not. */
export interface Worked {
  neighbor: string;
  percent: number;
  paid: number;
  /** What the ice melt they shook out there cost, already taken off (dollars). */
  melt?: number;
}

export interface Career {
  /** The first is 1. */
  day: number;
  /** Whole dollars. */
  money: number;
  tools: readonly ToolId[];
  /** Which of those are loaded in the back of what they drive. The rest hang in the garage at home. */
  load: readonly ToolId[];
  /** What they've bought to drive, the newest first. */
  rides: readonly VehicleId[];
  /** They've bought the plow, and it's on the first of those there's a mount for. */
  plow: boolean;
  /** They've been through what shut the loop off. It stays gone, and the loop's a contract from then on. */
  opened: boolean;
  /** Today's jobs so far, in order. Each took up one part of the day. */
  worked: readonly Worked[];
}

/** A neighbor waiting for somebody with a shovel. */
export interface Offer {
  neighbor: Neighbor;
  pays: number;
  /** There's a car to clear as well, and that's in the pay. */
  car: boolean;
  /** There's ice under the snow, and that's in the pay too. */
  icy: boolean;
}

export function newCareer(data: GameData): Career {
  return {
    day: 1,
    money: 0,
    tools: data.career.tools,
    load: [bestShovel(data, data.career)],
    rides: [],
    plow: false,
    opened: false,
    worked: [],
  };
}

/** Where they are in the day. With every part of it worked, it's evening. */
export function hourOf(data: GameData, career: Career): Hour {
  return data.career.parts[career.worked.length] ?? 'evening';
}

/** What fell the night before, the same for the whole neighborhood. */
export function lastNight(data: GameData, { day }: Career): { storm: Storm; pays: number } {
  const { nights } = data.career;
  const night = nights[(day - 1) % nights.length] ?? nights[0];
  return { storm: stormOf(data, night.storm), pays: night.pays };
}

/** It froze hard overnight, and they've something to do about it. */
export function icyToday(data: GameData, { day, tools }: Career): boolean {
  const { needs, everyDays } = data.career.ice;
  return tools.includes(needs) && day % everyDays === 0;
}

/** Whether there's ice in it for them on this job. A road's cleared from behind the wheel, so never on one of those. */
const icyJob = (data: GameData, career: Career, { route }: Pick<Neighbor, 'route'>): boolean =>
  !route && icyToday(data, career);

/** Whether today's one of the days they call at all. */
function comesOn(data: GameData, career: Career, { comes }: Neighbor): boolean {
  if (!comes) return true;
  const since = career.day - comes.from;
  if (since < 0 || since % comes.every) return false;
  return !comes.notAfter.includes(lastNight(data, career).storm.id);
}

/** Who's still waiting. A job they've been on, finished or not, is gone till tomorrow. */
export function offers(data: GameData, career: Career): Offer[] {
  const { neighbors, parts, roundTo, carPays, ice } = data.career;
  const { day, worked, tools, plow } = career;
  if (worked.length >= parts.length) return [];
  const rate = lastNight(data, career).pays;
  return neighbors
    .filter((n) => day > 1 || n.firstCalls <= worked.length)
    .filter((n) => comesOn(data, career, n))
    .filter(({ needs }) => !needs || (needs === 'plow' ? plow : tools.includes(needs)))
    .filter((n) => !worked.some((w) => w.neighbor === n.id))
    .map((neighbor) => {
      // Nobody brings the car up with somebody who hasn't got a brush.
      const { house, route } = neighbor;
      const car = !route && tools.includes('brush') && houseOf(data, house).job?.car === true;
      const icy = icyJob(data, career, neighbor);
      const pays = Math.round((neighbor.pays * rate) / roundTo) * roundTo;
      return { neighbor, pays: pays + (car ? carPays : 0) + (icy ? ice.pays : 0), car, icy };
    });
}

/** What wears the plow is what they come in. */
const bladeFirst = (data: GameData, rides: readonly VehicleId[]): VehicleId[] =>
  [...rides].sort((a, b) => Number(b in data.plow.mounts) - Number(a in data.plow.mounts));

/** What an offer pays with what they've brought along. Nobody clears a car without the brush. */
export function paysFor(data: GameData, { load }: Career, { pays, car }: Offer): number {
  return car && !load.includes('brush') ? pays - data.career.carPays : pays;
}

/** What they come in. There's always the car, till they've something better. */
const comeIn = (data: GameData, { rides, plow }: Career): RideId[] =>
  rides.length ? (plow ? bladeFirst(data, rides) : [...rides]) : [drives(data, { rides })];

/** What they have with them on a job. The shaker stays put when there's nothing to melt. */
export const alongOn = ({ load }: Pick<Career, 'load'>, icy: boolean): ToolId[] =>
  load.filter((t) => icy || t !== 'salt').reverse();

/** The yard for one of today's jobs, with the tools they've loaded. The newest shovel is the one in hand. */
export function careerJob(data: GameData, career: Career, { house, route }: Neighbor): Recipe {
  const { plow } = career;
  const icy = icyJob(data, career, { route });
  return {
    house,
    ...(route !== undefined && { route }),
    ...(plow && { blade: true }),
    ...(career.opened && { opened: true }),
    storm: lastNight(data, career).storm.id,
    icy,
    tools: alongOn(career, icy),
    hour: hourOf(data, career),
    rides: comeIn(data, career),
  };
}

/** What a job pays with this much of it done (whole percent). Anything short of finished takes the cut. */
export function payFor(data: GameData, pays: number, percent: number): number {
  return percent >= 100 ? pays : Math.round((pays * percent * data.career.quitPays) / 100);
}

/** What this much ice melt comes to (whole dollars). It can eat all of `most`, and never more than that. */
export function meltCost(data: GameData, lb: number, most: number): number {
  return Math.min(most, Math.ceil(lb * data.career.ice.meltPerLb));
}

/** Home from a job, finished or not: paid, less any ice melt (lb), and on to the next part of the day. */
export function getPaid(
  data: GameData,
  career: Career,
  offer: Offer,
  percent: number,
  meltLb = 0,
): Career {
  const earned = payFor(data, offer.pays, percent);
  const melt = meltCost(data, meltLb, earned);
  const paid = earned - melt;
  const { id } = offer.neighbor;
  return {
    ...career,
    money: career.money + paid,
    worked: [...career.worked, { neighbor: id, percent, paid, ...(melt ? { melt } : {}) }],
  };
}

/** What the shop still has for them: everything they don't own yet. */
export function wares(data: GameData, { tools }: Career): Ware[] {
  return data.career.shop.filter(({ tool }) => !tools.includes(tool));
}

/** What they'd have to buy before this is any use to them, if anything. */
export function waitsFor({ needs }: Ware, { tools }: Career): ToolId | undefined {
  return needs && !tools.includes(needs) ? needs : undefined;
}

/** The first thing in the shop they could walk out with right now. */
export function affordable(data: GameData, career: Career): Ware | undefined {
  return wares(data, career).find((w) => w.price <= career.money && !waitsFor(w, career));
}

/** Paid for, and theirs from now on. Null if they own it already, haven't the money, or it's no use to them yet. */
export function buy(data: GameData, career: Career, tool: ToolId): Career | null {
  const ware = wares(data, career).find((w) => w.tool === tool);
  if (!ware || ware.price > career.money || waitsFor(ware, career)) return null;
  const money = career.money - ware.price;
  return takeHome(data, { ...career, money, tools: [...career.tools, ware.tool] }, ware.tool);
}

/** Everything in town that's for sale to drive, and isn't theirs. */
export function ridesFor(data: GameData, { rides }: Career): VehicleId[] {
  return (Object.keys(data.vehicles) as VehicleId[]).filter((v) => !rides.includes(v));
}

/** The first of those they've the money for. */
export function rideInReach(data: GameData, career: Career): VehicleId | undefined {
  return ridesFor(data, career).find((v) => data.vehicles[v].price <= career.money);
}

/** The same as buying a tool, for something to drive. */
export function buyRide(data: GameData, career: Career, ride: VehicleId): Career | null {
  const { price } = data.vehicles[ride];
  if (career.rides.includes(ride) || price > career.money) return null;
  const next = { ...career, money: career.money - price, rides: [ride, ...career.rides] };
  // It's bigger than what they had, so everything they own goes in for as long as it fits.
  return { ...next, load: loadFor(data, next, null) };
}

/** They've something the plow would go on, and it isn't theirs yet. */
export function plowWanted(data: GameData, { rides, plow }: Career): boolean {
  return !plow && rides.some((r) => data.plow.mounts[r]);
}

/** The plow, for whoever has something to put it on. */
export function buyPlow(data: GameData, career: Career): Career | null {
  const { price } = data.plow.sale;
  if (!plowWanted(data, career) || price > career.money) return null;
  return { ...career, money: career.money - price, plow: true };
}

/**
 * A career at the moment they've saved up for a tool and bought it, and everything before it in the shop,
 * for trying what comes after. If that's the end of a day, it's the next morning. Something to drive comes after
 * all the tools, and the plow after that.
 */
export function justBought(data: GameData, what: ToolId | VehicleId | 'plow'): Career | null {
  const { shop } = data.career;
  const all: ((c: Career) => Career | null)[] = shop.map((w) => (c) => buy(data, c, w.tool));
  const names: string[] = shop.map((w) => w.tool);
  for (const ride of ridesFor(data, newCareer(data))) {
    all.push((c) => buyRide(data, c, ride));
    names.push(ride);
  }
  all.push((c) => buyPlow(data, c));
  names.push('plow');
  const list = all.slice(0, names.indexOf(what) + 1);
  if (!list.length) return null;
  let career = newCareer(data);
  for (const next of list) {
    for (;;) {
      const owned = next(career);
      if (owned) {
        career = owned;
        break;
      }
      const [offer] = offers(data, career);
      career = offer ? getPaid(data, career, offer, 100) : sleep(career);
    }
  }
  return offers(data, career).length ? career : sleep(career);
}

/** They're through what shut the loop off, for good. */
export const openLoop = (career: Career): Career => ({ ...career, opened: true });

/** What today has come to so far. */
export function madeToday({ worked }: Career): number {
  return worked.reduce((sum, w) => sum + w.paid, 0);
}

/** Bed, whenever they like. It snows, and everybody's walk needs doing again. */
export function sleep(career: Career): Career {
  return { ...career, day: career.day + 1, worked: [] };
}

/** Changes whenever an older save wouldn't mean the same thing any more. */
const VERSION = 1;

export function toSave(career: Career): string {
  return JSON.stringify({ version: VERSION, ...career });
}

/** A saved career, or null if it isn't one this version of the game can carry on. */
export function fromSave(data: GameData, text: string): Career | null {
  let old: Partial<Record<string, unknown>> | null;
  try {
    old = JSON.parse(text) as Partial<Record<string, unknown>> | null;
  } catch {
    return null;
  }
  if (typeof old !== 'object' || old?.['version'] !== VERSION) return null;
  // One from before there was anything to drive hasn't bought any of it, nor the plow, and hasn't been anywhere with it.
  const { day, money, tools, load, worked, rides = [], plow = false, opened = false } = old;
  const whole = (n: unknown, least: number): n is number =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= least;
  const known: readonly string[] = [...Object.keys(data.tools.shovels), 'salt', 'hands', 'brush'];
  if (!whole(day, 1) || !whole(money, 0)) return null;
  if (!Array.isArray(tools) || !Array.isArray(worked) || !Array.isArray(rides)) return null;
  if (!rides.every((r, i) => (r as string) in data.vehicles && rides.indexOf(r) === i)) return null;
  if (typeof plow !== 'boolean' || typeof opened !== 'boolean') return null;
  // They never lose what they start with, so a save without it is garbled.
  if (!data.career.tools.every((t) => tools.includes(t))) return null;
  if (!tools.every((t) => known.includes(t as string))) return null;
  if (worked.length > data.career.parts.length) return null;
  const jobs = worked as (Partial<Worked> | null)[];
  const fits = jobs.every(
    (w, i) =>
      w !== null &&
      data.career.neighbors.some((n) => n.id === w.neighbor) &&
      jobs.findIndex((other) => other?.neighbor === w.neighbor) === i &&
      whole(w.percent, 0) &&
      w.percent <= 100 &&
      whole(w.paid, 0) &&
      (w.melt === undefined || whole(w.melt, 1)),
  );
  if (!fits) return null;
  const owns = { tools: tools as ToolId[], rides: rides as VehicleId[] };
  return {
    day,
    money,
    ...owns,
    // One from before there was a garage has as much along as goes in, and so does one that couldn't be packed.
    load:
      Array.isArray(load) && packs(data, owns, load)
        ? load
        : loadFor(data, { ...owns, load: [] }, null),
    plow,
    opened,
    worked: (jobs as Worked[]).map(({ neighbor, percent, paid, melt }) => ({
      neighbor,
      percent,
      paid,
      ...(melt ? { melt } : {}),
    })),
  };
}
