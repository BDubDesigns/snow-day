import type { GameState } from '../core/state';
import { pushOut, solidBoxes } from '../core/world';
import type { GameData } from '../data';

/** How much open ground a friend gets in front of them to start on (m), and how far up the walk they'll go for it. */
const AHEAD_M = 1.6;
const FURTHER_M = 3;
const STEP_M = 0.25;

/**
 * Where a friend starts: right beside whoever's yard it is, looking the same way. When that would put a fence
 * in front of them, with the snow all on the other side of it, they start past it instead.
 */
export function friendStart(state: GameState, data: GameData): { x: number; z: number } {
  const { x, z, yaw } = state.player;
  const r = data.player.radiusM;
  const way = { x: Math.sin(yaw), z: -Math.cos(yaw) };
  const boxes = solidBoxes(data);
  const beside = { x: x + data.coop.friend.besideM, z };
  const on = (m: number) => ({ x: beside.x + way.x * m, z: beside.z + way.z * m });
  const open = ({ x: px, z: pz }: { x: number; z: number }): boolean =>
    boxes.every((b) => Math.abs(px - b.x) >= b.w / 2 + r || Math.abs(pz - b.z) >= b.d / 2 + r);
  for (let m = 0; m <= FURTHER_M; m += STEP_M) {
    let clear = true;
    for (let a = 0; a <= AHEAD_M && clear; a += 0.05) clear = open(on(m + a));
    if (clear) return pushOut(state, data, on(m).x, on(m).z, r);
  }
  return beside;
}
