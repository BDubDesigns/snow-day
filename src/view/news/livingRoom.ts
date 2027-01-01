import * as THREE from 'three';
import { runsFor, type Tv } from '../../core/tv';
import { Rng } from '../../core/rng';
import type { GameData } from '../../data';
import { ease } from '../people/body';
import { NOWHERE, pine } from '../opening/bedside';
import { Pieces } from '../propKit';
import { CLOTH, IRON, PAINT, roomMaterial, WOOD_X, WOOD_Y } from '../store/surface';
import { Broadcast } from './broadcast';

// First thing in the morning, feet up, with the weather on and the sun coming up outside. It's seen from the couch. y is up, and
// the wall with the TV on it is toward -z.

/** The TV's picture (m), and how high the middle of it is. */
const TV = { w: 1.42, h: 0.8, y: 1.1, z: -1.02 };
const WALL = -1.4;
/** The window beside it. */
const WIN = { x: 1.52, y: 1.3, w: 0.84, h: 1.12 };
/** The coffee table: its top, and where that is. */
const TABLE = { y: 0.48, z: 0.34, w: 1.5, d: 0.56 };
const ROOM_DEG = 40;

export class LivingRoom {
  readonly scene = new THREE.Scene();
  readonly fov = ROOM_DEG;
  readonly #data: GameData;
  readonly #on: Broadcast;
  readonly #screen: THREE.MeshBasicMaterial;
  readonly #glow: THREE.PointLight;
  readonly #dawn: THREE.DirectionalLight;
  readonly #fill: THREE.HemisphereLight;
  readonly #sky: THREE.MeshBasicMaterial;
  readonly #hills: THREE.MeshBasicMaterial;
  readonly #sun: THREE.Mesh;
  readonly #steam: THREE.Mesh[] = [];
  readonly #throwaway: { dispose: () => void }[] = [];

  constructor(data: GameData, noise: THREE.Texture) {
    this.#data = data;
    const { scene } = this;
    const own = <T extends { dispose: () => void }>(it: T): T => {
      this.#throwaway.push(it);
      return it;
    };
    this.#on = own(new Broadcast(data, noise));

    const p = new Pieces();
    room(p);
    furniture(p);
    feet(p);
    const solid = own(roomMaterial(noise, { room: { w: 9, h: 6, d: 9 }, solids: [NOWHERE] }));
    scene.add(new THREE.Mesh(own(p.geometry()), solid));

    this.#screen = own(new THREE.MeshBasicMaterial({ map: this.#on.picture }));
    const screen = new THREE.Mesh(own(new THREE.PlaneGeometry(TV.w, TV.h)), this.#screen);
    screen.position.set(0, TV.y, TV.z + 0.0262);
    scene.add(screen);

    // Out of the window there's the sky, the sun coming up, and then the hills in front of that.
    const pane = (w: number, h: number, z: number, mat: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(own(new THREE.PlaneGeometry(w, h)), mat);
      mesh.position.set(WIN.x + 0.14, WIN.y, WALL + z);
      scene.add(mesh);
      return mesh;
    };
    this.#sky = own(new THREE.MeshBasicMaterial({ map: own(sky()) }));
    pane(2.4, 2.4, -1, this.#sky);
    this.#sun = pane(
      1.5,
      1.5,
      -0.9,
      own(
        new THREE.MeshBasicMaterial({
          map: own(sunUp()),
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    this.#hills = own(new THREE.MeshBasicMaterial({ map: own(outside()), transparent: true }));
    pane(2.2, 2.2, -0.8, this.#hills);

    const puff = own(soft());
    for (let i = 0; i < 4; i++) {
      const mist = new THREE.Mesh(
        own(new THREE.PlaneGeometry(0.1, 0.13)),
        own(
          new THREE.MeshBasicMaterial({
            map: puff,
            transparent: true,
            depthWrite: false,
            color: 0xffead2,
          }),
        ),
      );
      this.#steam.push(mist);
      scene.add(mist);
    }

    this.#glow = new THREE.PointLight(0xbfd6ff, 1, 0, 1.6);
    this.#glow.position.set(0, TV.y, TV.z + 0.75);
    this.#dawn = new THREE.DirectionalLight(0xffb070, 1);
    this.#dawn.position.set(2.6, 1.5, -0.4);
    this.#fill = new THREE.HemisphereLight(0x6f86b8, 0x2a2018, 0.6);
    const lamp = new THREE.PointLight(0xffb469, 1.1, 0, 1.8);
    lamp.position.set(-1.32, 1.14, -0.86);
    scene.add(this.#glow, this.#dawn, this.#fill, lamp);
  }

  /** What's on, and how light it is out by now, and the eyes along with it. */
  update(tv: Tv, cam: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer | null): void {
    const { s, off } = tv;
    const along = Math.min(1, s / runsFor(this.#data));
    if (renderer && !off) this.#on.draw(tv, renderer);
    // It warms up for a moment first. Turned off, it's only dark glass.
    const bright = off ? 0 : ease(0, 0.5, s) * (0.96 + 0.04 * Math.sin(s * 11));
    this.#screen.color.setScalar(off ? 0.012 : 1.15 * bright);
    this.#glow.intensity = 1.5 * bright * (0.92 + 0.08 * Math.sin(s * 2.7) * Math.sin(s * 5.9));
    const up = ease(0, 1, along);
    this.#sky.color.setRGB(0.1 + 0.95 * up, 0.16 + 0.82 * up, 0.34 + 0.6 * up);
    this.#hills.color.setRGB(0.16 + 0.84 * up, 0.22 + 0.72 * up, 0.42 + 0.5 * up);
    this.#sun.position.y = WIN.y - 0.42 + 0.5 * up;
    (this.#sun.material as THREE.MeshBasicMaterial).opacity = ease(0.08, 0.6, along);
    this.#dawn.intensity = 0.15 + 3.2 * up;
    this.#dawn.color.setHSL(0.06 + 0.035 * up, 1, 0.68 + 0.06 * up);
    this.#fill.intensity = 0.5 + 2.1 * up;
    this.#fill.color.setHSL(0.61 - 0.54 * up, 0.34, 0.58 + 0.16 * up);

    this.#steam.forEach((mist, i) => {
      const t = (s * 0.28 + i / 4) % 1;
      mist.position.set(
        MUG.x + 0.018 * Math.sin(s * 0.9 + i * 2),
        TABLE.y + 0.12 + t * 0.17,
        MUG.z + 0.01,
      );
      mist.scale.setScalar(0.55 + 0.9 * t);
      (mist.material as THREE.MeshBasicMaterial).opacity = 0.2 * Math.sin(Math.PI * t) ** 1.4;
    });

    // Sunk in the couch, breathing, and leaning in as it gets interesting.
    const lean = ease(0, 1, along);
    const rise = ease(0, 1, tv.offS / this.#data.news.offS);
    cam.position.set(
      0.2 - 0.06 * lean,
      1.06 + 0.004 * Math.sin(s * 1.4) + 0.1 * rise,
      1.5 - 0.2 * lean,
    );
    cam.rotation.set(-0.125 - 0.02 * rise, -0.06 - 0.02 * lean, 0.012 * Math.sin(s * 0.4), 'YXZ');
    cam.updateMatrixWorld();
  }

  dispose(): void {
    for (const it of this.#throwaway) it.dispose();
  }
}

const MUG = { x: -0.36, z: 0.2 };

/** The walls, the window in one of them, and the floor. */
function room(p: Pieces): void {
  const wall = { colour: 0x8a8f7c, pattern: PAINT };
  const [left, right] = [WIN.x - WIN.w / 2, WIN.x + WIN.w / 2];
  p.box(6, 4, 0.02, { ...wall, at: [left - 3, 2, WALL] });
  p.box(3, 4, 0.02, { ...wall, at: [right + 1.5, 2, WALL] });
  p.box(WIN.w, 2, 0.02, { ...wall, at: [WIN.x, WIN.y + WIN.h / 2 + 1, WALL] });
  p.box(WIN.w, 1, 0.02, { ...wall, at: [WIN.x, WIN.y - WIN.h / 2 - 0.5, WALL] });
  p.box(8, 0.02, 6, { colour: 0x6b4a30, pattern: WOOD_X, at: [0, -0.01, 1] });
  p.box(2.5, 0.016, 1.7, { colour: 0x7c3b34, pattern: CLOTH, at: [0, 0.008, 0.1] });
  const white = { colour: 0xcfd3d6, pattern: PAINT };
  p.box(8, 0.11, 0.03, { ...white, at: [0, 0.055, WALL + 0.02] });
  // The frame, and the bars across it.
  for (const s of [-1, 1]) {
    p.box(0.07, WIN.h + 0.14, 0.05, {
      ...white,
      at: [WIN.x + s * (WIN.w / 2 + 0.03), WIN.y, WALL + 0.02],
    });
    p.box(WIN.w + 0.2, 0.07, 0.05, {
      ...white,
      at: [WIN.x, WIN.y + s * (WIN.h / 2 + 0.03), WALL + 0.02],
    });
  }
  p.box(WIN.w + 0.28, 0.03, 0.13, { ...white, at: [WIN.x, WIN.y - WIN.h / 2 - 0.02, WALL + 0.06] });
  p.box(0.022, WIN.h, 0.03, { ...white, at: [WIN.x, WIN.y, WALL] });
  p.box(WIN.w, 0.03, 0.035, { ...white, at: [WIN.x, WIN.y, WALL] });
  // Curtains, pulled back.
  for (const s of [-1, 1])
    for (let i = 0; i < 5; i++)
      p.post(
        0.03,
        0.036,
        WIN.h + 0.34,
        {
          colour: i % 2 ? 0x37536b : 0x3f5e78,
          pattern: CLOTH,
          at: [
            WIN.x + s * (WIN.w / 2 + 0.05 + i * 0.04),
            WIN.y - 0.02,
            WALL + 0.1 + (i % 2) * 0.016,
          ],
        },
        10,
      );
  p.post(
    0.01,
    0.01,
    WIN.w + 0.62,
    {
      colour: 0x2b2622,
      pattern: IRON,
      at: [WIN.x, WIN.y + WIN.h / 2 + 0.16, WALL + 0.1],
      turn: [0, 0, Math.PI / 2],
    },
    10,
  );
}

/** What the TV stands on, the TV, a lamp, and the table their feet are on with the morning's coffee. */
function furniture(p: Pieces): void {
  const [oak, dark] = [0x7a5433, 0x54371f];
  const top = TV.y - TV.h / 2 - 0.075;
  p.soft(
    2.1,
    0.035,
    0.44,
    0.01,
    { colour: oak, pattern: WOOD_X, at: [-0.25, top - 0.018, TV.z] },
    3,
  );
  p.box(2.04, top - 0.12, 0.4, {
    colour: dark,
    pattern: WOOD_X,
    at: [-0.25, top / 2 + 0.03, TV.z],
  });
  for (let i = 0; i < 3; i++) {
    const x = -0.25 + (i - 1) * 0.67;
    p.soft(
      0.63,
      top - 0.19,
      0.02,
      0.006,
      { colour: oak, pattern: WOOD_X, at: [x, top / 2 + 0.03, TV.z + 0.205] },
      3,
    );
    p.ball(0.014, { colour: 0xb98b46, pattern: IRON, at: [x, top / 2 + 0.12, TV.z + 0.226] }, 12);
  }
  for (const x of [-1.2, 0.7])
    p.box(0.05, 0.1, 0.36, { colour: dark, pattern: WOOD_Y, at: [x, 0.05, TV.z] });
  // The set: a thin black frame, and two feet.
  p.soft(
    TV.w + 0.034,
    TV.h + 0.034,
    0.05,
    0.008,
    { colour: 0x14161a, pattern: PAINT, at: [0, TV.y, TV.z] },
    3,
  );
  for (const x of [-0.4, 0.4])
    p.box(0.03, 0.06, 0.2, { colour: 0x14161a, pattern: PAINT, at: [x, top + 0.03, TV.z] });
  // A lamp, on, and a few books next to it.
  const lx = -1.1;
  p.post(0.06, 0.075, 0.02, { colour: 0x2b2622, pattern: IRON, at: [lx, top + 0.01, TV.z] }, 20);
  p.post(0.012, 0.016, 0.26, { colour: 0x8a6a35, pattern: IRON, at: [lx, top + 0.14, TV.z] }, 12);
  p.add(new THREE.CylinderGeometry(0.09, 0.145, 0.19, 28, 1, true), {
    colour: 0xe8d3a4,
    pattern: CLOTH,
    at: [lx, top + 0.33, TV.z],
  });
  const books = [0x7a2f28, 0x2f4f6d, 0x4b5b3a, 0x9a7a3c];
  books.forEach((colour, i) =>
    p.box(0.032, 0.2 - i * 0.012, 0.14, {
      colour,
      pattern: CLOTH,
      at: [-0.83 + i * 0.036, top + 0.1 - i * 0.006, TV.z - 0.02],
      turn: [0, 0, i === 3 ? -0.14 : 0],
    }),
  );
  // The coffee table.
  const { y, z, w, d } = TABLE;
  p.soft(w, 0.045, d, 0.012, { colour: oak, pattern: WOOD_X, at: [0, y - 0.0225, z] }, 3);
  for (const s of [-1, 1])
    for (const t of [-1, 1])
      p.box(0.055, y - 0.045, 0.055, {
        colour: dark,
        pattern: WOOD_Y,
        at: [s * (w / 2 - 0.07), (y - 0.045) / 2, z + t * (d / 2 - 0.07)],
      });
  const clay = { colour: 0xb5472f, pattern: PAINT };
  p.add(new THREE.CylinderGeometry(0.043, 0.038, 0.1, 28, 1, true), {
    ...clay,
    at: [MUG.x, y + 0.05, MUG.z],
  });
  p.add(new THREE.CylinderGeometry(0.034, 0.039, 0.096, 28, 1, true), {
    ...{ colour: 0xe4d8c4, pattern: PAINT, scale: [-1, 1, 1] },
    at: [MUG.x, y + 0.052, MUG.z],
  });
  p.add(new THREE.TorusGeometry(0.0392, 0.004, 8, 28), {
    ...{ colour: 0xc9614a, pattern: PAINT, turn: [Math.PI / 2, 0, 0] },
    at: [MUG.x, y + 0.1, MUG.z],
  });
  p.post(0.036, 0.036, 0.002, { colour: 0x2c170c, at: [MUG.x, y + 0.08, MUG.z] }, 24);
  p.add(new THREE.TorusGeometry(0.027, 0.0065, 10, 20), {
    ...clay,
    at: [MUG.x - 0.05, y + 0.05, MUG.z],
  });
  // The remote.
  p.soft(
    0.045,
    0.018,
    0.17,
    0.007,
    { colour: 0x1b1d21, pattern: PAINT, at: [-0.16, y + 0.01, z + 0.05], turn: [0, 0.35, 0] },
    3,
  );
}

/** Their own two feet up on the table, in wool socks, and the ends of some flannel pajamas. */
function feet(p: Pieces): void {
  const grey = 0x8b8f94;
  const red = 0x9c3a2c;
  for (const [x, turn, tip] of [
    [0.29, 0.32, 0.22],
    [0.47, -0.3, -0.2],
  ] as const) {
    // Built with the heel at the origin, and the toes up.
    p.frame = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(-0.12, turn, tip, 'YXZ'))
      .setPosition(x, TABLE.y + 0.045, TABLE.z + 0.02);
    const sock = { colour: grey, pattern: CLOTH };
    p.add(new THREE.SphereGeometry(1, 20, 14), {
      ...sock,
      scale: [0.042, 0.046, 0.05],
      at: [0, 0, 0],
    });
    p.add(new THREE.CapsuleGeometry(1, 2.2, 8, 20), {
      ...sock,
      scale: [0.05, 0.055, 0.034],
      at: [0, 0.085, -0.02],
    });
    p.add(new THREE.SphereGeometry(1, 20, 14), {
      ...{ colour: red, pattern: CLOTH },
      scale: [0.05, 0.036, 0.032],
      at: [0, 0.196, -0.02],
    });
    // The ankle, a red band, and the leg coming back toward us.
    p.post(
      0.036,
      0.046,
      0.2,
      { ...sock, at: [0, 0.022, 0.12], turn: [Math.PI / 2 - 0.05, 0, 0] },
      20,
    );
    p.post(
      0.047,
      0.048,
      0.03,
      { colour: red, pattern: CLOTH, at: [0, 0.018, 0.2], turn: [Math.PI / 2 - 0.05, 0, 0] },
      20,
    );
    p.post(
      0.066,
      0.088,
      0.9,
      {
        ...{ colour: 0x2b3d55, pattern: CLOTH },
        at: [0, -0.005, 0.66],
        turn: [Math.PI / 2 - 0.04, 0, 0],
      },
      20,
    );
  }
  p.frame = new THREE.Matrix4();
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

const sky = (): THREE.Texture =>
  painted(8, 256, (ink) => {
    const g = ink.createLinearGradient(0, 0, 0, 256);
    for (const [at, colour] of [
      [0.15, '#7ea6de'],
      [0.45, '#d3c6d6'],
      [0.62, '#ffc48c'],
      [0.75, '#ff9f5e'],
    ] as const)
      g.addColorStop(at, colour);
    ink.fillStyle = g;
    ink.fillRect(0, 0, 8, 256);
  });

/** The sun, and the light round it. */
const sunUp = (): THREE.Texture =>
  painted(256, 256, (ink) => {
    const g = ink.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, '#fff3cf');
    g.addColorStop(0.07, '#ffe7ac');
    g.addColorStop(0.1, '#a8683a');
    g.addColorStop(0.4, '#42230f');
    g.addColorStop(1, '#000000');
    ink.fillStyle = g;
    ink.fillRect(0, 0, 256, 256);
  });

const soft = (): THREE.Texture =>
  painted(64, 64, (ink) => {
    const g = ink.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgb(255 255 255 / 90%)');
    g.addColorStop(1, 'rgb(255 255 255 / 0%)');
    ink.fillStyle = g;
    ink.fillRect(0, 0, 64, 64);
  });

/** The yard out there: hills, somebody's pines, and everything white, with nothing where the sky is. */
const outside = (): THREE.Texture =>
  painted(640, 640, (ink) => {
    const [w, h] = [640, 640];
    const rng = new Rng('tvwindow');
    for (const [base, tall, colour, off] of [
      [0.56, 0.12, '#8d94b8', 1.2],
      [0.62, 0.09, '#a3aaca', 3.1],
    ] as const) {
      ink.fillStyle = colour;
      ink.beginPath();
      ink.moveTo(0, h);
      for (let x = 0; x <= w; x += 6) {
        const t = (x / w) * 6 + off;
        ink.lineTo(x, h * (base - tall * (0.5 + 0.32 * Math.sin(t) + 0.18 * Math.sin(t * 2.7))));
      }
      ink.lineTo(w, h);
      ink.fill();
    }
    for (let i = 0; i < 14; i++)
      pine(ink, rng.range(0, w), h * 0.64, h * rng.range(0.06, 0.12), '#4c5d7d', '#c6cfe6', rng);
    for (const x of [0.2, 0.33, 0.78])
      pine(ink, w * x, h * 0.74, h * rng.range(0.24, 0.36), '#22344a', '#dfe6f4', rng);
    const ground = ink.createLinearGradient(0, h * 0.66, 0, h);
    ground.addColorStop(0, '#f7e3d6');
    ground.addColorStop(1, '#b9c6e4');
    ink.fillStyle = ground;
    ink.beginPath();
    ink.moveTo(0, h * 0.7);
    ink.bezierCurveTo(w * 0.3, h * 0.66, w * 0.6, h * 0.72, w, h * 0.67);
    ink.lineTo(w, h);
    ink.lineTo(0, h);
    ink.fill();
  });
