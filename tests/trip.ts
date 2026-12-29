import { standing } from '../src/core/drive';
import { atHouse } from '../src/core/house';
import { letOut, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { type GameState, IDLE, type Input, newGame } from '../src/core/state';
import { step } from '../src/core/step';
import { stormOf } from '../src/core/storm';
import type { RideId } from '../src/data';
import { data } from './play';

export const town = townOf(data);
const TICK = data.timing.tickS + 1e-6;
/** One mile an hour, in m/s. */
export const MPS = 0.44704;

/** A morning in the town with their car somewhere in it, or something else to drive, and them at the wheel. */
export class Trip {
  readonly state: GameState;
  at = atHouse(data, 'hall');

  constructor(x: number, z: number, yawDeg: number, storm = 'fresh', is: RideId = 'car') {
    const field = new SnowField(this.at, stormOf(this.at, storm));
    this.state = newGame(this.at, 'drive', field);
    letOut(this.state, this.at, town);
    this.state.motor = standing({ x, z }, (yawDeg * Math.PI) / 180, is);
    this.state.motor.on = true;
  }

  get car(): NonNullable<GameState['motor']> {
    if (!this.state.motor) throw new Error('No car');
    return this.state.motor;
  }

  get speed(): number {
    return Math.hypot(this.car.vx, this.car.vz);
  }

  go(s: number, input: Partial<Input>, each?: () => void): this {
    for (let t = 0; t < s; t += data.timing.tickS) {
      step(this.state, { ...IDLE, ...input }, TICK, this.at);
      each?.();
    }
    return this;
  }

  /** Drives by looking down the road, the way a person does. Returns how long it took (s). */
  follow(stops: readonly (readonly [number, number])[], mps: number): number {
    let s = 0;
    for (const [x, z] of stops) {
      while (Math.hypot(x - this.car.x, z - this.car.z) > 7) {
        const to = Math.atan2(x - this.car.x, -(z - this.car.z));
        const off = Math.atan2(Math.sin(to - this.car.yaw), Math.cos(to - this.car.yaw));
        const want = Math.abs(off) > 0.5 ? 6 : mps;
        const near = Math.hypot(x - this.car.x, z - this.car.z);
        const gas = this.speed > Math.min(want, 5 + near * 0.4) ? -0.7 : 1;
        this.go(0.05, { gas, moveX: Math.max(-1, Math.min(1, off * 2.5)) });
        s += 0.05;
        if (s > 240) throw new Error(`Never got to ${String(x)}, ${String(z)}`);
      }
    }
    return s;
  }
}
