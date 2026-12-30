import * as THREE from 'three';
import type { Motor } from '../core/drive';
import type { Place } from '../core/town';
import { roadClosed } from './mainStreet';
import { Pieces } from './propKit';

/** How long it's in the air (s), how high it goes, and how far on and off to the side it lands (m). */
const FLIES = { s: 1.1, upM: 2.3, onM: 1.4, outM: 8.4 };
/** From this far in front of whatever's driving, back to its middle, it gets hit (m). */
const NOSE_M = 3;
/** Any slower than this only nudges up to it (m/s). */
const HITS_MPS = 0.8;
/** Half as wide as the board (m). */
const HALF_M = 1.25;

/** How high the snow is at a spot in the town (m). */
export type Lies = (x: number, z: number) => number;

/** The board in front of a road that's shut off by snow somebody can plow. It doesn't survive that. */
export class ClosedBoard {
  readonly group = new THREE.Group();
  readonly #at: Place;
  readonly #stood = new THREE.Quaternion();
  /** How long ago it was hit (s), which way it's going, and which side it goes to. Null while it's standing. */
  #hit: { s: number; yaw: number; side: number; hard: number; onto: number } | null = null;

  constructor(at: Place, frame: THREE.Matrix4, solid: THREE.Material, shine: THREE.Material) {
    this.#at = at;
    const [p, lit] = [new Pieces(), new Pieces()];
    roadClosed(p, lit);
    this.group.add(new THREE.Mesh(p.geometry(), solid), new THREE.Mesh(lit.geometry(), shine));
    this.#stood.setFromRotationMatrix(frame);
    this.dawn();
  }

  /** Somebody has stood it up again overnight. */
  dawn(): void {
    this.#hit = null;
    this.group.position.set(this.#at.x, 0, this.#at.z);
    this.group.quaternion.copy(this.#stood);
  }

  /** Something this wide is driving about. Returns how fast it ran into it, if it just has (m/s). `lies` is the snow. */
  drivenAt(m: Motor, wideM: number, lies: Lies): number | null {
    if (this.#hit) return null;
    const [s, c] = [Math.sin(m.yaw), Math.cos(m.yaw)];
    const [dx, dz] = [this.#at.x - m.x, this.#at.z - m.z];
    const [ahead, across] = [dx * s - dz * c, dx * c + dz * s];
    const speed = m.vx * s - m.vz * c;
    if (speed < HITS_MPS || ahead < 0 || ahead > NOSE_M || Math.abs(across) > wideM / 2 + HALF_M)
      return null;
    const hard = Math.min(1, 0.45 + speed / 8);
    const side = across > 0.3 ? 1 : -1;
    // It comes down on top of the snow beside the road.
    const [on, out] = [FLIES.onM * hard, FLIES.outM * side];
    const onto = lies(this.#at.x + s * on + c * out, this.#at.z - c * on + s * out) + 0.05;
    this.#hit = { s: 0, yaw: m.yaw, side, hard, onto };
    return speed;
  }

  update(dt: number): void {
    const hit = this.#hit;
    if (!hit || hit.s >= FLIES.s) return;
    hit.s = Math.min(FLIES.s, hit.s + dt);
    const t = hit.s / FLIES.s;
    const [on, out] = [FLIES.onM * t * hit.hard, FLIES.outM * t * hit.side];
    const [s, c] = [Math.sin(hit.yaw), Math.cos(hit.yaw)];
    this.group.position.set(
      this.#at.x + s * on + c * out,
      hit.onto * t + 4 * FLIES.upM * hit.hard * t * (1 - t),
      this.#at.z - c * on + s * out,
    );
    // Over backwards, with a twist, until it's flat on its back.
    const over = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(c, 0, s), -t * 1.5);
    const twist = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      -hit.side * t * 0.8,
    );
    this.group.quaternion.copy(this.#stood).premultiply(over).premultiply(twist);
  }
}
