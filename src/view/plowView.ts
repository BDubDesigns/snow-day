import * as THREE from 'three';
import type { Motor } from '../core/drive';
import { bladeAt, pileHigh, type Plow } from '../core/plow';
import type { GameData } from '../data';
import { asGear, joinGear, METAL, PLASTIC } from './gear/material';
import { seen } from './ownCar';

/** The curve of the blade from its edge on the road up to its lip: how far forward and how high, as shares of its height. */
const CURVE = [
  [0.1, 0],
  [-0.03, 0.14],
  [-0.12, 0.32],
  [-0.15, 0.52],
  [-0.11, 0.72],
  [0.0, 0.89],
  [0.13, 1],
] as const;
const PAINT = 0xc98a12;
const STEEL = 0x5c6167;
const FRAME = 0x1d1f22;
/** How many corners the snow in front has from the blade down to its toe. */
const DOWN = 9;

const moved = (geo: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry =>
  geo.translate(x, y, z);

/** A sheet of steel as wide as the blade, between two spots on its curve, and this thick. */
function strip(
  [f0, y0]: readonly [number, number],
  [f1, y1]: readonly [number, number],
  w: number,
  thick: number,
): THREE.BufferGeometry {
  const long = Math.hypot(f1 - f0, y1 - y0);
  const geo = new THREE.BoxGeometry(w, long * 1.02, thick);
  geo.rotateX(Math.atan2(-(f1 - f0), y1 - y0));
  return moved(geo, 0, (y0 + y1) / 2, -(f0 + f1) / 2);
}

/** The blade itself. Its edge is on the ground at 0, 0, and it faces the way -z does. */
function bladeShape({ blade: { w, h } }: GameData['plow']): THREE.BufferGeometry {
  const at = CURVE.map(([f, y]) => [f * h, y * h] as const);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < at.length - 1; i++) {
    const [a, b] = [at[i], at[i + 1]] as [readonly [number, number], readonly [number, number]];
    // The bottom of it is a steel edge that's worn bright.
    parts.push(
      asGear(
        strip(a, b, i ? w : w + 0.02, i ? 0.012 : 0.022),
        METAL,
        i ? PAINT : STEEL,
        i ? 0.12 : 0,
      ),
    );
  }
  // Ribs up the back of it, bent the same way, and a rail along the top.
  for (let i = 0; i < 6; i++) {
    const x = (i / 5 - 0.5) * (w - 0.08);
    for (let k = 1; k < at.length - 1; k++) {
      const [a, b] = [at[k], at[k + 1]] as [readonly [number, number], readonly [number, number]];
      const rib = moved(strip(a, b, 0.02, 0.09), x, 0, 0.05);
      parts.push(asGear(rib, METAL, PAINT, 0.1));
    }
  }
  parts.push(
    asGear(moved(new THREE.BoxGeometry(w, 0.04, 0.05), 0, h * 0.98, -h * 0.07), METAL, PAINT, 0.35),
  );
  parts.push(
    asGear(
      moved(new THREE.BoxGeometry(w * 0.8, 0.07, 0.07), 0, h * 0.36, h * 0.13 + 0.1),
      METAL,
      FRAME,
    ),
  );
  // A stick at each end, so they can see from the seat how wide it is.
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.03);
    parts.push(
      asGear(
        moved(new THREE.CylinderGeometry(0.009, 0.009, 0.62, 6), x, h + 0.29, -h * 0.05),
        PLASTIC,
        0xe8551c,
      ),
    );
    parts.push(
      asGear(
        moved(new THREE.SphereGeometry(0.026, 8, 6), x, h + 0.6, -h * 0.05),
        PLASTIC,
        0xe8551c,
      ),
    );
  }
  return joinGear(parts);
}

/** What holds it to the front of the car: a pair of arms, the ram that swings it, and the one that lifts it. */
function frameShape(back: number, h: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bar = (
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    r: number,
    colour: number,
  ): void => {
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const geo = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    );
    geo.applyQuaternion(q);
    const { x, y, z } = a.add(b).multiplyScalar(0.5);
    parts.push(asGear(moved(geo, x, y, z), METAL, colour));
  };
  const y = h * 0.36;
  for (const s of [-1, 1]) {
    bar([s * 0.07, y, h * 0.32], [s * 0.45, 0.3, back], 0.032, FRAME);
    bar([s * 0.5, y, h * 0.34], [s * 0.2, 0.32, back * 0.8], 0.02, 0x9aa1a8);
  }
  bar([-0.45, 0.32, back], [0.45, 0.32, back], 0.035, FRAME);
  bar([0, 0.62, back], [0, y + 0.05, h * 0.45], 0.022, 0x9aa1a8);
  bar([0, 0.3, back], [0, 0.66, back], 0.04, FRAME);
  return joinGear(parts);
}

/** The blade on the front of whatever they're driving, and the snow rolling along in front of it. */
export class PlowView {
  /** In the town's own metres. */
  readonly group = new THREE.Group();
  readonly #data: GameData;
  readonly #blade: THREE.Mesh;
  readonly #frame: THREE.Mesh;
  readonly #pile: THREE.Mesh;
  readonly #pos: THREE.BufferAttribute;
  readonly #lies: THREE.BufferAttribute;
  readonly #across: number;
  /** How high it stands along the blade, easing to where it really is. */
  readonly #high: Float32Array;
  /** How far it's rolled (m), for the lumps in it. */
  #rolled = 0;

  /** `snow` draws the pile, so it's the same snow as what comes off the road. */
  constructor(data: GameData, gear: THREE.Material, snow: THREE.Material, { mount }: Plow) {
    this.#data = data;
    const { h, pieces } = data.plow.blade;
    this.#blade = new THREE.Mesh(bladeShape(data.plow), gear);
    this.#frame = new THREE.Mesh(
      frameShape(mount.aheadM - data.yard.boxes.car.d / 2 + 0.05, h),
      gear,
    );
    // Two more at each end, where it runs out round the side of the blade.
    this.#across = pieces + 4;
    this.#high = new Float32Array(pieces);
    const geo = new THREE.BufferGeometry();
    const all = this.#across * DOWN;
    this.#pos = new THREE.BufferAttribute(new Float32Array(all * 3), 3);
    this.#lies = new THREE.BufferAttribute(new Float32Array(all * 2), 2);
    this.#pos.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < all; i++) this.#lies.setXY(i, 0.4, 1);
    geo.setAttribute('position', this.#pos);
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(all * 3), 3));
    geo.setAttribute('aSnow', this.#lies);
    const index: number[] = [];
    for (let i = 0; i < this.#across - 1; i++)
      for (let j = 0; j < DOWN - 1; j++) {
        const k = i * DOWN + j;
        index.push(k, k + DOWN, k + 1, k + DOWN, k + DOWN + 1, k + 1);
      }
    geo.setIndex(index);
    this.#pile = new THREE.Mesh(geo, snow);
    this.#pile.frustumCulled = false;
    this.#pile.receiveShadow = true;
    this.group.add(this.#blade, this.#frame, this.#pile);
  }

  /** Puts it where it is `ahead` seconds after the last tick. `lies` is how deep the snow is at a spot. */
  update(
    plow: Plow,
    m: Motor,
    lies: (x: number, z: number) => number,
    ahead: number,
    dt: number,
  ): void {
    const now = seen(m, ahead);
    const at = bladeAt(now, plow);
    const { liftsM, w, pieces } = this.#data.plow.blade;
    // It drops fast and lands hard, and comes up slowly.
    const up = plow.up * plow.up * (3 - 2 * plow.up) * liftsM;
    this.#blade.position.set(at.x, up, at.z);
    this.#blade.rotation.set(0, -at.yaw, 0);
    this.#frame.position.set(at.x, up * 0.6, at.z);
    this.#frame.rotation.set(0, -now.yaw, 0);

    const speed = Math.hypot(m.vx, m.vz);
    this.#rolled += speed * dt;
    const ease = 1 - Math.exp(-14 * dt);
    let most = 0;
    for (let i = 0; i < pieces; i++) {
      const high = pileHigh(this.#data, plow.load[i] as number);
      this.#high[i] = (this.#high[i] as number) + (high - (this.#high[i] as number)) * ease;
      most = Math.max(most, this.#high[i] as number);
    }
    this.#pile.visible = most > 0.02;
    if (!this.#pile.visible) return;
    this.#heap(plow, at, w, lies);
  }

  /** Shapes the pile: steep against the blade, and running out ahead of it at the foot. */
  #heap(
    plow: Plow,
    at: { x: number; z: number; yaw: number },
    w: number,
    lies: (x: number, z: number) => number,
  ): void {
    const { slope, blade } = this.#data.plow;
    const n = blade.pieces;
    const [s, c] = [Math.sin(at.yaw), Math.cos(at.yaw)];
    const each = w / n;
    for (let i = 0; i < this.#across; i++) {
      const piece = Math.min(n - 1, Math.max(0, i - 2));
      const past = i < 2 ? 2 - i : i > n + 1 ? i - n - 1 : 0;
      const end = i < 2 ? 0 : 1;
      // It trails off round the end that it's rolling off, and stops short at the other.
      const flows = plow.off[end] > 0.004;
      const along =
        (piece + 0.5) * each - w / 2 + (past ? (end ? 1 : -1) * past * (flows ? 0.17 : 0.06) : 0);
      const back = past * (flows ? 0.13 : 0);
      const share = past === 0 ? 1 : past === 1 ? 0.72 : flows ? 0.3 : 0.02;
      const high = (this.#high[piece] as number) * share;
      const far = (high / slope) * 1.3;
      // It rides up over what it hasn't got to yet, so its foot is on top of that.
      const foot =
        past === 2
          ? 0
          : lies(at.x + c * along + s * (far - back), at.z + s * along - c * (far - back));
      for (let j = 0; j < DOWN; j++) {
        const t = j / (DOWN - 1);
        // Out from the blade, over a rounded crest, then down a slope that eases off at the foot.
        const ahead = -0.03 + far * t ** 1.15 - back;
        const [x, z] = [at.x + c * along + s * ahead, at.z + s * along - c * ahead];
        // Tucked in against the blade, full in front, and easing off at the foot.
        const crest = Math.sin(Math.min(1, t * 2.6 + 0.62) * (Math.PI / 2));
        const full =
          crest * (1 - t) ** 1.7 * (1 + 1.3 * t) * (1 + 0.16 * this.#lump(along, t) * share);
        const under = Math.min(foot, high) * Math.min(1, t * 1.6);
        const y = under + (high - under * 0.6) * full + 0.012 - 0.03 * t;
        this.#pos.setXYZ(i * DOWN + j, x, Math.max(-0.02, y), z);
      }
    }
    this.#pos.needsUpdate = true;
    this.#pile.geometry.computeVertexNormals();
  }

  /** Lumps in it, tumbling over and down the front as it goes along (about -1 to 1). */
  #lump(along: number, t: number): number {
    const down = t * 3.2 - this.#rolled * 1.7;
    return (
      Math.sin(along * 3.1 + down * 1.9) * 0.45 +
      Math.sin(along * 6.3 - down * 2.7 + 1.7) * 0.35 +
      Math.sin(along * 9.1 + down * 3.6 + 0.6) * 0.2
    );
  }
}
