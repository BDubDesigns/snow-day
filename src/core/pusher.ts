import type { GameData, Tool } from '../data';
import { bladeOf, wayTo } from './aim';
import { begin, fitBlade } from './player';
import type { Edge, SnowField } from './snowField';
import type { GameState, Input, Player } from './state';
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

/** Which way the blade faces. They walk on the way they look, whichever side it's turned to. */
export const facing = (p: Player): number => p.yaw + p.shove.angle;

/** A spot for its edge, with how far to one side it's going from there. */
export const edgeOn = (p: Player, { x, z }: { x: number; z: number }): Edge => ({
  ...{ x, z },
  skew: Math.tan(p.shove.angle),
});

/**
 * How far back it goes, as walls see it. Turned, its back corner would hold the edge off the side of a hedge, and nobody could
 * ever clear along one. So that corner brushes a little way into it.
 */
const thickOf = (state: GameState, data: GameData): number =>
  bladeOf(state, data).bladeL * (1 - 1.4 * Math.abs(Math.sin(state.player.shove.angle)));

/** The ground the edge would rest on at a spot. */
const lowAt = (state: GameState, data: GameData, at: { x: number; z: number }): number =>
  state.snow.footing(at.x, at.z, facing(state.player), bladeOf(state, data).bladeW);

/** Any more of a difference than this in the ground is a step (m). */
const STEP_M = 0.05;

/** How far round it goes for the side they've picked. A step has to have all of the edge on it, so there it's always straight. */
function wantsAngle(state: GameState, data: GameData): number {
  const { player: p, snow } = state;
  const { angle } = pushOf(state, data).push;
  if (p.shove.way === 0) return 0;
  const on = (r: number): number => lowAt(state, data, ahead(p, r));
  if (snow.stepped && [0.4, 0.8, 1.2, 1.6].some((r) => Math.abs(on(r) - on(0)) > STEP_M)) return 0;
  return (p.shove.way * angle.deg * Math.PI) / 180;
}

/**
 * Turns the blade to the side they ask for. The same buttons may step through the tools, and then they only do this while
 * they're pushing. Once it's stuck, or up against a pile that is, there's no turning it.
 */
export function turnBlade(state: GameState, data: GameData, input: Input, dt: number): void {
  const p = state.player;
  if (!p.shovel || !bladeOf(state, data).push) return;
  const { tool, push } = pushOf(state, data);
  const { shove: s } = p;
  const pushing = p.act.kind === 'shove';
  const steps = input.tool || input.toolBack;
  const asks = (which: 'left' | 'right', chute: boolean, blade: boolean): number => {
    const fresh = (chute || blade) && !s.spent[which];
    s.spent[which] = chute || blade;
    if (!fresh || !(pushing ? chute : blade && !steps)) return 0;
    // And letting go of the push a moment later doesn't change tools after all.
    p.toolSpent ||= steps;
    p.swapSpent ||= input.swap;
    return 1;
  };
  const over =
    asks('right', input.chuteRight, input.bladeRight) -
    asks('left', input.chuteLeft, input.bladeLeft);
  const way = clamp(s.way + over, -1, 1) as typeof s.way;
  if (way !== s.way) {
    s.way = way;
    state.events.push({ type: 'turned', way });
  }
  if (pushing && (s.stuck || s.refused)) return;
  const most = ((push.angle.swingDegPerS * Math.PI) / 180) * dt;
  const by = clamp(wantsAngle(state, data) - s.angle, -most, most);
  s.angle += by;
  // Swinging a loaded blade round on the spot is as hard as swerving with it.
  if (pushing)
    s.worst = clamp(s.worst + ((Math.abs(by) * tool.bladeW) / 4) * s.strain * push.swingPerM, 0, 1);
}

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
  const { bladeW } = bladeOf(state, data);
  const l = thickOf(state, data);
  const sin = Math.sin(p.yaw);
  const cos = Math.cos(p.yaw);
  const yaw = facing(p);
  const [alongX, alongZ] = [Math.cos(yaw) * bladeW, Math.sin(yaw) * bladeW];
  const feet = lowAt(state, data, p);
  let up = false;
  for (let r = wayTo(state.snow, p, p.yaw, reach); ; r -= 0.03) {
    const way = { x: p.x + sin * r, z: p.z - cos * r };
    const { stuck, ...at } = slideAlong(state.snow.walls, {
      ...{ ...way, yaw, l },
      w: bladeW,
    });
    const shut = stuck || !state.snow.sees(p.x, p.z, at.x, at.z);
    const open = [-0.5, -0.25, 0, 0.25, 0.5].every(
      (u) => !state.snow.past(at.x + alongX * u, at.z + alongZ * u),
    );
    const fit = fitBlade(state, data, at, yaw, l);
    const back = (at.x - fit.x) * sin - (at.z - fit.z) * cos;
    // It can be pushed off a step, and never up one.
    const step = lowAt(state, data, at) > feet + 0.05;
    up ||= step;
    // However little room there is, it's somewhere by their feet.
    if ((open && back < 0.002 && !step && !shut) || (r < 0.35 && !shut) || r < 0)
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

/** Where the middle of its edge would be this far out. */
const ahead = (p: Player, r: number): Edge =>
  edgeOn(p, { x: p.x + Math.sin(p.yaw) * r, z: p.z - Math.cos(p.yaw) * r });

/** How far ahead the near side of a pile that's stuck is, within reach of their arms, or null for none. */
function stuckAhead(state: GameState, data: GameData): number | null {
  const p = state.player;
  const { tool, push } = pushOf(state, data);
  if (!state.stuckPiles.list.size) return null;
  const half = state.snow.cell / 2;
  // One on the far side of a fence is nothing to them.
  const far = Math.max(CLOSE_M, wayTo(state.snow, p, p.yaw, push.nearM + tool.strokeM + half));
  for (let r = CLOSE_M; r <= far; r += half)
    if (atStuck(state, data, ahead(p, r), facing(p), tool.bladeW))
      return Math.max(CLOSE_M, r - half);
  return null;
}

/**
 * How far ahead it comes down: at arm's length, or just short of a pile that's nearer than that. A pile
 * that's stuck gets the blade right up against it, so there's no walking on into it first.
 */
function landing(state: GameState, data: GameData): number {
  const p = state.player;
  const { push } = pushOf(state, data);
  const stuck = stuckAhead(state, data);
  if (stuck !== null) return stuck;
  // At the top of some steps, it goes down on the nearest one, and the lot goes on down ahead of it.
  const step = stepAhead(state, data);
  if (step !== null && step < push.nearM) return step;
  const high = piledM(state, data);
  for (let r = FEET_M; r < push.nearM; r += ROW_M)
    if (rowAt(state, data, ahead(p, r)).dugM > high) return Math.max(CLOSE_M, r);
  return push.nearM;
}

/** How deep the snow lies that just fell (m). */
const fellM = (state: GameState, data: GameData): number =>
  state.snow.storm.snow.depthM ?? data.snow.depthM;

/** How deep a row of snow is that has been pushed there, and didn't just fall (m). */
const piledM = (state: GameState, data: GameData): number =>
  fellM(state, data) + pushOf(state, data).push.pileM;

/** One row of the snow ahead, all along the blade. */
const rowAt = (state: GameState, data: GameData, at: Edge): ReturnType<SnowField['ahead']> => {
  const { player: p, snow } = state;
  // Straight out from a blade that's turned, it's less far on to the next one.
  return snow.ahead(at, facing(p), bladeOf(state, data).bladeW, ROW_M * Math.cos(p.shove.angle));
};

/**
 * Feels how heavy the pile in front is, and so how hard it pushes back (0 to 1). One they've walked
 * right up to counts too, so nobody gets past it by putting the blade down on the far side.
 */
function weigh(state: GameState, data: GameData, at: { x: number; z: number }): number {
  const p = state.player;
  const { tool, push } = pushOf(state, data);
  const { snow } = state;
  const near = NEAR_M * Math.cos(p.shove.angle);
  const { m3, deepM, room } = snow.ahead(edgeOn(p, at), facing(p), tool.bladeW, near);
  const high = piledM(state, data);
  const row = (from: { x: number; z: number }, r: number): ReturnType<typeof rowAt> =>
    rowAt(state, data, ahead({ ...p, x: from.x, z: from.z }, r));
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
    const row = state.snow.ahead({ ...ahead(p, r), skew: 0 }, p.yaw, tool.bladeW, ROW_M);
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
  const { bladeW: w } = bladeOf(state, data);
  const on = ahead(p, LEANS_M);
  const at = slideAlong(state.snow.walls, { ...on, yaw: facing(p), w, l: thickOf(state, data) });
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
  return atStuck(state, data, at, facing(p), bladeOf(state, data).bladeW);
};

/** Puts the pusher down in front of them. */
export function startShove(state: GameState, data: GameData): void {
  const p = state.player;
  // It comes down turned the way it's going to be.
  const { way, spent } = p.shove;
  p.shove.angle = wantsAngle(state, data);
  const { angle } = p.shove;
  const near = stuckAhead(state, data);
  if (near !== null) freeLight(state, data, ahead(p, near), facing(p), bladeOf(state, data).bladeW);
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
    ...{ way, angle, spent },
  };
  // A pile that's right there is in the way from the start.
  p.shove.strain = upAgainst(state, data, at.reach) ? 1 : weigh(state, data, at);
  p.shove.worst = p.shove.strain;
  p.digAt = { x: at.x, y: state.snow.heightAt(at.x, at.z), z: at.z };
  state.job.started = true;
  begin(p, 'shove');
}

/** How much further out than its corner the end that leads takes snow from, turned to a side (m). */
const LEADS_M = 0.03;

/** Sweeps along whatever the edge has reached. */
function plough(state: GameState, data: GameData, reach: number, dt: number): void {
  const p = state.player;
  const { tool, push } = pushOf(state, data);
  const { snow } = state;
  const at = edgeAt(state, data, reach);
  // Just got to it: a light bit that's been cut off from the rest can still be pushed.
  if (!p.shove.refused && !p.shove.stuck && upAgainst(state, data, at.reach))
    freeLight(state, data, edgeOn(p, at), facing(p), tool.bladeW);
  if (upAgainst(state, data, at.reach)) {
    holdBack(state, data, reach);
    return;
  }
  const went = (at.x - p.digAt.x) * Math.sin(p.yaw) - (at.z - p.digAt.z) * Math.cos(p.yaw);
  const by = { x: at.x - p.digAt.x, z: at.z - p.digAt.z };
  const aside = Math.hypot(by.x, by.z);
  p.shove.reach = at.reach;
  p.digAt = { x: at.x, y: lowAt(state, data, at), z: at.z };
  const { slides } = push.angle;
  // The heavier it gets, the more it holds together, and then hardly any of it slides any more.
  const loose = Math.max(0, 1 - p.shove.kg / snow.storm.stickKg);
  const slid = p.shove.angle ? Math.min(1, slides * snow.storm.dig.slides * loose) : 0;
  // The end that leads gets the last row of snow along a wall, which its corner can't quite reach.
  const leads = (Math.sign(p.shove.angle) * LEADS_M) / 2;
  // Dragged back, it slides over the top and moves nothing.
  const moved =
    went > -0.001
      ? snow.doze(
          edgeOn(p, {
            x: at.x - Math.cos(facing(p)) * leads,
            z: at.z - Math.sin(facing(p)) * leads,
          }),
          facing(p),
          tool.bladeW + Math.abs(leads) * 2,
          push.thickM + aside,
          push.leanM,
          push.rollM * snow.storm.dig.roll,
          fellM(state, data) + push.crestM,
          push.wall,
          aside,
          { ...push.firm, perM: push.firm.perM * snow.storm.dig.firm },
          () => state.rng.next(),
          slid,
        )
      : 0;
  p.shove.moved += moved;
  if (moved > 0) {
    // What slides along the blade only goes straight out from it.
    const out = by.x * Math.sin(facing(p)) - by.z * Math.cos(facing(p));
    p.shove.shoved.x += by.x + (out * Math.sin(facing(p)) - by.x) * slid;
    p.shove.shoved.z += by.z - (out * Math.cos(facing(p)) + by.z) * slid;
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
      keepStuck(
        state,
        edgeOn(p, at),
        facing(p),
        tool.bladeW,
        FAR_M,
        piledM(state, data),
        fellM(state, data),
      );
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
  while (
    !p.shove.stuck &&
    r > CLOSE_M &&
    atStuck(state, data, edgeOn(p, at), facing(p), tool.bladeW)
  )
    at = edgeAt(state, data, (r -= state.snow.cell / 2));
  state.snow.brace(edgeOn(p, at), facing(p), tool.bladeW, push.thickM);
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
    const on = edgeOn(p, p.digAt);
    state.snow.pat(on, facing(p), tool.bladeW, push.patM, push.patPack, push.patChurn);
    const { moved, s, wentM, maxKg, stuck, stuckM, refused, ran, way } = p.shove;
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
      way,
    });
    if (!state.job.done) state.job.liftedM3 += p.shove.kg / state.snow.storm.kgPerM3;
  }
  if (act.s >= push.doneS) begin(p, 'none');
}
