import type { Box, GameData, LineId, ToolId, ToyId } from '../data';
import { stepAt, walkLegs } from './ground';
import type { ActKind, GameState } from './state';
import { wayThrough } from './trail';
import { roadEdge, wayOut } from './wayOut';

/** One line on the clipboard: something to get clear, and its check box. */
export interface Line {
  id: LineId;
  label: string;
  /** How clear it is (0 to 1). */
  share: number;
  /** What to say about that, as a whole percent. It stays short of what earns a check until it has one. */
  percent: number;
  checked: boolean;
  /** It's been checked before, so from then on it's the bare ground that counts. */
  before: boolean;
  /** It's clear enough, but a car still couldn't get out to the road. */
  shut: boolean;
  /** There's a way through, but it isn't wide enough to be done. */
  thin?: boolean;
  /** What lay on it to begin with (m³), if it's only one part of the ground there is to clear. */
  startM3?: number;
}

/** How the job is going. */
export interface Job {
  /** Which of the data's jobs, and what it's called. */
  index: number;
  name: string;
  /** How far along it is right now (0 to 1): all the snow that's gone from it, not just bare ground. */
  share: number;
  /** That's just what to say about it too, since it's what the clipboard says (toSay). */
  asSaid: boolean;
  /** What lay on it to begin with (m³), once it's been measured. */
  startM3: number | null;
  /** What's on the clipboard, in the order it's best done. */
  lines: Line[];
  /** Every line is checked, so it only wants signing. */
  ready: boolean;
  /** How much of the name is written (0 to 1), and how long ago it was finished (s). */
  signed: number;
  sinceS: number;
  /** Seconds of work, from the first scoop to the finish. */
  workedS: number;
  started: boolean;
  done: boolean;
  /** All the snow lifted on the shovel (m³). */
  liftedM3: number;
  /** All the salt shaken out (lb). */
  saltLb: number;
  /** How long the snowblower's been working (s), which is what burns its gas. */
  blownS: number;
  /** One of the toys has moved some of its snow, and whether anything else of theirs has been put to it. */
  toyed: ToyId | null;
  tooled: boolean;
  /** What the other player lifted, when two shared the yard (m³). */
  helpedM3: number;
  /** How far the wind has got with the last scraps (s), once it's done. */
  sweptS: number;
  /** Nobody's asked for this yard. They can dig here all the same. */
  off: boolean;
  /** Quarters already called out. */
  quarters: number;
}

export function newJob(data: GameData, tools: readonly ToolId[], index = 0): Job {
  const { name, area, car, lines, only, areas } = data.jobs[index] ?? data.jobs[0];
  const line = (id: keyof typeof lines): Line => lineOf(id, lines[id]);
  // Nobody can be asked to clear a car without a brush. It goes first, since its snow lands on the rest.
  const parts = (areas ?? (area === 'path' ? data.yard.legs : [])).flatMap((l) => l.line ?? []);
  const all = [
    ...(car && tools.includes('brush') ? [line('car')] : []),
    line(area),
    // Whatever goes off somewhere else has a line to itself.
    ...[...new Set(parts)].map(line),
    ...(data.yard.trail ? [line('trail')] : []),
  ].filter((l) => !only || only.some((id) => id === l.id));
  return { ...blankJob(name, all), index };
}

/** A line on the clipboard, with nothing done yet. */
export const lineOf = (id: LineId, label: string): Line => ({
  ...{ id, label, share: 0, percent: 0, checked: false, before: false, shut: false },
});

/**
 * The job there's a clipboard for right now: the road, if that's what they came for, or the yard they were asked to do,
 * wherever they've got to since. Failing that it's the yard they're in.
 */
export const jobOn = ({ route, town, job }: GameState): Job =>
  route?.job ??
  (town?.asked && town.asked !== town.house ? town.kept.get(town.asked)?.job : undefined) ??
  job;

/** A job nobody has started on. */
export function blankJob(name: string, lines: Line[]): Job {
  return {
    index: 0,
    name,
    lines,
    ready: false,
    signed: 0,
    sinceS: 0,
    share: 0,
    asSaid: false,
    startM3: null,
    workedS: 0,
    started: false,
    done: false,
    liftedM3: 0,
    saltLb: 0,
    blownS: 0,
    toyed: null,
    tooled: false,
    helpedM3: 0,
    sweptS: 0,
    off: false,
    quarters: 0,
  };
}

export function jobData(state: GameState, data: GameData): GameData['jobs'][number] {
  return data.jobs[state.job.index] ?? data.jobs[0];
}

/** A piece of the ground, and which line on the clipboard it goes by, if it isn't the first. */
type Area = Omit<Box, 'h'> & { line?: LineId | undefined };

/**
 * The parts of the ground a job measures, from the street: all of it but the very edge, where the
 * lawn's snow leans in.
 */
export function jobAreas(state: GameState, data: GameData): Area[] {
  const { area, insetM, only, areas } = jobData(state, data);
  const { yard } = data;
  const all: Area[] = areas ?? (area === 'path' ? walkLegs(yard) : [yard[area]]);
  const wanted = all.filter((a) => !only || only.some((id) => id === (a.line ?? area)));
  return wanted.map((a) => ({ ...a, w: a.w - insetM * 2, d: a.d - insetM * 2 }));
}

/** The ground each line on the clipboard is for, and how much of all of it that is (0 to 1). The first line has none of its own. */
function partsOf(areas: Area[]): Map<LineId | undefined, { areas: Area[]; share: number }> {
  const size = (list: Area[]): number => list.reduce((sum, a) => sum + a.w * a.d, 0);
  const parts = new Map<LineId | undefined, { areas: Area[]; share: number }>();
  for (const line of new Set(areas.map((a) => a.line))) {
    const its = areas.filter((a) => a.line === line);
    parts.set(line, { areas: its, share: size(its) / size(areas) });
  }
  return parts;
}

/** Somewhere that still wants clearing if there's more than `overM` of snow on it. */
export type Left = Area & { overM: number };

/** Where to look for what's left: everything the job measures, and the car's way out to the road. */
export function leftAreas(state: GameState, data: GameData): Left[] {
  const { area, clearM, insetM, out } = jobData(state, data);
  const all = jobAreas(state, data).map((a) => ({ ...a, overM: clearM }));
  const { apron, driveway, trail } = data.yard;
  // Which way they go is up to them, so it's only where it has to get to that's lit.
  if (trail) {
    const { endM, openM } = jobData(state, data).trail;
    return [...all, { x: trail.x, z: trail.z, w: endM, d: endM, overM: openM }];
  }
  if (area !== 'driveway' || !apron) return all;
  const { car } = data.yard.boxes;
  // From where the driveway stops being measured, a little short of its end, so nothing in between is missed.
  const from = driveway.z + driveway.d / 2 - insetM;
  const w = car.w + out.spareM * 2;
  const d = roadEdge(data) - from;
  return [...all, { x: car.x, z: from + d / 2, w, d, overM: out.openM }];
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

/**
 * How far along a job is, from how much of it is clear and how much of its snow is gone. Every scoop
 * off it counts, and snow moved from one part of it to another doesn't. It only gets to `done` once
 * that much of it really is clear, so a thin layer everywhere, nearly all the snow gone, is still short.
 */
export function progress(clear: number, gone: number, done: number): number {
  if (clear >= done) return clear;
  if (gone <= clear) return Math.max(0, gone);
  return clear + ((gone - clear) * (done - clear)) / (1 - clear);
}

/** How much of an unfinished job to say is done. It gets rounded, and mustn't read as finished before it is. */
export function shareToSay(share: number, data: GameData): number {
  return Math.max(0, Math.min(share, data.jobs[0].doneShare - 0.006));
}

/** How much of a job to say is done (0 to 1). It's the one number, for the ring as much as for what they're paid. */
export const toSay = (job: Pick<Job, 'share' | 'asSaid'>, data: GameData): number =>
  job.asSaid ? job.share : shareToSay(job.share, data);

/** The clipboard: what's clear gets checked, and what's been covered up again loses it. */
export function mark(
  state: GameState,
  job: Job,
  { eraseShare, doneShare }: { eraseShare: number; doneShare: number },
  shut: (line: Line) => boolean = () => false,
): void {
  for (const line of job.lines) {
    const enough = line.share >= (line.checked ? eraseShare : doneShare);
    // A driveway's no use till the car can get down it. Once it can, a crumb or two won't undo that.
    const was = line.shut;
    line.shut = enough && shut(line);
    if (line.shut && !was) state.events.push({ type: 'shut' });
    const good = enough && !line.shut;
    if (good === line.checked) continue;
    line.checked = good;
    line.before = true;
    state.events.push({ type: good ? 'checked' : 'erased', line: line.id });
  }
  const ready = job.lines.every((l) => l.checked);
  if (ready && !job.ready) state.events.push({ type: 'ready', wheel: state.motor?.on === true });
  // Covered up again before it was signed, the name comes off with the check.
  if (!ready) job.signed = 0;
  job.ready = ready;
}

/** Writes some more of their name, once everything's checked. The last stroke of it finishes the job. */
export function sign(state: GameState, more: number, job = state.job): void {
  if (!job.ready || job.done) return;
  job.signed = Math.min(1, job.signed + more);
  if (job.signed < 1) return;
  job.done = true;
  job.sinceS = 0;
  state.events.push({ type: 'cleared', seconds: job.workedS });
}

/** The other player signed for it, so it's finished here too. */
export function signedToo(state: GameState): void {
  const { job } = state;
  if (job.done) return;
  job.ready = true;
  sign(state, 1);
}

/** Everything they can do to the snow with their hands, or what's in them, but for lighting something and throwing it. */
const WORK: readonly ActKind[] = [
  ...(['dig', 'gather', 'shove', 'heave', 'sweep', 'blow', 'chop', 'salt'] as const),
];

/** What a whole job was done with, if that was one of the toys and nothing else. */
export const onlyWith = ({ toyed, tooled, helpedM3 }: Job): ToyId | null =>
  tooled || helpedM3 > 0 ? null : toyed;

/** One tick: measure what's clear, mark the clipboard, and once it's signed let the wind take what's left. */
export function stepJob(state: GameState, data: GameData, dt: number): void {
  const { job, snow } = state;
  if (job.off) return;
  const j = jobData(state, data);
  const areas = jobAreas(state, data);
  if (!job.done && WORK.includes(state.player.act.kind)) job.tooled = true;
  if (job.started && !job.ready && !job.done) job.workedS += dt;
  if (job.done) job.sinceS += dt;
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
  const fresh = job.startM3 === null;
  const { clear, left } = snow.measure(areas, j.clearM, j.iceAs);
  job.startM3 ??= left;
  const goneOf = (start: number, now: number): number => (start > 0 ? 1 - now / start : 1);
  const gone = goneOf(job.startM3, left);
  const parts = partsOf(areas);
  const shareOf = (line: Line, bare: number, off: number): number =>
    line.before ? bare : progress(bare, off, j.doneShare);
  const whole = state.ticks % (j.everyTicks * j.trail.everyNth) === 0;
  let [sum, weight] = [0, 0];
  for (const line of job.lines) {
    const car = line.id === 'car';
    const part = parts.size > 1 ? parts.get(line.id === j.area ? undefined : line.id) : undefined;
    if (line.id === 'trail') {
      // Finding the best way across a whole yard takes a moment, so it's done less often.
      if (whole) line.share = wayThrough(snow, data, line.checked ? j.trail.shutM : j.trail.openM);
    } else if (car) line.share = state.carShare;
    // One of several walks goes by its own snow. Somebody who came to help half way through starts it by how big it is.
    else if (part) {
      const own = snow.measure(part.areas, j.clearM, j.iceAs);
      line.startM3 ??= fresh ? own.left : job.startM3 * part.share;
      line.share = shareOf(line, own.clear, goneOf(line.startM3, own.left));
    } else line.share = shareOf(line, clear, gone);
    const counts = car ? j.carCounts : (part?.share ?? 1);
    sum += line.share * counts;
    weight += counts;
  }
  job.share = sum / weight;
  if (job.done) return;
  const { out } = j;
  mark(
    state,
    job,
    j,
    (l) => l.id === 'driveway' && !wayOut(snow, data, l.checked ? out.shutM : out.openM),
  );
  for (const line of job.lines)
    line.percent = Math.round((line.checked ? line.share : shareToSay(line.share, data)) * 100);
  const quarter = Math.floor(job.share * 4);
  if (quarter > job.quarters) {
    job.quarters = quarter;
    state.events.push({ type: 'progress', share: job.share });
  }
}
