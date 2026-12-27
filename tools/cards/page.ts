// Opened by take.mjs: builds a neighbor's yard, clears what they pay for, and takes its picture from the street.
import { walkLegs } from '../../src/core/ground';
import { atHouse } from '../../src/core/house';
import { SnowField } from '../../src/core/snowField';
import { newGame } from '../../src/core/state';
import { stormOf } from '../../src/core/storm';
import { type Hour, loadGameData } from '../../src/data';
import { GameView } from '../../src/view/gameView';

/** Where the camera stands and what it looks at, in yard metres. */
const VIEWS: Record<string, { from: number[]; to: number[]; fovDeg: number }> = {
  single: { from: [1.2, 4.6, 13.2], to: [-1.7, 0.75, 1.6], fovDeg: 36 },
  short: { from: [-0.2, 4.8, 14.2], to: [-3.1, 0.8, -0.5], fovDeg: 38 },
  steps: { from: [2.4, 8.2, 12.6], to: [-3.4, 0.2, 0], fovDeg: 43 },
  drive: { from: [9.2, 4.4, 13.6], to: [5.6, 0.7, 0], fovDeg: 38 },
};
/** Drawn this many times too big and shrunk, for smooth edges. */
const BIG = 2;

const data = loadGameData();
const { neighbors, nights, parts } = data.career;
const point = ([x = 0, y = 0, z = 0]: number[]) => ({ x, y, z });

/** Every yard and snowfall Career can put on a card. */
const jobs = neighbors.flatMap(({ house }) =>
  [...new Set(nights.map((n) => n.storm))].map((storm) => ({ house, storm })),
);

/** One yard under one snowfall, at each part of the day. Names and WebP data URLs. */
function take(
  { house, storm }: { house: string; storm: string },
  { w, h, quality }: { w: number; h: number; quality: number },
): [string, string][] {
  const seen = VIEWS[house];
  if (!seen) throw new Error(`Say where to stand for "${house}": VIEWS in tools/cards/page.ts`);
  const at = atHouse(data, house);
  const state = newGame(at, 'snow-day', new SnowField(at, stormOf(at, storm)));
  const { area } = at.jobs[0];
  for (const part of area === 'path' ? walkLegs(at.yard) : [at.yard[area]]) state.snow.wipe(part);
  const canvas = document.createElement('canvas');
  const view = new GameView(canvas, at, state, data.look.tiers.pc);
  view.resize(w * BIG, h * BIG, 1);
  const card = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const pen = card.getContext('2d') as CanvasRenderingContext2D;
  pen.imageSmoothingQuality = 'high';
  return parts.map((hour: Hour) => {
    view.setHour(hour);
    view.still(state, point(seen.from), point(seen.to), seen.fovDeg);
    pen.drawImage(canvas, 0, 0, w, h);
    return [`${house}-${storm}-${hour}`, card.toDataURL('image/webp', quality)];
  });
}

Object.assign(globalThis, { cards: { jobs, take } });
