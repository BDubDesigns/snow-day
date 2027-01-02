import type {
  Fitted,
  Fuel,
  GameData,
  Hour,
  Leaver,
  Neighbor,
  Recipe,
  RideId,
  Storm,
  StormId,
  ToolId,
  ToyId,
  VehicleId,
  Ware,
  WareId,
} from '../data';
import { isToy, toyIds } from './belt';
import {
  bestShovel,
  drives,
  loadFor,
  packs,
  repack,
  ridesOf,
  stow,
  takeHome,
  toStow,
} from './garage';
import { houseOf } from './house';
import { lessonIds, longSince } from './lessons';
import { Rng } from './rng';
import { idsOf, type Opened, type Raw, type Shut, unpack, VERSION } from './saves';
import { stormOf } from './storm';

// Career's own rules, apart from how shoveling works and with no drawing in them: the day, the jobs on
// offer, the pay, and what they own. Nothing here changes a career in place. Each step makes the next one.

/** A job they've been out on today, finished (100) or not. */
export interface Worked {
  neighbor: string;
  percent: number;
  /** What they were handed for it. */
  paid: number;
  /** What it cost them meanwhile, if it cost them anything. They've paid that already. */
  spent?: Spent;
}

/** What a job has cost so far: whole dollars of ice melt and of gas, and how many of each toy. */
export type Spent = Readonly<Partial<Record<Fuel | ToyId, number>>>;

/** What's different about a mission the first time. */
export type Mission = NonNullable<Neighbor['mission']>;
type Freeze = NonNullable<Mission['freeze']>;

export interface Career {
  /** The first is 1. */
  day: number;
  /** Whole dollars. */
  money: number;
  tools: readonly ToolId[];
  /** Which of those are loaded in the back of what they drive. The rest hang in the garage at home. */
  load: readonly ToolId[];
  /** The first thing they ever bought, till they've put it in the back themselves. From then on they know how that's done. */
  toLoad?: ToolId;
  /** Ice melt and gas they've paid for and not used yet (dollars), and how many of each toy they've still got. */
  credit: Readonly<Record<Fuel, number>>;
  stash: Readonly<Partial<Record<ToyId, number>>>;
  /** The toys they've done a whole job with, and nothing else. */
  feats: readonly ToyId[];
  /** They've bought the snowshoes, and never take them off. They go on their feet, so they're no tool, and never in the back. */
  snowshoes: boolean;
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
  /** Everybody they've ever finished a job for. A mission's only one till then. */
  done: readonly string[];
  /** Everywhere they've driven to, by its id on the map. From then on they can skip the trip there. Home's always one of them. */
  been: readonly string[];
  /** What fell last night, and how far through the list of nights that is. */
  storm: StormId;
  night: number;
  /** The day everybody started calling, and not only whoever the first days are about. Null till then. */
  everybody: number | null;
  /** The cards about something new that they've had (src/data/lessons.ts). */
  taught: readonly string[];
  /** How many chapters they've driven off at the end of. */
  ended: number;
  /** Which chapter they last woke up in (the first is 0), and whether they've heard how that one starts. */
  chapter: { is: number; met: boolean };
  /** Whoever was last in a rush, which morning that was, and till when they could wait. Null till there's been one. */
  rush: { id: string; by: Hour; day: number } | null;
  /** The freeze that's been on TV: whose mission it's about, which morning it was on, and whether they've watched it. */
  news: { about: string; day: number; seen: boolean } | null;
}

/** A neighbor waiting for somebody with a shovel. */
export interface Offer {
  neighbor: Neighbor;
  pays: number;
  /** There's a car to clear as well, and that's in the pay. */
  car: boolean;
  /** There's ice under the snow, and that's in the pay too. */
  icy: boolean;
  /** It's a mission: one of the story's own jobs, for the first time. Those are green wherever they're shown. */
  story: boolean;
  /** They're in a rush today. */
  urgent: boolean;
  /** Why it pays double, if it does, and that's gold wherever it's shown: it's the first time there, or there's a time it's due by. */
  double: 'first' | 'rush' | null;
  /** What it would pay without that. Quitting early is only ever worth a share of this. */
  usual: number;
  /** What its card says, and for a mission with something to it, what they're told there and after (career.ts, `mission`). */
  says: string;
  mission?: Mission;
  /** What it pays comes off the price of this, and isn't cash. */
  off?: VehicleId;
  /** The same, for somebody who's bought it already: that's how much of what they paid they get back. */
  back?: VehicleId;
  /** The part of the day it's no use to them after. */
  by?: Hour;
}

export function newCareer(data: GameData): Career {
  const fresh: Career = {
    day: 1,
    money: 0,
    tools: data.career.tools,
    load: [bestShovel(data, data.career)],
    credit: { melt: 0, gas: 0 },
    stash: {},
    feats: [],
    snowshoes: false,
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
    everybody: null,
    taught: [],
    ended: 0,
    // The first one starts with the alarm.
    chapter: { is: 0, met: true },
    rush: null,
    news: null,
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
function tonight(data: GameData, career: Career): Pick<Career, 'storm' | 'night'> {
  const { day, night, storm, tools, done } = career;
  // The freeze they said was coming brings its own.
  const coming = freezeOn(data, career);
  if (coming && career.news?.about === coming.id && career.news.day === day)
    return { storm: coming.freeze.storm, night };
  const { waits } = data.career.weather;
  const next = nightly(data, night + 1);
  const ready = tools.includes(waits.needs) && done.includes(waits.done);
  if (next !== waits.storm || ready) return { storm: next, night: night + 1 };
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

/** It froze hard overnight: every so often once there's been the first of it, and on the day that's all about that. */
export function icyToday({ career }: GameData, { day, calls, done }: Career): boolean {
  const { after, everyDays } = career.ice;
  // It doesn't thaw the moment that one's done.
  if (career.neighbors.some((n) => n.mission?.freeze && calls.includes(n.id))) return true;
  return done.includes(after) && day % everyDays === 0;
}

/** The mission they're up to, if it's about a freeze that gets said on TV first. */
function freezeOn(data: GameData, career: Career): { id: string; freeze: Freeze } | null {
  const [id] = missionsOn(data, career);
  const freeze = data.career.neighbors.find((n) => n.id === id)?.mission?.freeze;
  return id !== undefined && freeze ? { id, freeze } : null;
}

/** What's on TV this morning that they haven't watched: whose job it's about, and whether they've what it takes already. */
export function onTv(data: GameData, career: Career): { about: string; ready: boolean } | null {
  const { news, day, done } = career;
  const freeze = data.career.neighbors.find((n) => n.id === news?.about)?.mission?.freeze;
  if (!news || news.seen || news.day !== day || !freeze || done.includes(news.about)) return null;
  return { about: news.about, ready: owns(career, freeze.buy) };
}

/** They've watched it, or turned it off. */
export const watched = (career: Career): Career =>
  career.news ? { ...career, news: { ...career.news, seen: true } } : career;

/**
 * Whether there's ice in it for them on this job. A road's cleared from behind the wheel, so never on one of those. Nor is
 * there any on the way to the one thing somebody can't wait for, unless that's the ice.
 */
const icyJob = (data: GameData, career: Career, n: Neighbor): boolean =>
  !n.route &&
  (!isErrand(data, career, n) || n.mission?.freeze !== undefined) &&
  icyToday(data, career);

/** Whether all they're wanted for is the one thing there that can't wait, which is how some of the missions start. */
const isErrand = (
  data: GameData,
  career: Career,
  { id, house, route, mission }: Neighbor,
): boolean =>
  !route &&
  mission !== undefined &&
  houseOf(data, house).errand !== undefined &&
  missionsOn(data, career).includes(id);

/** Whether today's one of the days they might call at all. A mission doesn't take turns. */
function comesOn({ day, storm }: Career, { comes }: Neighbor, gold: boolean): boolean {
  if (!comes) return true;
  const since = day - comes.from;
  return since >= 0 && (gold || since % comes.every === 0) && !comes.notAfter.includes(storm);
}

/** The missions they're up to: the first few they haven't done yet. */
export function missionsOn({ career }: GameData, { done }: Career): string[] {
  const { list, atOnce } = career.missions;
  return list.filter((id) => !done.includes(id)).slice(0, atOnce);
}

/** Who's in a rush today, and till when, if it's one of those days. */
export const urgentOn = ({ rush, day }: Pick<Career, 'rush' | 'day'>): Career['rush'] =>
  rush?.day === day ? rush : null;

/**
 * Who's in a rush this morning, if anybody is, or whoever was last. It's only ever somebody they've finished a job for, and the
 * very first is always the same one, so that's late if they are.
 */
function rushing(data: GameData, career: Career): Career['rush'] {
  const { who, first, everyDays } = data.career.urgent;
  const { rush, day, done } = career;
  const able = who.filter(
    ({ id }, i) =>
      (rush || !i) &&
      done.includes(id) &&
      !data.career.neighbors.some((n) => n.id === id && goldAt(data, career, n.house)),
  );
  const rng = new Rng(`urgent ${String(rush?.day ?? 0)}`);
  const due = rush ? rush.day + rng.int(...everyDays) : first;
  if (!able.length || day < due) return rush;
  const { id, by } = rng.pick(able);
  return { id, by: rng.pick(by), day };
}

/** Whether they've what somebody's job takes, and not so much that it's a bigger one there they'd be asked to do. */
const suits = (career: Career, { needs, until }: Neighbor): boolean =>
  (!needs || owns(career, needs)) && !(until && owns(career, until));

/** Whether somebody could be on today's board: they've a job for them, and it's their turn if they're one of those. */
function couldCall(data: GameData, career: Career, n: Neighbor): boolean {
  const { missions } = data.career;
  const { opened, done, storm, calls, day, news } = career;
  if (!suits(career, n) || (n.once && done.includes(n.id))) return false;
  // One that's gold when its turn comes isn't there till then. If it's about the snow, it waits for some, and then it goes on
  // calling whatever falls.
  const gold = missionsOn(data, career).includes(n.id);
  if (!gold && missions.list.includes(n.id) && !done.includes(n.id)) return false;
  // One about a freeze is there the morning after it's been on TV.
  if (n.mission?.freeze && !(news?.about === n.id && news.day < day)) return false;
  // Nobody calls about the same yard twice on one day, and a mission's what they'd call about.
  if (!gold && !n.route && goldAt(data, career, n.house)) return false;
  const snow = gold ? n.mission?.snow : undefined;
  // Somebody selling something hears there's somebody saving up for it. Once they've called, they go on calling.
  const off = gold ? n.mission?.off : undefined;
  if (off && !owns(career, off.ride) && !calls.includes(n.id)) {
    if (career.money < halfway(data, off)) return false;
  }
  const rush = urgentOn(career)?.id === n.id;
  if (snow ? storm !== snow && !calls.includes(n.id) : !rush && !comesOn(career, n, gold))
    return false;
  if (n.after && !done.includes(n.after)) return false;
  if (n.loop && (n.loop === 'open') !== opened) return false;
  return true;
}

/** How much they have to have saved before whoever's selling something calls (whole dollars). */
const halfway = (data: GameData, { ride, from }: NonNullable<Mission['off']>): number =>
  Math.ceil(data.vehicles[ride].price * from);

/** Whether there's a mission at this house today. */
const goldAt = (data: GameData, career: Career, house: string): boolean => {
  const golden = missionsOn(data, career);
  return data.career.neighbors.some(
    (n) => n.house === house && golden.includes(n.id) && couldCall(data, career, n),
  );
};

/**
 * Who of everybody still waiting is let on the board yet. In the first days a mission has it to itself, and after the very
 * first there's only a few more. Once they've been out to the one that `opens` it, everybody's there.
 */
function inTurn(data: GameData, career: Career, waiting: Neighbor[]): Neighbor[] {
  if (career.everybody !== null) return waiting;
  const { few } = data.career.firstDays;
  const of = (ids: readonly string[]): Neighbor[] => waiting.filter((n) => ids.includes(n.id));
  return [of(missionsOn(data, career)), of(few), waiting].find((some) => some.length) ?? [];
}

/**
 * Who calls today: more of them than there's time for, so there's something to choose. Anything gold's there, and anybody in
 * a hurry, then whoever calls every day, and somebody new who's been waiting for them to have the right tool. The
 * rest take turns, starting with the ones who weren't on yesterday's board.
 */
function deal(data: GameData, career: Career, yesterday: readonly string[]): string[] {
  const { neighbors, parts, spare, most, firstDays } = data.career;
  const rush = urgentOn(career)?.id;
  const gold = missionsOn(data, career);
  // The few of the very first days have to be there for it.
  const early = career.everybody === null && !gold.includes(firstDays.opens) ? firstDays.few : [];
  const turn = (n: Neighbor): number =>
    gold.includes(n.id) || early.includes(n.id)
      ? 0
      : n.id === rush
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

/** The missions first and then whoever's in a rush, and everybody else as they're listed. */
function inOrder(data: GameData, career: Career, ids: readonly string[]): string[] {
  const { neighbors } = data.career;
  const rush = urgentOn(career);
  const gold = missionsOn(data, career);
  const first = [...gold, ...(rush ? [rush.id] : []), ...neighbors.map((n) => n.id)];
  return [...ids].sort((a, b) => first.indexOf(a) - first.indexOf(b));
}

/**
 * Word gets round: anybody who could call now, and couldn't before, does. If there's no room on the board for them, one of
 * the everyday jobs gets done by somebody else. A mission only ever comes in the morning.
 */
function wordGetsRound(data: GameData, before: Career, now: Career): Career {
  const { neighbors, most } = data.career;
  const there = offers(data, { ...now, everybody: 0 });
  const gold = missionsOn(data, now);
  const heard = neighbors
    .filter((n) => !now.calls.includes(n.id) && !gold.includes(n.id))
    .filter((n) => couldCall(data, now, n) && !couldCall(data, before, n))
    .map((n) => n.id);
  if (!there.length || !heard.length) return now;
  const over = Math.max(0, there.length + heard.length - most);
  const gone = there
    .filter((o) => !o.story && !o.urgent && !o.neighbor.steady && !o.neighbor.needs)
    .map((o) => o.neighbor.id)
    .slice(-over || Infinity);
  const calls = [...now.calls.filter((id) => !gone.includes(id)), ...heard];
  return { ...now, calls: inOrder(data, now, calls) };
}

/** Whether it's too late in the day for a job by now. */
const tooLate = (data: GameData, { worked }: Career, by: Hour | undefined): boolean =>
  by !== undefined && worked.length > data.career.parts.findIndex((p) => p === by);

/** Till when somebody can wait, if they can't wait all day. */
const dueBy = (data: GameData, career: Career, n: Neighbor): Hour | undefined => {
  const rush = urgentOn(career);
  if (rush?.id === n.id) return rush.by;
  return missionsOn(data, career).includes(n.id) ? n.mission?.by : undefined;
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
  const { neighbors, parts, roundTo, carPays, ice, missions } = data.career;
  const rush = urgentOn(career);
  const { worked, opened, calls } = career;
  if (worked.length >= parts.length) return [];
  const rate = lastNight(data, career).pays;
  const golden = missionsOn(data, career);
  const been = neighbors
    .filter((n) => !n.route && worked.some((w) => w.neighbor === n.id))
    .map((n) => n.house);
  const waiting = calls
    .flatMap((id) => neighbors.filter((n) => n.id === id))
    .filter(({ loop }) => !loop || (loop === 'open') === opened)
    // In a save from before it was one, a mission can have called before its turn.
    .filter(
      ({ id }) => !missions.list.includes(id) || career.done.includes(id) || golden.includes(id),
    )
    // Somebody can have called before they'd bought the very thing that changes it.
    .filter((n) => suits(career, n))
    .filter((n) => !worked.some((w) => w.neighbor === n.id))
    // Nor does anybody want the driveway done on the same day as the walk.
    .filter((n) => n.route || !been.includes(n.house))
    .filter((n) => !tooLate(data, career, dueBy(data, career, n)));
  return inTurn(data, career, waiting).map((neighbor) => {
    // Nobody brings the car up with somebody who hasn't got a brush.
    const { id, house, route } = neighbor;
    const car = !route && career.tools.includes('brush') && houseOf(data, house).job?.car === true;
    const icy = icyJob(data, career, neighbor);
    const story = golden.includes(id);
    const urgent = rush?.id === id;
    const extra = (car ? carPays : 0) + (icy ? ice.pays : 0);
    const round = (pays: number): number => Math.round(pays / roundTo) * roundTo;
    const usual = round(neighbor.pays * rate);
    const by = dueBy(data, career, neighbor);
    const deal = story ? neighbor.mission?.off : undefined;
    const theirs = deal && owns(career, deal.ride);
    const double = deal ? null : by ? 'rush' : career.done.includes(id) ? null : 'first';
    const told = urgent ? data.career.urgent.who.find((w) => w.id === id)?.says : undefined;
    return {
      ...{ neighbor, car, icy, story, urgent, double, ...(by && { by }) },
      // A deal's a deal, whatever the weather.
      pays: deal ? deal.takes : round(usual * (double ? data.career.double : 1)) + extra,
      ...(deal && { [theirs ? 'back' : 'off']: deal.ride }),
      usual: usual + extra,
      says:
        (theirs && deal.theirs.replace('{takes}', `$${String(deal.takes)}`)) ||
        (story && neighbor.mission?.says) ||
        told ||
        neighbor.says,
      ...(story && neighbor.mission && { mission: neighbor.mission }),
    };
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

/** Whether they have something already: a tool, snowshoes, something to drive, or what goes on the front of that. */
const owns = (career: Career, what: WareId | ToolId | VehicleId | Fitted): boolean =>
  what === 'plow' || what === 'thrower' || what === 'snowshoes'
    ? career[what]
    : [...career.tools, ...career.rides].includes(what);

/**
 * What's on the front of their truck for a job: whatever that needs, or the plow. It gets swapped at home, before they set
 * off, and never on the road. This is the one place that's settled, for whenever there's a garage to do it in.
 */
export function fittedFor(data: GameData, career: Career, route?: string): Fitted | undefined {
  const needs = data.routes.find((r) => r.id === route)?.needs ?? 'plow';
  return career[needs] ? needs : undefined;
}

/** What's asked for something to drive, less whatever they've had taken off it for doing its owner a favor. */
export function priceOf(data: GameData, { done }: Pick<Career, 'done'>, ride: VehicleId): number {
  return data.career.neighbors
    .filter(({ id }) => done.includes(id))
    .map(({ mission }) => mission?.off)
    .reduce(
      (price, off) => (off?.ride === ride ? price - off.takes : price),
      data.vehicles[ride].price,
    );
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
  return repack(next, loadFor(data, next, offer));
}

/**
 * What they have with them on a job. The shaker stays put when there's nothing to melt. The newest shovel is the one in
 * hand, but for the snowblower: that's only what they start with when it's what the job `needs`, since it costs them gas.
 * Any toys they've some left of are in a coat pocket, so those always come.
 */
export function alongOn(
  { load, stash }: Pick<Career, 'load' | 'stash'>,
  icy: boolean,
  needs?: Neighbor['needs'],
): ToolId[] {
  const along = load.filter((t) => icy || t !== 'salt').reverse();
  const last = (t: ToolId): number => (t !== 'blower' ? 1 : needs === t ? 0 : 2);
  return [...along.sort((a, b) => last(a) - last(b)), ...toyIds.filter((t) => stash[t])];
}

/** The yard for one of today's jobs, with the tools they've loaded. */
export function careerJob(data: GameData, career: Career, neighbor: Neighbor): Recipe {
  const { house, route, walk, needs } = neighbor;
  const fitted = fittedFor(data, career, route);
  const icy = icyJob(data, career, neighbor);
  return {
    house,
    ...(route !== undefined && { route }),
    ...(walk && { walk }),
    ...(isErrand(data, career, neighbor) && { errand: true }),
    ...(fitted && { fitted }),
    ...(career.opened && { opened: true }),
    storm: lastNight(data, career).storm.id,
    icy,
    tools: alongOn(career, icy, needs),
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

/**
 * Home from a job, finished or not: paid, and on to the next part of the day. What it `spent` them on the way is only
 * written down, since that's been paid for. `only` is the one toy they did all of it with, if they did.
 */
export function getPaid(
  data: GameData,
  career: Career,
  offer: Offer,
  percent: number,
  { spent = {}, only = null }: { spent?: Spent; only?: ToyId | null } = {},
): Career {
  // Finished, it can be off the price of something, and then there's no cash in it.
  const paid = offer.off && percent >= 100 ? 0 : payFor(data, offer, percent);
  const feat = percent >= 100 && only !== null && !career.feats.includes(only);
  const { id } = offer.neighbor;
  const first = percent >= 100 && !career.done.includes(id);
  return {
    // Nobody's paid for somewhere they never went.
    ...wentTo(career, offer.neighbor.route ?? offer.neighbor.house),
    ...(first && { done: [...career.done, id] }),
    ...(feat && { feats: [...career.feats, only] }),
    money: career.money + paid,
    everybody: career.everybody ?? (id === data.career.firstDays.opens ? career.day : null),
    worked: [
      ...career.worked,
      { neighbor: id, percent, paid, ...(Object.values(spent).some(Boolean) && { spent }) },
    ],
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

/** What the shop still has for them: everything they don't own yet, and whatever they can never have too many of. */
export const wares = (data: GameData, career: Career): Ware[] =>
  data.career.shop.filter((w) => !owns(career, w.tool) && !soldBy(data, career, w.tool));

/**
 * Who sells this now instead of the store: whoever has it in their trunk (leavers.ts), from the morning after they've been dug
 * out. Nobody, as long as it's still the store.
 */
export function soldBy(
  data: GameData,
  { done, worked }: Pick<Career, 'done' | 'worked'>,
  tool: string,
): Leaver | undefined {
  return data.leavers.who.find(
    ({ sells, house }) =>
      sells === tool &&
      data.career.neighbors.some(
        (n) =>
          n.house === house &&
          n.mission &&
          done.includes(n.id) &&
          !worked.some((w) => w.neighbor === n.id),
      ),
  );
}

/** The same, but only what there's any end to: what they'd be saving up for. */
export const toOwn = (data: GameData, career: Career): Ware[] =>
  wares(data, career).filter((w) => !w.each);

/** What they'd have to buy before this is any use to them, if anything. */
export function waitsFor({ needs }: Ware, career: Career): Ware['needs'] {
  return needs && !owns(career, needs) ? needs : undefined;
}

/**
 * The next thing in the shop, once they could walk out with it. It's in the order the shop has them, so nobody's sent to
 * spend what they're saving for the pusher on a brush. What's no use to them yet is passed over, and so is any toy.
 */
export function affordable(data: GameData, career: Career): Ware | undefined {
  const next = toOwn(data, career).find((w) => !waitsFor(w, career));
  return next && next.price <= career.money ? next : undefined;
}

/** Something to save up for: what it is, what it costs, and who it's for if somebody's waiting for them to have it. */
export interface Goal {
  what: WareId | VehicleId | Fitted;
  price: number;
  for?: Neighbor;
}

/**
 * What's next, for the one gold place on the board. It's never empty: what they've still to load, or the mission that's there, or something for them to go
 * and buy, or who calls in the morning, or what's on TV then, or what to save up for, or the snow somebody's waiting for. Only once they've done
 * every mission and have everything there is to drive with is it `done`.
 */
export type GoldSpot =
  | { is: 'load'; tool: ToolId }
  | { is: 'ready'; offer: Offer }
  | { is: 'buy'; ware: Ware }
  | { is: 'tomorrow'; neighbor: Neighbor; today: Today }
  | { is: 'news'; today: Today }
  | { is: 'save'; goal: Goal }
  | { is: 'snow'; neighbor: Neighbor; storm: StormId }
  | { is: 'done' };

export function goldSpot(data: GameData, career: Career): GoldSpot {
  // The first thing they buy is theirs to load, and that comes before every mission, for as many days as they leave it.
  const due = toStow(data, career);
  if (due) return { is: 'load', tool: due };
  const offer = offers(data, career).find((o) => o.story);
  if (offer) return { is: 'ready', offer };
  // The first thing in the shop goes ahead of whoever's next, since the missions soon want it.
  const ware = affordable(data, career);
  if (ware && ware.tool === data.career.shop[0]?.tool) return { is: 'buy', ware };
  // It's been on TV, so there's today to get what it takes. It comes tonight either way.
  const coming = freezeOn(data, career);
  const warned = coming?.id === career.news?.about;
  if (coming && warned && !owns(career, coming.freeze.buy)) {
    const melt = wares(data, career).find((w) => w.tool === coming.freeze.buy);
    if (melt && melt.price <= career.money) return { is: 'buy', ware: melt };
  }
  const dawn = offers(data, sleep(data, career)).find((o) => o.story);
  if (dawn) return { is: 'tomorrow', neighbor: dawn.neighbor, today: today(data, career) };
  if (coming && !warned) return { is: 'news', today: today(data, career) };
  const [id] = missionsOn(data, career);
  const next = data.career.neighbors.find((n) => n.id === id);
  if (next) {
    const off = next.mission?.off;
    if (off && !owns(career, off.ride) && career.money < halfway(data, off))
      return { is: 'save', goal: { what: off.ride, price: halfway(data, off), for: next } };
    if (next.needs && !owns(career, next.needs))
      return { is: 'save', goal: { ...wayTo(data, career, next.needs), for: next } };
    return { is: 'snow', neighbor: next, storm: next.mission?.snow ?? career.storm };
  }
  // With no more missions there's only what's left to drive and to put on the front of it, which brings the big ones in.
  const more = ridesFor(data, career)[0] ?? gearWanted(data, career);
  return more ? { is: 'save', goal: wayTo(data, career, more) } : { is: 'done' };
}

/**
 * What there is to do till the morning, for somebody with no mission left today: a neighbor to `try` the pusher out on, if it's
 * theirs and they've not been out on a second day yet, or any job at all, or nothing but bed.
 */
export type Today = { is: 'try'; tool: WareId; at: Neighbor } | { is: 'jobs' } | { is: 'bed' };

function today(data: GameData, career: Career): Today {
  const [offer] = offers(data, career);
  if (!offer) return { is: 'bed' };
  const tool = data.career.shop[0]?.tool;
  const fresh = career.everybody === null && tool !== undefined && owns(career, tool);
  return fresh ? { is: 'try', tool, at: offer.neighbor } : { is: 'jobs' };
}

/** Whose mission is the first still to come that needs this, or that it's a help to have it for. */
export function wants(data: GameData, { done }: Career, tool: WareId): Neighbor | undefined {
  const { missions, neighbors } = data.career;
  return missions.list
    .filter((id) => !done.includes(id))
    .flatMap((id) => neighbors.filter((n) => n.id === id))
    .find((n) => n.needs === tool || n.mission?.freeze?.buy === tool);
}

/** What to save up for first, to get to have something: that, or whatever it's no use without. */
function wayTo(data: GameData, career: Career, what: Goal['what'] | ToolId): Goal {
  const ware = data.career.shop.find((w) => w.tool === what);
  const first = ware && waitsFor(ware, career);
  if (first) return wayTo(data, career, first);
  if (ware) return { what: ware.tool, price: ware.price };
  if (what === 'plow' || what === 'thrower') {
    const { mounts, sale } = data[what];
    const has = career.rides.some((r) => mounts[r]);
    const on = has ? undefined : ridesFor(data, career).find((r) => mounts[r]);
    return on ? wayTo(data, career, on) : { what, price: sale.price };
  }
  return { what: what as VehicleId, price: priceOf(data, career, what as VehicleId) };
}

/**
 * The first thing in the shop, once they've the money for it and till it's theirs: the next thing to go and do. It waits for a
 * mission to be out of the way, so there's only ever the one.
 */
export function questOn(data: GameData, career: Career): Ware | undefined {
  const spot = goldSpot(data, career);
  return spot.is === 'buy' && spot.ware.tool === data.career.shop[0]?.tool ? spot.ware : undefined;
}

/** What the town's like for what they've done in it: everybody whose mission's finished, by house. */
export const helped = ({ career }: GameData, { done }: Pick<Career, 'done'>): string[] =>
  career.neighbors.filter((n) => n.mission && !n.route && done.includes(n.id)).map((n) => n.house);

/** Paid for, and theirs from now on. Null if they own it already, haven't the money, or it's no use to them yet. */
export function buy(data: GameData, career: Career, tool: WareId): Career | null {
  const ware = wares(data, career).find((w) => w.tool === tool);
  if (!ware || ware.price > career.money || waitsFor(ware, career)) return null;
  const money = career.money - ware.price;
  const paid = { ...wentTo(career, 'store'), money };
  if (isToy(ware.tool)) return stockUp(data, paid, ware.tool, 0);
  // Those go straight on their feet.
  if (ware.tool === 'snowshoes') return { ...paid, snowshoes: true };
  const { melt, gas } = career.credit;
  const full = ware.tool === 'blower' ? gas + data.career.firstTank : gas;
  const next: Career = {
    ...paid,
    credit: { melt, gas: full },
    tools: [...career.tools, ware.tool],
  };
  // The first of them goes up on the wall at home, for them to load. The rest do that by themselves.
  const first = ware.tool === data.career.shop[0]?.tool;
  const home =
    first && typeof stow(data, next, ware.tool) !== 'string'
      ? { ...next, toLoad: ware.tool }
      : takeHome(data, next, ware.tool);
  return wordGetsRound(data, career, home);
}

/** The same, and whatever that leaves them to load is in the back: for a career that's played through by itself. */
export const buyAndLoad = (data: GameData, career: Career, tool: WareId): Career | null => {
  const next = buy(data, career, tool);
  return next?.toLoad ? repack(next, takeHome(data, next, next.toLoad).load) : next;
};

/**
 * How many at a time they can buy of something that's sold by the piece, with this much money, fewest first. One that's more
 * than they've the money for is as many as they have it for. Empty for none at all.
 */
export function bunches(
  { price, each = [1] }: Pick<Ware, 'price' | 'each'>,
  money: number,
): number[] {
  const most = Math.floor(money / price);
  return [...new Set(each.map((n) => Math.min(n, most)))].filter((n) => n > 0);
}

/** One more of a toy in their pocket, from whoever it is that sells them, for this much. Null if they haven't the money. */
export function stockUp(
  { career: { shop } }: GameData,
  career: Career,
  toy: ToyId,
  price = shop.find((w) => w.tool === toy)?.price ?? 0,
): Career | null {
  if (price > career.money) return null;
  const stash = { ...career.stash, [toy]: (career.stash[toy] ?? 0) + 1 };
  return { ...career, money: career.money - price, stash };
}

/** Everything in town that's for sale to drive, and isn't theirs. */
export function ridesFor(data: GameData, { rides }: Career): VehicleId[] {
  return (Object.keys(data.vehicles) as VehicleId[]).filter((v) => !rides.includes(v));
}

/** The first of those they've the money for. */
export function rideInReach(data: GameData, career: Career): VehicleId | undefined {
  return ridesFor(data, career).find((v) => priceOf(data, career, v) <= career.money);
}

/** The same as buying a tool, for something to drive. */
export function buyRide(data: GameData, career: Career, ride: VehicleId): Career | null {
  const price = priceOf(data, career, ride);
  if (career.rides.includes(ride) || price > career.money) return null;
  const at = data.vehicles[ride].stands.at;
  // The new one's what they'll want to drive.
  const next = {
    ...unpicked(wentTo(career, at)),
    money: career.money - price,
    rides: [ride, ...career.rides],
  };
  // It's bigger than what they had, so everything they own goes in for as long as it fits.
  return repack(next, loadFor(data, next, null));
}

/**
 * The chapter that ends the next time they drive off in this: every mission in it's done, and it's what they've been
 * saving for. It makes no odds which of those came first. Null if none does.
 */
export function endingIn(data: GameData, career: Career, ride: RideId): Ending | null {
  const { chapters, missions } = data.career;
  const { title = '', ends } = chapters[career.ended] ?? {};
  if (ends?.ride !== ride || !owns(career, ends.ride)) return null;
  const all = missions.list.slice(0, missions.list.indexOf(ends.last) + 1);
  return all.every((id) => career.done.includes(id)) ? { title, ...ends } : null;
}
type Chapter = GameData['career']['chapters'][number];
export type Ending = Pick<Chapter, 'title'> & NonNullable<Chapter['ends']>;

/** What they wake up to on the first morning of a chapter: what it's called, and who's texted them what. */
export interface Starting extends Pick<Chapter, 'title'> {
  says: string;
  next: string;
  from: string;
  text: string;
  jar: string;
}

/** That, on the one morning there is one, till they've seen it. */
export function startingOn(data: GameData, { chapter, tools }: Career): Starting | null {
  const { title = '', opens } = data.career.chapters[chapter.is] ?? {};
  if (chapter.met || !opens) return null;
  const { says, next, about, saving, ready } = opens;
  const who = data.career.neighbors.find((n) => n.id === about);
  const has = tools.some((t) => t === who?.needs);
  return { ...{ title, says, next, from: who?.name ?? '' }, ...(has ? ready : saving) };
}

/** They've seen it. */
export const begun = (career: Career): Career => ({
  ...career,
  chapter: { ...career.chapter, met: true },
});

/** Which chapter they wake up in. In a save from before there were any, whoever the next one starts with can be long done. */
function wakesIn({ career: { chapters } }: GameData, career: Career): Career['chapter'] {
  const { ended, chapter, done } = career;
  const opens = chapters[ended]?.opens;
  if (ended <= chapter.is || !opens) return chapter;
  return { is: ended, met: done.includes(opens.about) };
}

/**
 * For playtests: the last stretch of the chapter that ends in this, with every mission behind them and the money for it in
 * their pocket. Null if none ends that way.
 */
export function lastStretch(data: GameData, ride: string): Career | null {
  const ends = data.career.chapters.find((c) => c.ends?.ride === ride)?.ends;
  const career = ends && morningOf(data, ends.last);
  const offer = career && offers(data, career).find((o) => o.story);
  if (!offer) return null;
  const done = getPaid(data, career, offer, 100);
  return { ...done, money: Math.max(done.money, priceOf(data, done, ends.ride)) };
}

/** For playtests: waking up on the first morning of a chapter (the first is 1). Null if it doesn't open with anything. */
export function firstMorningOf(data: GameData, chapter: number): Career | null {
  const { ride } = data.career.chapters[chapter - 2]?.ends ?? {};
  const before = ride && lastStretch(data, ride);
  const theirs = before && buyRide(data, before, ride);
  const woken = theirs && sleep(data, turnPage(theirs));
  return woken && startingOn(data, woken) ? woken : null;
}

/** For playtests: the same morning, up and about, with the money in their pocket for what that chapter's first mission needs. */
export function savedUpFor(data: GameData, tool: string): Career | null {
  const { chapters, neighbors, shop } = data.career;
  const ware = shop.find((w) => w.tool === tool);
  const at = chapters.findIndex(
    ({ opens }) => opens && neighbors.find((n) => n.id === opens.about)?.needs === tool,
  );
  const woken = ware && at > 0 ? firstMorningOf(data, at + 1) : null;
  if (!ware || !woken) return null;
  return { ...begun(woken), money: Math.max(woken.money, ware.price) };
}

/** For playtests: the morning after the mission before this one, with the money for what goes on the front of the truck that it needs. */
export function readyToBuy(data: GameData, gear: string): Career | null {
  const { missions, neighbors } = data.career;
  const what = gear === 'plow' || gear === 'thrower' ? gear : null;
  const at = missions.list.findIndex((id) => neighbors.find((n) => n.id === id)?.needs === what);
  const before = what && at > 0 ? morningOf(data, missions.list[at - 1] as string) : null;
  const offer = before && offers(data, before).find((o) => o.story);
  if (!what || !offer) return null;
  const woken = sleep(data, getPaid(data, before, offer, 100));
  return { ...woken, money: Math.max(woken.money, data[what].sale.price) };
}

/** For playtests: the same day with every job in it done, so it's dark out. */
export function eveningOf(data: GameData, career: Career): Career {
  const [offer] = offers(data, career);
  return offer ? eveningOf(data, getPaid(data, career, offer, 100)) : career;
}

/** They have, so that's behind them for good. */
export const turnPage = (career: Career): Career => ({ ...career, ended: career.ended + 1 });

/** What's for sale for the front of a truck: the plow, and once that's theirs, the big blower, when he lets on that he has one. */
export function gearFor(data: GameData, career: Career): Fitted | null {
  const next = (['plow', 'thrower'] as const).find((what) => !career[what]);
  const after = next && data[next].sale.after;
  return next && (after === undefined || career.done.includes(after)) ? next : null;
}

/** The same, for somebody who has something to put it on. */
export function gearWanted(data: GameData, career: Career): Fitted | null {
  const what = gearFor(data, career);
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
 * all the tools but the ones that go in the back of it, and the plow and the big blower after those. With `loop` they've dug their way through to that, too.
 */
export function justBought(
  data: GameData,
  what: WareId | ToolId | VehicleId | Fitted | 'loop',
): Career | null {
  const all: ((c: Career) => Career | null)[] = [];
  const names: string[] = [];
  const rides = ridesFor(data, newCareer(data));
  const wants = (needs: Ware['needs']): VehicleId | undefined => rides.find((r) => r === needs);
  const shop = (ride?: VehicleId): void => {
    for (const { tool, needs, each } of data.career.shop) {
      if (wants(needs) !== ride || each) continue;
      all.push((c) => buyAndLoad(data, c, tool));
      names.push(tool);
    }
  };
  shop();
  for (const ride of rides) {
    all.push((c) => buyRide(data, c, ride));
    names.push(ride);
    shop(ride);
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
  // Whoever has a story of their own has had it by then, so they're ordinary jobs to try it out on.
  const told = data.career.neighbors.filter((n) => n.mission).map((n) => n.id);
  career = { ...career, done: [...new Set([...career.done, ...told])] };
  // On to a morning when somebody wants it: nobody does on the very first day, and what's for ice waits for some.
  const icy = what === 'steel' || what === 'salt';
  while (career.day === 1 || !offers(data, career).some((o) => o.icy || !icy))
    career = sleep(data, career);
  return settled(data, career);
}

/** Straight into the middle of a career: past the first days, and past being told about anything in them. */
function settled(data: GameData, career: Career): Career {
  const now = { ...career, everybody: career.everybody ?? 0 };
  return { ...now, taught: longSince(data, now) };
}

/** They're through what shut the loop off, for good. */
export const openLoop = (data: GameData, career: Career): Career =>
  wordGetsRound(data, career, { ...career, opened: true });

/** What a job came to in the end: what they were handed, less the ice melt and gas that went on it. */
export const madeOn = ({ paid, spent }: Worked): number =>
  paid - (spent?.melt ?? 0) - (spent?.gas ?? 0);

/** What today has come to so far. */
export const madeToday = ({ worked }: Career): number =>
  worked.reduce((sum, w) => sum + madeOn(w), 0);

/** Bed, whenever they like. It snows, everybody's walk needs doing again, and a new lot of them call. */
export function sleep(data: GameData, career: Career): Career {
  const next = {
    ...{ ...career, day: career.day + 1, worked: [], ...tonight(data, career) },
    chapter: wakesIn(data, career),
  };
  const coming = freezeOn(data, next);
  if (coming && next.news?.about !== coming.id)
    next.news = { about: coming.id, day: next.day, seen: false };
  next.rush = rushing(data, next);
  return { ...next, calls: deal(data, next, career.calls) };
}

/**
 * A career on the first morning that somebody has a mission for them, or is in a `rush`, with every day till then worked through
 * and whatever they could buy bought. Null if that never comes. `told`, it's the morning it's on TV, and they've still to go
 * and get what it takes.
 */
export function morningOf(
  data: GameData,
  neighbor: string,
  when: 'calls' | 'told' | 'rush' = 'calls',
): Career | null {
  const told = when === 'told';
  const later = data.career.neighbors.find((n) => n.id === neighbor)?.mission?.freeze?.buy;
  const deals = data.career.neighbors.filter((n) => n.mission?.off);
  let career = newCareer(data);
  while (career.day < 100) {
    const on = told && onTv(data, career)?.about === neighbor;
    if (on) return { ...career, taught: longSince(data, career) };
    const offer = offers(data, career).find((o) => o.neighbor.id === neighbor);
    if (offer && (when === 'rush' ? offer.urgent : offer.story)) {
      // They've only just got enough together for somebody who was waiting for that to hear of it.
      const off = offer.mission?.off;
      const money = off ? halfway(data, off) : career.money;
      return { ...begun(career), money, taught: longSince(data, career) };
    }
    for (;;) {
      // Whatever's next first, so somebody who's been told to get something in has it.
      const spot = goldSpot(data, career);
      const ware = spot.is === 'buy' ? spot.ware : affordable(data, career);
      // Nobody pays full price for what there's a deal coming on.
      const ride = ridesFor(data, career)
        .filter(
          (v) => !deals.some((n) => n.mission?.off?.ride === v && !career.done.includes(n.id)),
        )
        .find((v) => priceOf(data, career, v) <= career.money);
      const gear = spot.is === 'save' ? gearWanted(data, career) : null;
      const [best] = offers(data, career);
      if (ware && !(told && ware.tool === later))
        career = buyAndLoad(data, career, ware.tool) ?? career;
      else if (ride) career = buyRide(data, career, ride) ?? career;
      else if (
        gear &&
        spot.is === 'save' &&
        spot.goal.what === gear &&
        spot.goal.price <= career.money
      )
        career = buyGear(data, career, gear) ?? career;
      // They've driven off in it, so that's the end of a chapter if it's due.
      else if (career.rides.some((r) => endingIn(data, career, r))) career = turnPage(career);
      else if (best) career = getPaid(data, career, best, 100);
      else break;
    }
    career = sleep(data, career);
  }
  return null;
}

export function toSave(career: Career): string {
  return JSON.stringify({ version: VERSION, ...career });
}

/** Everything that's kept. Something new in a career has to be here as well, so a save with it in is known for what it is. */
const KEPT: Record<keyof Career, true> = {
  ...{ day: true, money: true, tools: true, load: true, toLoad: true, credit: true, stash: true },
  ...{ feats: true, snowshoes: true, rides: true, takes: true, plow: true, thrower: true },
  ...{ opened: true, worked: true, calls: true, done: true, been: true, storm: true, night: true },
  ...{ everybody: true, taught: true, ended: true, news: true, chapter: true, rush: true },
};

/** A saved career, or null if it isn't one this version of the game can carry on. */
export function fromSave(
  data: GameData,
  text: string,
  mapped: readonly string[] = [],
): Career | null {
  const read = readSave(data, text, mapped);
  return typeof read === 'string' ? null : read.career;
}

/** A saved career, the version it `was`, and what of it there's no place for in this one, or why it can't be carried on. */
export function readSave(
  data: GameData,
  text: string,
  /** What was on their map, for a save from before that was kept with it. */
  mapped: readonly string[] = [],
): { career: Career; lost: readonly string[]; was: number } | Shut {
  const read = unpack(data, text, Object.keys(KEPT));
  if (typeof read === 'string') return read;
  const { old, lost, was } = read;
  try {
    return { career: carryOn(data, old, mapped), lost, was };
  } catch {
    // Nothing that's in a save should ever stop the game from opening.
    return 'garbled';
  }
}

/**
 * The career in a save that's been made ready for this version (saves.ts), from any time there's been one. What wasn't kept
 * yet back then is whatever it would have been.
 */
function carryOn(data: GameData, old: Opened['old'], mapped: readonly string[]): Career {
  // One from before there was a plow hasn't bought it, nor the big blower. Nor has one from before there were snowshoes got
  // any of those.
  const { day, money, load, worked } = old;
  const tools = old.tools as ToolId[];
  const rides = old.rides as VehicleId[];
  const plow = old['plow'] === true;
  const thrower = old['thrower'] === true;
  // It used to be a pile that a plow could break up. Without the big blower, nobody's been through the drift.
  const opened = thrower && old['opened'] === true;
  const snowshoes = old['snowshoes'] === true;
  const whole = (n: unknown, least: number): n is number =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= least;
  const jobs = worked as unknown as Worked[];
  const { takes } = old;
  const owns = {
    ...{ tools, rides },
    ...((takes === data.garage.starts || rides.includes(takes as VehicleId)) &&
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
    ...pockets(old),
    snowshoes,
    plow,
    thrower,
    opened,
    // One from when that came off the pay says what was left of it, so that's what they were handed.
    worked: jobs.map(({ neighbor, percent, paid, spent }) => {
      const cost = counts([...FUELS, ...toyIds], spent);
      return { neighbor, percent, paid, ...(Object.keys(cost).length && { spent: cost }) };
    }),
    news: null,
    // In a save from before there were any, or a garbled one, none of them has come to an end.
    ended: whole(old['ended'], 0) ? Math.min(old['ended'], endings(data)) : 0,
    chapter: { is: 0, met: true },
    rush: null,
    ...{
      calls: [],
      been: [],
      everybody: 0,
      taught: [],
      ...guessed(data, day, owns, jobs),
      ...kept(data, old),
    },
  };
  Object.assign(loaded, firstDays(data, loaded, old));
  const due = loaded.tools.find((t) => t === old['toLoad'] && !loaded.load.includes(t));
  if (due) loaded.toLoad = due;
  loaded.news = newsIn(data, old, day);
  loaded.chapter = chapterIn(old, loaded.ended);
  loaded.rush = rushIn(data, old, day);
  const { calls, been } = old;
  const { neighbors, tools: starts } = data.career;
  // Before that was kept, they'd been wherever they'd worked, and to the store for whatever they've bought.
  const places = Array.isArray(been)
    ? (been as unknown[])
    : [
        ...mapped,
        ...neighbors
          .filter((n) => loaded.done.includes(n.id) || jobs.some((w) => w.neighbor === n.id))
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

/**
 * How far they are through the first days, as it was saved. In one from before those were a thing, everybody was calling
 * already from the second job on, and they've no use for a card about what they've been doing for days.
 */
function firstDays(
  data: GameData,
  now: Career,
  old: Partial<Record<string, unknown>>,
): Pick<Career, 'everybody' | 'taught'> {
  const { everybody, taught } = old;
  const known = lessonIds(data);
  const whole = typeof everybody === 'number' && Number.isSafeInteger(everybody);
  if (Array.isArray(taught) && (everybody === null || (whole && everybody >= 0))) {
    // The way into the store was all one step once, so somebody who's had that has had the rest of it.
    const had: unknown[] = taught.includes('inside')
      ? [...(taught as unknown[]), 'park', 'ride']
      : taught;
    return { everybody, taught: known.filter((id) => had.includes(id)) };
  }
  const early = now.day === 1 && now.worked.length < 2;
  const then = { ...now, everybody: early ? null : 0 };
  return { ...then, taught: longSince(data, then) };
}

/** What's been on TV, as it was saved. In one from before there was any, or if it's garbled, nothing has. */
function newsIn(
  data: GameData,
  { news }: Partial<Record<string, unknown>>,
  day: number,
): Career['news'] {
  const { about, day: on, seen } = (news ?? {}) as Partial<NonNullable<Career['news']>>;
  const real = data.career.neighbors.some((n) => n.id === about && n.mission?.freeze);
  if (!real || !Number.isSafeInteger(on) || (on as number) < 1 || (on as number) > day) return null;
  return { about: about as string, day: on as number, seen: seen === true };
}

/** Who was last in a rush, as it was saved. In one from before that was kept nobody has been, and then the first one's still to come. */
function rushIn(
  data: GameData,
  { rush }: Partial<Record<string, unknown>>,
  day: number,
): Career['rush'] {
  const { id, by, day: on } = (rush ?? {}) as Partial<NonNullable<Career['rush']>>;
  const who = data.career.urgent.who.find((w) => w.id === id);
  const due = who?.by.find((b) => b === by);
  if (!who || !due || !Number.isSafeInteger(on) || (on as number) < 1 || (on as number) > day)
    return null;
  return { id: who.id, by: due, day: on as number };
}

/** How many chapters there's an end to. */
const endings = ({ career }: GameData): number => career.chapters.filter((c) => c.ends).length;

/** Which chapter they woke up in, as it was saved. One from before that was kept finds out the next morning. */
function chapterIn(
  { chapter }: Partial<Record<string, unknown>>,
  ended: number,
): Career['chapter'] {
  const { is, met } = (chapter ?? {}) as Partial<Career['chapter']>;
  const real = Number.isSafeInteger(is) && (is as number) >= 0 && (is as number) <= ended;
  return real ? { is: is as number, met: met !== false } : { is: 0, met: true };
}

const FUELS: readonly Fuel[] = ['melt', 'gas'];

/** How many there are of each of these, as it was saved. Nothing's said of any that's garbled, or isn't there. */
function counts<Id extends string>(
  ids: readonly Id[],
  saved: unknown,
): Partial<Record<Id, number>> {
  const from = (typeof saved === 'object' && saved ? saved : {}) as Partial<Record<Id, unknown>>;
  const real = ids.filter((id) => Number.isSafeInteger(from[id]) && (from[id] as number) >= 0);
  return Object.fromEntries(real.map((id) => [id, from[id]])) as Partial<Record<Id, number>>;
}

/** What they'd paid for and not used, and what they'd done with it. One from before any of that has none. */
function pockets(
  old: Partial<Record<string, unknown>>,
): Pick<Career, 'credit' | 'stash' | 'feats'> {
  const paid = (old['credit'] ?? {}) as Partial<Record<Fuel, unknown>>;
  const left = (what: Fuel): number => {
    const n = paid[what];
    return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
  };
  const feats = Array.isArray(old['feats']) ? (old['feats'] as unknown[]) : [];
  return {
    credit: { melt: left('melt'), gas: left('gas') },
    stash: counts(toyIds, old['stash']),
    feats: toyIds.filter((t) => feats.includes(t)),
  };
}

type Told = Pick<Career, 'done' | 'storm' | 'night'>;

/** Who they've worked for and what fell, as it was saved. Whatever's garbled, or from before it was, isn't in it. */
function kept(data: GameData, old: Raw): Partial<Told> {
  const { done, storm, night } = old;
  const known = data.storms.some((s) => s.id === storm);
  const counted = typeof night === 'number' && Number.isSafeInteger(night) && night >= 1;
  return {
    ...(Array.isArray(done) && { done: done as string[] }),
    ...(known && counted && { storm: storm as StormId, night }),
  };
}

/** Everywhere with a name, and every road that's a job of its own. */
const placesIn = (data: GameData): readonly string[] => idsOf(data).places;

/**
 * The same for one from before any of that was kept. The nights came round in the order that's now only the start of the
 * list. Whoever called on the first day has been worked for by the second.
 */
function guessed(
  data: GameData,
  day: number,
  { tools }: Pick<Career, 'tools'>,
  worked: readonly Worked[],
): Told {
  const { weather, missions } = data.career;
  const { first, waits } = weather;
  const done = new Set(worked.filter((w) => w.percent >= 100).map((w) => w.neighbor));
  const [one] = missions.list;
  if (day > 1 && one !== undefined) done.add(one);
  const { storm } = first[(day - 1) % first.length] ?? { storm: waits.storm };
  const held = first.findIndex((n) => n.storm === waits.storm);
  const night = tools.includes(waits.needs) || held < 0 ? day : Math.max(1, Math.min(day, held));
  return { done: [...done], storm, night };
}
