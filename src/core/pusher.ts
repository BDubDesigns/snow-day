import type { GameData, Tool } from '../data';
import { bladeOf, wayTo } from './aim';
import { begin, fitBlade } from './player';
import type { GameState } from './state';
import { stepAhead } from './treads';
import { atStuck, freeLight, keepStuck } from './stuckPiles';
import { slideAlong } from './walls';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

type Push = NonNullable<Tool['push']>;

const pushOf = (state: GameState, data: GameData): { tool: Tool; push: Push } => {
  const tool = bladeOf(state, data);
  if (!tool.push) throw new Error(`${tool.name} can't push`);
  return { tool, push: tool.push };
};

/** The ground the edge would rest on at a spot. */
const lowAt = (state: GameState, data: GameData, at: { x: number; z: number }): number =>
  state.snow.footing(at.x, at.z, state.player.yaw, bladeOf(state, data).bladeW);

/**
 * Where the middle of the edge is, `reach` ahead of the feet. Up against a wall or the car it stops short, and along
 * the side of a hedge it slides, over toward them and clear of it.
 */
function edgeAt(
  state: GameState,
  data: GameData,
  reach: number,
): { x: number; z: number; reach: number; step: number } {
  const p = state.player;
  const { bladeW, bladeL } = bladeOf(state, data);
  const sin = Math.sin(p.yaw);
  const cos = Math.cos(p.yaw);
  const feet = lowAt(state, data, p);
  let up = false;
  for (let r = wayTo(state.snow, p, p.yaw, reach); ; r -= 0.03) {
    const way = { x: p.x + sin * r, z: p.z - cos * r };
    const { stuck, ...at } = slideAlong(state.snow.walls, {
      ...way,
      yaw: p.yaw,
      w: bladeW,
      l: bladeL,
    });
    const shut = stuck || !state.snow.sees(p.x, p.z, at.x, at.z);
    const open = [-0.5, -0.25, 0, 0.25, 0.5].every(
      (u) => !state.snow.past(at.x + cos * bladeW * u, at.z + sin * bladeW * u),
    );
    const fit = fitBlade(state, data, at, p.yaw);
    // It can be pushed off a step, and never up one.
    const step = lowAt(state, data, at) > feet + 0.05;
    up ||= step;
    // However little room there is, it's somewhere by their feet.
    if ((open && fit.back < 0.002 && !step && !shut) || (r < 0.35 && !shut) || r < 0)
      return {
        ...at,
        reach: r + Math.min(0, (at.x - way.x) * sin - (at.z - way.z) * cos),
        step: up ? clamp((0.75 - r) / 0.35, 0, 1) : 0,
      };
  }
}

/** Pushing back this hard (0 to 1), it's stuck. */
const STUCK = 0.93;

/** Just past their boots (m). */
const FEET_M = 0.15;

/** The nearest it comes down (m), and how finely the snow between there and arm's length gets looked over. */
const CLOSE_M = 0.35;
const ROW_M = 0.1;

/** The snow right ahead of the blade always counts. A pile that reaches further does too, up to here (m). */
const NEAR_M = 0.6;
const FAR_M = 3;

/** A pile this much of the most they can push is one they can't wade through. */
const WADE = 0.45;

const ahead = (p: { x: number; z: number; yaw: number }, r: number): { x: number; z: number } => ({
  x: p.x + Math.sin(p.yaw) * r,
  z: p.z - Math.cos(p.yaw) * r,
});

/** How far ahead the near side of a pile that's stuck is, within reach of their arms, or null for none. */
function stuckAhead(state: GameState, data: GameData): number | null {
  const p = state.player;
  const { tool, push } = pushOf(state, data);
  if (!state.stuckPiles.list.size) return null;
  const half = state.snow.cell / 2;
  // One on the far side of a fence is nothing to them.
  const far = Math.max(CLOSE_M, wayTo(state.snow, p, p.yaw, push.nearM + tool.strokeM + half));
  for (let r = CLOSE_M; r <= far; r += half)
    if (atStuck(state, data, ahead(p, r), p.yaw, tool.bladeW)) return Math.max(CLOSE_M, r - half);
  return null;
}

/**
 * How far ahead it comes down: at arm's length, or just short of a pile that's nearer than that. A pile
 * that's stuck gets the blade right up against it, so there's no walking on into it first.
 */
function landing(state: GameState, data: GameData): number {
  const p = state.player;
  const { tool, push } = pushOf(state, data);
  const stuck = stuckAhead(state, data);
  if (stuck !== null) return stuck;
  // At the top of some steps, it goes down on the nearest one, and the lot goes on down ahead of it.
  const step = stepAhead(state, data);
  if (step !== null && step < push.nearM) return step;
  const high = piledM(state, data);
  for (let r = FEET_M; r < push.nearM; r += ROW_M)
    if (state.snow.ahead(ahead(p, r), p.yaw, tool.bladeW, ROW_M).dugM > high)
      return Math.max(CLOSE_M, r);
  return push.nearM;
}

/** How deep the snow lies that just fell (m). */
const fellM = (state: GameState, data: GameData): number =>
  state.snow.storm.snow.depthM ?? data.snow.depthM;

/** How deep a row of snow is that has been pushed there, and didn't just fall (m). */
const piledM = (state: GameState, data: GameData): number =>
  fellM(state, data) + pushOf(state, data).push.pileM;

/**
 * Feels how heavy the pile in front is, and so how hard it pushes back (0 to 1). One they've walked
 * right up to counts too, so nobody gets past it by putting the blade down on the far side.
 */
function weigh(state: GameState, data: GameData, at: { x: number; z: number }): number {
  const p = state.player;
  const { tool, push } = pushOf(state, data);
  const { snow } = state;
  const { m3, deepM, room } = snow.ahead(at, p.yaw, tool.bladeW, NEAR_M);
  const high = piledM(state, data);
  const row = (
    from: { x: number; z: number },
    r: number,
  ): { m3: number; deepM: number; dugM: number } =>
    snow.ahead(
      { x: from.x + Math.sin(p.yaw) * r, z: from.z - Math.cos(p.yaw) * r },
      p.yaw,
      tool.bladeW,
      ROW_M,
    );
  let more = 0;
  for (let r = FEET_M; r < p.shove.reach - ROW_M / 2; r += ROW_M) {
    const { m3, dugM } = row(p, r);
    if (dugM > high) more += m3;
  }
  // All of it weighs, however far ahead it has tumbled.
  for (let r = NEAR_M; r < FAR_M; r += ROW_M) {
    const { m3, deepM, dugM } = row(at, r);
    if (dugM < high - push.pileM / 2) break;
    // The snow it's rolling over hasn't moved yet.
    more += m3 * (1 - fellM(state, data) / deepM);
  }
  p.shove.kg = (m3 + more) * snow.storm.kgPerM3;
  const heavy = (p.shove.kg / snow.storm.stickKg) ** push.hardness;
  // Against a wall it can't go on or spill, however light it is.
  const fell = fellM(state, data);
  const jammed = room < 0.7 ? (deepM - fell - push.jamM) / 0.1 : 0;
  return clamp(Math.max(heavy, jammed), 0, 1);
}

/**
 * How much a pile right in front of them holds them back with the button up (0 to 1), as heavy as it
 * would be to push. They go round it or step back, and never walk through it to push on from there. The bank along the
 * curb was there before they came, so they can climb over that like anybody.
 * `pressed` is the button going down: with a stuck pile in reach, that's as far as they get.
 */
export function inTheWay(state: GameState, data: GameData, pressed: boolean): number {
  const p = state.player;
  const { tool } = pushOf(state, data);
  const stuck = stuckAhead(state, data);
  if (stuck !== null && (pressed || stuck < CLOSE_M + ROW_M)) return 1;
  const high = piledM(state, data);
  const far = wayTo(state.snow, p, p.yaw, FEET_M + 0.9);
  let m3 = 0;
  let close = false;
  for (let r = FEET_M; r < far; r += ROW_M) {
    const row = state.snow.ahead(ahead(p, r), p.yaw, tool.bladeW, ROW_M);
    if (row.theirsM <= high) continue;
    m3 += row.m3;
    close ||= r <= CLOSE_M;
  }
  if (!close) return 0;
  const heavy = (m3 * state.snow.storm.kgPerM3) / state.snow.storm.stickKg;
  return clamp(heavy / WADE, 0, 1);
}

/** With the blade against a wall, they get no nearer behind it than this (m). */
const LEANS_M = 0.6;

/**
 * The way out from a wall the blade's up against, once they've walked right up behind it, or null. It stops them as
 * well then. They can still go along it, or away.
 */
export function offWall(state: GameState, data: GameData): { x: number; z: number } | null {
  const p = state.player;
  if (p.act.kind !== 'shove' || p.shove.reach >= LEANS_M) return null;
  const { bladeW, bladeL } = bladeOf(state, data);
  const on = ahead(p, LEANS_M);
  const at = slideAlong(state.snow.walls, { ...on, yaw: p.yaw, w: bladeW, l: bladeL });
  const [x, z] = [at.x - on.x, at.z - on.z];
  const far = Math.hypot(x, z);
  if (far < 0.01) return null;
  // A fence is thin enough that the short way out of it is the far side.
  const way = x * Math.sin(p.yaw) - z * Math.cos(p.yaw) > 0 ? -far : far;
  return { x: x / way, z: z / way };
}

/** Whether a blade this far out has a stuck pile right in front of it. A hair's breadth off it still counts. */
const upAgainst = (state: GameState, data: GameData, reach: number): boolean => {
  const p = state.player;
  const at = ahead(p, reach + state.snow.cell);
  return atStuck(state, data, at, p.yaw, bladeOf(state, data).bladeW);
};

/** Puts the pusher down in front of them. */
export function startShove(state: GameState, data: GameData): void {
  const p = state.player;
  const near = stuckAhead(state, data);
  if (near !== null) freeLight(state, data, ahead(p, near), p.yaw, bladeOf(state, data).bladeW);
  const at = edgeAt(state, data, landing(state, data));
  p.shove = {
    reach: at.reach,
    kg: 0,
    strain: 0,
    worst: 0,
    stuck: false,
    refused: false,
    moved: 0,
    s: 0,
    wentM: 0,
    maxKg: 0,
    stuckM: 0,
    ran: false,
    beat: null,
    shoved: { x: 0, z: 0 },
  };
  // A pile that's right there is in the way from the start.
  p.shove.strain = upAgainst(state, data, at.reach) ? 1 : weigh(state, data, at);
  p.shove.worst = p.shove.strain;
  p.digAt = { x: at.x, y: state.snow.heightAt(at.x, at.z), z: at.z };
  state.job.started = true;
  begin(p, 'shove');
}

/** Sweeps along whatever the edge has reached. */
function plough(state: GameState, data: GameData, reach: number, dt: number): void {
  const p = state.player;
  const { tool, push } = pushOf(state, data);
  const { snow } = state;
  const at = edgeAt(state, data, reach);
  // Just got to it: a light bit that's been cut off from the rest can still be pushed.
  if (!p.shove.refused && !p.shove.stuck && upAgainst(state, data, at.reach))
    freeLight(state, data, at, p.yaw, tool.bladeW);
  if (upAgainst(state, data, at.reach)) {
    holdBack(state, data, reach);
    return;
  }
  const went = (at.x - p.digAt.x) * Math.sin(p.yaw) - (at.z - p.digAt.z) * Math.cos(p.yaw);
  const by = { x: at.x - p.digAt.x, z: at.z - p.digAt.z };
  const aside = Math.hypot(by.x, by.z);
  p.shove.reach = at.reach;
  p.digAt = { x: at.x, y: lowAt(state, data, at), z: at.z };
  // Dragged back, it slides over the top and moves nothing.
  const moved =
    went > -0.001
      ? snow.doze(
          at,
          p.yaw,
          tool.bladeW,
          push.thickM + aside,
          push.leanM,
          push.rollM * snow.storm.dig.roll,
          fellM(state, data) + push.crestM,
          push.wall,
          aside,
          { ...push.firm, perM: push.firm.perM * snow.storm.dig.firm },
          () => state.rng.next(),
        )
      : 0;
  p.shove.moved += moved;
  if (moved > 0) {
    p.shove.shoved.x += by.x;
    p.shove.shoved.z += by.z;
  }
  p.shove.wentM += aside;
  const now = weigh(state, data, at);
  // Swinging a loaded blade round is hard work, so shedding the pile by zigzagging gains nothing.
  const swung = Math.sqrt(Math.max(0, aside ** 2 - went ** 2)) * now * push.swingPerM;
  p.shove.worst = clamp(Math.max(now, p.shove.worst + swung - aside / push.easeM), 0, 1);
  const strain = p.shove.worst;
  p.shove.maxKg = Math.max(p.shove.maxKg, p.shove.kg);
  // Eased, so the pace never stutters over a lump.
  p.shove.strain += (strain - p.shove.strain) * 0.2;
  // Up against a step, they slow to a stop.
  p.shove.strain = Math.max(p.shove.strain, at.step);
  const spot = { ...p.digAt, tool: 'pusher' };
  const full = Math.min(1, p.shove.strain);
  const bare = p.shove.kg < 0.02 * snow.storm.kgPerM3;
  if (moved > 1e-5 && aside > push.quietMps * dt) {
    state.events.push({ type: 'cut', ...spot, volume: moved, full, bare, firm: 0 });
  } else if (aside > 0.003) state.events.push({ type: 'scrape', ...spot });
  // Turned away from a stuck pile, it's an ordinary push again.
  if (p.shove.strain < 0.6) p.shove.refused = false;
  if (p.shove.strain > STUCK && !p.shove.stuck && !p.shove.refused && !at.step) {
    p.shove.stuck = true;
    p.shove.stuckM = p.shove.wentM;
    state.events.push({ type: 'stuck' });
    // Up against a wall it's the wall that stops them, however light the pile is.
    if (p.shove.kg > snow.storm.stickKg * WADE)
      keepStuck(state, at, p.yaw, tool.bladeW, FAR_M, piledM(state, data), fellM(state, data));
  }
}

/** Up against a pile that's stuck, the blade rests on this side of it and they come to a stop. */
function holdBack(state: GameState, data: GameData, reach: number): void {
  const p = state.player;
  const { tool, push } = pushOf(state, data);
  // Where it got stuck, it stays. Coming down on a stuck pile, it stops at the near side.
  const was = (p.digAt.x - p.x) * Math.sin(p.yaw) - (p.digAt.z - p.z) * Math.cos(p.yaw);
  let at = edgeAt(state, data, p.shove.stuck ? clamp(was, CLOSE_M, reach) : reach);
  let r = at.reach;
  while (!p.shove.stuck && r > CLOSE_M && atStuck(state, data, at, p.yaw, tool.bladeW))
    at = edgeAt(state, data, (r -= state.snow.cell / 2));
  state.snow.brace(at, p.yaw, tool.bladeW, push.thickM);
  p.shove.reach = at.reach;
  p.digAt = { x: at.x, y: lowAt(state, data, at), z: at.z };
  p.shove.strain = 1;
  p.shove.beat = null;
  if (p.shove.stuck || p.shove.refused) return;
  p.shove.refused = true;
  state.events.push({ type: 'refused' });
}

/** One tick of pushing: down onto the ground, out to arm's length, then on as far as they walk. */
export function shove(
  state: GameState,
  data: GameData,
  held: boolean,
  running: boolean,
  dt: number,
): void {
  const p = state.player;
  const { tool } = pushOf(state, data);
  const { act } = p;
  if (!act.done) {
    p.shove.reach = landing(state, data);
    const at = edgeAt(state, data, p.shove.reach);
    p.shove.strain = upAgainst(state, data, at.reach)
      ? 1
      : Math.max(weigh(state, data, at), at.step);
    p.digAt = { x: at.x, y: state.snow.heightAt(at.x, at.z), z: at.z };
    if (act.s < tool.plungeS) return;
  }
  if (!act.done) {
    act.done = true;
    // Put down behind a pile that's already heavy, the arms have to stretch out before they can shove.
    if (p.shove.strain < pushOf(state, data).push.heft.from)
      p.shove.beat = { shoving: false, s: 0, from: p.shove.reach };
    state.events.push({
      type: 'stab',
      ...p.digAt,
      y: lowAt(state, data, p.digAt),
      tool: 'pusher',
    });
  }
  // Over the line, that yard's snow is behind them.
  if (!held || !state.snow.holds(p.x, p.z)) {
    begin(p, 'heave');
    return;
  }
  p.shove.s += dt;
  p.shove.ran ||= running;
  plough(state, data, reachNext(state, data, dt), dt);
}

/**
 * How far out the arms go next. Easy going, they stretch out and stay there. Once the pile is nearly too
 * heavy, the blade all but stops while they walk up behind it, and then the arms shove it on. The body
 * never lurches: it walks at the pace the pile allows, and only the arms, blade and snow go in shoves.
 */
function reachNext(state: GameState, data: GameData, dt: number): number {
  const p = state.player;
  const { tool, push } = pushOf(state, data);
  const { heft } = push;
  const { beat, reach, strain, stuck } = p.shove;
  const out = push.nearM + tool.strokeM;
  // Too heavy is too heavy: a shove already under way stops there, and the arms only creep.
  const tooHeavy = stuck || strain > STUCK;
  if (!beat || tooHeavy || (!beat.shoving && strain < heft.from)) {
    // Stretching out on a new press is no free shove: the heavier the pile, the slower it goes.
    const next = Math.min(out, reach + tool.pushMps * (1 - strain) * dt);
    if (next === out || beat?.shoving) p.shove.beat = { shoving: false, s: 0, from: next };
    return next;
  }
  beat.s += dt;
  if (beat.shoving) {
    const t = Math.min(1, beat.s / heft.shoveS);
    if (t === 1) p.shove.beat = { shoving: false, s: 0, from: out };
    return Math.max(reach, beat.from + (out - beat.from) * t * t * (3 - 2 * t));
  }
  const walked = Math.max(0, p.vx * Math.sin(p.yaw) - p.vz * Math.cos(p.yaw)) * dt;
  const next = Math.max(push.nearM, reach - walked * (1 - heft.creep));
  if (out - next > (beat.s > heft.waitS ? 0.04 : heft.gapM)) {
    p.shove.beat = { shoving: true, s: 0, from: next };
    state.events.push({ type: 'heft', strain });
  }
  return next;
}

/** Letting go: the pile stays right where it is, and the pusher comes up from behind it. */
export function heave(state: GameState, data: GameData): void {
  const p = state.player;
  const { push, tool } = pushOf(state, data);
  const { act } = p;
  if (!act.done) {
    act.done = true;
    const { x, z } = p.digAt;
    state.snow.pat({ x, z }, p.yaw, tool.bladeW, push.patM, push.patPack, push.patChurn);
    const { moved, s, wentM, maxKg, stuck, stuckM, refused, ran } = p.shove;
    state.events.push({
      type: 'shoved',
      ...p.digAt,
      volume: moved,
      seconds: s,
      metres: wentM,
      maxKg,
      stuckM: stuck ? stuckM : null,
      refused,
      ran,
    });
    if (!state.job.done) state.job.liftedM3 += p.shove.kg / state.snow.storm.kgPerM3;
  }
  if (act.s >= push.doneS) begin(p, 'none');
}
