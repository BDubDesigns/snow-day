import type { Box, GameData } from '../data';
import { stepAt, walkLegs } from './ground';
import type { GameState } from './state';

/** How the job is going. */
export interface Job {
  /** Which of the data's jobs. */
  index: number;
  /** How much is clear right now (0 to 1). */
  share: number;
  /** Seconds of work, from the first scoop to the finish. */
  workedS: number;
  started: boolean;
  done: boolean;
  /** All the snow lifted on the shovel (m³). */
  liftedM3: number;
  /** How far the wind has got with the last scraps (s), once it's done. */
  sweptS: number;
  /** Quarters already called out. */
  quarters: number;
}

export function newJob(index = 0): Job {
  return {
    index,
    share: 0,
    workedS: 0,
    started: false,
    done: false,
    liftedM3: 0,
    sweptS: 0,
    quarters: 0,
  };
}

export function jobData(state: GameState, data: GameData): GameData['jobs'][number] {
  return data.jobs[state.job.index] ?? data.jobs[0];
}

type Area = Omit<Box, 'h'>;

/**
 * The parts of the ground a job measures, from the street: all of it but the very edge, where the
 * lawn's snow leans in.
 */
export function jobAreas(state: GameState, data: GameData): Area[] {
  const { area, insetM } = jobData(state, data);
  const { yard } = data;
  const all = area === 'path' ? walkLegs(yard) : [yard[area]];
  return all.map(({ x, z, w, d }) => ({ x, z, w: w - insetM * 2, d: d - insetM * 2 }));
}

/** A strip across one part of it, from one share of its length to another, and the way along it. */
function stripOf(areas: Area[], n: number, from: number, to: number, extra: number) {
  const a = areas[n] as Area;
  const last = areas[n - 1];
  const mid = (from + to) / 2;
  if (a.w > a.d) {
    // Along it from whichever end the walk came in at.
    const way = last && last.x > a.x ? -1 : 1;
    const strip = { ...a, w: a.w * (to - from) + extra, x: a.x + way * a.w * (mid - 0.5) };
    return { strip, dir: { x: way, z: 0 }, w: a.d };
  }
  const strip = { ...a, d: a.d * (to - from) + extra, z: a.z - a.d * (mid - 0.5) };
  return { strip, dir: { x: 0, z: -1 }, w: a.w };
}

/** One tick: measure what's clear, call the finish, and let the wind take what's left. */
export function stepJob(state: GameState, data: GameData, dt: number): void {
  const { job, snow } = state;
  const j = jobData(state, data);
  const areas = jobAreas(state, data);
  if (job.started && !job.done) job.workedS += dt;
  if (job.done && job.sweptS < j.sweepS) {
    const from = job.sweptS / j.sweepS;
    job.sweptS = Math.min(j.sweepS, job.sweptS + dt);
    const to = job.sweptS / j.sweepS;
    // A gust runs up it from the street end, one leg after another, and the scraps go with it.
    const whole = areas.reduce((sum, a) => sum + Math.max(a.w, a.d), 0);
    let start = 0;
    areas.forEach((a, n) => {
      const long = Math.max(a.w, a.d) / whole;
      const f = Math.max(0, (from - start) / long);
      const t = Math.min(1, (to - start) / long);
      start += long;
      if (t <= f) return;
      const { strip, dir, w } = stripOf(areas, n, f, t, snow.cell);
      const volume = snow.wipe(strip);
      const { steps } = data.yard;
      const y = 0.05 + (steps ? stepAt(steps, strip.x, strip.z) : 0);
      state.events.push({ type: 'swept', x: strip.x, y, z: strip.z, w, dir, volume });
    });
  }
  if (state.ticks % j.everyTicks !== 0) return;
  job.share = snow.clearShare(areas, j.clearM);
  if (job.done) return;
  const quarter = Math.floor(job.share * 4);
  if (quarter > job.quarters) {
    job.quarters = quarter;
    state.events.push({ type: 'progress', share: job.share });
  }
  if (job.share >= j.doneShare) {
    job.done = true;
    state.events.push({ type: 'cleared', seconds: job.workedS });
  }
}
