import * as THREE from 'three';
import type { GameState } from '../core/state';

/**
 * How the lumps in a pile move with the blade behind it. While somebody's pushing, every step the blade
 * takes is added up as one turn and one slide, and letting go leaves the pile's lumps where they are.
 */
export class Ride {
  /** The blade: its middle, and which way it goes (sine and cosine of its heading). */
  readonly blade = new THREE.Vector4(0, 1e4, 0, 1);
  /** From the ground to the lumps' own picture: the cosine and sine of a turn, and then a slide. */
  readonly turn = new THREE.Vector4(1, 0, 0, 0);
  #yaw = 0;
  #angle = 0;
  #on = false;

  /** Takes in where the blade has got to. Returns how far it pushed since the last time (m). */
  update(state: GameState): number {
    const { act, digAt, yaw } = state.player;
    const pushing = act.kind === 'shove' && act.done;
    const { blade, turn } = this;
    if (!pushing) {
      this.#on = false;
      return 0;
    }
    const from = { x: blade.x, z: blade.y };
    const went = (digAt.x - from.x) * Math.sin(yaw) - (digAt.z - from.z) * Math.cos(yaw);
    const moved = this.#on && went > 0;
    if (moved) {
      // The picture has to look the same from the blade as it did before: undo the step, then as it was.
      const back = this.#angle - (yaw - this.#yaw);
      const [c0, s0] = [Math.cos(this.#angle), Math.sin(this.#angle)];
      const [c1, s1] = [Math.cos(back), Math.sin(back)];
      turn.set(
        c1,
        s1,
        turn.z + (c0 * from.x - s0 * from.z) - (c1 * digAt.x - s1 * digAt.z),
        turn.w + (s0 * from.x + c0 * from.z) - (s1 * digAt.x + c1 * digAt.z),
      );
      this.#angle = back;
    }
    this.#on = true;
    this.#yaw = yaw;
    blade.set(digAt.x, digAt.z, Math.sin(yaw), Math.cos(yaw));
    return moved ? went : 0;
  }
}
