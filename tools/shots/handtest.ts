import { writeFileSync } from 'node:fs';
import { createCanvas } from 'gl';
import * as THREE from 'three';
import { loadGameData } from '../../src/data';
import { Hand, SHAPES } from '../../src/view/gear/hand';
import { gearMaterial } from '../../src/view/gear/material';
import { Sleeve } from '../../src/view/gear/sleeve';
import { noiseTexture } from '../../src/view/noise';
import { dressSky, makeSky } from '../../src/view/sky';
const W = 1200,
  H = 700;
const data = loadGameData();
const canvas = createCanvas(W, H) as unknown as HTMLCanvasElement;
const gl = canvas.getContext('webgl2', { antialias: true }) as WebGL2RenderingContext;
const r = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
r.setSize(W, H, false);
r.toneMapping = THREE.ACESFilmicToneMapping;
r.toneMappingExposure = 1.02;
const noise = noiseTexture();
const sky = new THREE.Scene();
const dome = makeSky(noise);
dressSky(dome, data);
sky.add(dome);
const env = new THREE.PMREMGenerator(r).fromScene(sky, 0, 0.1, 100).texture;
const mat = gearMaterial(noise);
const smat = gearMaterial(noise);
mat.envMap = smat.envMap = env;
smat.defines = { GEAR_REST: '' };
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc9d6ea);
const sun = new THREE.DirectionalLight(data.look.sun.colour, data.look.sun.strength);
sun.position.set(-0.66, 0.6, 0.6);
scene.add(sun);
scene.add(
  new THREE.HemisphereLight(
    data.look.ambient.sky,
    data.look.ambient.ground,
    data.look.ambient.strength,
  ),
);
const cam = new THREE.PerspectiveCamera(40, W / H, 0.01, 10);
cam.position.set(0, 0.5, 0.75);
cam.lookAt(0, 0, 0);
const names = Object.keys(SHAPES) as (keyof typeof SHAPES)[];
names.forEach((n, i) => {
  for (const s of [0, 1]) {
    const h = new Hand(i % 2 ? 1 : 1, mat);
    h.shape(SHAPES[n], 1e6, 1);
    const at = new THREE.Vector3(-0.42 + i * 0.17, 0, s ? 0.24 : -0.08);
    const back = new THREE.Vector3(0.0, 0, 1);
    h.place(at, back, new THREE.Vector3(0, s ? -1 : 1, 0));
    scene.add(h.mesh);
    if (s === 0 && i > 3) {
      const sl = new Sleeve(1, smat, 0x1f3a5f);
      sl.bend(
        at,
        back,
        at.clone().add(new THREE.Vector3(0.03, -0.02, 0.24)),
        at.clone().add(new THREE.Vector3(0.02, 0.1, 0.45)),
        new THREE.Vector3(0, 1, 0),
      );
      scene.add(sl.mesh);
    }
  }
});
r.render(scene, cam);
const px = new Uint8Array(W * H * 4);
gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
writeFileSync(`/tmp/shots/handtest.${W}x${H}.raw`, px);
