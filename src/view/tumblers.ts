import * as THREE from 'three';
import type { Look } from '../data';

interface Tumbler {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  flat: number;
  turn: THREE.Quaternion;
  /** 0 to 1: it sinks away once it's done. */
  shown: number;
  /** How long it's been lying still (s). */
  still: number;
}

/** How deep the snow is at a spot (m). */
type Lies = (x: number, z: number) => number;

/** How much of its speed one keeps in a second of rolling through snow, and how it takes to a slope (m/s²). */
const ROLL = 0.02;
const DOWNHILL = 6;
/** On less snow than this it's rolled out onto the road, and it crumbles away (m). */
const BARE_M = 0.04;
/** How far either side it feels for which way is down (m). */
const FEEL_M = 0.18;

/**
 * Lumps that come off the end of a plow and tumble down the bank, and lie where they stop. Only for show, and only
 * where there's the power for it. It's a fixed pool, and the ones that have lain longest go first.
 */
export class Tumblers {
  readonly mesh: THREE.InstancedMesh;
  readonly #paint = new THREE.MeshLambertMaterial();
  /** How many there ever are. */
  readonly most: number;
  readonly #live: Tumbler[] = [];
  #ticks = 0;

  constructor(shape: THREE.BufferGeometry, max: number) {
    this.most = max;
    this.mesh = new THREE.InstancedMesh(shape, this.#paint, max);
    this.mesh.name = 'tumblers';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.count = 0;
  }

  /** Takes on the colour of the snow it's in. */
  setLook({ fresh, churned }: Look['snow']): void {
    this.#paint.color.set(fresh).lerp(TINT.set(churned), 0.4);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.#paint.dispose();
    this.mesh.dispose();
  }

  /** It all starts over. */
  clear(): void {
    this.#live.length = this.mesh.count = 0;
  }

  add(at: THREE.Vector3Like, go: THREE.Vector3Like): void {
    if (this.#live.length >= this.most) this.#live.shift();
    this.#live.push({
      ...{ x: at.x, y: at.y, z: at.z, vx: go.x, vy: go.y, vz: go.z },
      // Mostly small, with a good one now and then.
      r: 0.022 + 0.07 * Math.random() ** 2.6,
      flat: 0.6 + Math.random() * 0.35,
      turn: new THREE.Quaternion().random(),
      ...{ shown: 1, still: 0 },
    });
  }

  update(lies: Lies, dt: number): void {
    if (!this.#live.length || dt <= 0) return;
    this.#ticks++;
    let moved = false;
    for (let i = this.#live.length - 1; i >= 0; i--) {
      const c = this.#live[i] as Tumbler;
      if (c.still > 0.3) {
        // Asleep. Now and then it looks whether what it's lying on has been plowed away, or has buried it.
        if ((this.#ticks + i) % 15 !== 0) continue;
        const on = lies(c.x, c.z);
        if (on > c.y + c.r) this.#live.splice(i, 1);
        else if (on < c.y - 0.05) c.still = 0;
        else continue;
      }
      moved = true;
      this.#roll(c, lies, dt);
      if (c.shown <= 0) this.#live.splice(i, 1);
    }
    if (moved) this.#place();
  }

  #roll(c: Tumbler, lies: Lies, dt: number): void {
    const on = lies(c.x, c.z);
    if (c.y > on + 0.02 || c.vy > 0) {
      c.vy -= 9.8 * dt;
      c.y += c.vy * dt;
      if (c.y <= on) {
        c.y = on;
        c.vy = c.vy < -1.6 ? c.vy * -0.22 : 0;
      }
    } else {
      c.y = on;
      c.vy = 0;
      const steep = (DOWNHILL * dt) / (2 * FEEL_M);
      c.vx -= (lies(c.x + FEEL_M, c.z) - lies(c.x - FEEL_M, c.z)) * steep;
      c.vz -= (lies(c.x, c.z + FEEL_M) - lies(c.x, c.z - FEEL_M)) * steep;
      const keep = ROLL ** dt;
      c.vx *= keep;
      c.vz *= keep;
      if (on < BARE_M) c.shown -= dt * 3;
    }
    const mps = Math.hypot(c.vx, c.vz);
    if (mps < 0.22 && c.vy === 0 && on >= BARE_M) {
      c.still += dt;
      return;
    }
    c.still = 0;
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    AXIS.set(c.vz, 0, -c.vx).normalize();
    c.turn.premultiply(TURN.setFromAxisAngle(AXIS, Math.min(0.5, (mps * dt) / (c.r * 1.3))));
  }

  #place(): void {
    let n = 0;
    for (const c of this.#live) {
      const s = c.r * Math.max(0, c.shown);
      AT.compose(SPOT.set(c.x, c.y + s * 0.15, c.z), c.turn, SIZE.set(s, s * c.flat, s * 0.85));
      this.mesh.setMatrixAt(n++, AT);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const TINT = new THREE.Color();
const AXIS = new THREE.Vector3();
const TURN = new THREE.Quaternion();
const SPOT = new THREE.Vector3();
const SIZE = new THREE.Vector3();
const AT = new THREE.Matrix4();
