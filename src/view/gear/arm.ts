import * as THREE from 'three';
import { Hand } from './hand';
import type { Pose } from './pose';
import { Sleeve } from './sleeve';

const UPPER_M = 0.28;
const FORE_M = 0.25;
/** As far as a wrist gets from its shoulder, with the elbow not quite locked. */
export const REACH_M = (UPPER_M + FORE_M) * 0.975;

/** One whole arm: a glove, and a sleeve that bends at the elbow to reach wherever the glove is. */
export class Arm {
  readonly hand: Hand;
  readonly group = new THREE.Group();
  /** Where its two ends are, in the player's own space. */
  readonly ends = { wrist: new THREE.Vector3(), shoulder: new THREE.Vector3() };
  readonly #sleeve: Sleeve;
  /** How it was last held, for whoever moves the shoulder afterwards. */
  #last = { back: new THREE.Vector3(), up: new THREE.Vector3(), pole: new THREE.Vector3() };

  constructor(side: 1 | -1, glove: THREE.Material, cloth: THREE.Material, coat: number) {
    this.hand = new Hand(side, glove);
    this.#sleeve = new Sleeve(side, cloth, coat);
    this.group.add(this.hand.mesh, this.#sleeve.mesh);
  }

  /**
   * Where the elbow goes for a wrist there. `pole` is the way it points when it bends. The forearm is
   * always its own length, and so is the whole arm, unless the shoulder can't be put within reach.
   */
  static elbow(shoulder: THREE.Vector3, wrist: THREE.Vector3, pole: THREE.Vector3): THREE.Vector3 {
    const dir = wrist.clone().sub(shoulder);
    const reach = Math.max(0.12, dir.length());
    dir.normalize();
    const upper = UPPER_M + Math.max(0, reach - REACH_M);
    const a = (upper ** 2 - FORE_M ** 2 + reach ** 2) / (2 * reach);
    const h = Math.sqrt(Math.max(0, upper ** 2 - a ** 2));
    const out = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    return shoulder.clone().addScaledVector(dir, a).addScaledVector(out, h);
  }

  /** `from` says where the shoulder is for a wrist there: the body goes to the work, not the arm. */
  set(pose: Pose, from: (wrist: THREE.Vector3) => THREE.Vector3, pole: THREE.Vector3): void {
    this.hand.place(pose.p, pose.q);
    const wrist = this.hand.wrist(pose.p, pose.q);
    const shoulder = from(wrist);
    this.ends.wrist.copy(wrist);
    this.ends.shoulder.copy(shoulder);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(pose.q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(pose.q);
    Object.assign(this.#last, { back, up, pole: pole.clone() });
    this.#sleeve.bend(wrist, back, Arm.elbow(shoulder, wrist, pole), shoulder, up);
  }

  /** Puts its shoulder somewhere else, with the hand still where it was. */
  hang(from: THREE.Vector3): void {
    const { wrist, shoulder } = this.ends;
    const { back, up, pole } = this.#last;
    shoulder.copy(from);
    this.#sleeve.bend(wrist, back, Arm.elbow(shoulder, wrist, pole), shoulder, up);
  }
}
