import type { GameState } from '../core/state';
import { seen } from './rideView';

/** How little of anything has to change for the sun's shadow of what they drive to want drawing again (m, radians). */
const LEAST = 1e-3;

/**
 * Tells when what they drive, or what's on the front of it, isn't how it was the last time its shadow was drawn. It's
 * held against then, not against the frame before, so creeping along counts too. It goes by where it's drawn, since a
 * screen that's quicker than the rules has it moving between their ticks.
 */
export class RideShade {
  #was: number[] = [];

  moved(state: Pick<GameState, 'motor' | 'plow' | 'thrower' | 'spareS'>): boolean {
    const { motor: m, plow, thrower: t } = state;
    if (!m) return false;
    const { x, z, yaw } = seen(m, state.spareS);
    const now = [
      ...[x, z, yaw, m.y, m.pitch, m.roll, m.steer],
      ...[plow?.up ?? 0, plow?.angle ?? 0, t?.up ?? 0, t?.chute ?? 0],
    ];
    if (now.every((v, i) => Math.abs(v - (this.#was[i] ?? Infinity)) < LEAST)) return false;
    this.#was = now;
    return true;
  }
}
