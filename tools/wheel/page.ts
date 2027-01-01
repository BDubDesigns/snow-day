// Opened by take.mjs: takes the picture of each tool that goes on the wheel, from the game's own models.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadGameData, type ToolId } from '../../src/data';
import { BlowerView } from '../../src/view/gear/blower';
import { brushGeometry } from '../../src/view/gear/brush';
import { firecrackerGeometry } from '../../src/view/gear/firecracker';
import { Hand, SHAPES } from '../../src/view/gear/hand';
import { gearMaterial } from '../../src/view/gear/material';
import { saltGeometry } from '../../src/view/gear/salt';
import { shovelGeometry } from '../../src/view/gear/shovel';
import { noiseTexture } from '../../src/view/noise';

const RAD = Math.PI / 180;
const data = loadGameData();
const tools = Object.keys(data.controls.toolWheel.at) as ToolId[];

/** How each is turned to face the camera, in degrees, how much of the picture it fills, and how bright it is. */
const TURN: Record<ToolId, { x: number; y: number; z: number; fill?: number; light?: number }> = {
  red: { x: 52, y: 0, z: 38 },
  steel: { x: 52, y: 0, z: 38, light: 0.62 },
  pusher: { x: 60, y: 0, z: 40 },
  blower: { x: 14, y: -52, z: 0, fill: 0.94 },
  salt: { x: 14, y: -34, z: 12, fill: 0.86 },
  brush: { x: 34, y: 0, z: 40 },
  hands: { x: 68, y: 0, z: 14, fill: 0.96 },
  firecracker: { x: 24, y: 0, z: 40, fill: 0.92 },
};

const noise = noiseTexture();
const gear = gearMaterial(noise);

function model(id: ToolId): THREE.Object3D {
  if (id === 'blower') {
    const view = new BlowerView(data, gear);
    view.group.visible = true;
    return view.group;
  }
  if (id === 'hands') {
    const pair = new THREE.Group();
    for (const side of [1, -1] as const) {
      const hand = new Hand(side, gear);
      hand.shape(SHAPES.relaxed, 1000, 1);
      hand.mesh.matrixAutoUpdate = true;
      hand.mesh.position.set(-side * 0.046, side * 0.02, side * 0.016);
      hand.mesh.rotation.y = side * 0.22;
      pair.add(hand.mesh);
    }
    return pair;
  }
  const g =
    id === 'salt'
      ? saltGeometry()
      : id === 'brush'
        ? brushGeometry(data)
        : id === 'firecracker'
          ? firecrackerGeometry()
          : shovelGeometry(id, data);
  // Off the shelf, with no snow stuck to it.
  const surface = g.getAttribute('aGear');
  for (let i = 0; i < surface.count; i++) surface.setY(i, -1);
  return new THREE.Mesh(g, gear);
}

/** One tool as a WebP data URL, `px` across, with nothing behind it. */
function take(id: ToolId, { px, quality }: { px: number; quality: number }): string {
  const BIG = 4;
  const { x, y, z, fill = 0.94, light = 0.92 } = TURN[id];
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(px * BIG, px * BIG, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = light;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(
    new RoomEnvironment(),
    0.03,
  ).texture;
  gear.envMapIntensity = 0.5;
  const sun = new THREE.DirectionalLight(0xfff4e4, 2.1);
  sun.position.set(-2, 3.2, 3);
  scene.add(sun, new THREE.HemisphereLight(0xdfeaff, 0x9fb2d6, 0.7));

  const turned = new THREE.Group();
  turned.add(model(id));
  turned.children[0]?.rotation.set(x * RAD, y * RAD, 0, 'XYZ');
  const tilt = new THREE.Group();
  tilt.add(turned);
  tilt.rotation.z = z * RAD;
  scene.add(tilt);
  scene.updateMatrixWorld(true);
  // Every corner of it, as the camera sees it, so it fills the picture whatever its shape.
  const box = new THREE.Box2();
  let near = 0;
  const v = new THREE.Vector3();
  tilt.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const p = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      if (o instanceof THREE.SkinnedMesh) o.getVertexPosition(i, v);
      else v.fromBufferAttribute(p, i);
      v.applyMatrix4(o.matrixWorld);
      box.expandByPoint(new THREE.Vector2(v.x, v.y));
      near = Math.max(near, Math.abs(v.z));
    }
  });
  const mid = box.getCenter(new THREE.Vector2());
  // On a round place, so it's the furthest corner that has to fit.
  const size = box.getSize(new THREE.Vector2());
  const half = Math.max(size.x, size.y) / 2 / fill;
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, near * 2 + 4);
  camera.position.set(mid.x, mid.y, near + 2);
  renderer.render(scene, camera);
  const out = Object.assign(document.createElement('canvas'), { width: px, height: px });
  const pen = out.getContext('2d') as CanvasRenderingContext2D;
  pen.imageSmoothingQuality = 'high';
  // A shade of its own, so a pale one stands off the snow it's drawn on.
  Object.assign(pen, {
    shadowColor: 'rgb(23 51 92 / 50%)',
    shadowBlur: px * 0.022,
    shadowOffsetX: px * 0.006,
    shadowOffsetY: px * 0.012,
  });
  pen.drawImage(renderer.domElement, 0, 0, px, px);
  const url = out.toDataURL('image/webp', quality);
  renderer.dispose();
  return url;
}

Object.assign(globalThis, { wheel: { tools, take } });
