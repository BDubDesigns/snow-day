import * as THREE from 'three';
import { BOARDS, type Broke, type Panel } from '../../core/farms';
import { Rng } from '../../core/rng';
import type { Farms } from '../../data';
import { splinter, stump } from './shapes';

// What's left of a fence somebody has driven through. Every board snaps in two, and the halves and the post go tumbling off ahead of
// whatever hit them, and lie where they come down until the morning.

type Lies = (x: number, z: number) => number;

interface Bit {
  /** Which mesh it's in. */
  post: boolean;
  from: THREE.Vector3;
  go: THREE.Vector3;
  was: THREE.Quaternion;
  axis: THREE.Vector3;
  spin: number;
  /** How it ends up, when (s), and how high up. */
  lies: THREE.Quaternion;
  lands: number;
  y: number;
  long: number;
  s: number;
}

const G = 9.8;
/** Halfway up the three boards, as a share of the fence. */
const BOARD_AT = [0.33, 0.63, 0.92];
/** It slides on for this long once it's down (s), and this far into the snow (m). */
const SLIDES_S = 0.35;
const SINKS_M = 0.02;

export class Bits {
  readonly group = new THREE.Group();
  readonly #boards: THREE.InstancedMesh;
  readonly #posts: THREE.InstancedMesh;
  readonly #live: { boards: Bit[]; posts: Bit[] } = { boards: [], posts: [] };
  readonly #fence: Farms['fence'];
  #most: number;
  /** Something's still moving. */
  #moves = false;

  /** `ever` is how many boards' halves there could be, and there's a post to every six. */
  constructor(fence: Farms['fence'], material: THREE.Material, ever: number) {
    this.#fence = fence;
    this.#most = ever;
    const many = (shape: THREE.BufferGeometry, n: number): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(shape, material, n);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    };
    this.#boards = many(splinter(), ever);
    this.#posts = many(stump(fence), Math.ceil(ever / 6));
  }

  set most(most: number) {
    this.#most = most;
  }

  clear(): void {
    this.#live.boards.length = this.#live.posts.length = 0;
    this.#boards.count = this.#posts.count = 0;
  }

  /** Something's gone. `lies` is how high the snow is. */
  add(panel: Panel, { panel: n, what, vx, vz }: Broke, lies: Lies): void {
    const rng = new Rng(`bits ${String(n)} ${String(what)}`);
    const { highM } = this.#fence;
    const speed = Math.hypot(vx, vz);
    const along = panel.alongX ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const stood = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), along);
    const throws = (post: boolean, from: THREE.Vector3, long: number, was: THREE.Quaternion) => {
      // Some of them go with it, and some are only knocked aside.
      const with_ = rng.range(0.35, 1.05);
      const go = new THREE.Vector3(vx * with_, rng.range(1, 2.2) + speed * 0.16, vz * with_);
      const side = rng.range(-1, 1) * (0.6 + speed * 0.14);
      go.addScaledVector(new THREE.Vector3(-vz, 0, vx).normalize(), side);
      const bit: Bit = {
        ...{ post, from, go, was, long, s: 0 },
        axis: new THREE.Vector3(rng.range(-1, 1), rng.range(-0.5, 0.5), rng.range(-1, 1)),
        spin: rng.range(3, 9) * (0.5 + Math.min(1, speed / 9)),
        lies: new THREE.Quaternion(),
        ...{ lands: 0, y: 0 },
      };
      bit.axis.normalize();
      // It goes to wherever the snow comes up to meet it.
      let on = 0;
      for (let t = 0.08; t < 3; t += 0.04) {
        on = lies(from.x + go.x * t, from.z + go.z * t);
        bit.lands = t;
        if (from.y + go.y * t - (G * t * t) / 2 <= on) break;
      }
      bit.y = on + (post ? 0.06 : 0.02) - SINKS_M;
      // Flat on its back, whichever way round, and a little down at one end.
      const flat = new THREE.Euler(rng.range(-0.1, 0.1) + (post ? 0 : Math.PI / 2), 0, 0);
      const turn = new THREE.Euler(0, rng.range(0, 6.3), (post ? Math.PI / 2 : 0) + rng.range(-0.09, 0.09), 'YXZ'); // prettier-ignore
      bit.lies.setFromEuler(turn).multiply(new THREE.Quaternion().setFromEuler(flat));
      this.#add(bit);
    };
    if (what === BOARDS) {
      const half = panel.long / 2;
      const back = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
      for (const share of BOARD_AT)
        for (const s of [0.5, 1.5]) {
          const at = new THREE.Vector3(panel.x, highM * share, panel.z);
          at.addScaledVector(along, half * s);
          // The ends that broke are toward each other.
          const was = s < 1 ? stood.clone() : stood.clone().multiply(back);
          throws(false, at, half, was);
        }
    } else
      throws(true, new THREE.Vector3(panel.x, highM * 0.5, panel.z), 1, new THREE.Quaternion());
    this.#moves = true;
  }

  #add(bit: Bit): void {
    const all = bit.post ? this.#live.posts : this.#live.boards;
    // The ones that have lain longest go first.
    while (all.length >= Math.max(1, Math.floor(this.#most / (bit.post ? 6 : 1)))) all.shift();
    all.push(bit);
  }

  /** Returns whether anything's moved. */
  update(dt: number): boolean {
    if (!this.#moves || dt <= 0) return false;
    this.#moves = false;
    for (const [all, mesh] of [
      [this.#live.boards, this.#boards],
      [this.#live.posts, this.#posts],
    ] as const) {
      all.forEach((b, i) => {
        b.s += dt;
        if (b.s < b.lands + SLIDES_S + dt) this.#moves = true;
        mesh.setMatrixAt(i, this.#now(b));
      });
      mesh.count = all.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    return true;
  }

  #now(b: Bit): THREE.Matrix4 {
    const t = Math.min(b.s, b.lands);
    const slid = Math.min(1, Math.max(0, b.s - b.lands) / SLIDES_S);
    const on = t + 0.12 * slid * (2 - slid);
    AT.copy(b.from).addScaledVector(b.go, on);
    const y = b.from.y + b.go.y * t - (G * t * t) / 2;
    AT.y = b.s < b.lands ? Math.max(b.y, y) : b.y;
    TURN.setFromAxisAngle(b.axis, b.spin * t).multiply(b.was);
    // Over the last of the way down it's already coming round to how it'll lie.
    const settled = THREE.MathUtils.smoothstep(b.s, b.lands * 0.6, b.lands + SLIDES_S * 0.5);
    TURN.slerp(b.lies, settled);
    SIZE.set(b.long, 1, 1);
    return NOW.compose(AT, TURN, SIZE);
  }
}

const AT = new THREE.Vector3();
const TURN = new THREE.Quaternion();
const SIZE = new THREE.Vector3();
const NOW = new THREE.Matrix4();
