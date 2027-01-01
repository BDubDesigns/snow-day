import * as THREE from 'three';
import type { GameEvent } from '../core/events';
import type { Body, GameState } from '../core/state';
import type { Tier } from '../data';
import { FUSE_TIP, firecrackerGeometry } from './gear/firecracker';
import { Specks } from './specks';

type Bang = Extract<GameEvent, { type: 'bang' }>;
type Lies = (x: number, z: number) => number;

/** As many of them in the air, or lying there fizzing, as ever get drawn. */
const MOST = 12;
/** Room all round one for its shadow, fuse and all (m). */
const LONG_M = 0.1;
/** How fast scraps of paper come down (m/s), and how often one that's lying there looks whether the snow under it has gone. */
const FLUTTER_MPS = 1.1;
const LOOKS = 12;

interface Scrap {
  p: THREE.Vector3;
  v: THREE.Vector3;
  turn: THREE.Euler;
  spin: number;
  size: number;
  lying: boolean;
}

/** What the toys look like: the thing itself, its fuse, the bang, and the scraps of red paper it leaves about. */
export class ToysView {
  readonly group = new THREE.Group();
  readonly #crackers: THREE.InstancedMesh;
  readonly #sparks: Specks;
  readonly #smoke: Specks;
  readonly #paper: THREE.InstancedMesh;
  readonly #scraps: Scrap[] = [];
  #many: Tier['toys'];
  #frame = 0;
  /** Where their shadows were last drawn from. */
  #shaded = new THREE.Box3();
  /** How hard the last bang shook whoever's looking, and how bright it lit everything, dying away (0 to 1). */
  #jolt = 0;
  #flash = 0;
  #time = 0;

  constructor(gear: THREE.Material, noise: THREE.Texture, tier: Tier['toys'], ever: Tier['toys']) {
    this.#many = tier;
    const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(g, m, n);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    };
    this.#crackers = many(firecrackerGeometry(), gear, MOST);
    this.#crackers.castShadow = true;
    this.#paper = many(
      new THREE.PlaneGeometry(1, 0.62),
      new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
      ever.scraps,
    );
    this.#sparks = new Specks(ever.sparks, null);
    this.#smoke = new Specks(ever.smoke, noise);
    this.group.add(this.#smoke.points, this.#sparks.points);
    this.much = tier;
  }

  /** How many of each there can be at this level. */
  set much(tier: Tier['toys']) {
    this.#many = tier;
    this.#sparks.most = tier.sparks;
    this.#smoke.most = tier.smoke;
    if (this.#scraps.length > tier.scraps)
      this.#scraps.splice(0, this.#scraps.length - tier.scraps);
  }

  setScale(pxPerM: number): void {
    this.#sparks.setScale(pxPerM);
    this.#smoke.setScale(pxPerM);
  }

  /** What it does to the eyes: a shove and a roll (radians), and how much brighter it all is for a moment. */
  get kick(): { pitch: number; roll: number; light: number } {
    const j = this.#jolt * this.#jolt;
    return {
      pitch: j * 0.02 * Math.sin(this.#time * 61),
      roll: j * 0.016 * Math.sin(this.#time * 47 + 1),
      light: this.#flash,
    };
  }

  bang(e: Bang): void {
    const many = this.#many.sparks / 160;
    const at = { x: e.x, y: e.y + 0.05, z: e.z };
    this.#jolt = Math.max(this.#jolt, Math.min(1, 2.6 / (1 + e.away)));
    this.#flash = Math.max(this.#flash, Math.min(1, 5 / (2 + e.away)));
    // The flash itself: one big soft light for a couple of frames, and a hot little heart to it.
    const over = { ...at, y: at.y + 0.55 };
    this.#sparks.spray({
      at: over,
      n: 1,
      spread: 0,
      size: 2.5,
      life: 0.1,
      from: 0xd98a3a,
      to: 0x401800,
    });
    this.#sparks.spray({
      at,
      n: 2,
      spread: 0.5,
      size: 1,
      life: 0.12,
      from: 0xfff3cf,
      to: 0xff7a1c,
    });
    this.#sparks.spray({
      ...{ at, n: 46 * many, dir: { x: 0, y: 2.6, z: 0 }, spread: 8.5, size: 0.03, life: 0.42 },
      ...{ from: 0xffe2a0, to: 0xd03c08, fall: 0.8, drag: 2.6 },
    });
    // Gray smoke rolls up out of the hole and hangs about.
    const puffs = this.#many.smoke / 10;
    this.#smoke.spray({
      ...{ at, n: puffs, dir: { x: 0, y: 1.7, z: 0 }, spread: 1.5, size: 0.42, grows: 3.4 },
      ...{ life: 2.6, from: 0x8f9096, to: 0xc3c8d1, alpha: 0.34, fall: -0.02, drag: 2.3 },
    });
    this.#smoke.spray({
      ...{ at, n: puffs * 0.5, dir: { x: 0, y: 0.7, z: 0 }, spread: 0.9, size: 0.3, grows: 2.2 },
      ...{ life: 0.9, from: 0x4b4a4d, to: 0x8d8f95, alpha: 0.4, drag: 2.8 },
    });
    for (let i = 0; i < this.#many.scraps / 6; i++) this.#scrap(at);
  }

  #scrap(at: { x: number; y: number; z: number }): void {
    if (this.#scraps.length >= this.#many.scraps) this.#scraps.shift();
    const a = Math.random() * Math.PI * 2;
    const out = 1.5 + Math.random() * 5;
    this.#scraps.push({
      p: new THREE.Vector3(at.x, at.y, at.z),
      v: new THREE.Vector3(Math.cos(a) * out, 2.5 + Math.random() * 5, Math.sin(a) * out),
      turn: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      spin: 6 + Math.random() * 12,
      size: 0.012 + Math.random() * 0.02,
      lying: false,
    });
  }

  /** A fuse burning, or a lighter held to one. */
  fizz(tip: THREE.Vector3, dt: number): void {
    const many = Math.min(1.4, this.#many.sparks / 160) * dt * 60;
    this.#sparks.spray({
      ...{ at: tip, n: 1.5 * many, spread: 1.1, size: 0.006, life: 0.17 },
      ...{ from: 0xfff0c0, to: 0xff6a10, fall: 0.5, drag: 3 },
    });
    this.#sparks.spray({
      ...{ at: tip, n: many, spread: 0, size: 0.055, life: 0.035, from: 0xffb050 },
    });
    this.#smoke.spray({
      ...{ at: tip, n: 0.3 * many, dir: { x: 0, y: 0.35, z: 0 }, spread: 0.12, size: 0.03 },
      ...{ grows: 4, life: 0.9, from: 0xaeb3bb, alpha: 0.3, fall: -0.03, drag: 1.5 },
    });
  }

  flame(at: THREE.Vector3, dt: number): void {
    const n = dt * 60;
    const dir = { x: 0, y: 0.18, z: 0 };
    this.#sparks.spray({
      ...{ at, n, dir, spread: 0.02, size: 0.026, grows: 0.4, life: 0.09 },
      ...{ from: 0xffd070, to: 0xff6a10, drag: 0 },
    });
  }

  /** `lies` is how high the snow is at a spot. `shade` hears where a cracker's moved, since its shadow goes with it. */
  update(
    bodies: readonly Body[],
    lies: Lies,
    dt: number,
    shade: (where: THREE.Box3) => void,
  ): void {
    this.#time += dt;
    this.#frame++;
    this.#jolt = Math.max(0, this.#jolt - dt * 2.6);
    this.#flash = Math.max(0, this.#flash - dt * 9);
    this.#place(bodies, dt, shade);
    this.#flutter(lies, dt);
    this.#sparks.update(dt);
    this.#smoke.update(dt);
  }

  #place(bodies: readonly Body[], dt: number, shade: (where: THREE.Box3) => void): void {
    const [m, q, e] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler()];
    const one = new THREE.Vector3(1, 1, 1);
    const [was, now] = [this.#shaded, new THREE.Box3()];
    let n = 0;
    for (const b of bodies) {
      if (!b.toy || n >= MOST) continue;
      // End over end through the air, and then it lies however it landed, its fuse up out of the snow.
      const spin = b.resting ? 0.5 : b.ageS * 13;
      q.setFromEuler(e.set(b.resting ? 0.3 : spin * 0.4, b.id * 2.1, -spin));
      m.compose(new THREE.Vector3(b.x, b.y, b.z), q, one);
      this.#crackers.setMatrixAt(n++, m);
      now.expandByPoint(new THREE.Vector3(b.x, b.y, b.z));
      if (dt > 0) this.fizz(FUSE_TIP.clone().applyMatrix4(m), dt);
    }
    if (n || this.#crackers.count) this.#crackers.instanceMatrix.needsUpdate = true;
    this.#crackers.count = n;
    if (n) now.expandByScalar(LONG_M);
    if (now.equals(was)) return;
    // Where it was and where it is, so it never leaves its shadow behind.
    for (const box of [was, now]) if (!box.isEmpty()) shade(box);
    this.#shaded = now;
  }

  #flutter(lies: Lies, dt: number): void {
    if (!this.#scraps.length && !this.#paper.count) return;
    let moved = this.#paper.count !== this.#scraps.length;
    const [m, q, size] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3()];
    this.#scraps.forEach((s, i) => {
      if (s.lying) {
        // Somebody's dug it out from under, so down it goes with the rest.
        if ((i + this.#frame) % LOOKS || lies(s.p.x, s.p.z) > s.p.y - 0.03) {
          if (!moved) return;
        } else s.lying = false;
      }
      if (!s.lying && dt > 0) {
        // Paper hardly weighs a thing: the air stops it almost at once, and then it swings its way down.
        const slow = Math.exp(-3.2 * dt);
        s.v.x *= slow;
        s.v.z *= slow;
        s.v.y = Math.max(-FLUTTER_MPS, s.v.y * slow - 9.8 * dt * 0.6);
        s.p.addScaledVector(s.v, dt);
        s.p.x += Math.sin(this.#time * 5 + i) * 0.4 * dt;
        s.turn.x += s.spin * dt;
        s.turn.z += s.spin * 0.6 * dt;
        const floor = lies(s.p.x, s.p.z) + 0.006;
        if (s.p.y < floor && s.v.y < 0) {
          s.p.y = floor;
          s.turn.set(-Math.PI / 2 + Math.sin(i * 7) * 0.35, Math.sin(i * 3) * 0.3, i * 2.4);
          s.lying = true;
        }
      }
      moved = true;
      m.compose(s.p, q.setFromEuler(s.turn), size.setScalar(s.size * 1.6));
      this.#paper.setMatrixAt(i, m);
      // Mostly red outside, some of it the plain inside, and some of it burnt.
      const shade = i % 5;
      this.#paper.setColorAt(i, shade === 1 ? PLAIN : shade === 3 ? BURNT : RED);
    });
    if (!moved) return;
    this.#paper.count = this.#scraps.length;
    this.#paper.instanceMatrix.needsUpdate = true;
    if (this.#paper.instanceColor) this.#paper.instanceColor.needsUpdate = true;
  }

  /** Another morning's snow is over all of it. */
  clear(): void {
    this.#scraps.length = 0;
  }

  /** Goes on in another yard's metres. */
  move(by: THREE.Matrix4): void {
    this.#sparks.move(by);
    this.#smoke.move(by);
    const turn = new THREE.Matrix4().extractRotation(by);
    for (const s of this.#scraps) {
      s.p.applyMatrix4(by);
      s.v.applyMatrix4(turn);
    }
  }

  /** How near the closest burning fuse is to somebody (m), for how loud it hisses. */
  static nearest({ bodies, player: p, friend }: GameState, theirs: number | null): number {
    let near = p.lit === null ? Infinity : 0.4;
    for (const b of bodies) if (b.toy) near = Math.min(near, Math.hypot(b.x - p.x, b.z - p.z));
    if (theirs !== null && friend)
      near = Math.min(near, Math.hypot(friend.x - p.x, friend.z - p.z));
    return near;
  }
}

const RED = new THREE.Color(0xa81414);
const PLAIN = new THREE.Color(0xcdb99a);
const BURNT = new THREE.Color(0x2b2320);
