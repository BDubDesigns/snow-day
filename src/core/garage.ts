import type { GameData, RideId, ToolId } from '../data';
import { belt, inHand, isToy } from './belt';
import type { Career, Offer } from './career';
import type { Motor } from './drive';
import { type Job, lineOf } from './job';
import { stopAt } from './places';
import { begin } from './player';
import type { GameState, Input } from './state';
import { offView, standIn, type Walker, walkAbout } from './walkabout';

// The garage at home: what hangs on its wall, what's loaded in the back of what they drive, and walking round in
// there. Loading never changes a career in place. No drawing in here.

/** What somebody in the garage can be looking at: a tool's peg, the back of the car, or the board with the calls on it. */
export type Sight = ToolId | 'back' | 'calls';

export interface Homebody extends Walker {
  at: Sight | null;
}

type Rides = Pick<Career, 'rides' | 'takes'>;
type Owns = Rides & Pick<Career, 'tools'>;
type Loads = Owns & Pick<Career, 'load'>;

/** Everything they could go to work in, with what they're taking first. The car they've always had never goes anywhere. */
export function ridesOf({ garage }: GameData, { rides, takes }: Rides): RideId[] {
  const all: RideId[] = [...rides, garage.starts];
  return takes && all.includes(takes) ? [takes, ...all.filter((r) => r !== takes)] : all;
}

/** What they're taking to work: whatever they picked, and till they have, the best they've bought. */
export const drives = (data: GameData, career: Rides): RideId =>
  ridesOf(data, career)[0] ?? data.garage.starts;

/** What the back of that has room for, and what it's called. */
export const backOf = (data: GameData, career: Rides): GameData['garage']['holds']['car'] =>
  data.garage.holds[drives(data, career)];

const lifts = ({ garage }: GameData, tool: ToolId): boolean => garage.lifts.includes(tool);

/** Everything of theirs that would go in the back at all, one at a time. Toys ride in a coat pocket. */
const goes = (data: GameData, career: Owns): ToolId[] =>
  career.tools.filter((t) => !isToy(t) && !backOf(data, career).tooBig.includes(t));

/** The best of their shovels that lift. One of those always comes along. */
export const bestShovel = (data: GameData, { tools }: Pick<Career, 'tools'>): ToolId =>
  data.garage.lifts.find((t) => tools.includes(t)) ?? (tools[0] as ToolId);

/** The one of those that's coming along: whichever they've picked, or else the best. */
const theShovel = (data: GameData, career: Loads): ToolId =>
  career.load.find((t) => lifts(data, t)) ?? bestShovel(data, career);

/** Whether there's a tool of theirs at home that could have come along. Only one shovel ever does, so another isn't one. */
export const leavesAny = (data: GameData, { tools, load }: Loads): boolean =>
  tools.some((t) => !load.includes(t) && !lifts(data, t) && !isToy(t));

/** What a job can't be done without, out of what they own. */
export function needsFor(data: GameData, career: Loads, { neighbor }: Offer): ToolId[] {
  // A road's plowed from behind the wheel.
  if (neighbor.route) return [];
  const { needs } = neighbor;
  const all: ToolId[] = [theShovel(data, career)];
  if (needs && needs !== 'plow' && needs !== 'thrower') all.push(needs);
  return [...new Set(all)].filter((t) => career.tools.includes(t));
}

/** What's worth having along for it too, though it can be done without: the brush for a car, the ice melt for ice. */
export function extrasFor(career: Owns, { neighbor, car, icy }: Offer): ToolId[] {
  if (neighbor.route) return [];
  const all: ToolId[] = [...(car ? ['brush' as const] : []), ...(icy ? ['salt' as const] : [])];
  return all.filter((t) => career.tools.includes(t));
}

/** Everything a job calls for, what matters most first. */
export const callsFor = (data: GameData, career: Loads, offer: Offer): ToolId[] => [
  ...needsFor(data, career, offer),
  ...extrasFor(career, offer),
];

/** Which of those they'd be leaving at home, as it's loaded now. */
export const leftHome = (data: GameData, career: Loads, offer: Offer): ToolId[] =>
  callsFor(data, career, offer).filter((t) => !career.load.includes(t));

/**
 * The load that suits a job best: what it calls for, then whatever's in there already, and then the rest of what
 * they own for as long as there's room, but only ever the one shovel. Without a job it's just as much as will go in.
 */
export function loadFor(data: GameData, career: Loads, offer: Offer | null): ToolId[] {
  const fits = goes(data, career);
  const shovel = theShovel(data, career);
  const wants = [
    ...(offer ? callsFor(data, career, offer) : []),
    shovel,
    ...career.load,
    ...[...career.tools].reverse(),
  ].filter((t) => fits.includes(t) && (t === shovel || !lifts(data, t)));
  const picked = [...new Set(wants)].slice(0, backOf(data, career).room);
  return inOrder(career, picked);
}

const inOrder = ({ tools }: Owns, load: readonly ToolId[]): ToolId[] =>
  tools.filter((t) => load.includes(t));

/** Why something can't go in, or come out. */
export type No = 'full' | 'tooBig' | 'onlyShovel';

/**
 * Puts a tool in the back, or takes it out and hangs it up. The shovels that lift share the one place, so loading one
 * always hangs up the other, and there's no taking out the last.
 */
export function stow<C extends Loads>(data: GameData, career: C, tool: ToolId): C | No {
  const { load } = career;
  if (load.includes(tool))
    return lifts(data, tool) ? 'onlyShovel' : { ...career, load: load.filter((t) => t !== tool) };
  if (!goes(data, career).includes(tool)) return 'tooBig';
  const rest = lifts(data, tool) ? load.filter((t) => !lifts(data, t)) : load;
  if (rest.length >= backOf(data, career).room) return 'full';
  return { ...career, load: inOrder(career, [...rest, tool]) };
}

/** With this in the back from now on. What they'd been sent to load is done with, once it's in. */
export function repack(career: Career, load: readonly ToolId[]): Career {
  const { toLoad, ...rest } = career;
  return { ...rest, load, ...(toLoad && !load.includes(toLoad) && { toLoad }) };
}

/** What they've still to load for the first time, as long as there's room for it. */
export const toStow = (data: GameData, career: Career): ToolId | undefined =>
  career.toLoad && typeof stow(data, career, career.toLoad) !== 'string'
    ? career.toLoad
    : undefined;

/** Something new from the store goes straight in the back, if there's room for it. If not it goes on the wall at home. */
export function takeHome<C extends Loads>(data: GameData, career: C, tool: ToolId): C {
  const next = stow(data, career, tool);
  return typeof next === 'string' ? career : next;
}

/** Whether a load is one they could have packed: all theirs, no more than fits, and one shovel in it. */
export function packs(data: GameData, career: Owns, load: readonly unknown[]): load is ToolId[] {
  const fits: readonly unknown[] = goes(data, career);
  return (
    load.length <= backOf(data, career).room &&
    load.every((t, i) => fits.includes(t) && load.indexOf(t) === i) &&
    load.filter((t) => lifts(data, t as ToolId)).length === 1
  );
}

/**
 * They've been home from a job and back, with this along now. Their hands come back empty but for the
 * tool, and with the brush there (or gone) the car's on the clipboard (or off it).
 */
export function comeBackWith(state: GameState, data: GameData, tools: readonly ToolId[]): void {
  const p = state.player;
  state.tools = tools;
  const ids = tools.filter((t) => t in data.tools.shovels) as GameState['shovels'][number]['id'][];
  const lying = state.shovels.filter((s) => !s.held);
  const { x, z, y, yaw } = p;
  state.shovels = [
    ...ids
      .filter((id) => !lying.some((s) => s.id === id))
      .map((id) => ({ id, x, z, y, yaw, held: true })),
    ...lying,
  ];
  begin(p, 'none');
  p.load = 0;
  p.board = p.boardDue = p.dumpDue = false;
  p.pickDue = null;
  // On a job they haven't been to yet, it's whatever that job starts with.
  if (state.ticks === 0 || !belt(state).includes(inHand(state))) {
    p.brush = p.salting = p.ball = false;
    p.toy = null;
    p.shovel = ids[0] ?? null;
  }
  if (p.hadTool && !tools.includes(p.hadTool)) p.hadTool = null;
  fitCar(state.job, data, tools);
}

/** With the brush along the car's on the clipboard, and without it it isn't. */
export function fitCar(job: Job, data: GameData, tools: readonly ToolId[]): void {
  const { car, lines } = data.jobs[job.index] ?? data.jobs[0];
  if (!car || job.off || job.done) return;
  const line = job.lines.find((l) => l.id === 'car');
  if (tools.includes('brush')) {
    if (!line) job.lines.unshift(lineOf('car', lines.car));
  } else if (line && !line.checked) job.lines = job.lines.filter((l) => l !== line);
}

/** Backs what they drive up to the garage, wherever it was. Says where that was, for putting it back there. */
export function backUp(state: GameState, data: GameData): Motor | null {
  const was = state.motor;
  if (was) state.motor = stopAt(data, 'home', was.is);
  return was;
}

/** Into the garage from the house, first thing in the morning. */
export const wakeUp = ({ garage }: GameData): Homebody => ({ ...standIn(garage.start), at: null });

/** Where something in the garage is, and how near they have to be to see to it. */
function spots({ garage }: GameData): { is: Sight; x: number; z: number }[] {
  const { slots, wall, calls, solids, room, parks } = garage;
  const pegs = Object.entries(slots) as [keyof typeof slots, { z: number }][];
  return [
    ...pegs.map(([is, { z }]) => ({ is, x: wall.x, z })),
    { is: 'blower', x: parks.x, z: parks.z },
    { is: 'back', x: solids.bay.x, z: solids.bay.z + 0.6 },
    { is: 'calls', x: calls.x, z: -room.d / 2 },
  ];
}

/** One frame in the garage. With the big door `shut` there's no walking out by it, nor over the snowblower while it's `parked`. */
export function stepGarage(
  s: Homebody,
  input: Input,
  dt: number,
  data: GameData,
  shut = false,
  parked = false,
): void {
  const { room, door, opening, solids, look, parks } = data.garage;
  const across = { x: opening.x, z: room.d / 2, w: opening.w, d: door.leaveM * 2 + 0.1 };
  walkAbout(s, input, dt, data, {
    ...{ room, door },
    solids: [...Object.values(solids), ...(shut ? [across] : []), ...(parked ? [parks] : [])],
  });
  s.at = null;
  let least = (look.withinDeg * Math.PI) / 180;
  for (const { is, x, z } of spots(data)) {
    if (Math.hypot(x - s.x, z - s.z) > look.reachM) continue;
    const turn = offView(s, x, z);
    if (turn > least) continue;
    least = turn;
    s.at = is;
  }
}
