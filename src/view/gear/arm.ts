import * as THREE from 'three';
import { Hand } from './hand';
import type { Pose } from './pose';
import { Sleeve } from './sleeve';

const UPPER_M = 0.28;
const FORE_M = 0.25;

/** One whole arm: a glove, and a sleeve that bends at the elbow to reach wherever the glove is. */
export class Arm {
  readonly hand: Hand;
  readonly group = new THREE.Group();
  readonly #sleeve: Sleeve;

  constructor(side: 1 | -1, glove: THREE.Material, cloth: THREE.Material, coat: number) {
    this.hand = new Hand(side, glove);
    this.#sleeve = new Sleeve(side, cloth, coat);
    this.group.add(this.hand.mesh, this.#sleeve.mesh);
  }

  /** Where the elbow goes for a wrist there. `pole` is the way it points when it bends. */
  static elbow(shoulder: THREE.Vector3, wrist: THREE.Vector3, pole: THREE.Vector3): THREE.Vector3 {
    const dir = wrist.clone().sub(shoulder);
    const reach = Math.max(0.12, dir.length());
    dir.normalize();
    // Past its reach the arm runs a little longer. The shoulder is out of sight, so only the angle shows.
    const longer = Math.max(1, reach / ((UPPER_M + FORE_M) * 0.975));
    const upper = UPPER_M * longer;
    const fore = FORE_M * longer;
    const a = (upper ** 2 - fore ** 2 + reach ** 2) / (2 * reach);
    const h = Math.sqrt(Math.max(0, upper ** 2 - a ** 2));
    const out = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    return shoulder.clone().addScaledVector(dir, a).addScaledVector(out, h);
  }

  set(pose: Pose, shoulder: THREE.Vector3, pole: THREE.Vector3): void {
    this.hand.place(pose.p, pose.q);
    const wrist = this.hand.wrist(pose.p, pose.q);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(pose.q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(pose.q);
    this.#sleeve.bend(wrist, back, Arm.elbow(shoulder, wrist, pole), shoulder, up);
  }
}
