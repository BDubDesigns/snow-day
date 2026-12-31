import { parkedOut, standing } from '../../src/core/drive';
import { atHouse } from '../../src/core/house';
import { newPlow } from '../../src/core/plow';
import { letOut, townOf } from '../../src/core/roam';
import { newRoute, startOut } from '../../src/core/route';
import { SnowField } from '../../src/core/snowField';
import { type GameState, IDLE, newGame } from '../../src/core/state';
import { step } from '../../src/core/step';
import { stormOf } from '../../src/core/storm';
import { newThrower } from '../../src/core/thrower';
import { type Spot, toYard } from '../../src/core/town';
import { unplowedFor } from '../../src/core/townSnow';
import type { GameData, RideId } from '../../src/data';
import type { GameView } from '../../src/view/gameView';

/** A road they plow, for its card: somebody a little way down it already, with a clean lane behind them. */
export interface RoadShot {
  /** Where they set off from and which way, in the town's own metres, and how far they've got since (m). */
  off: Spot & { yawDeg: number };
  goneM: number;
}

/** That road's morning, under this storm, played up to when the picture's taken. */
export function plowing(
  data: GameData,
  id: string,
  storm: string,
  { off, goneM }: RoadShot,
  draw: (at: GameData, state: GameState) => GameView,
): { state: GameState; view: GameView; spot: (at: number[]) => Spot & { y: number } } {
  const route = newRoute(data, id);
  const at = atHouse(data, route.route.house);
  const fell = stormOf(at, storm);
  const state = newGame(at, 'snow-day', new SnowField(at, fell));
  state.snow.fall(fell, false);
  const view = draw(at, state);
  const { needs } = route.route;
  const on = Object.keys(data[needs].mounts)[0] as RideId;
  // The way in to the loop's been dug by the time anybody plows it.
  const unplowed = unplowedFor(id === 'loop', id);
  letOut(state, at, townOf(data, unplowed));
  view.dawn(unplowed);
  state.motor = parkedOut(data, route.route.house, [on], true)[0] ?? null;
  if (needs === 'plow') state.plow = newPlow(data, on);
  else state.thrower = newThrower(data, on);
  state.route = route;
  state.job.off = true;
  startOut(state, route);
  state.motor = { ...standing(off, (off.yawDeg * Math.PI) / 180, on), on: true };
  const { town } = state;
  if (!town) throw new Error('There is no town');
  const gone = (): number =>
    Math.hypot((state.motor?.x ?? 0) - off.x, (state.motor?.z ?? 0) - off.z);
  // However deep it is, that's long enough.
  for (let t = 0; t < 60 && gone() < goneM; t += 1 / 60) {
    step(state, { ...IDLE, gas: 0.75 }, 1 / 60 + 1e-6, at);
    view.react(state.events.splice(0));
    view.render(state, 1 / 60, false);
  }
  return {
    state,
    view,
    spot: ([x = 0, y = 0, z = 0]) => ({ ...toYard(town.place, { x, z }), y }),
  };
}
