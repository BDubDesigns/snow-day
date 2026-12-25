import type { GameData } from '../data';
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

/** The part of the ground a job measures: all of it but the very edge, where the lawn's snow leans in. */
export function jobArea(
  state: GameState,
  data: GameData,
): { x: number; z: number; w: number; d: number } {
  const { area, insetM } = jobData(state, data);
  const { x, z, w, d } = data.yard[area];
  return { x, z, w: w - insetM * 2, d: d - insetM * 2 };
}

/** One tick: measure what's clear, call the finish, and let the wind take what's left. */
export function stepJob(state: GameState, data: GameData, dt: number): void {
  const { job, snow } = state;
  const j = jobData(state, data);
  const area = jobArea(state, data);
  if (job.started && !job.done) job.workedS += dt;
  if (job.done && job.sweptS < j.sweepS) {
    const from = job.sweptS / j.sweepS;
    job.sweptS = Math.min(j.sweepS, job.sweptS + dt);
    const to = job.sweptS / j.sweepS;
    // A gust runs up it from the street end, and the scraps go with it.
    const strip = {
      ...area,
      d: area.d * (to - from) + snow.cell,
      z: area.z + area.d / 2 - (area.d * (from + to)) / 2,
    };
    const volume = snow.wipe(strip);
    state.events.push({ type: 'swept', x: strip.x, y: 0.05, z: strip.z, volume });
  }
  if (state.ticks % j.everyTicks !== 0) return;
  job.share = snow.clearShare(area, j.clearM);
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
