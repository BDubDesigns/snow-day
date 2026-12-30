import type {
  Fitted,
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
  /** They've bought the big blower as well, which goes on in place of that. */
  thrower: boolean;
  /** They've been through the drift that shut the loop off. It stays gone, and there's work in there from then on. */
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
    thrower: false,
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
  const { neighbors, parts, roundTo, carPays, ice, most } = data.career;
  const { day, worked, opened } = career;
  if (worked.length >= parts.length) return [];
  const rate = lastNight(data, career).pays;
  return neighbors
    .filter((n) => day > 1 || n.firstCalls <= worked.length)
    .filter((n) => comesOn(data, career, n))
    .filter(({ needs }) => !needs || owns(career, needs))
    .filter(({ loop }) => !loop || (loop === 'open') === opened)
    .filter((n) => !worked.some((w) => w.neighbor === n.id))
    .filter((n, i, all) => {
      // Only so many get through. On a busy day it's the smallest jobs that somebody else sees to.
      const better = all.filter((o, k) => o.pays > n.pays || (o.pays === n.pays && k < i)).length;
      return better < most - worked.length;
    })
    .map((neighbor) => {
      // Nobody brings the car up with somebody who hasn't got a brush.
      const { house, route } = neighbor;
      const car =
        !route && career.tools.includes('brush') && houseOf(data, house).job?.car === true;
      const icy = icyJob(data, career, neighbor);
      const pays = Math.round((neighbor.pays * rate) / roundTo) * roundTo;
      return { neighbor, pays: pays + (car ? carPays : 0) + (icy ? ice.pays : 0), car, icy };
    });
}

/**
 * Whether a job they went out on is still there to be paid for. It isn't if it's been paid already, or that day's over.
 * The drift's gone once they're through it, and that's the very thing they're paid for.
 */
export function stillWaits(data: GameData, career: Career, { neighbor }: Offer): boolean {
  const then = neighbor.loop === 'shut' ? { ...career, opened: false } : career;
  return offers(data, then).some((o) => o.neighbor.id === neighbor.id);
}

/** Whether they have something already: a tool, or what goes on the front of the truck. */
const owns = (career: Career, what: ToolId | Fitted): boolean =>
  what === 'plow' || what === 'thrower' ? career[what] : career.tools.includes(what);

/** What wears the plow is what they come in. */
const bladeFirst = (data: GameData, rides: readonly VehicleId[]): VehicleId[] =>
  [...rides].sort((a, b) => Number(b in data.plow.mounts) - Number(a in data.plow.mounts));

/**
 * What's on the front of their truck for a job: whatever that needs, or the plow. It gets swapped at home, before they set
 * off, and never on the road. This is the one place that's settled, for whenever there's a garage to do it in.
 */
export function fittedFor(data: GameData, career: Career, route?: string): Fitted | undefined {
  const needs = data.routes.find((r) => r.id === route)?.needs ?? 'plow';
  return career[needs] ? needs : undefined;
}

/** What an offer pays with what they've brought along. Nobody clears a car without the brush. */
export function paysFor(data: GameData, { load }: Career, { pays, car }: Offer): number {
  return car && !load.includes('brush') ? pays - data.career.carPays : pays;
}

/** What they come in. There's always the car, till they've something better. */
const comeIn = (data: GameData, { rides }: Career, fitted?: Fitted): RideId[] =>
  rides.length ? (fitted ? bladeFirst(data, rides) : [...rides]) : [drives(data, { rides })];

/** What they have with them on a job. The shaker stays put when there's nothing to melt. */
export const alongOn = ({ load }: Pick<Career, 'load'>, icy: boolean): ToolId[] =>
  load.filter((t) => icy || t !== 'salt').reverse();

/** The yard for one of today's jobs, with the tools they've loaded. The newest shovel is the one in hand. */
export function careerJob(data: GameData, career: Career, { house, route }: Neighbor): Recipe {
  const fitted = fittedFor(data, career, route);
  const icy = icyJob(data, career, { route });
  return {
    house,
    ...(route !== undefined && { route }),
    ...(fitted && { fitted }),
    ...(career.opened && { opened: true }),
    storm: lastNight(data, career).storm.id,
    icy,
    tools: alongOn(career, icy),
    hour: hourOf(data, career),
    rides: comeIn(data, career, fitted),
  };
}

/** What a job pays with this much of it done (whole percent). Anything short of finished takes the cut, or gets nothing for a `whole` one. */
export function payFor(data: GameData, pays: number, percent: number, whole = false): number {
  if (whole && percent < 100) return 0;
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
  const earned = payFor(data, offer.pays, percent, offer.neighbor.whole);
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

/** What's for sale for the front of a truck: the plow, and once that's theirs, the big blower. */
export const gearFor = ({ plow, thrower }: Career): Fitted | null =>
  !plow ? 'plow' : !thrower ? 'thrower' : null;

/** The same, for somebody who has something to put it on. */
export function gearWanted(data: GameData, career: Career): Fitted | null {
  const what = gearFor(career);
  return what && career.rides.some((r) => data[what].mounts[r]) ? what : null;
}

/** Whatever's next for the front of the truck, for whoever has one. */
export function buyGear(data: GameData, career: Career, what: Fitted): Career | null {
  const { price } = data[what].sale;
  if (gearWanted(data, career) !== what || price > career.money) return null;
  return { ...career, money: career.money - price, [what]: true };
}

/**
 * Who has work for something on the front of the truck: today if they've called, or else first thing tomorrow. The town
 * has its roads plowed before anybody's up, so on the day it's bought there may be nothing left for a plow.
 */
export function gearCall(
  data: GameData,
  career: Career,
  what: Fitted,
): { who: string; today: boolean } | null {
  for (const [day, today] of [
    [career, true],
    [sleep(career), false],
  ] as const) {
    const who = offers(data, day).find((o) => o.neighbor.needs === what)?.neighbor.name;
    if (who) return { who, today };
  }
  return null;
}

/**
 * A career at the moment they've saved up for a tool and bought it, and everything before it in the shop,
 * for trying what comes after. If that's the end of a day, it's the next morning. Something to drive comes after
 * all the tools, and the plow and the big blower after that. With `loop` they've dug their way through to that, too.
 */
export function justBought(
  data: GameData,
  what: ToolId | VehicleId | Fitted | 'loop',
): Career | null {
  const { shop } = data.career;
  const all: ((c: Career) => Career | null)[] = shop.map((w) => (c) => buy(data, c, w.tool));
  const names: string[] = shop.map((w) => w.tool);
  for (const ride of ridesFor(data, newCareer(data))) {
    all.push((c) => buyRide(data, c, ride));
    names.push(ride);
  }
  for (const gear of ['plow', 'thrower'] as const) {
    all.push((c) => buyGear(data, c, gear));
    names.push(gear);
  }
  all.push((c) => (c.opened ? c : openLoop(c)));
  names.push('loop');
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
  const { day, money, tools, load, worked, rides = [], plow = false, thrower = false } = old;
  // It used to be a pile that a plow could break up. Without the big blower, nobody's been through the drift.
  const opened = thrower === true && old['opened'] === true;
  const whole = (n: unknown, least: number): n is number =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= least;
  const known: readonly string[] = [...Object.keys(data.tools.shovels), 'salt', 'hands', 'brush'];
  if (!whole(day, 1) || !whole(money, 0)) return null;
  if (!Array.isArray(tools) || !Array.isArray(worked) || !Array.isArray(rides)) return null;
  if (!rides.every((r, i) => (r as string) in data.vehicles && rides.indexOf(r) === i)) return null;
  if (typeof plow !== 'boolean' || typeof thrower !== 'boolean') return null;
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
    thrower,
    opened,
    worked: (jobs as Worked[]).map(({ neighbor, percent, paid, melt }) => ({
      neighbor,
      percent,
      paid,
      ...(melt ? { melt } : {}),
    })),
  };
}
