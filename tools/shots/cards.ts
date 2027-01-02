// The pictures on Career's job cards, the same as tools/cards takes them, for a machine with no Chromium.
// node cards.mjs <house> [storm], then tools/shots/png.py.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createCanvas } from 'gl';
import { walkLegs } from '../../src/core/ground';
import { atHouse } from '../../src/core/house';
import { SnowField } from '../../src/core/snowField';
import { type GameState, newGame } from '../../src/core/state';
import { stormOf } from '../../src/core/storm';
import { type GameData, loadGameData } from '../../src/data';
import { GameView } from '../../src/view/gameView';
import { withLeavers } from '../cards/leaving';
import { plowing } from '../cards/road';
import { VIEWS, yardOf } from '../cards/views';

const [house = 'short', only] = process.argv.slice(2);
const [w, h] = [1200, 640];
const data = loadGameData();
const seen = VIEWS[house];
if (!seen) throw new Error(`Say where to stand for "${house}"`);
const storms = Object.keys(data.career.weather.pays).filter((s) => !only || s === only);
mkdirSync('/tmp/shots', { recursive: true });
const canvas = createCanvas(w, h) as unknown as HTMLCanvasElement;
const gl = canvas.getContext('webgl2', { antialias: true }) as WebGL2RenderingContext;
const draw = (at: GameData, state: GameState): GameView => {
  const view = new GameView(canvas, at, state, data.look.tiers.pc, gl);
  view.resize(w, h, 1);
  return view;
};
type Shot = ReturnType<typeof plowing> & { storm: string };
/** A yard's one scene does for every storm, cleared again after each. A road is played afresh for the one it's asked for. */
function* shots(): Generator<Shot> {
  if (seen?.plows) {
    if (storms.length > 1) throw new Error('Say which storm: this machine only keeps one scene');
    for (const storm of storms) yield { ...plowing(data, house, storm, seen.plows, draw), storm };
    return;
  }
  const { house: yard, which } = yardOf(house);
  const at = atHouse(data, yard);
  const state = newGame(at, 'snow-day', new SnowField(at, stormOf(at, storms[0])));
  const view = draw(at, state);
  withLeavers(yard, at, state, view);
  for (const storm of storms) {
    state.snow.fall(stormOf(at, storm), false);
    state.car.fall(stormOf(at, storm));
    const { area } = at.jobs[which] ?? at.jobs[0];
    for (const part of area === 'path' ? walkLegs(at.yard) : [at.yard[area]]) state.snow.wipe(part);
    yield { state, view, spot: ([x = 0, y = 0, z = 0]) => ({ x, y, z }), storm };
  }
}
for (const { state, view, spot, storm } of shots())
  for (const hour of data.career.parts) {
    view.setHour(hour);
    view.still(state, spot(seen.from), spot(seen.to), seen.fovDeg);
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    writeFileSync(`/tmp/shots/card-${house}-${storm}-${hour}.${w}x${h}.raw`, px);
  }
