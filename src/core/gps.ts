import type { GameData, Town } from '../data';
import type { Motor } from './drive';
import { stopAt } from './places';
import { routeOf } from './route';
import type { GameState } from './state';
import type { Spot } from './town';
import type { TownSnow } from './townSnow';

// The way to wherever they're off to, by road: which turns to take, how far it still is, and another way when they've
// missed one. It's all in the town's own metres, and how any of it's drawn is up to the view.

/** The next corner on the way: which side it's to (-1 is left), and how far off it is (m). */
export interface Turn {
  side: -1 | 1;
  inM: number;
}

export interface Gps {
  /** Where they're off to: a house, anywhere else with a name, or a road to clear. Null with nowhere in particular to be. */
  to: string | null;
  /** The way there, a spot every `gps.stepM` or so, down the side of the road they drive on. Empty till it's been worked out. */
  path: Spot[];
  /** Which of those they've got to, and how far it is from there to the end (m). */
  at: number;
  leftM: number;
  turn: Turn | null;
  /** Where each corner on it is, by its number in the path. */
  corners: { n: number; side: -1 | 1 }[];
  /** How long till it looks for another way again (s). */
  waitS: number;
  /** Whether it's wanted on the road itself. That's the player's to say. */
  onRoad: boolean;
}

export const noGps = (): Gps => ({
  ...{ to: null, path: [], at: 0, leftM: 0, turn: null, corners: [], waitS: 0, onRoad: false },
});

/** Where they'd pull up for one of these: at the road's end where the work starts, or by the gate. */
export function pullUp(data: GameData, to: string): Spot {
  if (data.routes.some((r) => r.id === to)) return routeOf(data, to).start;
  return stopAt(data, to);
}

/** Any further than this off the side of a road and it's a driveway, or a lot (m). */
const YARD_M = 2;

type Street = Town['streets'][number];

/** A spot on a street: how far along it that is. */
interface On {
  street: Street;
  at: number;
}

const spotOn = ({ street, at }: On): Spot =>
  street.runs === 'east' ? { x: at, z: street.at } : { x: street.at, z: at };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The nearest spot on any of the streets, by their edges and not their middles, since some are a lot wider. */
function nearest(streets: readonly Street[], { x, z }: Spot): On | null {
  let best: { on: On; far: number } | null = null;
  for (const street of streets) {
    const [along, off] = street.runs === 'east' ? [x, z - street.at] : [z, x - street.at];
    const at = clamp(along, street.from, street.to);
    const far = Math.hypot(along - at, Math.max(0, Math.abs(off) - street.halfM));
    if (far < (best?.far ?? Infinity)) best = { on: { street, at }, far };
  }
  return best?.on ?? null;
}

/** Where two streets cross, or one runs into the side of the other. */
function meet(a: Street, b: Street): boolean {
  if (a.runs === b.runs) return false;
  const on = (s: Street, at: number, spare: number): boolean =>
    at >= s.from - spare && at <= s.to + spare;
  return on(a, b.at, b.halfM) && on(b, a.at, a.halfM);
}

/** What a metre of road counts for, or null for one there's no getting down. */
export type Cost = (street: Street) => number | null;

/** What each street's like this morning: the loop's shut while the drift's there, and one that nobody has plowed is slow going. */
export function costsOn(snow: TownSnow, opened: boolean, slow: number): Cost {
  const buried = (s: Street): boolean =>
    snow.buried.some(
      (l) =>
        l.alongX === (s.runs === 'east') && l.at === s.at && l.from === s.from && l.to === s.to,
    );
  return (s) => (s.snowed && snow.drifted && !opened ? null : buried(s) ? slow : 1);
}

/** The corners from one spot to another by road, ends and all. Null when there's no way. */
export function wayBetween(town: Town, from: Spot, to: Spot, cost: Cost): On[] | null {
  const open = town.streets.filter((s) => cost(s) !== null);
  const [start, end] = [nearest(open, from), nearest(open, to)];
  if (!start || !end) return null;
  const key = ({ street, at }: On): string => {
    const { x, z } = spotOn({ street, at });
    return `${x.toFixed(1)} ${z.toFixed(1)}`;
  };
  // Every spot worth stopping at on each street: where the others meet it, and the two ends of this.
  const stops = new Map<Street, On[]>();
  for (const street of open) {
    const at = [
      ...open.filter((o) => meet(street, o)).map((o) => o.at),
      ...[start, end].filter((o) => o.street === street).map((o) => o.at),
    ];
    stops.set(
      street,
      [...new Set(at)].sort((a, b) => a - b).map((a) => ({ street, at: a })),
    );
  }
  const links = new Map<string, { to: On; m: number }[]>();
  const link = (a: On, b: On, m: number): void => {
    const all = links.get(key(a)) ?? [];
    all.push({ to: b, m });
    links.set(key(a), all);
  };
  for (const [street, all] of stops)
    for (let i = 1; i < all.length; i++) {
      const [a, b] = [all[i - 1] as On, all[i] as On];
      const m = (b.at - a.at) * (cost(street) ?? 1);
      link(a, b, m);
      link(b, a, m);
    }
  // The nearest first, over and over. There are only a couple of dozen of them.
  const best = new Map<string, { m: number; by: string | null; on: On }>();
  best.set(key(start), { m: 0, by: null, on: start });
  const left = new Set([key(start)]);
  const goal = key(end);
  while (left.size) {
    let now = '';
    for (const k of left)
      if (!now || (best.get(k)?.m ?? Infinity) < (best.get(now)?.m ?? Infinity)) now = k;
    left.delete(now);
    if (now === goal) break;
    const { m } = best.get(now) as { m: number };
    for (const next of links.get(now) ?? []) {
      const k = key(next.to);
      if (m + next.m >= (best.get(k)?.m ?? Infinity)) continue;
      best.set(k, { m: m + next.m, by: now, on: next.to });
      left.add(k);
    }
  }
  if (!best.has(goal)) return null;
  const way: On[] = [];
  for (let k: string | null = goal; k !== null; k = best.get(k)?.by ?? null)
    way.unshift((best.get(k) as { on: On }).on);
  return way;
}

/**
 * The same as somebody would drive it: over on their own side of each road, round the corners and not through them, from
 * where they are and in to where they'll pull up.
 */
export function pathFor(
  data: GameData,
  from: Spot,
  to: Spot,
  cost: Cost,
): Pick<Gps, 'path' | 'corners'> | null {
  const { stepM, asideShare, asideM, roundM, joinM } = data.gps;
  const { streets } = data.town;
  const way = wayBetween(data.town, from, to, cost);
  if (!way) return null;
  /** Up a driveway or across a lot: they come straight out to the road from there, and turn. */
  const away = (at: Spot, on: On | undefined): Spot[] => {
    if (!on) return [];
    const { x, z } = spotOn(on);
    const square = Math.min(Math.abs(at.x - x), Math.abs(at.z - z)) < 0.1;
    return square && off(at, { x, z }) > on.street.halfM + YARD_M ? [{ x: at.x, z: at.z }] : [];
  };
  const [out, into] = [away(from, way[0]), away(to, way.at(-1))];
  // Only the spots where it goes from one street onto another, and its two ends.
  const spots = [...out, ...way.map(spotOn), ...into].filter((s, i, all) => {
    const [a, b] = [all[i - 1], all[i + 1]];
    return !a || !b || Math.abs((s.x - a.x) * (b.z - s.z) - (s.z - a.z) * (b.x - s.x)) > 1;
  });
  /** Each straight stretch, over to its right. */
  const runs = spots.slice(1).flatMap((b, i) => {
    const a = spots[i] as Spot;
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    if (long < 0.5) return [];
    const dir = { x: (b.x - a.x) / long, z: (b.z - a.z) / long };
    const along = dir.x !== 0;
    const mid = along ? a.z : a.x;
    const wide = streets.find(
      (s) =>
        (s.runs === 'east') === along &&
        Math.abs(s.at - mid) < 0.1 &&
        Math.min(along ? a.x : a.z, along ? b.x : b.z) >= s.from - s.halfM - 6 &&
        Math.max(along ? a.x : a.z, along ? b.x : b.z) <= s.to + s.halfM + 6,
    );
    const aside = Math.min(asideM, (wide?.halfM ?? 0) * asideShare);
    // North is -z, so the right of somebody going north is east.
    const right = { x: -dir.z * aside, z: dir.x * aside };
    return [
      { a: { x: a.x + right.x, z: a.z + right.z }, b: { x: b.x + right.x, z: b.z + right.z }, dir },
    ];
  });
  // Where one meets the next they're square on to each other, so the corner takes a bit from each.
  for (let i = 1; i < runs.length; i++) {
    const [p, q] = [runs[i - 1], runs[i]] as [(typeof runs)[number], (typeof runs)[number]];
    const corner = p.dir.x !== 0 ? { x: q.a.x, z: p.b.z } : { x: p.b.x, z: q.a.z };
    p.b = { ...corner };
    q.a = { ...corner };
  }
  const line: (Spot & { turn?: -1 | 1 })[] = [];
  const put = (s: Spot, turn?: -1 | 1): void => {
    line.push({ x: s.x, z: s.z, ...(turn && { turn }) });
  };
  put(from);
  runs.forEach(({ a, b, dir }, i) => {
    const long = (b.x - a.x) * dir.x + (b.z - a.z) * dir.z;
    const next = runs[i + 1];
    const [first, last] = [i === 0, !next];
    const cut = Math.min(roundM, Math.max(0, long) / 2);
    // Easing out onto the road, and off it at the end.
    const join = Math.min(joinM, long / 2);
    const [start, stop] = [first && !out.length ? join : cut, last && !into.length ? join : cut];
    if (long > 0.5) {
      put({ x: a.x + dir.x * start, z: a.z + dir.z * start });
      put({ x: b.x - dir.x * stop, z: b.z - dir.z * stop });
    }
    if (!next) return;
    const nextLong = (next.b.x - next.a.x) * next.dir.x + (next.b.z - next.a.z) * next.dir.z;
    const past = Math.min(roundM, Math.max(0, nextLong) / 2);
    const side = dir.x * next.dir.z - dir.z * next.dir.x > 0 ? 1 : -1;
    const [p, q] = [
      { x: b.x - dir.x * stop, z: b.z - dir.z * stop },
      { x: b.x + next.dir.x * past, z: b.z + next.dir.z * past },
    ];
    for (const t of [0.25, 0.5, 0.75]) {
      const [u, v, w] = [(1 - t) ** 2, 2 * t * (1 - t), t ** 2];
      const at = { x: u * p.x + v * b.x + w * q.x, z: u * p.z + v * b.z + w * q.z };
      put(at, t === 0.5 ? side : undefined);
    }
  });
  put(to);
  return evened(line, stepM);
}

/** The same line with a spot on it every so often, and which of those the corners are. */
function evened(
  line: readonly (Spot & { turn?: -1 | 1 })[],
  stepM: number,
): Pick<Gps, 'path' | 'corners'> {
  const path: Spot[] = [];
  const corners: Gps['corners'] = [];
  let owed = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]] as [(typeof line)[number], (typeof line)[number]];
    if (a.turn) corners.push({ n: path.length, side: a.turn });
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    for (; owed < long; owed += stepM) {
      const t = owed / long;
      path.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
    owed -= long;
  }
  const { x = 0, z = 0 } = line.at(-1) ?? {};
  path.push({ x, z });
  return { path, corners };
}

const point = (gps: Gps, to: string | null): void => {
  Object.assign(gps, { ...noGps(), to, onRoad: gps.onRoad });
};

/** From now on this is where the work is, or nowhere. The way there's worked out as soon as they set off. */
export function headFor({ town }: GameState, to: string | null): void {
  if (town) point(town.gps, to);
}

/** The same for somewhere they've picked themselves. It's as well as the work, and never in place of it. */
export function stopBy({ town }: GameState, to: string | null): void {
  if (town) point(town.own, to);
}

/** This far off from a job they'd got to, they've left it (m). */
const LEFT_M = 40;

/**
 * They got to the `job`, and now they're at the wheel and away from there with it still to do, so the way back is up again.
 * A road's driven up and down for as long as the work on it takes, so that's no sign they've left.
 */
export function stillDue(state: GameState, data: GameData, job: string | null): void {
  const { town, motor } = state;
  if (job === null || !town || town.gps.to !== null || !motor?.on) return;
  if (data.routes.some((r) => r.id === job)) return;
  if (off(motor, pullUp(data, job)) > LEFT_M) headFor(state, job);
}

/** What the roads are like for them right now. */
export const townCosts = ({ town }: GameState, data: GameData): Cost =>
  town ? costsOn(town.snow, town.opened, data.gps.slow) : () => 1;

/** Whether there's any way to get somewhere from where the car is, as the roads are now. */
export function canDrive(state: GameState, data: GameData, to: string): boolean {
  const { town, motor } = state;
  if (!town || !motor) return false;
  const way = wayBetween(data.town, motor, pullUp(data, to), townCosts(state, data));
  // The nearest open road to somewhere that's shut off isn't there.
  const end = way?.at(-1);
  return !!end && off(spotOn(end), pullUp(data, to)) < data.gps.nearM;
}

const off = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Looks again this often (ticks). */
const EVERY = 6;

/** One tick: how far along they are, another way if they've left it, and whether they're there. The two take turns. */
export function stepGps(state: GameState, data: GameData, dt: number): void {
  const { town, motor } = state;
  if (!town || !motor) return;
  const turn = state.ticks % EVERY;
  if (turn === 0) along(state, data, dt, town.gps, motor);
  else if (turn === EVERY / 2) along(state, data, dt, town.own, motor);
}

function along(state: GameState, data: GameData, dt: number, gps: Gps, motor: Motor): void {
  if (gps.to === null) return;
  const { offM, againS, thereM, stepM, stillMps } = data.gps;
  const { to } = gps;
  const end = pullUp(data, to);
  const speed = Math.hypot(motor.vx, motor.vz);
  const far = off(motor, end);
  // Round the back of a house is near it as well, so on foot it's only their own yard that counts.
  // The job's own spot is where that starts (parking.ts), and nowhere short of it will do.
  const park = gps === state.town?.gps ? state.town.park : null;
  const short = park?.to === to && !park.started;
  if (!short && far < thereM && (speed < stillMps || !motor.on)) {
    point(gps, null);
    state.events.push({ type: 'arrived', at: to });
    return;
  }
  gps.waitS -= dt * EVERY;
  // Only a little way on from where they were, or a road they cross again later would be nearer.
  let near = { n: gps.at, m: Infinity };
  const reach = Math.ceil((speed * dt * EVERY * 3 + offM * 2) / stepM);
  for (let n = Math.max(0, gps.at - reach); n < Math.min(gps.path.length, gps.at + reach); n++) {
    const m = off(gps.path[n] as Spot, motor);
    if (m < near.m) near = { n, m };
  }
  if (near.m > offM && (gps.waitS <= 0 || !gps.path.length)) {
    const found = pathFor(data, motor, end, townCosts(state, data));
    Object.assign(gps, found ?? { path: [], corners: [] }, { waitS: againS });
    near = { n: 0, m: 0 };
  }
  gps.at = near.n;
  gps.leftM = Math.max(0, gps.path.length - 1 - gps.at) * stepM;
  const next = gps.corners.find((c) => c.n > gps.at);
  gps.turn = next ? { side: next.side, inM: (next.n - gps.at) * stepM } : null;
}

/** Whether they've pulled up: nobody's been to a house they only went past. */
export const pulledUp = (data: GameData, m: Motor): boolean =>
  !m.on || Math.hypot(m.vx, m.vz) < data.gps.stopMps;
