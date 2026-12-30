import type { Box, GameData, LineId, Route } from '../data';
import { pileAt, throughPile } from './blockade';
import { standing } from './drive';
import { blankJob, type Job, lineOf, mark, sign } from './job';
import { begin } from './player';
import { whose } from './plow';
import type { RoadSnow } from './roadSnow';
import type { GameState, Input } from './state';
import { toTown, toYard } from './town';

// A road to plow as a job, start to finish from behind the wheel: break through what shuts it off, clear it all the
// way round, and sign for it out of the window.

/** Every other corner of the road's snow gets looked at. */
const EVERY = 2;

/** A bit of the road, and which way that goes. */
type Strip = Omit<Box, 'h'> & { along: { x: number; z: number } };

/** Once it's signed for, the rest is cleared up in bits this long (m), and there's a gust to see this near to them. */
const BIT_M = 2;
const GUST_M = 45;

/** The job of plowing a road. */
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
  /** They've been told what's in the way. */
  told: boolean;
}

export function routeOf(data: GameData, id: string): Route {
  const route = data.routes.find((r) => r.id === id);
  if (!route) throw new Error(`There is no road to plow called ${id}`);
  return route;
}

/** Every spot that counts: a strip down the middle of each of its streets, but not where they turn into each other. */
export function routeSpots(data: GameData, { streets, wideM, cornerM }: Route): Int32Array {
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
        // The pile has a line of its own on the clipboard.
        if (town.closed.some((p) => near(p, x, z))) continue;
        seen.add(`${String(i)} ${String(j)}`);
        out.push(i, j);
      }
    }
  }
  return Int32Array.from(out);
}

/** How far out from a pile what's come off it lies about (m). */
const STREWN_M = 6;

const near = (p: { x: number; z: number; w: number; d: number }, x: number, z: number): boolean =>
  Math.abs(x - p.x) < p.w / 2 + STREWN_M && Math.abs(z - p.z) < p.d / 2 + STREWN_M;

/** Once somebody has been through what shut it off, it's `open`, and there's only the road itself to do. */
export function newRoute(data: GameData, id: string, open = false): RouteJob {
  const route = routeOf(data, id);
  const spots = routeSpots(data, route);
  const lines = (Object.keys(route.lines) as (keyof Route['lines'])[])
    .filter((l) => l !== 'gate' || !open)
    .map((l) => lineOf(l, route.lines[l]));
  return {
    route,
    job: { ...blankJob(route.name, lines), asSaid: true },
    spots,
    clear: new Uint8Array(spots.length / 2),
    many: 0,
    next: 0,
    rest: null,
    told: open,
  };
}

/** Puts them at the wheel, lined up to start, with the blade down. */
export function startOut(state: GameState, { route: { start } }: RouteJob): void {
  const { motor, plow, player: p, town } = state;
  if (!motor || !town) return;
  state.motor = standing(start, (start.yawDeg * Math.PI) / 180, motor.is);
  state.motor.on = true;
  begin(p, 'none');
  p.load = 0;
  p.board = false;
  const { x, z } = toYard(town.place, start);
  Object.assign(p, { x, z, y: 0, vx: 0, vz: 0 });
  if (plow) Object.assign(plow, { down: true, up: 0, was: null });
  state.events.push({ type: 'gotIn', is: motor.is });
}

/** How much of the piles that shut the road off there's a way through by now. */
function throughPiles(data: GameData, { gate }: Route, roads: RoadSnow): number {
  const { wideM, overM } = gate;
  const piles = data.town.closed.filter((p) => p.gives);
  return (
    piles.reduce((sum, p) => sum + throughPile(p, roads, wideM, overM), 0) / (piles.length || 1)
  );
}

/** Looks whether they've got through what shuts a road off by now. It's all the same what they came out for. */
function stepOpening(state: GameState, data: GameData, roads: RoadSnow): void {
  const { town, motor, plow } = state;
  if (!town || town.opened || !town.snow.shut || !plow || !motor || !pileAt(data, motor)) return;
  const through = data.routes.some(
    (r) => state.ticks % r.everyTicks === 0 && throughPiles(data, r, roads) >= r.gate.doneShare,
  );
  if (!through) return;
  town.opened = true;
  state.events.push({ type: 'opened' });
}

/** All of the strip that has to be clear, in bits, and right through where the streets meet. */
function restOf(
  { town }: GameData,
  { streets, wideM }: Route,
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

/** Signed for, the wind takes the rest of what's on it, and leaves the banks alone. */
function sweep(state: GameState, data: GameData, on: RouteJob, roads: RoadSnow, dt: number): void {
  const { job, route } = on;
  const { town, motor } = state;
  const { sweepS } = data.jobs[0];
  if (!town || job.sweptS >= sweepS) return;
  const at = motor ?? toTown(town.place, state.player);
  const rest = (on.rest ??= restOf(data, route, at));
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
    state.events.push({ type: 'swept', ...to, y: 0.05, w: route.wideM, dir, volume });
  }
}

/** One tick: looks over a bit more of the road, and marks the clipboard. */
export function stepRoute(state: GameState, data: GameData, input: Input, dt: number): void {
  const { route: on, town, plow } = state;
  const roads = town?.snow.roads;
  if (roads) stepOpening(state, data, roads);
  if (!on || !roads) return;
  if (!on.told && state.motor?.on) {
    on.told = true;
    state.events.push({ type: 'shutOff' });
  }
  const { route, job, spots, clear } = on;
  if (plow && plow.moved > 0) job.started = true;
  if (job.started && !job.ready && !job.done) job.workedS += dt;
  if (job.done) {
    job.sinceS += dt;
    sweep(state, data, on, roads, dt);
    return;
  }
  if (plow) job.liftedM3 = plow.moved;
  const all = clear.length;
  const { cell } = roads;
  for (let n = Math.ceil(all / route.everyTicks); n > 0; n--) {
    const k = on.next;
    on.next = (k + 1) % all;
    const [i, j] = [spots[k * 2] as number, spots[k * 2 + 1] as number];
    // Nobody's plowed there, so there's no need to work out how deep it is.
    const now =
      roads.keeps(i, j) && (roads.heightAt(i * cell, j * cell) ?? 1) < route.clearM ? 1 : 0;
    on.many += now - (clear[k] as number);
    clear[k] = now;
  }
  if (state.ticks % route.everyTicks === 0) {
    // How far along each is, out of as much as there's any need to do.
    const share: Partial<Record<LineId, number>> = {
      road: on.many / all / route.doneShare,
      gate: throughPiles(data, route, roads) / route.gate.doneShare,
    };
    // Checked is checked. What slides back in after, or gets piled up on it, doesn't undo that.
    for (const line of job.lines) line.share = line.checked ? 1 : Math.min(1, share[line.id] ?? 0);
    mark(state, job, { doneShare: 1, eraseShare: 0 });
    for (const line of job.lines) {
      // It doesn't say it's all done until it has its check.
      line.percent = line.checked ? 100 : Math.min(99, Math.floor(100 * line.share));
      if (line.id === 'road') job.share = line.percent / 100;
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
