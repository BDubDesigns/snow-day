// The old pickup by itself, all the way round, as big as the picture. node truck.mjs [phone|pc]
import * as THREE from 'three';
import { createCanvas } from 'gl';
import { writeFileSync } from 'node:fs';
import { atHouse } from '../../src/core/house';
import { loadGameData } from '../../src/data';
import { surroundings } from '../../src/view/car/paint';
import { noiseTexture } from '../../src/view/noise';
import { RideView } from '../../src/view/rideView';
import { dressSky, makeSky } from '../../src/view/sky';

const data = atHouse(loadGameData(), 'hall');
const [w, h] = [1100, 640];
const canvas = createCanvas(w, h) as unknown as HTMLCanvasElement;
const gl = canvas.getContext('webgl2') as WebGL2RenderingContext;
const r = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
r.setSize(w, h, false);
r.toneMapping = THREE.ACESFilmicToneMapping;
r.toneMappingExposure = data.look.exposure;
const noise = noiseTexture();
const taker = new THREE.PMREMGenerator(r);
const scene = new THREE.Scene();
const { look } = data;
const [sky, dome] = [makeSky(noise), makeSky(noise)];
for (const s of [sky, dome]) dressSky(s, look);
const env = taker.fromScene(surroundings(sky), 0.004, 0.1, 500).texture;
scene.add(dome);
const sun = new THREE.DirectionalLight(look.sun.colour, look.sun.strength);
sun.position.set(look.sun.x, look.sun.y, look.sun.z).multiplyScalar(30);
scene.add(
  sun,
  new THREE.HemisphereLight(look.ambient.sky, look.ambient.ground, look.ambient.strength),
);
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(60, 40).rotateX(-Math.PI / 2),
  new THREE.MeshLambertMaterial({ color: 0xc9d4e6 }),
);
scene.add(floor);
const ride = new RideView(data, 'truck', noise);
ride.setLook(look, env);
ride.forSale(true);
scene.add(ride.group);
const cam = new THREE.PerspectiveCamera(38, w / h, 0.05, 900);
const shot = (
  name: string,
  from: [number, number, number],
  to: [number, number, number],
  fov = 38,
) => {
  cam.fov = fov;
  cam.position.set(...from);
  cam.lookAt(...to);
  cam.updateProjectionMatrix();
  r.render(scene, cam);
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  writeFileSync(`/tmp/shots/truck-${name}.${w}x${h}.raw`, px);
  console.log(name, r.info.render.triangles, r.info.render.calls);
};
shot('1front', [4.6, 1.65, 6.4], [0, 0.85, 0.1]);
shot('2side', [8.4, 1.5, 0], [0, 0.85, 0]);
shot('3back', [-4.4, 1.9, -6.6], [0, 0.8, -0.2]);
shot('4far-side', [-8.4, 1.5, 0.4], [0, 0.85, 0]);
shot('5nose', [0.6, 1.4, 6.6], [0, 0.85, 0], 34);
shot('6bed', [1.9, 2.6, -4.4], [0, 0.9, -1], 45);
shot('7door', [3, 1.65, 1.2], [0.6, 1.05, 0.2], 50);
shot('8high', [5, 4.4, 5.4], [0, 0.6, 0]);
// Its corners, up close.
shot('9front-corner', [3.1, 1.75, 4.6], [0.7, 0.9, 2.1], 40);
shot('back-corner', [2.9, 1.8, -4.4], [0.6, 0.85, -2.0], 40);
shot('cab', [3.2, 2.3, 2.6], [0.2, 1.4, 0], 40);
shot('brow', [1.5, 1.6, 3.6], [0.75, 1.0, 2.45], 34);
shot('roof', [2.2, 2.5, -2.2], [0.5, 1.6, -0.4], 40);
