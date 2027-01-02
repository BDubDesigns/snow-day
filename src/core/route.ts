import type { Box, GameData, LineId, Route } from '../data';
import { standing } from './drive';
import { dugShare, wayIn } from './drift';
import { blankJob, type Job, lineOf, mark, sign } from './job';
import { toPark } from './parking';
import { begin } from './player';
import { whose } from './plow';
import type { RoadSnow } from './roadSnow';
import type { GameState, Input } from './state';
import { toTown, toYard } from './town';

// A road to clear as a job, start to finish from behind the wheel, and sign for out of the window: a street or two to plow
// from end to end, or the drift that shuts one off.

/** Every other corner of the road's snow gets looked at. */
const EVERY = 2;

/** A bit of the road, and which way that goes. */
type Strip = Omit<Box, 'h'> & {
  along: { x: number; z: number };
  /** How high what's still standing on it was, while that's coming down (m). */
  high?: number;
};

/** Once it's signed for, the rest is cleared up in bits this long (m), and there's a gust to see this near to them. */
const BIT_M = 2;
const GUST_M = 45;

/** This near to where the work starts, they get told how it's done (m). */
const TOLD_M = 30;

/** What's left of the drift comes down a bit at a time, and each bit takes this long over it (s). */
const FALLS_S = 0.35;
/** Lower than this, nobody sees it go (m). */
const LOW_M = 0.35;

/** The job of clearing a road. */
export interface RouteJob {
  route: Route;
  job: Job;
  /** The corners of the road's snow that have to be clear, two numbers to each, and which of them are. */
  spots: Int32Array;
  clear: Uint8Array;
  /** How many of those are clear, and which one is looked at next. */
  many: number;
  next: number;
  /** What's still to be cleared up now it's signed for, the farthest off first. */
  rest: Strip[] | null;
  /** They've been told what there is to do. */
  told: boolean;
}

export function routeOf(data: GameData, id: string): Route {
  const route = data.routes.find((r) => r.id === id);
  if (!route) throw new Error(`There is no road to plow called ${id}`);
  return route;
}

/** Every spot that counts: a strip down the middle of each of its streets, but not where they turn into each other. */
export function routeSpots(data: GameData, { streets, road }: Route): Int32Array {
  if (!road) return new Int32Array(0);
  const { wideM, cornerM } = road;
  const { town, plow } = data;
  const step = plow.cellM * EVERY;
  const all = town.streets.filter((s) => streets.includes(s.id));
  const inside = (s: (typeof all)[number], x: number, z: number, by: number): boolean => {
    const [along, off] = s.runs === 'east' ? [x, z - s.at] : [z, x - s.at];
    return Math.abs(off) <= by && along >= s.from && along <= s.to;
  };
  const out: number[] = [];
  const seen = new Set<string>();
  for (const s of all) {
    const east = s.runs === 'east';
    // Where the others meet it, or cross it.
    const meets = town.streets
      .filter((o) => o.runs !== s.runs && o.from - o.halfM <= s.at && o.to + o.halfM >= s.at)
      .map((o) => o.at);
    for (let v = Math.ceil(s.from / step); v * step <= s.to; v++) {
      if (meets.some((at) => Math.abs(at - v * step) < cornerM)) continue;
      for (let u = Math.ceil((s.at - wideM / 2) / step); u * step <= s.at + wideM / 2 + 1e-6; u++) {
        const [x, z] = east ? [v * step, u * step] : [u * step, v * step];
        const [i, j] = [Math.round(x / plow.cellM), Math.round(z / plow.cellM)];
        if (seen.has(`${String(i)} ${String(j)}`) || !inside(s, x, z, wideM)) continue;
        seen.add(`${String(i)} ${String(j)}`);
        out.push(i, j);
      }
    }
  }
  return Int32Array.from(out);
}

export function newRoute(data: GameData, id: string): RouteJob {
  const route = routeOf(data, id);
  const spots = routeSpots(data, route);
  const { gate, road } = route;
  const lines = [
    ...(gate ? [lineOf('gate', gate.label)] : []),
    ...(road ? [lineOf('road', road.label)] : []),
  ];
  return {
    route,
    job: { ...blankJob(route.name, lines), asSaid: true },
    spots,
    clear: new Uint8Array(spots.length / 2),
    many: 0,
    next: 0,
    rest: null,
    told: false,
  };
}

/** Puts them at the wheel, lined up to start, with what they'll need down on the road. */
export function startOut(state: GameState, { route: { start } }: RouteJob): void {
  const { motor, plow, thrower, player: p, town } = state;
  if (!motor || !town) return;
  state.motor = standing(start, (start.yawDeg * Math.PI) / 180, motor.is);
  state.motor.on = true;
  begin(p, 'none');
  p.load = 0;
  p.board = false;
  const { x, z } = toYard(town.place, start);
  Object.assign(p, { x, z, y: 0, vx: 0, vz: 0 });
  for (const on of [plow, thrower]) if (on) Object.assign(on, { down: true, up: 0, was: null });
  state.events.push({ type: 'gotIn', is: motor.is });
}

/** All of the strip that has to be clear, in bits, and right through where the streets meet. */
function restOf(
  { town }: GameData,
  { streets }: Route,
  wideM: number,
  near: { x: number; z: number },
): Strip[] {
  const bits: Strip[] = [];
  for (const s of town.streets.filter((o) => streets.includes(o.id))) {
    // Out as far as the edge of the one it ends at.
    const meets = (at: number): boolean =>
      town.streets.some((o) => streets.includes(o.id) && o.runs !== s.runs && o.at === at);
    const from = s.from - (meets(s.from) ? wideM / 2 : 0);
    const long = s.to + (meets(s.to) ? wideM / 2 : 0) - from;
    const many = Math.ceil(long / BIT_M);
    for (let n = 0; n < many; n++) {
      const [mid, bit] = [from + ((n + 0.5) * long) / many, long / many];
      bits.push(
        s.runs === 'east'
          ? { x: mid, z: s.at, w: bit, d: wideM, along: { x: 1, z: 0 } }
          : { x: s.at, z: mid, w: wideM, d: bit, along: { x: 0, z: 1 } },
      );
    }
  }
  const far = (b: Strip): number => Math.hypot(b.x - near.x, b.z - near.z);
  // It goes out from them both ways.
  for (const { x, z, along } of bits)
    if ((x - near.x) * along.x + (z - near.z) * along.z < 0) {
      along.x *= -1;
      along.z *= -1;
    }
  return bits.sort((a, b) => far(b) - far(a));
}

/**
 * Signed for, whatever they left standing in the way in comes down, from where they are outwards. That's only the drift.
 * What fell on the road past it is still to plow, and that's another job.
 */
function fall(state: GameState, data: GameData, on: RouteJob, roads: RoadSnow, dt: number): void {
  const { town, motor } = state;
  if (!town) return;
  const { job } = on;
  const { sweepS } = data.jobs[0];
  const at = motor ?? toTown(town.place, state.player);
  on.rest ??= standingIn(data, on.route, roads, at);
  const [was, now] = [job.sweptS, Math.min(sweepS, job.sweptS + dt)];
  job.sweptS = now;
  const { leavesM } = data.thrower;
  const its = whose(state, data);
  const many = on.rest.length;
  const first = on.rest.findIndex(({ high = 0 }) => high >= LOW_M);
  on.rest.forEach((bit, n) => {
    const from = (n / many) * (sweepS - FALLS_S);
    const [f0, f1] = [was, now].map((t) => (t - from) / FALLS_S) as [number, number];
    if (f1 <= 0 || f0 >= 1) return;
    // Every other bit gets every other tick, or it's a lot to do at once for a phone.
    if (f0 > 0 && f1 < 1 && (state.ticks + n) % 2) return;
    const { high = 0 } = bit;
    const volume = roads.wipe(
      bit,
      Math.max(leavesM, high * (1 - Math.min(1, f1) ** 2)),
      data.plow.off.cut,
      its,
    );
    if (f0 > 0 || high < LOW_M || Math.hypot(bit.x - at.x, bit.z - at.z) > GUST_M) return;
    if (n === first) state.events.push({ type: 'fellIn' });
    const to = toYard(town.place, bit);
    const ahead = toYard(town.place, { x: bit.x + bit.along.x, z: bit.z + bit.along.z });
    const dir = { x: ahead.x - to.x, z: ahead.z - to.z };
    state.events.push({ type: 'swept', ...to, y: 0.05, w: bit.w, dir, volume, high });
  });
}

/** What's in the way in, in bits, the nearest first, and how high each of them stands. */
function standingIn(
  data: GameData,
  route: Route,
  roads: RoadSnow,
  near: { x: number; z: number },
): Strip[] {
  const way = wayIn(data, roads, route);
  if (!way) return [];
  const down = way.d > way.w;
  const long = down ? way.d : way.w;
  const many = Math.ceil(long / BIT_M);
  const { cell } = roads;
  return Array.from({ length: many }, (_, n) => {
    const v = ((n + 0.5) / many - 0.5) * long;
    const bit: Strip = down
      ? { ...{ x: way.x, z: way.z + v, w: way.w, d: long / many }, along: { x: 0, z: 1 } }
      : { ...{ x: way.x + v, z: way.z, w: long / many, d: way.d }, along: { x: 1, z: 0 } };
    let high = 0;
    for (let i = Math.ceil((bit.x - bit.w / 2) / cell); i * cell <= bit.x + bit.w / 2; i++)
      for (let j = Math.ceil((bit.z - bit.d / 2) / cell); j * cell <= bit.z + bit.d / 2; j++)
        high = Math.max(high, roads.corner(i, j));
    return { ...bit, high };
  }).sort(
    (a, b) => Math.hypot(a.x - near.x, a.z - near.z) - Math.hypot(b.x - near.x, b.z - near.z),
  );
}

/** Signed for, the wind takes the rest of what's on it, and leaves the banks alone. */
function sweep(state: GameState, data: GameData, on: RouteJob, roads: RoadSnow, dt: number): void {
  const { job, route } = on;
  const { town, motor } = state;
  const { sweepS } = data.jobs[0];
  if (!town || job.sweptS >= sweepS) return;
  if (!route.road) {
    fall(state, data, on, roads, dt);
    return;
  }
  const { wideM } = route.road;
  const at = motor ?? toTown(town.place, state.player);
  const rest = (on.rest ??= restOf(data, route, wideM, at));
  // As much of it each tick as gets it all done in time.
  const share = Math.min(1, dt / (sweepS - job.sweptS));
  job.sweptS = Math.min(sweepS, job.sweptS + dt);
  const { blade, off } = data.plow;
  const its = whose(state, data);
  for (const bit of rest.splice(-Math.ceil(rest.length * share))) {
    const volume = roads.wipe(bit, blade.leavesM, off.cut, its);
    if (Math.hypot(bit.x - at.x, bit.z - at.z) > GUST_M) continue;
    const to = toYard(town.place, bit);
    const ahead = toYard(town.place, { x: bit.x + bit.along.x, z: bit.z + bit.along.z });
    const dir = { x: ahead.x - to.x, z: ahead.z - to.z };
    state.events.push({ type: 'swept', ...to, y: 0.05, w: wideM, dir, volume });
  }
}

/** One tick: looks over a bit more of the road, and marks the clipboard. */
export function stepRoute(state: GameState, data: GameData, input: Input, dt: number): void {
  const { route: on, town, plow, thrower } = state;
  const roads = town?.snow.roads;
  if (!on || !roads) return;
  const { route, job, spots, clear } = on;
  const { gate, road } = route;
  const { motor } = state;
  // Whatever they've moved already counts once they've parked.
  if (toPark(state)) return;
  // There's a drive to it first, and nothing to be told till they're about there.
  if (
    !on.told &&
    motor?.on &&
    Math.hypot(motor.x - route.start.x, motor.z - route.start.z) < TOLD_M
  ) {
    on.told = true;
    state.events.push(gate ? { type: 'shutOff' } : { type: 'toPlow' });
  }
  const moved = (plow?.moved ?? 0) + (thrower?.moved ?? 0);
  if (moved > 0) job.started = true;
  if (job.started && !job.ready && !job.done) job.workedS += dt;
  if (job.done) {
    job.sinceS += dt;
    sweep(state, data, on, roads, dt);
    return;
  }
  job.liftedM3 = moved;
  const all = clear.length;
  const { cell } = roads;
  for (let n = Math.ceil(all / route.everyTicks); n > 0; n--) {
    const k = on.next;
    on.next = (k + 1) % all;
    const [i, j] = [spots[k * 2] as number, spots[k * 2 + 1] as number];
    // Nobody's plowed there, so there's no need to work out how deep it is.
    const now =
      roads.keeps(i, j) && (roads.heightAt(i * cell, j * cell) ?? 1) < (road?.clearM ?? 0) ? 1 : 0;
    on.many += now - (clear[k] as number);
    clear[k] = now;
  }
  if (state.ticks % route.everyTicks === 0) {
    // How far along each is, out of as much as there's any need to do.
    const share: Partial<Record<LineId, number>> = {
      ...(road && { road: on.many / all / road.doneShare }),
      ...(gate && {
        gate: town.opened ? 1 : town.dig ? dugShare(town.dig, gate.wideM) / gate.doneShare : 0,
      }),
    };
    // Checked is checked. What slides back in after, or gets piled up on it, doesn't undo that.
    for (const line of job.lines)
      if (line.id === 'gate') line.thin = town.dig?.through === true && !town.opened;
    for (const line of job.lines) line.share = line.checked ? 1 : Math.min(1, share[line.id] ?? 0);
    mark(state, job, { doneShare: 1, eraseShare: 0 });
    for (const line of job.lines) {
      // It doesn't say it's all done until it has its check.
      line.percent = line.checked ? 100 : Math.min(99, Math.floor(100 * line.share));
      job.share = line.percent / 100;
    }
    const quarter = Math.floor(job.share * 4);
    if (quarter > job.quarters) {
      job.quarters = quarter;
      state.events.push({ type: 'progress', share: job.share });
    }
  }
  // From behind the wheel there's only the one thing to do with it.
  if (state.motor?.on && (input.sign || input.board) && !state.player.boardSpent) {
    state.player.boardSpent = true;
    if (job.ready) sign(state, 1, job);
  }
  if (!input.board && state.motor?.on) state.player.boardSpent = false;
}
