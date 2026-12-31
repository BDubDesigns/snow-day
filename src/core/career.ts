import type {
  Fitted,
  GameData,
  Hour,
  Neighbor,
  Recipe,
  RideId,
  Storm,
  StormId,
  ToolId,
  VehicleId,
  Ware,
} from '../data';
import { bestShovel, drives, loadFor, packs, ridesOf, takeHome } from './garage';
import { houseOf } from './house';
import { Rng } from './rng';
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
  /** What they've picked to go to work in, if it isn't the first of those. */
  takes?: RideId;
  /** They've bought the plow, and it's on the first of those there's a mount for. */
  plow: boolean;
  /** They've bought the big blower as well, which goes on in place of that. */
  thrower: boolean;
  /** They've been through the drift that shut the loop off. It stays gone, and there's work in there from then on. */
  opened: boolean;
  /** Today's jobs so far, in order. Each took up one part of the day. */
  worked: readonly Worked[];
  /** Everybody who called today, worked for or not. It's settled first thing, and only somebody new adds to it. */
  calls: readonly string[];
  /** Everybody they've ever finished a job for. A gold one's only gold till then. */
  done: readonly string[];
  /** Everywhere they've driven to, by its id on the map. From then on they can skip the trip there. Home's always one of them. */
  been: readonly string[];
  /** What fell last night, and how far through the list of nights that is. */
  storm: StormId;
  night: number;
}

/** A neighbor waiting for somebody with a shovel. */
export interface Offer {
  neighbor: Neighbor;
  pays: number;
  /** There's a car to clear as well, and that's in the pay. */
  car: boolean;
  /** There's ice under the snow, and that's in the pay too. */
  icy: boolean;
  /** The first time for a mission, so it's gold, and pays over the odds. Somebody in a hurry does as well. */
  gold: boolean;
  urgent: boolean;
  /** What it would pay without that. Quitting early is only ever worth a share of this. */
  usual: number;
  /** The part of the day it's no use to them after. */
  by?: Hour;
}

export function newCareer(data: GameData): Career {
  const fresh: Career = {
    day: 1,
    money: 0,
    tools: data.career.tools,
    load: [bestShovel(data, data.career)],
    rides: [],
    plow: false,
    thrower: false,
    opened: false,
    worked: [],
    calls: [],
    done: [],
    been: ['home'],
    storm: nightly(data, 1),
    night: 1,
  };
  return { ...fresh, calls: deal(data, fresh, []) };
}

/** Where they are in the day. With every part of it worked, it's evening. */
export function hourOf(data: GameData, career: Career): Hour {
  return data.career.parts[career.worked.length] ?? 'evening';
}

/** What fell the night before, the same for the whole neighborhood. */
export function lastNight(data: GameData, { storm }: Career): { storm: Storm; pays: number } {
  return { storm: stormOf(data, storm), pays: data.career.weather.pays[storm] };
}

/** The list of nights: the ones that are always the same, and then the rest, shuffled over and over. */
function nightly({ career: { weather } }: GameData, night: number): StormId {
  const { first, deck } = weather;
  const early = first[night - 1];
  if (early) return early.storm;
  const rng = new Rng('weather');
  let last = first.at(-1)?.storm;
  let n = night - first.length - 1;
  for (;;) {
    const left = [...deck];
    // Never the same two nights running, so the last one of these can't be the first of the next.
    const block = deck.map((_, i) => {
      const fits = i ? left : left.filter((s) => s !== last);
      return left.splice(left.indexOf(rng.pick(fits)), 1)[0] as StormId;
    });
    last = block.at(-1);
    const found = block[n];
    if (found) return found;
    n -= deck.length;
  }
}

/** What falls tonight. A night they aren't ready for yet waits, and something else falls instead. */
function tonight(
  data: GameData,
  { day, night, storm, done }: Career,
): Pick<Career, 'storm' | 'night'> {
  const { waits } = data.career.weather;
  const next = nightly(data, night + 1);
  if (next !== waits.storm || done.includes(waits.for)) return { storm: next, night: night + 1 };
  const others = waits.meanwhile.filter((s) => s !== storm);
  return { storm: new Rng(`meanwhile ${String(day)}`).pick(others), night };
}

/**
 * What whoever they turn up for first has to say about the snow, on each of the first few nights there's something new to
 * know about it. Null on any other day, or later in one.
 */
export function weatherTold(data: GameData, career: Career): string | null {
  const { first, waits } = data.career.weather;
  const { day, night, storm, load, worked } = career;
  const early = first[night - 1];
  // On a night that's only filling in, it isn't that one's turn.
  if (worked.length || early?.storm !== storm || (day !== night && storm !== waits.storm))
    return null;
  return load.includes('pusher') ? early.says.pusher : early.says.red;
}

/** It froze hard overnight, and they've something to do about it. */
export function icyToday(data: GameData, { day, tools }: Career): boolean {
  const { needs, everyDays } = data.career.ice;
  return tools.includes(needs) && day % everyDays === 0;
}

/** Whether there's ice in it for them on this job. A road's cleared from behind the wheel, so never on one of those. */
const icyJob = (data: GameData, career: Career, { route }: Pick<Neighbor, 'route'>): boolean =>
  !route && icyToday(data, career);

/** Whether today's one of the days they might call at all. */
function comesOn({ day, storm }: Career, { comes }: Neighbor): boolean {
  if (!comes) return true;
  const since = day - comes.from;
  return since >= 0 && since % comes.every === 0 && !comes.notAfter.includes(storm);
}

/** The gold ones they're up to: the first few they haven't done yet. */
export function missionsOn({ career }: GameData, { done }: Career): string[] {
  const { list, atOnce } = career.missions;
  return list.filter((id) => !done.includes(id)).slice(0, atOnce);
}

/** Who can't wait today, and till when, if it's one of those days. */
export function urgentOn(data: GameData, day: number): { id: string; by: Hour } | null {
  const { who, first, everyDays, by } = data.career.urgent;
  const rng = new Rng('urgent');
  let [on, until] = [first, by[0] as Hour];
  let id = who[0] as string;
  while (on < day) {
    on += rng.int(...everyDays);
    until = rng.pick(by);
    id = rng.pick(who);
  }
  return on === day ? { id, by: until } : null;
}

/** Whether somebody could be on today's board: they've a job for them, and it's their turn if they're one of those. */
function couldCall(data: GameData, career: Career, n: Neighbor): boolean {
  const { missions, urgent } = data.career;
  const { opened, done } = career;
  if (!comesOn(career, n) || (n.needs && !owns(career, n.needs))) return false;
  if (n.loop && (n.loop === 'open') !== opened) return false;
  if (urgent.who.includes(n.id)) return urgentOn(data, career.day)?.id === n.id;
  // One that's gold when its turn comes isn't there till then.
  return (
    !missions.list.includes(n.id) || done.includes(n.id) || missionsOn(data, career).includes(n.id)
  );
}

/**
 * Who calls today: more of them than there's time for, so there's something to choose. Anything gold's there, and anybody in
 * a hurry, then whoever calls every day, and somebody new who's been waiting for them to have the right tool. The
 * rest take turns, starting with the ones who weren't on yesterday's board.
 */
function deal(data: GameData, career: Career, yesterday: readonly string[]): string[] {
  const { neighbors, parts, spare, most, urgent } = data.career;
  const gold = missionsOn(data, career);
  const turn = (n: Neighbor): number =>
    gold.includes(n.id)
      ? 0
      : urgent.who.includes(n.id)
        ? 1
        : n.steady
          ? 2
          : n.needs && !career.done.includes(n.id)
            ? 3
            : yesterday.includes(n.id)
              ? 5
              : 4;
  const called = neighbors
    .filter((n) => couldCall(data, career, n))
    .map((n) => ({
      id: n.id,
      turn: turn(n) + new Rng(`${String(career.day)} ${n.id}`).next(),
    }))
    .sort((a, b) => a.turn - b.turn)
    .slice(0, Math.min(most, parts.length + spare))
    .map((n) => n.id);
  return inOrder(data, career, called);
}

/** The gold ones first and then whoever can't wait, and everybody else as they're listed. */
function inOrder(data: GameData, career: Career, ids: readonly string[]): string[] {
  const { neighbors, urgent } = data.career;
  const gold = missionsOn(data, career);
  const first = [...gold, ...urgent.who, ...neighbors.map((n) => n.id)];
  return [...ids].sort((a, b) => first.indexOf(a) - first.indexOf(b));
}

/**
 * Word gets round: anybody who could call now, and couldn't before, does. If there's no room on the board for them, one of
 * the everyday jobs gets done by somebody else.
 */
function wordGetsRound(data: GameData, before: Career, now: Career): Career {
  const { neighbors, most } = data.career;
  const there = offers(data, now);
  const heard = neighbors
    .filter((n) => !now.calls.includes(n.id))
    .filter((n) => couldCall(data, now, n) && !couldCall(data, before, n))
    .map((n) => n.id);
  if (!there.length || !heard.length) return now;
  const over = Math.max(0, there.length + heard.length - most);
  const gone = there
    .filter((o) => !o.gold && !o.urgent && !o.neighbor.steady && !o.neighbor.needs)
    .map((o) => o.neighbor.id)
    .slice(-over || Infinity);
  const calls = [...now.calls.filter((id) => !gone.includes(id)), ...heard];
  return { ...now, calls: inOrder(data, now, calls) };
}

/** Whether it's too late in the day for a job by now. */
const tooLate = (data: GameData, { worked }: Career, by: Hour | undefined): boolean =>
  by !== undefined && worked.length > data.career.parts.findIndex((p) => p === by);

/** Till when somebody can wait, if they can't wait all day. */
const dueBy = (data: GameData, { day }: Career, n: Neighbor): Hour | undefined => {
  const urgent = urgentOn(data, day);
  return urgent?.id === n.id ? urgent.by : n.by;
};

/** Everybody who called today and is no good any more, because it got too late. */
export function missed(data: GameData, career: Career): Neighbor[] {
  return data.career.neighbors.filter(
    (n) =>
      career.calls.includes(n.id) &&
      !career.worked.some((w) => w.neighbor === n.id) &&
      tooLate(data, career, dueBy(data, career, n)),
  );
}

/** Who's still waiting. A job they've been on, finished or not, is gone till tomorrow. */
export function offers(data: GameData, career: Career): Offer[] {
  const { neighbors, parts, roundTo, carPays, ice, missions, urgent } = data.career;
  const { day, worked, opened, calls } = career;
  if (worked.length >= parts.length) return [];
  const rate = lastNight(data, career).pays;
  const golden = missionsOn(data, career);
  return (
    calls
      .flatMap((id) => neighbors.filter((n) => n.id === id))
      .filter(({ loop }) => !loop || (loop === 'open') === opened)
      .filter((n) => !worked.some((w) => w.neighbor === n.id))
      .filter((n) => !tooLate(data, career, dueBy(data, career, n)))
      // The very first morning there's only the one.
      .filter((n) => day > 1 || worked.length || golden.includes(n.id))
      .map((neighbor) => {
        // Nobody brings the car up with somebody who hasn't got a brush.
        const { id, house, route } = neighbor;
        const car =
          !route && career.tools.includes('brush') && houseOf(data, house).job?.car === true;
        const icy = icyJob(data, career, neighbor);
        const gold = golden.includes(id);
        const quick = urgent.who.includes(id);
        const extra = (car ? carPays : 0) + (icy ? ice.pays : 0);
        const round = (pays: number): number => Math.round(pays / roundTo) * roundTo;
        const usual = round(neighbor.pays * rate);
        const by = dueBy(data, career, neighbor);
        return {
          ...{ neighbor, car, icy, gold, urgent: quick, ...(by && { by }) },
          pays: round(usual * (gold ? missions.pays : quick ? urgent.pays : 1)) + extra,
          usual: usual + extra,
        };
      })
  );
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

/**
 * What's on the front of their truck for a job: whatever that needs, or the plow. It gets swapped at home, before they set
 * off, and never on the road. This is the one place that's settled, for whenever there's a garage to do it in.
 */
export function fittedFor(data: GameData, career: Career, route?: string): Fitted | undefined {
  const needs = data.routes.find((r) => r.id === route)?.needs ?? 'plow';
  return career[needs] ? needs : undefined;
}

/** What an offer comes to with what they've brought along. Nobody clears a car without the brush. */
export function asLoaded(data: GameData, { load }: Career, offer: Offer): Offer {
  const { pays, usual, car } = offer;
  const { carPays } = data.career;
  return car && !load.includes('brush')
    ? { ...offer, pays: pays - carPays, usual: usual - carPays }
    : offer;
}

/** What a job can only be done in: what has a mount for the thing it takes, or room in the back for it. Undefined if either will do. */
export function rideFor(
  data: GameData,
  { route, needs }: Pick<Neighbor, 'route' | 'needs'>,
): RideId | undefined {
  const gear = data.routes.find((r) => r.id === route)?.needs;
  if (gear) return (Object.keys(data[gear].mounts) as RideId[])[0];
  const { holds, starts } = data.garage;
  const big = holds[starts].tooBig.find((t) => t === needs);
  return big && (Object.keys(holds) as RideId[]).find((r) => !holds[r].tooBig.includes(big));
}

/** With whatever's best to go to work in, and nothing picked over it. */
function unpicked(career: Career): Career {
  const next = { ...career };
  delete next.takes;
  return next;
}

/**
 * They go to work in this from now on. What's in the back goes over into it, for as much as there's room for, with what the
 * job needs first. The rest goes up on the wall, so nothing's ever lost. Null if it isn't theirs.
 */
export function takeRide(
  data: GameData,
  career: Career,
  ride: RideId,
  offer: Offer | null = null,
): Career | null {
  if (!ridesOf(data, career).includes(ride)) return null;
  const rest = unpicked(career);
  const next: Career = ride === drives(data, rest) ? rest : { ...rest, takes: ride };
  // Their best shovel first, and any other last, since one's as many as anybody needs.
  const { lifts } = data.garage;
  const [best, ...more] = lifts.filter((t) => career.load.includes(t));
  const others = career.load.filter((t) => !lifts.includes(t));
  const load = [...(best ? [best] : []), ...others, ...more];
  return { ...next, load: loadFor(data, { ...next, load }, offer) };
}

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
    // What they aren't taking stays at home, so that's there too.
    rides: ridesOf(data, career),
  };
}

/**
 * What a job pays with this much of it done (whole percent). Anything short of finished takes the cut, out of what it
 * would usually pay, or gets nothing for a `whole` one.
 */
export function payFor(
  data: GameData,
  { pays, usual, neighbor }: Pick<Offer, 'pays' | 'usual' | 'neighbor'>,
  percent: number,
): number {
  if (percent >= 100) return pays;
  return neighbor.whole ? 0 : Math.round((usual * percent * data.career.quitPays) / 100);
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
  const earned = payFor(data, offer, percent);
  const melt = meltCost(data, meltLb, earned);
  const paid = earned - melt;
  const { id } = offer.neighbor;
  const first = percent >= 100 && !career.done.includes(id);
  return {
    // Nobody's paid for somewhere they never went.
    ...wentTo(career, offer.neighbor.route ?? offer.neighbor.house),
    ...(first && { done: [...career.done, id] }),
    money: career.money + paid,
    worked: [...career.worked, { neighbor: id, percent, paid, ...(melt ? { melt } : {}) }],
  };
}

/** They've got to somewhere under their own steam, so it's on their map for good. */
export const wentTo = (career: Career, place: string): Career =>
  career.been.includes(place) ? career : { ...career, been: [...career.been, place] };

/** Somebody who's been all over town, for a link that starts further on. */
export const wellTravelled = (data: GameData, career: Career): Career => ({
  ...career,
  been: ['home', ...placesIn(data).filter((id) => id !== 'home')],
});

/** What the shop still has for them: everything they don't own yet. */
export function wares(data: GameData, { tools }: Career): Ware[] {
  return data.career.shop.filter(({ tool }) => !tools.includes(tool));
}

/** What they'd have to buy before this is any use to them, if anything. */
export function waitsFor({ needs }: Ware, { tools }: Career): ToolId | undefined {
  return needs && !tools.includes(needs) ? needs : undefined;
}

/**
 * The next thing in the shop, once they could walk out with it. It's in the order the shop has them, so nobody's sent to
 * spend what they're saving for the pusher on a brush.
 */
export function affordable(data: GameData, career: Career): Ware | undefined {
  const [next] = wares(data, career);
  return next && next.price <= career.money && !waitsFor(next, career) ? next : undefined;
}

/** Paid for, and theirs from now on. Null if they own it already, haven't the money, or it's no use to them yet. */
export function buy(data: GameData, career: Career, tool: ToolId): Career | null {
  const ware = wares(data, career).find((w) => w.tool === tool);
  if (!ware || ware.price > career.money || waitsFor(ware, career)) return null;
  const money = career.money - ware.price;
  const next = { ...wentTo(career, 'store'), money, tools: [...career.tools, ware.tool] };
  return wordGetsRound(data, career, takeHome(data, next, ware.tool));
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
  const at = data.vehicles[ride].stands.at;
  // The new one's what they'll want to drive.
  const next = {
    ...unpicked(wentTo(career, at)),
    money: career.money - price,
    rides: [ride, ...career.rides],
  };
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
  return wordGetsRound(data, career, { ...career, money: career.money - price, [what]: true });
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
    [sleep(data, career), false],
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
  all.push((c) => (c.opened ? c : openLoop(data, c)));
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
      career = offer ? getPaid(data, career, offer, 100) : sleep(data, career);
    }
  }
  // On to a morning when somebody wants it: nobody does on the very first day, and what's for ice waits for some.
  const icy = what === data.career.ice.needs || what === 'salt';
  while (career.day === 1 || !offers(data, career).some((o) => o.icy || !icy))
    career = sleep(data, career);
  return career;
}

/** They're through what shut the loop off, for good. */
export const openLoop = (data: GameData, career: Career): Career =>
  wordGetsRound(data, career, { ...career, opened: true });

/** What today has come to so far. */
export function madeToday({ worked }: Career): number {
  return worked.reduce((sum, w) => sum + w.paid, 0);
}

/** Bed, whenever they like. It snows, everybody's walk needs doing again, and a new lot of them call. */
export function sleep(data: GameData, career: Career): Career {
  const next = { ...career, day: career.day + 1, worked: [], ...tonight(data, career) };
  return { ...next, calls: deal(data, next, career.calls) };
}

/**
 * A career on the first morning that somebody calls who's gold, or can't wait, with every day till then worked through and
 * whatever they could buy bought. Null if that never comes.
 */
export function morningOf(data: GameData, neighbor: string): Career | null {
  let career = newCareer(data);
  while (career.day < 100) {
    if (offers(data, career).some((o) => o.neighbor.id === neighbor && (o.gold || o.urgent)))
      return career;
    for (;;) {
      const ware = affordable(data, career);
      const [offer] = offers(data, career);
      if (ware) career = buy(data, career, ware.tool) ?? career;
      else if (offer) career = getPaid(data, career, offer, 100);
      else break;
    }
    career = sleep(data, career);
  }
  return null;
}

/** Changes whenever an older save wouldn't mean the same thing any more. */
const VERSION = 1;

export function toSave(career: Career): string {
  return JSON.stringify({ version: VERSION, ...career });
}

/** A saved career, or null if it isn't one this version of the game can carry on. */
export function fromSave(
  data: GameData,
  text: string,
  /** What was on their map, for a save from before that was kept with it. */
  mapped: readonly string[] = [],
): Career | null {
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
  const { takes } = old;
  const owns = {
    ...{ tools: tools as ToolId[], rides: rides as VehicleId[] },
    ...((takes === data.garage.starts || rides.includes(takes)) &&
      takes !== (rides[0] ?? data.garage.starts) && { takes: takes as RideId }),
  };
  const loaded: Career = {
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
    ...{ calls: [], been: [], ...(kept(data, old) ?? guessed(data, day, owns, jobs as Worked[])) },
  };
  const { calls, been } = old;
  const { neighbors, tools: starts } = data.career;
  // Before that was kept, they'd been wherever they'd worked, and to the store for whatever they've bought.
  const places = Array.isArray(been)
    ? (been as unknown[])
    : [
        ...mapped,
        ...neighbors
          .filter((n) => loaded.done.includes(n.id) || jobs.some((w) => w?.neighbor === n.id))
          .map((n) => n.route ?? n.house),
        ...(tools.length > starts.length || rides.length ? ['store'] : []),
      ];
  const real = placesIn(data) as unknown[];
  loaded.been = [...new Set(['home', ...places.filter((id) => real.includes(id))])] as string[];
  const ids = data.career.neighbors.map((n) => n.id);
  const good =
    Array.isArray(calls) &&
    calls.length > 0 &&
    calls.length <= data.career.most + data.career.parts.length &&
    calls.every((id, i) => ids.includes(id as string) && calls.indexOf(id) === i);
  return { ...loaded, calls: good ? (calls as string[]) : deal(data, loaded, []) };
}

type Told = Pick<Career, 'done' | 'storm' | 'night'>;

/** Who they've worked for and what fell, as it was saved. Null if it's garbled, or from before it was. */
function kept(data: GameData, old: Partial<Record<string, unknown>>): Told | null {
  const { done, storm, night } = old;
  const known = data.storms.some((s) => s.id === storm);
  if (!known || typeof night !== 'number' || !Number.isSafeInteger(night) || night < 1) return null;
  if (!Array.isArray(done)) return null;
  const { neighbors } = data.career;
  return {
    done: [...new Set(done)].filter((id) => neighbors.some((n) => n.id === id)) as string[],
    storm: storm as StormId,
    night,
  };
}

/** Everywhere with a name, and every road that's a job of its own. */
const placesIn = ({ town, routes }: GameData): string[] => [
  ...town.homes.map((h) => h.house),
  ...town.landmarks.flatMap((m) => (m.name === undefined ? [] : [m.id])),
  ...routes.map((r) => r.id),
];

/**
 * The same for one from before any of that was kept. The nights came round in the order that's now only the start of the
 * list. Whoever called on the first day has been worked for by the second, and so has whoever wants a pusher, once
 * they've saved up for anything after it.
 */
function guessed(
  data: GameData,
  day: number,
  { tools, rides }: Pick<Career, 'tools' | 'rides'>,
  worked: readonly Worked[],
): Told {
  const { weather, missions, shop } = data.career;
  const { first, waits } = weather;
  const later = shop.some((w, i) => i > 0 && tools.includes(w.tool)) || rides.length > 0;
  const done = new Set(worked.filter((w) => w.percent >= 100).map((w) => w.neighbor));
  const [one] = missions.list;
  if (day > 1 && one !== undefined) done.add(one);
  if (later) done.add(waits.for);
  const { storm } = first[(day - 1) % first.length] ?? { storm: waits.storm };
  const held = first.findIndex((n) => n.storm === waits.storm);
  const night = done.has(waits.for) || held < 0 ? day : Math.max(1, Math.min(day, held));
  return { done: [...done], storm, night };
}
