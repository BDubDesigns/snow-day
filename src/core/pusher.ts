import type { GameData, Tool } from '../data';
import { bladeOf } from './aim';
import { begin, fitBlade } from './player';
import type { GameState } from './state';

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

/** Where the middle of the edge is, `reach` ahead of the feet: up against a wall or the car, it stops short. */
function edgeAt(
  state: GameState,
  data: GameData,
  reach: number,
): { x: number; z: number; reach: number; step: number } {
  const p = state.player;
  const { bladeW } = bladeOf(state, data);
  const sin = Math.sin(p.yaw);
  const cos = Math.cos(p.yaw);
  const feet = lowAt(state, data, p);
  let up = false;
  for (let r = reach; ; r -= 0.03) {
    const at = { x: p.x + sin * r, z: p.z - cos * r };
    const open = [-0.5, -0.25, 0, 0.25, 0.5].every(
      (u) => !state.snow.blocked(at.x + cos * bladeW * u, at.z + sin * bladeW * u),
    );
    const fit = fitBlade(state, data, at, p.yaw);
    // It can be pushed off a step, and never up one.
    const step = lowAt(state, data, at) > feet + 0.05;
    up ||= step;
    if ((open && fit.back < 0.002 && !step) || r < 0.35)
      return { ...at, reach: r, step: up ? clamp((0.75 - r) / 0.35, 0, 1) : 0 };
  }
}

/** Puts the pusher down in front of them. */
export function startShove(state: GameState, data: GameData): void {
  const p = state.player;
  const { push } = pushOf(state, data);
  const at = edgeAt(state, data, push.nearM);
  p.shove = { reach: at.reach, kg: 0, strain: 0, stuck: false, moved: 0 };
  p.digAt = { x: at.x, y: state.snow.heightAt(at.x, at.z), z: at.z };
  state.job.started = true;
  begin(p, 'shove');
}

/** Sweeps along whatever the edge has reached, and feels how heavy the pile in front has got. */
function plough(state: GameState, data: GameData, reach: number, low: number): void {
  const p = state.player;
  const { tool, push } = pushOf(state, data);
  const { snow } = state;
  const at = edgeAt(state, data, reach);
  const went = (at.x - p.digAt.x) * Math.sin(p.yaw) - (at.z - p.digAt.z) * Math.cos(p.yaw);
  const aside = Math.hypot(at.x - p.digAt.x, at.z - p.digAt.z);
  p.shove.reach = at.reach;
  p.digAt = { x: at.x, y: low + lowAt(state, data, at), z: at.z };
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
          push.wall,
          () => state.rng.next(),
        )
      : 0;
  p.shove.moved += moved;
  const m3 = snow.volumeAhead(at, p.yaw, tool.bladeW, 0.6);
  p.shove.kg = m3 * snow.storm.kgPerM3;
  const strain = clamp((p.shove.kg / push.stallKg) ** push.hardness, 0, 1);
  // Eased, so the pace never stutters over a lump.
  p.shove.strain += (strain - p.shove.strain) * 0.2;
  // Up against a step, they slow to a stop.
  p.shove.strain = Math.max(p.shove.strain, at.step);
  const spot = { ...p.digAt, tool: 'pusher' };
  const full = Math.min(1, p.shove.strain);
  if (moved > 1e-5) {
    state.events.push({ type: 'cut', ...spot, volume: moved, full, bare: m3 < 0.02 });
  } else if (aside > 0.003) state.events.push({ type: 'scrape', ...spot });
  if (p.shove.strain > 0.93 && !p.shove.stuck && !at.step) {
    p.shove.stuck = true;
    state.events.push({ type: 'stuck' });
  }
}

/** One tick of pushing: down onto the ground, out to arm's length, then on as far as they walk. */
export function shove(state: GameState, data: GameData, held: boolean, dt: number): void {
  const p = state.player;
  const { tool } = pushOf(state, data);
  const { act } = p;
  if (act.s < tool.plungeS) {
    const at = edgeAt(state, data, p.shove.reach);
    p.digAt = { x: at.x, y: state.snow.heightAt(at.x, at.z), z: at.z };
    return;
  }
  if (!act.done) {
    act.done = true;
    state.events.push({
      type: 'stab',
      ...p.digAt,
      y: lowAt(state, data, p.digAt),
      tool: 'pusher',
    });
  }
  if (!held) {
    begin(p, 'heave');
    return;
  }
  const { push } = pushOf(state, data);
  const out = push.nearM + tool.strokeM;
  const pace = tool.pushMps * (1 - p.shove.strain) * dt;
  plough(state, data, Math.min(out, p.shove.reach + pace), 0);
}

/** Letting go: one last shove that sends the pile on a little, then the pusher comes up. */
export function heave(state: GameState, data: GameData, dt: number): void {
  const p = state.player;
  const { push, tool } = pushOf(state, data);
  const { act } = p;
  if (act.s < push.shoveS) {
    const pace = (push.shoveM / push.shoveS) * (1 - 0.6 * p.shove.strain) * dt;
    const t = act.s / push.shoveS;
    plough(state, data, p.shove.reach + pace, 0.05 * t * t);
    return;
  }
  if (!act.done) {
    act.done = true;
    const { x, z } = p.digAt;
    state.snow.pat({ x, z }, p.yaw, tool.bladeW, push.patM, push.patPack, push.patChurn);
    state.events.push({ type: 'shoved', ...p.digAt, volume: p.shove.moved });
    if (!state.job.done) state.job.liftedM3 += p.shove.kg / state.snow.storm.kgPerM3;
  }
  if (act.s >= push.doneS) begin(p, 'none');
}
