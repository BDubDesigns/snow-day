import * as THREE from 'three';
import { lineOn, type Tv } from '../../core/tv';
import { Rng } from '../../core/rng';
import type { GameData, Porch } from '../../data';
import { gearMaterial, METAL, PLASTIC, WOOL } from '../gear/material';
import { pine } from '../opening/bedside';
import { Body, ease } from '../people/body';
import { dress } from '../people/person';
import { Skeleton } from '../people/skeleton';

// What's on the TV: the weather guy, out in it, with the town behind him and tonight's low up beside him. It's a small picture
// of its own, drawn first and then put up on the screen in the room (livingRoom.ts), so it costs about what one neighbor does.

/** How many dots there are to it. It's a third of the way across a phone. */
const [W, H] = [640, 360];
const ASPECT = W / H;
const FLAKES = 70;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** Bundled up like everybody here, so there's no face to get wrong. Nobody's modelled on anybody. */
const WEARS: Pick<Porch, 'wears' | 'build'> = {
  wears: {
    coat: 0x9c2b22,
    hemM: 0.62,
    trousers: 0x24262f,
    boots: 0x2b2420,
    gloves: 0x26303d,
    scarf: 0xe0b23c,
    face: {
      kind: 'goggles',
      hat: 0x24405f,
      bobble: 0xe9edf2,
      lens: 0x3f5f86,
      rim: 0x1d1e22,
      strap: 0x24262c,
    },
  },
  build: { tall: 1, wide: 1.04, belly: 0.45, hair: 0x4a3a2c },
};

export class Broadcast {
  /** What to put on the screen. */
  readonly #target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 2 });
  readonly #scene = new THREE.Scene();
  readonly #cam = new THREE.PerspectiveCamera(24, ASPECT, 0.1, 40);
  readonly #over = new THREE.Scene();
  readonly #flat = new THREE.OrthographicCamera(-ASPECT, ASPECT, 1, -1, -1, 1);
  readonly #bones = new Skeleton();
  readonly #data: GameData;
  readonly #low: THREE.Mesh;
  readonly #banner: THREE.Mesh;
  readonly #flakes: THREE.InstancedMesh;
  readonly #falls: { x: number; y: number; z: number; mps: number; r: number }[] = [];
  readonly #throwaway: { dispose: () => void }[] = [this.#target];

  constructor(data: GameData, noise: THREE.Texture) {
    this.#data = data;
    const own = <T extends { dispose: () => void }>(it: T): T => {
      this.#throwaway.push(it);
      return it;
    };
    const behind = new THREE.Mesh(
      own(new THREE.PlaneGeometry(4.6, 4.6 / ASPECT)),
      own(new THREE.MeshBasicMaterial({ map: own(street()) })),
    );
    behind.position.set(0, 1.5, -3);
    const cloth = own(gearMaterial(noise));
    const geo = own(dress(this.#bones, WEARS as Porch));
    const him = new THREE.SkinnedMesh(geo, cloth);
    him.add(this.#bones.root);
    him.updateMatrixWorld(true);
    him.bind(new THREE.Skeleton(this.#bones.bones));
    him.frustumCulled = false;
    him.position.set(-0.22, 0, 0);
    him.rotation.y = 0.16;
    him.updateMatrixWorld(true);
    // The microphone goes wherever his hand does.
    const mic = new THREE.Mesh(own(microphone(this.#bones)), cloth);
    this.#mic = mic;
    this.#scene.add(behind, him, mic);
    const sun = new THREE.DirectionalLight(0xffd0a0, 2.6);
    sun.position.set(1.6, 1.2, 1.4);
    const back = new THREE.DirectionalLight(0x9fbcff, 1.5);
    back.position.set(-1.6, 1.4, -1);
    this.#scene.add(sun, back, new THREE.HemisphereLight(0xa9c2ef, 0xc9d3e6, 1.5));
    this.#him = him;

    this.#flakes = new THREE.InstancedMesh(
      own(new THREE.CircleGeometry(1, 6)),
      own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })),
      FLAKES,
    );
    this.#flakes.frustumCulled = false;
    const rng = new Rng('broadcast');
    for (let i = 0; i < FLAKES; i++) {
      const z = rng.range(-2.4, 1.1);
      const half = 0.25 * (2.45 - z);
      this.#falls.push({
        ...{ x: rng.range(-half, half) * ASPECT, y: rng.range(0, 1), z },
        ...{ mps: rng.range(0.35, 0.6), r: rng.range(0.004, 0.009) },
      });
    }
    this.#scene.add(this.#flakes);

    const { banner, low } = data.news;
    const put = (w: number, h: number, map: THREE.Texture): THREE.Mesh => {
      const mat = own(new THREE.MeshBasicMaterial({ map: own(map), transparent: true }));
      const mesh = new THREE.Mesh(own(new THREE.PlaneGeometry(w, h)), mat);
      this.#over.add(mesh);
      return mesh;
    };
    this.#banner = put(3.1, 0.52, lowerThird(banner));
    this.#low = put(0.92, 1.02, tonight(low));
  }
  readonly #him: THREE.Object3D;
  readonly #mic: THREE.Object3D;

  get picture(): THREE.Texture {
    return this.#target.texture;
  }

  /** Draws what's on right now. */
  draw(tv: Tv, renderer: THREE.WebGLRenderer): void {
    const { s } = tv;
    const { news } = this.#data;
    const on = lineOn(tv, this.#data);
    const lowFrom = news.lines.findIndex((l) => l.low);
    const lowAt = news.lines.slice(0, lowFrom).reduce((t, l) => t + l.s, news.beforeS);
    this.#stand(s, on >= 0, lowFrom >= 0 && on >= lowFrom ? s - lowAt : -1);
    const m = new THREE.Matrix4();
    this.#falls.forEach((f, i) => {
      const tall = 0.5 * (2.45 - f.z);
      const y = 1.5 + tall * ((((f.y - (f.mps * s) / tall) % 1) + 1) % 1) - tall / 2;
      this.#flakes.setMatrixAt(
        i,
        m.makeScale(f.r, f.r, 1).setPosition(f.x + 0.06 * Math.sin(s * 0.9 + i), y, f.z),
      );
    });
    this.#flakes.instanceMatrix.needsUpdate = true;
    // Whoever's holding the camera is cold too.
    this.#cam.position.set(0.02 * Math.sin(s * 0.7), 1.5 + 0.008 * Math.sin(s * 1.3), 2.45);
    this.#cam.lookAt(0.01 * Math.sin(s * 0.5), 1.46, 0);
    const slide = (t: number): number => ease(0, 0.5, t);
    this.#banner.position.set(-0.12 - 3.4 * (1 - slide(s - 0.5)), -0.7, 0);
    this.#low.position.set(1.14 + 1.4 * (1 - slide(s - lowAt)), 0.24, 0);

    const was = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.setRenderTarget(this.#target);
    renderer.autoClear = true;
    renderer.render(this.#scene, this.#cam);
    renderer.autoClear = false;
    renderer.render(this.#over, this.#flat);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(was);
  }

  /** How he stands: the microphone up, nodding along as he talks, and a hand out to the numbers when they come up. */
  #stand(s: number, talks: boolean, showing: number): void {
    const bones = this.#bones;
    bones.pose('idle', s);
    const talk = talks ? 1 : 0;
    const way = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    const beat = Math.sin(s * 5.1) * 0.5 + Math.sin(s * 8.3 + 1) * 0.35;
    const point = ease(0.1, 0.6, showing) * (1 - ease(3, 3.7, showing));
    bones.turn('spine_02', Y, 0.05 * Math.sin(s * 0.8) + 0.1 * point);
    bones.turn('Head', X, 0.05 + talk * 0.05 * beat).turn('Head', Y, -0.1 + 0.4 * point);
    bones.turn('Head', Z, 0.04 * Math.sin(s * 1.1));
    // His right, which is on the left of the picture.
    bones.aim('upperarm_r', 'lowerarm_r', way(-0.5, -1, 0.35), 1);
    bones.aim('lowerarm_r', 'hand_r', way(0.62, 0.72, 0.62), 1, way(0.6, -0.3, -0.5));
    bones.aim('hand_r', 'middle_01_r', way(0.75, 0.25, 0.5), 1, way(0.3, 0.2, -1));
    // The other hangs, lifts a little as he makes a point, and goes out to the side for the numbers.
    const lift = 0.3 + talk * 0.16 * Math.sin(s * 2.1);
    bones.aim('upperarm_l', 'lowerarm_l', way(0.42 + 0.35 * point, -1 + 0.25 * point, 0.2), 1);
    bones.aim(
      'lowerarm_l',
      'hand_l',
      way(0.1 + 0.9 * point, -0.9 + lift + 1.0 * point, 0.75 - 0.2 * point),
      1,
    );
    this.#him.updateMatrixWorld(true);
    const hand = bones.bone('hand_r').getWorldPosition(new THREE.Vector3());
    const head = bones.bone('Head').getWorldPosition(new THREE.Vector3());
    // From inside his fist up to just under the scarf.
    const to = head.add(way(0.035, -0.075, 0.2));
    const from = hand.add(way(0.055, -0.03, 0.045));
    this.#mic.position.copy(from);
    this.#mic.quaternion.setFromUnitVectors(Y, to.sub(from).normalize());
  }

  dispose(): void {
    for (const it of this.#throwaway) it.dispose();
    this.#flakes.dispose();
  }
}

/** A microphone standing on its own end, with the foam on top and the station's box round its neck. */
function microphone(bones: Skeleton): THREE.BufferGeometry {
  const b = new Body((name) => bones.id(name));
  const ring = (y: number, r: number, square = 1) => ({
    ...{ at: new THREE.Vector3(0, y, 0), x: X, z: Z, rx: r, rz: r, square },
    goes: [['pelvis', 1]] as const,
  });
  const black = { kind: METAL, colour: 0x17191d };
  b.loft(
    [-0.09, -0.088, 0.11].map((y, i) => ring(y, i ? 0.014 : 0.004)),
    12,
    black,
    { shut: [true, true] },
  );
  b.loft(
    [0.045, 0.046, 0.1, 0.101].map((y, i) => ring(y, i % 3 ? 0.034 : 0.012, 0.25)),
    16,
    { kind: PLASTIC, colour: 0x1f4f8f },
    { shut: [true, true] },
  );
  const foam = [0.1, 0.108, 0.125, 0.15, 0.175, 0.19, 0.197];
  b.loft(
    foam.map((y) => ring(y, 0.033 * Math.sqrt(Math.max(0.02, 1 - ((y - 0.149) / 0.0495) ** 2)))),
    16,
    { kind: WOOL, colour: 0x23262b },
    { shut: [true, true] },
  );
  const geo = b.geometry();
  geo.deleteAttribute('skinIndex');
  geo.deleteAttribute('skinWeight');
  return geo;
}

type Ink = CanvasRenderingContext2D;

function painted(w: number, h: number, paint: (ink: Ink) => void): THREE.Texture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const ink = canvas.getContext('2d');
  if (ink) paint(ink);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/** Main Street behind him, a little out of focus: storefronts, lamps still lit, and the hills with the first sun on them. */
function street(): THREE.Texture {
  const [w, h] = [1024, 576];
  const sharp = document.createElement('canvas');
  [sharp.width, sharp.height] = [w, h];
  const ink = sharp.getContext('2d');
  if (ink) {
    const rng = new Rng('mainstreet');
    const sky = ink.createLinearGradient(0, 0, 0, h * 0.6);
    for (const [at, colour] of [
      [0, '#5f86c4'],
      [0.55, '#b9b7cf'],
      [1, '#f6c79b'],
    ] as const)
      sky.addColorStop(at, colour);
    ink.fillStyle = sky;
    ink.fillRect(0, 0, w, h);
    for (const [base, tall, colour, off] of [
      [0.5, 0.2, '#8f9dc0', 0.6],
      [0.56, 0.13, '#6c7fa6', 2.4],
    ] as const) {
      ink.fillStyle = colour;
      ink.beginPath();
      ink.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) {
        const t = (x / w) * 7 + off;
        ink.lineTo(x, h * (base - tall * (0.5 + 0.3 * Math.sin(t) + 0.2 * Math.sin(t * 2.3))));
      }
      ink.lineTo(w, h);
      ink.fill();
    }
    for (let i = 0; i < 26; i++)
      pine(ink, rng.range(0, w), h * 0.6, h * rng.range(0.1, 0.2), '#3a4f66', '#b8c7dd', rng);
    // Both sides of the street, coming toward us.
    for (const side of [0, 1]) {
      for (let i = 0; i < 5; i++) {
        const near = (i + 1) / 5;
        const wide = w * (0.05 + 0.1 * near);
        const x0 = w * 0.42 * (1 - near ** 0.8) - (side ? 0 : w * 0.02);
        const x = side ? w - x0 - wide : x0;
        const top = h * (0.55 - 0.3 * near * rng.range(0.75, 1.05));
        const foot = h * (0.62 + 0.16 * near);
        ink.fillStyle = ['#7c4a3c', '#8d8271', '#5f6f7d', '#93604a', '#6d6255'][
          (i * 2 + side) % 5
        ] as string;
        ink.fillRect(x, top, wide, foot - top);
        ink.fillStyle = '#eef3fb';
        ink.fillRect(x - 3, top - 8 * near, wide + 6, 12 * near);
        // Shop windows, lit.
        ink.fillStyle = '#ffd89a';
        ink.fillRect(x + wide * 0.12, foot - (foot - top) * 0.36, wide * 0.5, (foot - top) * 0.22);
        ink.fillStyle = '#2d3a4c';
        ink.fillRect(x + wide * 0.7, foot - (foot - top) * 0.36, wide * 0.17, (foot - top) * 0.34);
        for (let j = 0; j < 2; j++) {
          ink.fillStyle = j === i % 2 ? '#ffcf87' : '#33445a';
          ink.fillRect(
            x + wide * (0.18 + 0.4 * j),
            top + (foot - top) * 0.18,
            wide * 0.2,
            (foot - top) * 0.18,
          );
        }
      }
    }
    const ground = ink.createLinearGradient(0, h * 0.62, 0, h);
    ground.addColorStop(0, '#dfe3f0');
    ground.addColorStop(1, '#b7c6e2');
    ink.fillStyle = ground;
    ink.beginPath();
    ink.moveTo(0, h * 0.78);
    ink.lineTo(w * 0.42, h * 0.62);
    ink.lineTo(w * 0.58, h * 0.62);
    ink.lineTo(w, h * 0.78);
    ink.lineTo(w, h);
    ink.lineTo(0, h);
    ink.fill();
    // Two ruts up the middle.
    ink.strokeStyle = '#9aabc9';
    for (const s of [-1, 1]) {
      ink.lineWidth = 26;
      ink.beginPath();
      ink.moveTo(w * (0.5 + s * 0.16), h);
      ink.lineTo(w * (0.5 + s * 0.012), h * 0.63);
      ink.stroke();
    }
  }
  return painted(w, h, (to) => {
    to.filter = 'blur(3px)';
    to.drawImage(sharp, -6, -6, w + 12, h + 12);
  });
}

const FACE = '"Arial Narrow", "Roboto Condensed", Arial, Helvetica, sans-serif';

/** Writes a line no wider than there's room for. */
function write(ink: Ink, text: string, x: number, y: number, px: number, wide: number): void {
  ink.font = `800 ${String(px)}px ${FACE}`;
  ink.fillText(text, x, y, wide);
}

/** The strip along the bottom of the picture. */
function lowerThird(of: { title: string; under: string; tag: string }): THREE.Texture {
  return painted(1240, 208, (ink) => {
    ink.fillStyle = '#c8342b';
    ink.fillRect(0, 0, 360, 56);
    ink.fillStyle = '#fff';
    ink.textBaseline = 'middle';
    write(ink, of.tag, 24, 30, 36, 312);
    const blue = ink.createLinearGradient(0, 56, 0, 208);
    blue.addColorStop(0, '#1d4680');
    blue.addColorStop(1, '#12305c');
    ink.fillStyle = blue;
    ink.fillRect(0, 56, 1240, 152);
    ink.fillStyle = '#f3c245';
    ink.fillRect(0, 56, 14, 152);
    ink.fillStyle = '#fff';
    write(ink, of.title, 44, 114, 84, 1160);
    ink.fillStyle = '#bcd4f6';
    write(ink, of.under, 46, 178, 38, 1160);
  });
}

/** How cold it's going to be, with a row of icicles along the top. */
function tonight(of: { title: string; temp: string }): THREE.Texture {
  return painted(460, 510, (ink) => {
    const blue = ink.createLinearGradient(0, 0, 0, 510);
    blue.addColorStop(0, '#2a62ab');
    blue.addColorStop(1, '#12305c');
    ink.fillStyle = blue;
    ink.beginPath();
    ink.roundRect(0, 0, 460, 510, 26);
    ink.fill();
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    const rng = new Rng('icicles');
    ink.fillStyle = '#dff0ff';
    for (let x = 24; x < 430; x += 34) {
      const tall = rng.range(24, 74);
      ink.beginPath();
      ink.moveTo(x, 0);
      ink.quadraticCurveTo(x + 9, tall * 0.5, x + 14, tall);
      ink.quadraticCurveTo(x + 19, tall * 0.5, x + 29, 0);
      ink.fill();
    }
    ink.fillStyle = '#ffffff';
    write(ink, of.title, 230, 142, 68, 400);
    write(ink, of.temp, 246, 330, 290, 420);
  });
}
