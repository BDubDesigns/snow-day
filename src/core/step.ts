import type { GameData } from '../data';
import { stepBodies, stepSnowman } from './bodies';
import { stepCar } from './brush';
import { drive } from './drive';
import { stepGps } from './gps';
import { stepIce } from './ice';
import { stepJob } from './job';
import { stepLeavers } from './leaving';
import { stepNeighbors } from './neighbors';
import { handsOff, stepPark } from './parking';
import { rest, useHands, walk } from './player';
import { stepRoute } from './route';
import type { GameState, Input } from './state';
import { stepPlow } from './plow';
import { stepGearSale } from './gearSale';
import { stepDrift } from './drift';
import { stepThrower } from './thrower';
import { stepGarageDoor, stepStoreDoor } from './storeDoor';
import { stepStuck } from './stuckPiles';
import { stepFuse } from './toys';
import { stepTrunk } from './trunk';

/** One tick of the rules. */
export function tick(state: GameState, input: Input, data: GameData): void {
  const dt = data.timing.tickS;
  stepGarageDoor(state, data, input);
  if (!drive(state, data, input, dt)) {
    stepGearSale(state, data, input);
    stepTrunk(state, data, input);
    walk(state, data, input, dt);
    useHands(state, data, handsOff(state, input), dt);
  } else rest(state.player, data, dt);
  stepFuse(state, data, dt);
  stepPlow(state, data, input, dt);
  stepThrower(state, data, input, dt);
  stepStoreDoor(state, data, input, dt);
  stepStoreDoor(state, data, input, dt, 'home');
  stepCar(state, data);
  stepBodies(state, data, dt);
  stepSnowman(state, data, dt);
  stepIce(state, data, dt);
  state.snow.settle();
  for (const c of state.snow.crumbled) state.events.push({ type: 'rim', ...c });
  stepStuck(state, data);
  state.ticks++;
  stepJob(state, data, dt);
  stepNeighbors(state, data, dt);
  stepLeavers(state, data, dt);
  stepDrift(state, data, dt);
  stepPark(state, data, dt);
  stepRoute(state, data, input, dt);
  stepGps(state, data, dt);
  state.last = { ...input };
  state.elapsedS += dt;
}

/** Plays a frame's worth of whole ticks. The frame is clamped so a long hitch can't jump the game. */
export function step(state: GameState, input: Input, dtS: number, data: GameData): void {
  state.spareS += Math.min(Math.max(dtS, 0), data.timing.maxStepS);
  while (state.spareS >= data.timing.tickS) {
    state.spareS -= data.timing.tickS;
    tick(state, input, data);
  }
}
