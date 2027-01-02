// Single source of truth: every number, item, timing and piece of feel tuning lives in src/data.
// Code reads these; it never repeats them.

import { car } from './car';
import { career } from './career';
import { coop } from './coop';
import { drive } from './drive';
import { achievements, editions } from './editions';
import { garage } from './garage';
import { gps } from './gps';
import { graphics } from './graphics';
import { houses } from './houses';
import { ice } from './ice';
import { jobs } from './jobs';
import { leavers } from './leavers';
import { lessons } from './lessons';
import { logs } from './logs';
import { controls, look } from './look';
import { news } from './news';
import { opening } from './opening';
import { parking } from './parking';
import { people } from './people';
import { player, snowman, throwing, timing, tools } from './play';
import { plow } from './plow';
import { routes } from './routes';
import type { GameData, GameDataInput } from './schema';
import { saves } from './saves';
import { snow } from './snow';
import { store } from './store';
import { storms } from './storms';
import { tour } from './tour';
import { toys } from './toys';
import { town } from './town';
import { thrower } from './thrower';
import { tuning } from './tuning';
import { vehicles } from './vehicles';
import { parseGameData } from './validate';
import { street, yard } from './yard';

export * from './schema';
export { GameDataError, parseGameData } from './validate';

export const rawGameData: GameDataInput = {
  snow,
  storms,
  yard,
  street,
  town,
  houses,
  ice,
  car,
  player,
  tools,
  throwing,
  toys,
  snowman,
  jobs,
  routes,
  career,
  leavers,
  lessons,
  opening,
  news,
  people,
  editions,
  saves,
  achievements,
  store,
  garage,
  drive,
  plow,
  thrower,
  vehicles,
  tuning,
  timing,
  look,
  gps,
  parking,
  graphics,
  tour,
  controls,
  logs,
  coop,
};

/** The validated game data. Throws a GameDataError if anything in src/data is wrong. */
export function loadGameData(): GameData {
  return parseGameData(rawGameData);
}
