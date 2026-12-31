import * as THREE from 'three';
import { matAt } from '../core/hop';
import type { Player } from '../core/state';
import type { GameData, Yard } from '../data';
import type { Pieces } from './propKit';

// A trampoline: its frame, legs, padding and skirt, which never move and go in with the rest of the yard, and its mat,
// which gives under whoever's on it. The snow round it and on it is the yard's own.

type Trampoline = NonNullable<Yard['trampoline']>;

const PAD = 0x2b62b4;
const SKIRT = 0x1f3f70;
const STEEL = 0x8d969f;

/** How far the skirt hangs short of the grass (m), and how many legs show under it. */
const HEM_M = 0.13;
const LEGS = 6;

/** Everything about one but its mat, round its own middle. */
export function trampoline(p: Pieces, { r, matR, h }: Trampoline): void {
  const sides = p.far ? 20 : 48;
  const ring = (points: [number, number][]): THREE.BufferGeometry =>
    new THREE.LatheGeometry(
      points.map(([x, y]) => new THREE.Vector2(x, y)),
      sides,
    );
  // The padding over the springs, fat in the middle, down over the frame at the outside.
  const wide = r - matR;
  p.add(
    ring([
      [r + 0.035, h - 0.075],
      [r + 0.045, h - 0.02],
      [r + 0.01, h + 0.014],
      [r - wide * 0.5, h + 0.03],
      [matR + 0.02, h + 0.016],
      [matR - 0.02, h - 0.006],
    ]),
    { colour: PAD, snow: p.far ? 1 : 0, keep: true },
  );
  p.add(
    ring([
      [r + 0.012, HEM_M],
      [r + 0.022, h - 0.05],
    ]),
    { colour: SKIRT, keep: true },
  );
  // From over the road there's only ever snow on it.
  if (p.far) {
    p.add(
      ring([
        [matR, h],
        [matR * 0.6, h + 0.08],
        [0, h + 0.1],
      ]),
      { colour: 0xf2f6ff, snow: 1, keep: true },
    );
    return;
  }
  for (let i = 0; i < LEGS; i++) {
    const a = (i / LEGS) * Math.PI * 2 + 0.3;
    p.post(0.021, 0.021, 0.3, {
      colour: STEEL,
      at: [Math.sin(a) * (r - 0.01), 0.13, Math.cos(a) * (r - 0.01)],
    });
  }
}

/** Rings and spokes of the mat's own mesh. */
const RINGS = 12;
const SPOKES = 36;
/** How wide the dent round somebody's feet is (m). */
const DENT_M = 0.42;
/** With nobody on it any more it shivers: how fast (per second), and how soon that dies away. */
const RINGING = { perS: 34, dies: 5 };

/** What it's woven of: black straps over and under each other, a line of stitching round, and a mark to aim for. */
function woven(): THREE.Texture {
  const px = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const c = canvas.getContext('2d');
  if (c) {
    c.fillStyle = '#30353d';
    c.fillRect(0, 0, px, px);
    const strap = 8;
    for (let y = 0; y < px; y += strap)
      for (let x = 0; x < px; x += strap) {
        const over = (x / strap + y / strap) % 2 === 0;
        c.fillStyle = over ? '#3b414b' : '#272b32';
        c.fillRect(x, y, strap - 1, strap - 1);
      }
    c.strokeStyle = '#a9b3c1';
    c.lineWidth = 3;
    c.setLineDash([9, 5]);
    c.beginPath();
    c.arc(px / 2, px / 2, px * 0.462, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    c.lineWidth = 7;
    c.globalAlpha = 0.75;
    c.strokeRect(px * 0.41, px * 0.41, px * 0.18, px * 0.18);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** The mat, all in one piece. */
export class MatView {
  readonly mesh: THREE.Mesh;
  readonly #paint: THREE.MeshLambertMaterial;
  readonly #at: Trampoline;
  readonly #data: GameData;
  readonly #pos: THREE.BufferAttribute;
  /** How far it's down where somebody's on it (m), and how fast that's changing once they've gone. */
  #low = 0;
  #mps = 0;
  #spot = { x: 0, z: 0 };
  #still = true;

  constructor(data: GameData, at: Trampoline) {
    this.#data = data;
    this.#at = at;
    const pos: number[] = [0, 0, 0];
    const uv: number[] = [0.5, 0.5];
    const index: number[] = [];
    for (let j = 1; j <= RINGS; j++)
      for (let i = 0; i < SPOKES; i++) {
        const a = (i / SPOKES) * Math.PI * 2;
        const [x, z] = [(Math.sin(a) * j) / RINGS, (Math.cos(a) * j) / RINGS];
        pos.push(x * at.matR, 0, z * at.matR);
        uv.push(0.5 + x / 2, 0.5 + z / 2);
        const [k, n] = [1 + (j - 1) * SPOKES + i, 1 + (j - 1) * SPOKES + ((i + 1) % SPOKES)];
        if (j === 1) index.push(0, k, n);
        else index.push(k - SPOKES, k, n, k - SPOKES, n, n - SPOKES);
      }
    const g = new THREE.BufferGeometry();
    this.#pos = new THREE.Float32BufferAttribute(pos, 3);
    g.setAttribute('position', this.#pos);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    this.#paint = new THREE.MeshLambertMaterial({ map: woven() });
    this.mesh = new THREE.Mesh(g, this.#paint);
    this.mesh.position.set(at.x, at.h, at.z);
    this.mesh.receiveShadow = true;
  }

  dispose(): void {
    const { map } = this.#paint;
    map?.dispose();
    this.#paint.dispose();
    this.mesh.geometry.dispose();
  }

  /** Everybody who may be on it, by now. Whoever has it down the furthest is the one that shows. */
  update(who: readonly Player[], dt: number): void {
    let on: Player | null = null;
    for (const p of who) if (p.up < (on?.up ?? 0) && matAt(this.#data, p, true)) on = p;
    if (on) {
      this.#mps = (-on.up - this.#low) / Math.max(dt, 1e-3);
      this.#low = -on.up;
      this.#spot = { x: on.x - this.#at.x, z: on.z - this.#at.z };
      this.#still = false;
    } else if (!this.#still) {
      const { perS, dies } = RINGING;
      const steps = Math.ceil(dt / 0.006);
      const t = dt / steps;
      for (let i = 0; i < steps; i++) {
        this.#mps -= (perS ** 2 * this.#low + 2 * dies * this.#mps) * t;
        this.#low += this.#mps * t;
      }
      // It's light, so with nobody on it there's not much to see.
      this.#low = Math.max(-0.05, Math.min(0.4, this.#low));
      if (Math.abs(this.#low) < 0.001 && Math.abs(this.#mps) < 0.03) {
        this.#low = this.#mps = 0;
        this.#still = true;
      }
    } else return;
    this.#shape();
  }

  #shape(): void {
    const { matR } = this.#at;
    const pos = this.#pos;
    // It's tied all round its edge, so near there it can't go down as far.
    const tied = (x: number, z: number): number => 1 - Math.min(1, (x * x + z * z) / (matR * matR));
    const { x: sx, z: sz } = this.#spot;
    const here = Math.max(0.15, tied(sx, sz));
    for (let i = 0; i < pos.count; i++) {
      const [x, z] = [pos.getX(i), pos.getZ(i)];
      const d = Math.hypot(x - sx, z - sz) / DENT_M;
      pos.setY(i, (-this.#low * Math.min(1, tied(x, z) / here)) / (1 + d * d * 0.5));
    }
    pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
