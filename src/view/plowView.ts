import * as THREE from 'three';
import type { Motor } from '../core/drive';
import { rideOf } from '../core/drive';
import { bladeAt, pileHigh, type Plow } from '../core/plow';
import type { GameData } from '../data';
import { asGear, joinGear, METAL, PLASTIC } from './gear/material';
import { seen } from './rideView';
import { softShade } from './softShade';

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
const DOWN = 12;
/** How far down it the crest is, as a share. */
const CREST = 0.2;

/** How far forward the blade is this high up it, both as shares of its height. */
function leansOut(up: number): number {
  for (let i = 1; i < CURVE.length; i++) {
    const [f1, y1] = CURVE[i] as readonly [number, number];
    if (up > y1) continue;
    const [f0, y0] = CURVE[i - 1] as readonly [number, number];
    return f0 + ((f1 - f0) * Math.max(0, up - y0)) / (y1 - y0);
  }
  return CURVE[CURVE.length - 1]?.[0] ?? 0;
}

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

const RAM = 0x9aa1a8;
const LENS = 0xf3ead2;
type At = readonly [number, number, number];

/** A round steel bar from one spot to another, this thick (m). */
function bar(from: At, to: At, r: number, colour: number): THREE.BufferGeometry {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const geo = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()));
  const { x, y, z } = a.add(b).multiplyScalar(0.5);
  return asGear(moved(geo, x, y, z), METAL, colour);
}
const UP = new THREE.Vector3(0, 1, 0);

/** How far behind the bumper the arms hang from, under the front of it (m), and how thick what lifts them is. */
const UNDER = 0.42;
const RAM_R = 0.024;

/** What's bolted to the front of whatever it's on: the post, its foot, and a pair of lights up over the blade. */
function postShape(low: number, high: number): THREE.BufferGeometry {
  const parts = [
    bar([-0.42, low, 0], [0.42, low, 0], 0.04, FRAME),
    bar([-0.42, low, 0], [-0.42, low, UNDER], 0.035, FRAME),
    bar([0.42, low, 0], [0.42, low, UNDER], 0.035, FRAME),
    bar([-0.3, low, 0], [-0.3, high, 0], 0.026, FRAME),
    bar([0.3, low, 0], [0.3, high, 0], 0.026, FRAME),
    bar([-0.62, high, 0], [0.62, high, 0], 0.026, FRAME),
    bar([-0.3, (low + high) / 2, 0], [0.3, (low + high) / 2, 0], 0.022, FRAME),
  ];
  for (const s of [-1, 1]) {
    const y = high + 0.1;
    const lamp = (geo: THREE.BufferGeometry, z: number): THREE.BufferGeometry =>
      moved(geo.rotateX(Math.PI / 2), s * 0.52, y, z);
    parts.push(asGear(lamp(new THREE.CylinderGeometry(0.09, 0.065, 0.1, 14), 0), PLASTIC, FRAME));
    parts.push(
      asGear(lamp(new THREE.CylinderGeometry(0.078, 0.078, 0.012, 14), -0.052), PLASTIC, LENS),
    );
  }
  return joinGear(parts);
}

/** The arms that push the blade, back to where they hinge, and the pair of rams that swing it. */
function armShape(long: number): THREE.BufferGeometry {
  const parts = [bar([-0.42, 0, 0], [0.42, 0, 0], 0.03, FRAME)];
  for (const s of [-1, 1]) {
    parts.push(bar([s * 0.4, 0, 0], [s * 0.09, 0, -long], 0.034, FRAME));
    parts.push(bar([s * 0.24, 0.03, -long * 0.35], [s * 0.42, 0.03, -long * 0.96], RAM_R, RAM));
  }
  return joinGear(parts);
}

/** The blade on the front of whatever they're driving, and the snow rolling along in front of it. */
export class PlowView {
  /** In the town's own metres. */
  readonly group = new THREE.Group();
  readonly #data: GameData;
  readonly #blade: THREE.Mesh;
  readonly #post: THREE.Mesh;
  readonly #arms: THREE.Mesh;
  readonly #ram: THREE.Mesh;
  /** From the blade back to the post, and to where the arms hinge, and how high up both ends of the post are (m). */
  readonly #back: number;
  readonly #long: number;
  readonly #low: number;
  readonly #top: number;
  readonly #pile: THREE.Mesh;
  readonly #pos: THREE.BufferAttribute;
  readonly #lies: THREE.BufferAttribute;
  /** Which bit of snow each corner shows, as it rolls down the front and along to the end. */
  readonly #lie: THREE.BufferAttribute;
  /** Where the blade was last drawn, and whether there's any snow on it to be seen. */
  readonly at = { x: 0, z: 0, yaw: 0 };
  piled = false;
  /** How high the snow stands at the left end of it, and at the right (m). */
  readonly ends: [number, number] = [0, 0];
  /** How far it's gone along the blade to the right (m). */
  #along = 0;
  readonly #across: number;
  /** How high it stands along the blade, easing to where it really is. */
  readonly #high: Float32Array;
  /** How far it's rolled (m), for the lumps in it. */
  #rolled = 0;

  /** `snow` draws the pile, so it's the same snow as what comes off the road. Without any, there's no pile. */
  constructor(
    data: GameData,
    gear: THREE.Material,
    snow: THREE.Material | null,
    { on, mount }: Plow,
  ) {
    this.#data = data;
    const { h, pieces } = data.plow.blade;
    this.#back = mount.aheadM - rideOf(data, on).d / 2 - 0.02;
    this.#top = mount.postM;
    this.#low = mount.postM * 0.42;
    this.#long = this.#back + UNDER - h * 0.32;
    this.#blade = new THREE.Mesh(bladeShape(data.plow), gear);
    this.#post = new THREE.Mesh(postShape(this.#low, this.#top), gear);
    this.#arms = new THREE.Mesh(armShape(this.#long), gear);
    this.#ram = new THREE.Mesh(bar([0, 0, 0], [0, 1, 0], RAM_R, RAM), gear);
    // Two more at each end, where it runs out round the side of the blade.
    this.#across = pieces + 4;
    this.#high = new Float32Array(pieces);
    const geo = new THREE.BufferGeometry();
    const all = this.#across * DOWN;
    this.#pos = new THREE.BufferAttribute(new Float32Array(all * 3), 3);
    this.#lies = new THREE.BufferAttribute(new Float32Array(all * 2), 2);
    this.#lie = new THREE.BufferAttribute(new Float32Array(all * 3), 3);
    this.#pos.setUsage(THREE.DynamicDrawUsage);
    this.#lie.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < all; i++) this.#lies.setXY(i, 0.4, 1);
    geo.setAttribute('position', this.#pos);
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(all * 3), 3));
    geo.setAttribute('aSnow', this.#lies);
    geo.setAttribute('aLie', this.#lie);
    const index: number[] = [];
    for (let i = 0; i < this.#across - 1; i++)
      for (let j = 0; j < DOWN - 1; j++) {
        const k = i * DOWN + j;
        index.push(k, k + DOWN, k + 1, k + DOWN, k + DOWN + 1, k + 1);
      }
    geo.setIndex(index);
    this.#pile = new THREE.Mesh(geo);
    this.#snowy = snow !== null;
    if (snow) this.#pile.material = snow;
    this.#pile.frustumCulled = false;
    this.#pile.receiveShadow = true;
    this.#under = softShade(data.plow.blade.w + 0.3, 1.1, 0.6, 0.5);
    this.#under.visible = false;
    this.group.add(this.#blade, this.#post, this.#arms, this.#ram, this.#pile, this.#under);
  }

  /** What it throws on the snow where the sun's own shadow of it isn't drawn. */
  readonly #under: THREE.Mesh;

  /** Whether it throws the sun's own shadow, or a soft one that goes along with it. */
  set casts(on: boolean) {
    for (const mesh of [this.#blade, this.#post, this.#arms, this.#ram]) mesh.castShadow = on;
    this.#under.visible = !on;
  }

  #snowy: boolean;
  /** What the roads' snow is drawn with today, or null with none of it about. */
  set snow(snow: THREE.Material | null) {
    this.#snowy = snow !== null;
    if (snow) this.#pile.material = snow;
  }

  /** From the blade back to what it hangs off (m). */
  get backM(): number {
    return this.#back;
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
    // Down, it's on the road. Up, it hangs off whatever it's on, however deep the snow under that is.
    const up = plow.up * plow.up * (3 - 2 * plow.up) * (liftsM + m.y);
    this.#blade.position.set(at.x, up, at.z);
    this.#blade.rotation.set(0, -at.yaw, 0);
    this.#under.position.set(at.x, m.y + 0.03, at.z);
    this.#under.rotation.y = -at.yaw;
    this.#hang(now.yaw, at, m.y, up);

    const speed = Math.hypot(m.vx, m.vz);
    this.#rolled += speed * dt;
    this.#along += speed * dt * Math.sin(plow.angle) * 0.8;
    Object.assign(this.at, at);
    const ease = 1 - Math.exp(-14 * dt);
    let most = 0;
    for (let i = 0; i < pieces; i++) {
      const high = pileHigh(this.#data, plow.load[i] as number);
      this.#high[i] = (this.#high[i] as number) + (high - (this.#high[i] as number)) * ease;
      most = Math.max(most, this.#high[i] as number);
    }
    this.ends[0] = this.#high[0] ?? 0;
    this.ends[1] = this.#high[pieces - 1] ?? 0;
    this.piled = this.#pile.visible = this.#snowy && most > 0.02;
    if (!this.#pile.visible) return;
    this.#heap(plow, at, w, lies);
  }

  /** Hangs the arms and what lifts them between the blade and the front of what it's on, which is this high up. */
  #hang(yaw: number, at: { x: number; z: number }, y: number, up: number): void {
    const { h } = this.#data.plow.blade;
    const [fx, fz] = [Math.sin(yaw), -Math.cos(yaw)];
    const spot = (back: number, high: number): THREE.Vector3 =>
      new THREE.Vector3(at.x - fx * back, high, at.z - fz * back);
    this.#post.position.copy(spot(this.#back, y));
    this.#post.rotation.set(0, -yaw, 0);
    const hinge = spot(this.#back + UNDER, y + this.#low);
    const front = spot(h * 0.32, up + h * 0.36);
    this.#arms.position.copy(hinge);
    this.#arms.rotation.set(
      Math.asin(Math.max(-0.9, Math.min(0.9, (front.y - hinge.y) / this.#long))),
      -yaw,
      0,
      'YXZ',
    );
    const [top, foot] = [spot(this.#back, y + this.#top * 0.97), front.lerp(hinge, 0.2)];
    this.#ram.position.copy(foot);
    this.#ram.scale.set(1, top.distanceTo(foot), 1);
    this.#ram.quaternion.setFromUnitVectors(UP, top.sub(foot).normalize());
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
        // Up the curve of the blade, over a rounded crest, then down a slope that eases off at the foot.
        const u = Math.max(0, (t - CREST) / (1 - CREST));
        const rise = t < CREST ? 0.8 + 0.2 * Math.sin(((t / CREST) * Math.PI) / 2) : 1;
        const full = rise * (1 - u) ** 1.5 * (1 + 1.35 * u);
        const lumps = 1 + 0.15 * this.#lump(along, t) * share * Math.min(1, t * 6);
        const under = Math.min(foot, high) * Math.min(1, t * 1.6);
        const y = under + (high - under * 0.6) * full * lumps + 0.012 - 0.03 * t;
        const ahead = leansOut(y / blade.h) * blade.h + 0.02 + far * t ** 1.1 - back;
        const [x, z] = [at.x + c * along + s * ahead, at.z + s * along - c * ahead];
        this.#pos.setXYZ(i * DOWN + j, x, Math.max(-0.02, y), z);
        // It tumbles down the front, and works its way along to the end it comes off.
        this.#lie.setXYZ(i * DOWN + j, along - this.#along, y * 0.4, far * t * 1.3 - this.#rolled);
      }
    }
    this.#pos.needsUpdate = this.#lie.needsUpdate = true;
    this.#pile.geometry.computeVertexNormals();
  }

  /** Lumps in it, tumbling over and down the front as it goes along (about -1 to 1). */
  #lump(from: number, t: number): number {
    const along = from - this.#along;
    const down = t * 3.2 - this.#rolled * 1.7;
    return (
      Math.sin(along * 3.1 + down * 1.9) * 0.45 +
      Math.sin(along * 6.3 - down * 2.7 + 1.7) * 0.35 +
      Math.sin(along * 9.1 + down * 3.6 + 0.6) * 0.2
    );
  }
}
