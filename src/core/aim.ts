import type { GameData, Tool } from '../data';
import type { GameState } from './state';
import { stepAhead, stepBelow } from './treads';
import { openWay } from './world';

export interface Vec {
  x: number;
  y: number;
  z: number;
}

/** Where the eyes are. */
export function eyeOf(state: GameState, data: GameData): Vec {
  const p = state.player;
  return { x: p.x, y: p.y + p.up + data.player.eyeM, z: p.z };
}

/** The way a yaw and pitch look. Yaw 0 is north (−z), and turning right goes east (+x). */
export function lookDir(yaw: number, pitch: number): Vec {
  const c = Math.cos(pitch);
  return { x: Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
}

/** The height of whatever a throw would land on: the yard's snow, or the car standing on it. */
export function landingAt(state: GameState, x: number, z: number): number {
  const { car, snow } = state;
  return Math.max(snow.heightAt(x, z), car.surface(x - car.shape.x, z - car.shape.z));
}

/**
 * How far ahead of the feet a blade can go, up to `far` (m), before there's something solid in between. So it never
 * goes in through a fence, a hedge or a tree they're standing right up against, to work on the far side of it.
 */
export function wayTo(
  snow: GameState['snow'],
  p: { x: number; z: number },
  yaw: number,
  far: number,
): number {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  for (let r = 0; r < far; r += 0.03) {
    const [x, z] = [p.x + sin * r, p.z - cos * r];
    if (snow.holds(x, z) && snow.blocked(x, z)) return r;
  }
  return far;
}

/**
 * The spot of snow the player is looking at, kept between `near` and `far` metres from their feet.
 * Look at a spot in reach and that's the spot. Look past it, and it's as far that way as they can reach.
 */
export function aimAtSnow(
  state: GameState,
  data: GameData,
  near: number,
  far: number,
  throwing = false,
): Vec {
  const heightAt = (x: number, z: number): number =>
    throwing ? landingAt(state, x, z) : state.snow.heightAt(x, z);
  const p = state.player;
  const eye = eyeOf(state, data);
  const dir = lookDir(p.yaw, p.pitch);
  let reach = far;
  const flat = Math.hypot(dir.x, dir.z);
  if (dir.y < -0.02) {
    const stride = 0.05;
    for (let t = 0.2; t * flat <= far; t += stride) {
      const y = eye.y + dir.y * t;
      if (y <= heightAt(eye.x + dir.x * t, eye.z + dir.z * t)) {
        reach = t * flat;
        break;
      }
      if (t > 12) break;
    }
  }
  reach = Math.min(far, Math.max(near, reach));
  // Nothing they throw at the road goes further than the snow there does, or it'd be gone when it landed.
  if (throwing) reach = state.snow.reachOver(p, p.yaw, reach);
  const by = { x: Math.sin(p.yaw) * reach, z: -Math.cos(p.yaw) * reach };
  // Nor over a wall: up against one, it drops at the foot of it.
  const open = throwing ? openWay(data, p, { x: p.x + by.x, z: p.z + by.z }) : 1;
  const x = p.x + by.x * open;
  const z = p.z + by.z * open;
  return { x, y: heightAt(x, z), z };
}

/** Where the main button would act right now: a scoop, or where a load would land. Null for a throw. */
export function workSpot(state: GameState, data: GameData): (Vec & { r: number }) | null {
  const p = state.player;
  const t = data.tools;
  if (p.act.kind === 'wind' || p.ball) return null;
  if (p.act.kind === 'dig' || p.brush) return null;
  if (p.act.kind === 'toss') return { ...p.tossTo, r: t.clump.spreadM * 1.7 };
  if (p.load > 0) {
    return {
      ...aimAtSnow(state, data, t.toss.minM, tossReach(state, data), true),
      r: t.clump.spreadM * 1.7,
    };
  }
  if (p.act.kind === 'shove' || p.act.kind === 'heave') return null;
  if (p.shovel) {
    const { push, blow, bladeW } = t.shovels[p.shovel];
    // The snowblower's right there in front of them.
    if (blow) return null;
    // The pusher always goes down at the same distance, wherever they're looking, unless it's for a step.
    if (push) {
      const near = Math.min(push.nearM, stepAhead(state, data) ?? push.nearM);
      const x = p.x + Math.sin(p.yaw) * near;
      const z = p.z - Math.cos(p.yaw) * near;
      return { x, y: state.snow.heightAt(x, z), z, r: bladeW * 0.62 };
    }
    const drop = stepBelow(state, data);
    if (drop) {
      const half = (drop.longM - drop.backM) / 2;
      const [x, z] = [drop.x + Math.sin(drop.yaw) * half, drop.z - Math.cos(drop.yaw) * half];
      return { x, y: state.snow.heightAt(x, z), z, r: bladeW * 0.5 };
    }
    return {
      ...aimAtSnow(state, data, t.minReachM, t.reachM),
      r: t.shovels[p.shovel].bladeW * 0.75,
    };
  }
  return null;
}

/** Where the ball leaves the hand: out in front, just above and to the right of the eyes. */
export function releasePoint(state: GameState, data: GameData): Vec {
  const p = state.player;
  const { right, up, ahead } = data.throwing.handM;
  const eye = eyeOf(state, data);
  const d = lookDir(p.yaw, p.pitch);
  const u = lookDir(p.yaw, p.pitch + Math.PI / 2);
  return {
    x: eye.x + Math.cos(p.yaw) * right + u.x * up + d.x * ahead,
    y: eye.y + u.y * up + d.y * ahead,
    z: eye.z + Math.sin(p.yaw) * right + u.z * up + d.z * ahead,
  };
}

/** Whether a tool goes along the ground in front of them, and never lifts a load. */
export const isPushed = (tool: Tool): boolean => !!tool.push || !!tool.blow;

/** The tool doing the digging, in this snow: the shovel in hand, or the hands themselves. */
export function bladeOf(state: GameState, data: GameData): Tool {
  const { shovel } = state.player;
  const tool = shovel ? data.tools.shovels[shovel] : data.tools.hands;
  const { dig } = state.snow.storm;
  return {
    ...tool,
    biteM: tool.biteM * dig.bite,
    pushMps: tool.pushMps * dig.push,
    liftS: tool.liftS * dig.liftS,
    liftM3: tool.liftM3 * dig.lift,
  };
}

/** The farthest a load can be thrown, in this snow (m). */
export function tossReach(state: GameState, data: GameData): number {
  return data.tools.toss.reachM * state.snow.storm.toss.reach;
}
