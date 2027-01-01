import type { GameData, ShovelId } from '../data';
import { bladeOf, isPushed } from './aim';
import { matAt } from './hop';
import type { GameState, Player } from './state';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A push that takes the snow on one step along it and off the front, onto the next one down. */
export interface Drop {
  /** Where the middle of the edge goes in, at the back of the step, and which way is down (radians). */
  x: number;
  z: number;
  yaw: number;
  /** How far behind that the step begins, and how far on it ends (m). */
  backM: number;
  longM: number;
  /** How much higher the step behind that is, which the back of the blade has to stay clear of (m). */
  riseM: number;
  /** How wide it clears (m), and how high the step is. */
  w: number;
  y: number;
  /** How far the edge has gone (m), and how much has gone over the front (m³), in all and since that was last said. */
  wentM: number;
  over: number;
  untold: number;
}

/** This much lower is a step down, and not just a bump (m). */
const STEP_M = 0.05;
/** They face down a step if they look no further round than this from straight down it (radians). */
const DOWN = Math.PI / 4;
/** How finely the ground ahead gets looked over (m). */
const LOOK_M = 0.02;
/** Within this far of their feet there's no room to get a blade in (m). */
const TOES_M = 0.12;
/** With a wall this close at their back, nobody could ever get a blade in behind them, so what lies there goes along (m). */
const BACK_M = 0.5;
/** How far past the front of the step the blade ends up, so nothing's left on the lip (m). */
const LIP_M = 0.035;

/** The step a shovel would push clear from here, or null with none in reach that has any snow on it. Only ones lower than `under` (m). */
export function stepBelow(state: GameState, data: GameData, under = Infinity): Drop | null {
  const { shovel } = state.player;
  return shovel && !isPushed(data.tools.shovels[shovel]) ? findStep(state, data, under) : null;
}

/** How far ahead a pusher should come down for the first step going down that has snow on it, or null for none (m). */
export function stepAhead(state: GameState, data: GameData): number | null {
  const drop = findStep(state, data, Infinity);
  return drop && Math.max(TOES_M, aheadOf(state.player, drop));
}

function findStep(state: GameState, data: GameData, under: number): Drop | null {
  const { player: p, snow } = state;
  const { bladeW, bladeL } = bladeOf(state, data);
  if (!snow.stepped || matAt(data, p)) return null;
  const yaw = downFrom(p.yaw);
  const off = Math.atan2(Math.sin(p.yaw - yaw), Math.cos(p.yaw - yaw));
  const { steps } = data.tools;
  let crumbs: Drop | null = null;
  for (const step of treadsAhead(state, data, yaw)) {
    if (step.y > under - STEP_M) continue;
    // It goes where they look along the step, and never hangs over the end of it.
    const from = step.from;
    const mid = (Math.max(from, TOES_M) + step.to) / 2;
    const look = clamp(Math.tan(off) * mid, -steps.asideM, steps.asideM);
    const side = sides(
      state,
      yaw,
      (from + step.to) / 2,
      step.y,
      steps.asideM + bladeW / 2 + steps.trimM,
    );
    const at =
      side.right + side.left <= bladeW
        ? (side.right - side.left) / 2
        : clamp(look, bladeW / 2 - side.left, side.right - bladeW / 2);
    // A strip too thin to come back for, along a rail or the end of the step, goes with it.
    let [lo, hi] = [at - bladeW / 2, at + bladeW / 2];
    if (lo + side.left < steps.trimM) lo = -side.left;
    if (side.right - hi < steps.trimM) hi = side.right;
    const long = step.to - from;
    // There's no getting a blade in between their boots and the front of a step, unless it's all there is of it.
    if (from >= 0 && long < LOOK_M * 3) continue;
    const spot = (r: number, u: number): { x: number; z: number } => ({
      x: p.x + Math.sin(yaw) * r + Math.cos(yaw) * u,
      z: p.z - Math.cos(yaw) * r + Math.sin(yaw) * u,
    });
    const middle = (lo + hi) / 2;
    const c = spot(from + long / 2, middle);
    const across = Math.abs(Math.cos(yaw)) > 0.5;
    const box = { ...c, w: across ? hi - lo : long, d: across ? long : hi - lo };
    const covered = 1 - snow.measure([box], steps.leaveM).clear;
    if (covered < steps.worth) continue;
    // The blade comes down with room behind its edge, as far as there is any.
    const near = Math.min(Math.max(from, TOES_M), step.to - LOOK_M * 2);
    const into = near - from + Math.min((step.to - near) * 0.35, bladeL * 0.4);
    const drop = {
      ...spot(from + into, middle),
      yaw,
      backM: into,
      longM: long - into + LIP_M,
      riseM: step.riseM,
      w: hi - lo,
      y: step.y,
      wentM: 0,
      over: 0,
      untold: 0,
    };
    // The next one down goes first, if it's only crumbs on this one.
    if (covered >= steps.crumbs) return drop;
    crumbs ??= drop;
  }
  return crumbs;
}

/** The nearest way to look that's straight along or across a yard. Every step there is runs one way or the other. */
const downFrom = (yaw: number): number => Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2);

/** The steps going down that way from their feet, nearest first: how far off each starts and ends, and how high it is (m). */
function treadsAhead(
  { player: p, snow }: GameState,
  data: GameData,
  yaw: number,
): { from: number; to: number; y: number; riseM: number }[] {
  const level = (r: number): number | null => {
    const [x, z] = [p.x + Math.sin(yaw) * r, p.z - Math.cos(yaw) * r];
    return snow.holds(x, z) && !snow.blocked(x, z) ? snow.footing(x, z, 0, 0) : null;
  };
  const found: { from: number; to: number; y: number; riseM: number }[] = [];
  const feet = level(0);
  if (feet === null) return found;
  let y = feet;
  let from = TOES_M;
  for (let r = 0; r < BACK_M; r += LOOK_M) {
    const behind = level(-r);
    if (behind !== null && Math.abs(behind - y) < STEP_M) continue;
    // Off the back of it is no wall.
    if (behind === null || behind > y) from = -r;
    break;
  }
  for (let r = LOOK_M; r <= data.tools.steps.reachM && y > STEP_M; r += LOOK_M) {
    const now = level(r);
    if (now === null || now > y + STEP_M) break;
    if (now > y - STEP_M) continue;
    found.push({ from, to: r - LOOK_M / 2, y, riseM: (found.at(-1)?.y ?? y) - y });
    [y, from] = [now, r - LOOK_M / 2];
  }
  return found;
}

/** How far a step goes on to the left and the right of a spot ahead of their feet, `mostM` at the most (m). */
function sides(
  { player: p, snow }: GameState,
  yaw: number,
  r: number,
  y: number,
  mostM: number,
): { left: number; right: number } {
  const [x, z] = [p.x + Math.sin(yaw) * r, p.z - Math.cos(yaw) * r];
  const far = (way: -1 | 1): number => {
    let u = 0;
    for (; u < mostM; u += LOOK_M) {
      const [ax, az] = [x + Math.cos(yaw) * u * way, z + Math.sin(yaw) * u * way];
      if (snow.blocked(ax, az) || Math.abs(snow.footing(ax, az, 0, 0) - y) > STEP_M) break;
    }
    return u;
  };
  return { left: far(-1), right: far(1) };
}

/** The blade is put down at the back of a step, ready to push it clear. */
export function startDrop(state: GameState, drop: Drop): void {
  const p = state.player;
  p.scoop.drop = drop;
  p.scoop.reach = aheadOf(p, drop);
  p.scoop.bumped = false;
  state.job.started = true;
  p.digAt = { x: drop.x, y: state.snow.heightAt(drop.x, drop.z), z: drop.z };
}

/** How far ahead of their feet a spot is (m). */
const aheadOf = (p: Player, at: { x: number; z: number }): number =>
  (at.x - p.x) * Math.sin(p.yaw) - (at.z - p.z) * Math.cos(p.yaw);

/** Whether it got all the way to the front. */
export const pushedOff = (drop: Drop): boolean => drop.wentM >= drop.longM - 1e-6;

/** One tick of it. It always goes on to the end, so a tap does the whole step. Returns true once it's over. */
export function pushStep(state: GameState, data: GameData, dt: number): boolean {
  const { player: p, snow } = state;
  const { act, scoop: s } = p;
  const { drop } = s;
  if (!drop) return true;
  const { steps, bunchKg } = data.tools;
  const blade = bladeOf(state, data);
  const tool = p.shovel as ShovelId;
  const dir = { x: Math.sin(drop.yaw), z: -Math.cos(drop.yaw) };
  // Gone off, or turned right round, they've left it.
  const far = Math.hypot(p.digAt.x - p.x, p.digAt.z - p.z);
  const turned = Math.cos(p.yaw - drop.yaw) < Math.cos(DOWN + 0.5);
  if (far > steps.reachM + 0.3 || turned) return true;
  if (act.s < blade.plungeS) {
    p.digAt = { x: drop.x, y: snow.heightAt(drop.x, drop.z), z: drop.z };
    return false;
  }
  const first = !act.done;
  if (first) {
    act.done = true;
    p.digAt = { x: drop.x, y: drop.y, z: drop.z };
    state.events.push({ type: 'stab', ...p.digAt, tool });
  }
  const ease = Math.min(1, 0.35 + (act.s - blade.plungeS) * 7);
  const kg = snow.ahead(p.digAt, drop.yaw, drop.w, steps.feelM).m3 * snow.storm.kgPerM3;
  const drag = Math.min(steps.mostDrag, (kg / bunchKg) ** 1.5);
  const by = Math.min(drop.longM - drop.wentM, blade.pushMps * ease * (1 - drag) * dt);
  drop.wentM += by;
  const at = { x: drop.x + dir.x * drop.wentM, z: drop.z + dir.z * drop.wentM };
  const { moved, over } = snow.pushOff(
    at,
    drop.yaw,
    drop.w,
    // All there is behind the blade as it comes down, and after that whatever it slides over.
    Math.min(drop.backM + drop.wentM, first ? drop.backM : by + snow.cell * 1.2),
    { y: drop.y, aheadM: drop.longM - LIP_M - drop.wentM },
    steps.pile,
    () => state.rng.next(),
  );
  p.digAt = { ...at, y: drop.y };
  s.reach = aheadOf(p, at);
  s.pushed = drop.wentM;
  drop.over += over;
  drop.untold += over;
  if (moved > 1e-7) {
    const full = Math.min(1, kg / bunchKg);
    state.events.push({ type: 'cut', ...p.digAt, volume: moved, full, tool, bare: true, firm: 0 });
  } else if (by > 0.002) state.events.push({ type: 'scrape', ...p.digAt, tool });
  const done = pushedOff(drop);
  // It goes over in lumps, not a grain at a time.
  if (drop.untold > steps.tellM3 || (done && drop.untold > 1e-5)) {
    const lip = drop.longM - LIP_M;
    const [x, z] = [drop.x + dir.x * lip, drop.z + dir.z * lip];
    state.events.push({ type: 'spill', x, y: drop.y, z, volume: drop.untold, w: drop.w, dir });
    drop.untold = 0;
  }
  if (done) {
    state.events.push({ type: 'dropped', volume: drop.over, tool });
  }
  return done;
}
