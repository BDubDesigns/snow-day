// The pictures on Career's job cards, the same as tools/cards takes them, for a machine with no Chromium.
// node cards.mjs <house> [storm], then tools/shots/png.py.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createCanvas } from 'gl';
import { walkLegs } from '../../src/core/ground';
import { atHouse } from '../../src/core/house';
import { SnowField } from '../../src/core/snowField';
import { newGame } from '../../src/core/state';
import { stormOf } from '../../src/core/storm';
import { loadGameData } from '../../src/data';
import { GameView } from '../../src/view/gameView';
import { VIEWS } from '../cards/views';

const [house = 'short', only] = process.argv.slice(2);
const [w, h] = [1200, 640];
const data = loadGameData();
const point = ([x = 0, y = 0, z = 0]: number[]) => ({ x, y, z });
const seen = VIEWS[house];
if (!seen) throw new Error(`Say where to stand for "${house}"`);
const at = atHouse(data, house);
const storms = [...new Set(data.career.nights.map((n) => n.storm))];
mkdirSync('/tmp/shots', { recursive: true });
const canvas = createCanvas(w, h) as unknown as HTMLCanvasElement;
const gl = canvas.getContext('webgl2', { antialias: true }) as WebGL2RenderingContext;
const state = newGame(at, 'snow-day', new SnowField(at, stormOf(at, storms[0])));
const view = new GameView(canvas, at, state, data.look.tiers.pc, gl);
view.resize(w, h, 1);
for (const storm of storms.filter((s) => !only || s === only)) {
  state.snow.fall(stormOf(at, storm), false);
  state.car.fall(stormOf(at, storm));
  const { area } = at.jobs[0];
  for (const part of area === 'path' ? walkLegs(at.yard) : [at.yard[area]]) state.snow.wipe(part);
  for (const hour of data.career.parts) {
    view.setHour(hour);
    view.still(state, point(seen.from), point(seen.to), seen.fovDeg);
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    writeFileSync(`/tmp/shots/card-${house}-${storm}-${hour}.${w}x${h}.raw`, px);
  }
}
