// The picture on the map: the town from straight above, taken from the game itself in squares and put
// together by tools/shots/map.py. node map.mjs
import { writeFileSync } from 'node:fs';
import { createCanvas } from 'gl';
import { farmland } from '../../src/core/farms';
import { atHouse } from '../../src/core/house';
import { SnowField } from '../../src/core/snowField';
import { newGame } from '../../src/core/state';
import { placeOf, toYard } from '../../src/core/town';
import { loadGameData } from '../../src/data';
import { GameView } from '../../src/view/gameView';

const PX = 420;
/** High enough up that nothing leans, and near enough to be drawn (m). */
const UP_M = 330;
const data = structuredClone(loadGameData());
const { map } = data.town;
// Everything's to be seen from up there, with no haze in between.
Object.assign(data.look.fog, { nearM: 5000, farM: 6000 });
for (const s of data.storms) if (s.look.fog) Object.assign(s.look.fog, { nearM: 5000, farM: 6000 });
data.town.seenM = 700;
const pc = data.look.tiers.pc;
// The stalks only stand up round whoever's there, so from here they'd be a dot in the middle of each square.
const tier = { ...pc, farPines: 6000, maxPixelRatio: 1, farm: { ...pc.farm, stubbleM: 0.5 } };
// Its house faces south, so its metres run the same way as the town's.
const at = atHouse(data, 'single');
const canvas = createCanvas(PX, PX) as unknown as HTMLCanvasElement;
const gl = canvas.getContext('webgl2', { antialias: true }) as WebGL2RenderingContext;
const state = newGame(at, 'map', new SnowField(at));
const view = new GameView(canvas, at, state, tier, gl);
view.resize(PX, PX, 1);
const place = placeOf(data, 'single');
const across = 5;
const side = map.sideM / across;
const fov = (2 * Math.atan(side / 2 / UP_M) * 180) / Math.PI;
for (let j = 0; j < across; j++)
  for (let i = 0; i < across; i++) {
    const mid = toYard(place, { x: map.minX + (i + 0.5) * side, z: map.minZ + (j + 0.5) * side });
    view.still(state, { ...mid, y: UP_M }, { ...mid, y: 0, z: mid.z - 0.01 }, fov);
    const px = new Uint8Array(PX * PX * 4);
    gl.readPixels(0, 0, PX, PX, gl.RGBA, gl.UNSIGNED_BYTE, px);
    writeFileSync(`/tmp/shots/map-${String(i)}-${String(j)}.${String(PX)}x${String(PX)}.raw`, px);
  }
// The roads are as white as everything else from up here, so they get a tint on top.
const shares = (all: number[][]): number[][] =>
  all.map(([x0 = 0, z0 = 0, x1 = 0, z1 = 0]) =>
    [x0 - map.minX, z0 - map.minZ, x1 - map.minX, z1 - map.minZ].map((v) => v / map.sideM),
  );
const roads = data.town.streets
  .filter((s) => !s.snowed)
  .map(({ runs, at: mid, from, to, halfM }) =>
    runs === 'east' ? [from, mid - halfM, to, mid + halfM] : [mid - halfM, from, mid + halfM, to],
  );
writeFileSync('/tmp/shots/map-roads.json', JSON.stringify(shares(roads)));
const fences = farmland(data.town)
  .panels.filter((p) => p.long)
  .map(({ x, z, alongX, long }) => (alongX ? [x, z, x + long, z] : [x, z, x, z + long]));
writeFileSync('/tmp/shots/map-fences.json', JSON.stringify(shares(fences)));
