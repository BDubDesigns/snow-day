// How long each part of setting a yard up takes, and how much there is to draw. node setup.mjs <house>
import * as THREE from 'three';
import { createCanvas } from 'gl';
import { atHouse } from '../../src/core/house';
import { newGame } from '../../src/core/state';
import { SnowField } from '../../src/core/snowField';
import { CarSnow } from '../../src/core/carSnow';
import { stormOf } from '../../src/core/storm';
import { placeOf } from '../../src/core/town';
import { loadGameData } from '../../src/data';
import { GameView } from '../../src/view/gameView';
import { SnowMesh } from '../../src/view/snowMesh';
import { SnowmanView } from '../../src/view/snowmanView';
import { TownView } from '../../src/view/townView';
import { CarView } from '../../src/view/car/carView';
import { buildYard } from '../../src/view/yardProps';
import { noiseTexture } from '../../src/view/noise';
import { propMaterial } from '../../src/view/propKit';

const data = loadGameData();
const time = <T>(name: string, f: () => T): T => {
  let out = f();
  const t: number[] = [];
  for (let i = 0; i < 3; i++) {
    const a = performance.now();
    out = f();
    t.push(performance.now() - a);
  }
  console.log(name.padEnd(26), Math.min(...t).toFixed(0), 'ms');
  return out;
};
const tris = (o: THREE.Object3D): string => {
  let n = 0;
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const g = m.geometry as THREE.BufferGeometry;
    n += (g.index?.count ?? g.getAttribute('position').count) / 3;
  });
  return `${Math.round(n / 1000)}k triangles`;
};
for (const id of process.argv.slice(2)) {
  console.log(id);
  const at = atHouse(data, id);
  const storm = stormOf(at, 'fresh');
  const field = time('SnowField', () => new SnowField(at, storm));
  const car = time('CarSnow', () => new CarSnow(at, storm));
  time('newGame', () => newGame(at, 'x', field, car));
  const noise = noiseTexture();
  const ride = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const mesh = time(
    'SnowMesh',
    () => new SnowMesh(field, at, noise, ride, ride, 3, placeOf(at, id)),
  );
  console.log(mesh.group.children.map((c) => tris(c)).join(', '));
  const y = time('buildYard', () => buildYard(at));
  console.log(tris(new THREE.Mesh(y.solid)), tris(new THREE.Mesh(y.lit)));
  const f = time('buildYard far', () => buildYard(at, true));
  console.log(tris(new THREE.Mesh(f.solid)));
  const prop = propMaterial(noise);
  console.log(tris(time('Snowman', () => new SnowmanView(at, prop)).group));
  const gl = createCanvas(200, 100) as unknown as HTMLCanvasElement;
  const ctx = gl.getContext('webgl2') as WebGL2RenderingContext;
  const state = newGame(at, 'x', field, car);
  const view = new GameView(gl, at, state, data.look.tiers.phone, ctx);
  time('view.move', () => {
    view.move(state, at);
  });
  const r = new THREE.WebGLRenderer({ canvas: gl, context: ctx });
  console.log(tris(time('CarView', () => new CarView(car, at, r, noise, prop)).group));
}
time('TownView', () => new TownView(data, data.look.tiers.phone, () => new THREE.MeshBasicMaterial()));
