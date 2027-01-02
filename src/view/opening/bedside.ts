import * as THREE from 'three';
import { type Alarm, buzzes, hasRung } from '../../core/alarm';
import { Rng } from '../../core/rng';
import type { GameData } from '../../data';
import { Pieces } from '../propKit';
import { stencil } from '../garage/signs';
import { CLOTH, IRON, PAINT, roomMaterial, WOOD_X } from '../store/surface';
import { paintPhone, type Phone } from './screen';

// What they wake up to: a bedside table in the dark, a phone stood up on it, and the window with the snow still coming down.
// It's seen from the pillow. y is up, and the table's front edge is toward +z.

const TOP = 0.62;
/** The phone (m): how wide, tall and thick, and how far it leans back. */
const PHONE = { w: 0.074, h: 0.152, d: 0.008, lean: -0.2 };
const SCREEN_PX = 440;
const FLAKES = 90;

/** What's different from one morning there to another: the phone, and what's written on the jar beside it. */
export interface Morning extends Phone {
  jar: string;
}

/** The whole of it, in one small scene of its own. It's made when it's wanted, and thrown away after. */
export class Bedside {
  readonly scene = new THREE.Scene();
  readonly #data: GameData;
  readonly #phone = new THREE.Group();
  readonly #glow: THREE.PointLight;
  readonly #faces: Record<'before' | 'at', THREE.Texture>;
  readonly #screen: THREE.MeshBasicMaterial;
  readonly #flakes: THREE.InstancedMesh;
  readonly #falls: { x: number; y: number; z: number; mps: number; r: number }[] = [];
  readonly #throwaway: { dispose: () => void }[] = [];

  constructor(data: GameData, noise: THREE.Texture, { jar, ...phone }: Morning) {
    this.#data = data;
    const { scene } = this;
    const own = <T extends { dispose: () => void }>(it: T): T => {
      this.#throwaway.push(it);
      return it;
    };
    const p = new Pieces();
    const [oak, dark] = [0x6d4a2c, 0x4e3420];
    // The table: its top, the drawer under it, and the legs.
    p.soft(0.52, 0.028, 0.42, 0.008, { colour: oak, pattern: WOOD_X, at: [0, TOP - 0.014, 0] }, 3);
    p.box(0.48, 0.13, 0.38, { colour: dark, pattern: WOOD_X, at: [0, TOP - 0.093, 0] });
    p.box(0.43, 0.1, 0.012, { colour: oak, pattern: WOOD_X, at: [0, TOP - 0.09, 0.193] });
    p.ball(0.012, { colour: 0xb98b46, pattern: IRON, at: [0, TOP - 0.09, 0.207] }, 12);
    for (const x of [-0.21, 0.21])
      for (const z of [-0.16, 0.16])
        p.box(0.035, TOP - 0.15, 0.035, {
          colour: dark,
          pattern: PAINT,
          at: [x, (TOP - 0.15) / 2, z],
        });
    // Two books with the phone leant up against them, and a third on top to stop it sliding.
    for (const [y, w, d, tall, turn, colour] of [
      [0.016, 0.15, 0.1, 0.032, 0.05, 0x7a2f28],
      [0.045, 0.142, 0.094, 0.026, -0.07, 0x2f4f6d],
      [0.071, 0.13, 0.088, 0.026, 0.03, 0x4b5b3a],
    ] as const) {
      const at: [number, number, number] = [0.02, TOP + y, -0.075];
      p.box(w, tall, d, { colour, pattern: CLOTH, at, turn: [0, turn, 0] });
      p.box(w - 0.004, tall - 0.007, 0.004, {
        colour: 0x968d78,
        pattern: PAINT,
        at: [at[0] + turn * 0.05, at[1], at[2] + d / 2],
        turn: [0, turn, 0],
      });
    }
    // The lamp, off, with its shade up out of the way.
    p.post(
      0.052,
      0.045,
      0.02,
      { colour: 0x2c5a4c, pattern: PAINT, at: [0.18, TOP + 0.01, -0.1] },
      20,
    );
    p.soft(
      0.07,
      0.16,
      0.07,
      0.034,
      { colour: 0x2c5a4c, pattern: PAINT, at: [0.18, TOP + 0.1, -0.1] },
      5,
    );
    p.post(0.006, 0.006, 0.1, { colour: 0xb98b46, pattern: IRON, at: [0.18, TOP + 0.22, -0.1] }, 8);
    p.add(new THREE.CylinderGeometry(0.07, 0.115, 0.15, 24, 1, true), {
      colour: 0xc9bfa6,
      pattern: CLOTH,
      at: [0.18, TOP + 0.31, -0.1],
    });
    // What they've saved up so far, in a jar that says what it's for.
    const rng = new Rng('jar');
    const stood: [number, number] = [-0.165, -0.04];
    for (let i = 0; i < 26; i++) {
      const [a, r] = [rng.range(0, 7), 0.029 * Math.sqrt(rng.next())];
      p.post(0.0105, 0.0105, 0.002, {
        colour: i % 3 ? 0xa86f3f : 0xb9bfc4,
        pattern: IRON,
        at: [
          stood[0] + Math.cos(a) * r,
          TOP + 0.006 + (i / 26) * 0.018,
          stood[1] + Math.sin(a) * r,
        ],
        turn: [rng.range(-0.5, 0.5), 0, rng.range(-0.5, 0.5)],
      });
    }
    p.post(
      0.039,
      0.039,
      0.016,
      { colour: 0x8d9499, pattern: IRON, at: [stood[0], TOP + 0.135, stood[1]] },
      24,
    );
    // The wall, the window in it, and a sill with snow outside.
    const [wx, wy, wz] = [-0.3, 1.13, -0.75];
    const [ww, wh] = [0.74, 0.86];
    const wall = { colour: 0x74808f, pattern: PAINT };
    p.box(3, 3, 0.02, { ...wall, at: [wx - ww / 2 - 1.5, 1.5, wz] });
    p.box(3, 3, 0.02, { ...wall, at: [wx + ww / 2 + 1.5, 1.5, wz] });
    p.box(ww, 1.5, 0.02, { ...wall, at: [wx, wy + wh / 2 + 0.75, wz] });
    p.box(ww, 1.5, 0.02, { ...wall, at: [wx, wy - wh / 2 - 0.75, wz] });
    const white = { colour: 0xb7bfca, pattern: PAINT };
    for (const s of [-1, 1]) {
      p.box(0.06, wh + 0.12, 0.04, { ...white, at: [wx + s * (ww / 2 + 0.02), wy, wz + 0.02] });
      p.box(ww + 0.16, 0.06, 0.04, { ...white, at: [wx, wy + s * (wh / 2 + 0.02), wz + 0.02] });
    }
    p.box(ww + 0.22, 0.03, 0.1, { ...white, at: [wx, wy - wh / 2 - 0.03, wz + 0.05] });
    p.box(0.022, wh, 0.02, { ...white, at: [wx, wy, wz] });
    p.box(ww, 0.022, 0.02, { ...white, at: [wx, wy, wz] });
    const solid = own(roomMaterial(noise, { room: { w: 8, h: 6, d: 8 }, solids: [NOWHERE] }));
    scene.add(new THREE.Mesh(own(p.geometry()), solid));
    // Snow in the bottom corners of the panes.
    const drift = new Pieces();
    for (const [y, tall] of [
      [wy - wh / 2, 0.07],
      [wy + 0.011, 0.04],
    ] as const)
      for (const s of [-1, 1])
        drift.soft(ww / 2 - 0.02, tall * 2, 0.06, tall * 0.9, {
          colour: 0x8ea6d2,
          at: [wx + (s * ww) / 4, y, wz - 0.04],
          turn: [0, 0, s * 0.05],
        });
    const pale = own(new THREE.MeshBasicMaterial({ vertexColors: true }));
    scene.add(new THREE.Mesh(own(drift.geometry()), pale));
    const night = new THREE.Mesh(
      own(new THREE.PlaneGeometry(ww * 2.4, wh * 2)),
      own(new THREE.MeshBasicMaterial({ map: own(outside()) })),
    );
    night.position.set(wx, wy, wz - 0.6);
    scene.add(night);

    // Flakes out past the glass.
    this.#flakes = new THREE.InstancedMesh(
      own(new THREE.CircleGeometry(1, 6)),
      own(new THREE.MeshBasicMaterial({ color: 0xb4c6ea, transparent: true, opacity: 0.85 })),
      FLAKES,
    );
    for (let i = 0; i < FLAKES; i++) {
      const z = wz - rng.range(0.08, 0.5);
      const [x, y] = [wx + rng.range(-0.8, 0.8), wy + rng.range(-0.7, 0.7)];
      this.#falls.push({ x, y, z, mps: rng.range(0.1, 0.2), r: rng.range(0.0022, 0.0055) });
    }
    scene.add(this.#flakes);

    // The jar's glass, over the coins.
    const glass = new THREE.Mesh(
      own(new THREE.CylinderGeometry(0.04, 0.04, 0.128, 28, 1, true)),
      own(
        new THREE.MeshStandardMaterial({
          color: 0xa9c4e0,
          roughness: 0.12,
          transparent: true,
          opacity: 0.2,
          depthWrite: false,
        }),
      ),
    );
    glass.position.set(stood[0], TOP + 0.064, stood[1]);
    scene.add(glass);
    const tape = new THREE.Mesh(
      own(new THREE.CylinderGeometry(0.0405, 0.0405, 0.03, 12, 1, true, -0.62, 1.3)),
      own(new THREE.MeshStandardMaterial({ map: own(taped(jar)), roughness: 0.9 })),
    );
    tape.position.set(stood[0], TOP + 0.066, stood[1]);
    tape.rotation.set(0, 0.42, -0.05, 'ZXY');
    scene.add(tape);

    // The phone, and the light it throws on everything round it.
    this.#faces = { before: own(this.#face(phone, false)), at: own(this.#face(phone, true)) };
    const shell = new Pieces();
    shell.soft(PHONE.w, PHONE.h, PHONE.d, 0.0038, { colour: 0x15181d, pattern: PAINT }, 4);
    this.#screen = own(new THREE.MeshBasicMaterial({ map: this.#faces.before }));
    const front = new THREE.Mesh(
      own(rounded(PHONE.w - 0.005, PHONE.h - 0.005, 0.0075)),
      this.#screen,
    );
    front.position.z = PHONE.d / 2 + 0.0004;
    this.#phone.add(new THREE.Mesh(own(shell.geometry()), solid), front);
    this.#glow = new THREE.PointLight(0xbcd2ff, 0.05, 0, 1.7);
    this.#glow.position.set(0.02, TOP + 0.1, 0.075);
    scene.add(this.#phone, this.#glow);
    const dawn = new THREE.DirectionalLight(0x5f86d6, 0.5);
    dawn.position.set(-0.6, 1.1, -0.35);
    scene.add(dawn, new THREE.HemisphereLight(0x3f5688, 0x141824, 0.42));
  }

  /** What's on the phone, before it rings and after. */
  #face(phone: Phone, rings: boolean): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = SCREEN_PX;
    canvas.height = Math.round((SCREEN_PX * (PHONE.h - 0.005)) / (PHONE.w - 0.005));
    const ink = canvas.getContext('2d');
    if (ink) paintPhone(ink, canvas.width, canvas.height, this.#data.opening, phone, rings);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }

  /** Where everything is this long after they woke, and the eyes along with it. */
  update(alarm: Alarm, cam: THREE.PerspectiveCamera): void {
    const { shake, upS } = this.#data.opening;
    const { s, offS } = alarm;
    const rings = hasRung(alarm, this.#data);
    const face = rings ? this.#faces.at : this.#faces.before;
    if (this.#screen.map !== face) this.#screen.map = face;
    const on = buzzes(alarm, this.#data) ? 1 : 0;
    const t = s * shake.hz * Math.PI * 2;
    this.#phone.position.set(
      0.02 + on * shake.m * Math.sin(t),
      TOP +
        (PHONE.h / 2) * Math.cos(PHONE.lean) +
        0.002 +
        on * shake.m * 0.4 * Math.abs(Math.sin(t * 0.5)),
      0.004,
    );
    this.#phone.rotation.set(
      PHONE.lean,
      0,
      on * ((shake.deg * Math.PI) / 180) * Math.sin(t * 0.83),
    );
    this.#glow.intensity = (rings ? 0.075 : 0.045) * (1 - 0.6 * Math.min(1, offS / 0.15));
    const m = new THREE.Matrix4();
    this.#falls.forEach((f, i) => {
      const y = ((((f.y - f.mps * s) % 1.4) + 1.4) % 1.4) + 0.43;
      const x = f.x + 0.03 * Math.sin(s * 0.8 + i);
      this.#flakes.setMatrixAt(i, m.makeScale(f.r, f.r, 1).setPosition(x, y, f.z));
    });
    this.#flakes.instanceMatrix.needsUpdate = true;
    // Head on the pillow, breathing, and then up and off.
    const up = Math.min(1, offS / upS);
    const rise = up * up * (3 - 2 * up);
    const breath = Math.sin(s * 1.5) * 0.0025;
    // A screen taller than it's wide sees less to each side, so they're further off.
    const back = cam.aspect < 1 ? 0.62 : 0.43;
    cam.position.set(-0.045 + rise * 0.1, TOP + 0.115 + breath + rise * 0.24, back + rise * 0.12);
    cam.rotation.set(-0.03 + rise * 0.24, -0.02 - rise * 0.35, 0.11 * (1 - rise), 'YXZ');
    cam.updateMatrixWorld();
  }

  dispose(): void {
    for (const it of this.#throwaway) it.dispose();
    this.#flakes.dispose();
  }
}

/** A strip of masking tape with something written on it. */
function taped(text: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [256, 144];
  const ink = canvas.getContext('2d');
  if (ink) stencil(text)(ink, canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/** Nothing stands on this floor. */
export const NOWHERE = { x: 40, z: 40, w: 1, d: 1 };

/** The yard before it's light: the last of the night over somebody's pines, and one window lit across the way. */
function outside(): THREE.Texture {
  const canvas = document.createElement('canvas');
  const [w, h] = [768, 768];
  [canvas.width, canvas.height] = [w, h];
  const ink = canvas.getContext('2d');
  if (ink) {
    const sky = ink.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0.2, '#0c1733');
    sky.addColorStop(0.52, '#24406f');
    sky.addColorStop(0.68, '#6d7fb0');
    ink.fillStyle = sky;
    ink.fillRect(0, 0, w, h);
    const rng = new Rng('window');
    // Far off they're nearly the colour of the sky, and closer to they're dark.
    for (const [count, foot, tall, colour, snow] of [
      [16, 0.665, 0.1, '#34507f', '#6f86b4'],
      [7, 0.7, 0.24, '#14233f', '#5d76a8'],
    ] as const)
      for (let i = 0; i < count; i++) {
        const x = ((i + rng.range(0.15, 0.85)) / count) * w;
        pine(ink, x, foot * h, tall * h * rng.range(0.7, 1.15), colour, snow, rng);
      }
    ink.fillStyle = '#1b2b4b';
    ink.fillRect(w * 0.44, h * 0.63, w * 0.13, h * 0.07);
    ink.fillStyle = '#93a8d6';
    ink.beginPath();
    ink.moveTo(w * 0.425, h * 0.635);
    ink.lineTo(w * 0.505, h * 0.595);
    ink.lineTo(w * 0.585, h * 0.635);
    ink.fill();
    const glow = ink.createRadialGradient(w * 0.5, h * 0.665, 0, w * 0.5, h * 0.665, w * 0.07);
    glow.addColorStop(0, 'rgb(255 196 110 / 65%)');
    glow.addColorStop(1, 'rgb(255 196 110 / 0%)');
    ink.fillStyle = glow;
    ink.fillRect(w * 0.4, h * 0.58, w * 0.2, h * 0.16);
    ink.fillStyle = '#ffd38a';
    ink.fillRect(w * 0.485, h * 0.651, w * 0.03, h * 0.026);
    const ground = ink.createLinearGradient(0, h * 0.69, 0, h);
    ground.addColorStop(0, '#8b9fcd');
    ground.addColorStop(1, '#6379ad');
    ink.fillStyle = ground;
    ink.beginPath();
    ink.moveTo(0, h * 0.7);
    ink.bezierCurveTo(w * 0.3, h * 0.68, w * 0.6, h * 0.715, w, h * 0.69);
    ink.lineTo(w, h);
    ink.lineTo(0, h);
    ink.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/** One pine, a row of ragged boughs at a time, with snow lying along each. */
export function pine(
  ink: CanvasRenderingContext2D,
  x: number,
  foot: number,
  tall: number,
  colour: string,
  snow: string,
  rng: Rng,
): void {
  const rows = 7;
  for (let r = 0; r < rows; r++) {
    const [top, low] = [
      foot - tall + (r / rows) * tall * 0.92,
      foot - tall + ((r + 1.5) / rows) * tall,
    ];
    const half = tall * 0.24 * ((r + 0.8) / rows) * rng.range(0.9, 1.1);
    ink.fillStyle = colour;
    ink.beginPath();
    ink.moveTo(x, top);
    const teeth = 5;
    for (let i = 0; i <= teeth * 2; i++) {
      const at = 1 - i / teeth;
      ink.lineTo(
        x + half * at,
        Math.min(foot, low) - (i % 2 ? tall * 0.022 : 0) - Math.abs(at) * -tall * 0.012,
      );
    }
    ink.fill();
    ink.strokeStyle = snow;
    ink.lineWidth = Math.max(1, tall * 0.012);
    for (const s of [-1, 1]) {
      ink.beginPath();
      ink.moveTo(x + s * half * 0.22, top + (low - top) * 0.36);
      ink.lineTo(x + s * half * rng.range(0.6, 0.85), top + (low - top) * 0.82);
      ink.stroke();
    }
  }
}

/** A flat rectangle with round corners, and a picture filling it. */
function rounded(w: number, h: number, r: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const [x, y] = [w / 2, h / 2];
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  const geo = new THREE.ShapeGeometry(s, 8);
  const at = geo.getAttribute('position');
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / w + 0.5, at.getY(i) / h + 0.5);
  return geo;
}
