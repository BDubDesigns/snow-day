// Opened by take.mjs: builds a neighbor's yard, clears what they pay for, and takes its picture from the street.
import { walkLegs } from '../../src/core/ground';
import { atHouse } from '../../src/core/house';
import { SnowField } from '../../src/core/snowField';
import { type GameState, newGame } from '../../src/core/state';
import { stormOf } from '../../src/core/storm';
import { type GameData, type Hour, loadGameData, type StormId } from '../../src/data';
import { GameView } from '../../src/view/gameView';
import { pictureOf } from '../../src/view/cardPictures';
import { withLeavers } from './leaving';
import { plowing } from './road';
import { VIEWS, yardOf } from './views';

/** Drawn this many times too big and shrunk, for smooth edges. */
const BIG = 2;

const data = loadGameData();
const { neighbors, weather, parts } = data.career;

/** Every yard and snowfall Career can put on a card. */
const jobs = neighbors.flatMap((n) =>
  (Object.keys(weather.pays) as StormId[]).map((storm) => ({ house: pictureOf(n), storm })),
);

/** A yard with what they pay for cleared. */
function cleared(
  house: string,
  storm: string,
  draw: (at: GameData, state: GameState) => GameView,
): ReturnType<typeof plowing> {
  const { house: yard, which } = yardOf(house);
  const at = atHouse(data, yard);
  const state = newGame(at, 'snow-day', new SnowField(at, stormOf(at, storm)));
  const { area } = at.jobs[which] ?? at.jobs[0];
  for (const part of area === 'path' ? walkLegs(at.yard) : [at.yard[area]]) state.snow.wipe(part);
  const view = draw(at, state);
  withLeavers(yard, at, state, view);
  return { state, view, spot: ([x = 0, y = 0, z = 0]) => ({ x, y, z }) };
}

/** One yard under one snowfall, at each part of the day. Names and WebP data URLs. */
function take(
  { house, storm }: { house: string; storm: string },
  { w, h, quality }: { w: number; h: number; quality: number },
): [string, string][] {
  const seen = VIEWS[house];
  if (!seen) throw new Error(`Say where to stand for "${house}": VIEWS in tools/cards/views.ts`);
  const canvas = document.createElement('canvas');
  const draw = (at: GameData, state: GameState): GameView => {
    const view = new GameView(canvas, at, state, data.look.tiers.pc);
    view.resize(w * BIG, h * BIG, 1);
    return view;
  };
  const { state, view, spot } = seen.plows
    ? plowing(data, house, storm, seen.plows, draw)
    : cleared(house, storm, draw);
  const card = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const pen = card.getContext('2d') as CanvasRenderingContext2D;
  pen.imageSmoothingQuality = 'high';
  return parts.map((hour: Hour) => {
    view.setHour(hour);
    view.still(state, spot(seen.from), spot(seen.to), seen.fovDeg);
    pen.drawImage(canvas, 0, 0, w, h);
    return [`${house}-${storm}-${hour}`, card.toDataURL('image/webp', quality)];
  });
}

Object.assign(globalThis, { cards: { jobs, take } });
