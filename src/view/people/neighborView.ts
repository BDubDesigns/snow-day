import * as THREE from 'three';
import { eyeOf } from '../../core/aim';
import type { Neighbor, Why } from '../../core/neighbors';
import type { GameState } from '../../core/state';
import { placeOf } from '../../core/town';
import type { GameData, Porch } from '../../data';
import type { Burst } from '../particles';
import { townFrame } from '../townView';
import { ease } from './body';
import { dress } from './person';
import { Skeleton } from './skeleton';

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** Nobody's drawn past this, or moves past that (m). */
const SEEN_M = 95;
const MOVES_M = 60;
/** Their breath's too thin to see from any further (m), and how often it comes (s). */
const BREATH_M = 16;
const BREATH_S = 3.5;
/** Hips to soles (m), for keeping both feet where they are while the hips move over them. */
const LEG_M = 0.9;
/** How far a neck turns to each side, up and down (radians). */
const NECK = { side: 1.2, up: 0.4, down: 0.55 };

const SIDES = [
  ['l', 1],
  ['r', -1],
] as const;
/** How long a foot's off the ground in a stamp (s). */
const STAMP_S = 0.42;
/** An open hand: the first joint of each finger in line with the palm, and the others with that. */
const KNUCKLE = new THREE.Quaternion(0, -Math.SQRT1_2, 0, Math.SQRT1_2);
const FLAT = new THREE.Quaternion();

/** How each wave goes: how far up the elbow is, how far the hand swings, and how many times a second. */
const WAVES: Readonly<Record<Why, { high: number; swing: number; hz: number }>> = {
  hello: { high: -0.25, swing: 0.34, hz: 1.7 },
  passing: { high: -0.4, swing: 0.3, hz: 2.2 },
  thanks: { high: 0.55, swing: 0.5, hz: 1.6 },
};

/** Up, held, and down again (0 to 1), over something that lasts `long`. */
const swell = (s: number, long: number, up: number, down: number): number =>
  ease(0, up, s) * (1 - ease(long - down, long, s));

/** Somebody out on their porch. The rules say what they're up to, and this is how it looks. */
export class NeighborView {
  readonly group = new THREE.Group();
  readonly #bones = new Skeleton();
  readonly #data: GameData;
  readonly #head: THREE.Bone;
  readonly #fingers: THREE.Bone[];
  #clock: number;
  /** Which way they're looking (radians), easing over to wherever that ought to be. */
  readonly #gaze = { yaw: 0, pitch: 0.1 };
  /** Which foot most of their weight's on (-1 to 1), where that's going, and how long until it changes (s). */
  #weight = 0.6;
  #onto = 0.6;
  #shiftS = 3;
  /** How far into stamping their feet they are (s), or how long until they do, below nought. */
  #stampS = -8;
  #breathS = 1;
  readonly #eye = new THREE.Vector3();
  readonly #back = new THREE.Matrix4();
  readonly #over = new THREE.Vector3();

  constructor(data: GameData, n: Neighbor, who: Porch, cloth: THREE.Material) {
    this.#data = data;
    // Two of them out at once wouldn't breathe in step.
    this.#clock = n.x * 1.7 + 10;
    const { tall, wide } = who.build;
    const mesh = new THREE.SkinnedMesh(dress(this.#bones, who), cloth);
    mesh.add(this.#bones.root);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.#bones.bones));
    // As far as they reach, arms up. Otherwise it'd be worked out from every spot on them.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.4);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.scale.set(tall * wide, tall, tall * wide);
    this.group.add(mesh);
    this.group.matrixAutoUpdate = false;
    this.group.matrix
      .copy(townFrame(placeOf(data, n.house)))
      .multiply(new THREE.Matrix4().makeRotationY((who.faceDeg * Math.PI) / 180))
      .setPosition(
        new THREE.Vector3(n.x, n.y, n.z).applyMatrix4(townFrame(placeOf(data, n.house))),
      );
    this.#head = this.#bones.bone('Head');
    this.#fingers = ['index', 'middle', 'ring', 'pinky'].flatMap((f) =>
      [1, 2, 3].map((i) => this.#bones.bone(`${f}_0${String(i)}_r`)),
    );
  }

  /** One frame. Says whether their shadow's worth drawing again. `puff` is for their breath. */
  update(n: Neighbor, state: GameState, dt: number, puff: (b: Burst) => void): boolean {
    this.group.visible = n.here;
    if (!n.here) return false;
    const { x, y, z } = eyeOf(state, this.#data);
    this.group.updateWorldMatrix(true, false);
    const eye = this.#eye
      .set(x, y, z)
      .applyMatrix4(this.#back.copy(this.group.matrixWorld).invert());
    const away = eye.length();
    this.group.visible = away < SEEN_M;
    if (away > MOVES_M) return false;
    this.#clock += dt;
    const bones = this.#bones;
    bones.pose('idle', this.#clock);
    const settled = this.#stand(n, dt);
    this.#look(n, eye, dt);
    if (n.doing === 'wave') this.#wave(n);
    if (n.doing === 'flinch') this.#flinch(n);
    if (away < BREATH_M) this.#breathe(dt, puff);
    return n.doing !== 'stand' || settled;
  }

  /** Shifts from one foot to the other, and now and then stamps the cold out of them. */
  #stand(n: Neighbor, dt: number): boolean {
    this.#shiftS -= dt;
    if (this.#shiftS < 0) {
      this.#onto = -Math.sign(this.#onto) * (0.55 + Math.random() * 0.45);
      this.#shiftS = 5 + Math.random() * 6;
    }
    const was = Math.abs(this.#onto - this.#weight);
    this.#weight += (this.#onto - this.#weight) * (1 - Math.exp(-2.6 * dt));
    this.#stampS += dt;
    if (this.#stampS > STAMP_S * 4) this.#stampS = -12 - Math.random() * 14;
    // Nobody stamps in the middle of a wave.
    if (this.#stampS > 0 && n.doing !== 'stand' && this.#stampS < dt * 2) this.#stampS = -4;

    const bones = this.#bones;
    const over = this.#weight * 0.034;
    // Ducking behind their hands, their knees give too.
    const duck = n.doing === 'flinch' ? swell(n.s, n.forS, 0.14, 0.5) : 0;
    bones.shift(this.#over.set(over, -0.004 * Math.abs(this.#weight) - 0.045 * duck, 0));
    const lean = Math.atan2(over, LEG_M);
    for (const [s, side] of SIDES) {
      const step = this.#stampS - (side > 0 ? 0 : STAMP_S);
      const beat = step > 0 && step < STAMP_S * 3 ? (step / STAMP_S) % 2 : 2;
      const lift = beat < 1 ? Math.sin(beat * Math.PI) ** 2 : 0;
      // The leg with nothing on it gives a little at the knee.
      const slack = Math.max(0, -side * this.#weight) * 0.13;
      const knee = slack + lift * 0.42 + duck * 0.33;
      const apart = side * 0.045 - lean;
      bones.turn(`thigh_${s}`, Z, apart).turn(`foot_${s}`, Z, -apart);
      bones.turn(`thigh_${s}`, X, -knee).turn(`calf_${s}`, X, knee * 1.9);
      bones.turn(`foot_${s}`, X, -knee * 0.9);
    }
    bones.turn('spine_01', Z, this.#weight * 0.03);
    return was > 0.03 && Math.abs(this.#onto - this.#weight) <= 0.03;
  }

  /** Turns their head to the player, or lets it wander along the street and over the yard. */
  #look(n: Neighbor, eye: THREE.Vector3, dt: number): void {
    const { tallM } = this.#data.people.manners;
    const t = this.#clock;
    const to = n.watching
      ? {
          yaw: Math.atan2(eye.x, eye.z),
          pitch: -Math.atan2(eye.y - tallM * 0.95, Math.hypot(eye.x, eye.z)),
        }
      : {
          yaw: 0.45 * Math.sin(t * 0.21) + 0.28 * Math.sin(t * 0.53 + 1),
          pitch: 0.13 + 0.07 * Math.sin(t * 0.37),
        };
    const gaze = this.#gaze;
    const by = 1 - Math.exp(-(n.watching ? 5 : 1.6) * dt);
    gaze.yaw += (THREE.MathUtils.clamp(to.yaw, -NECK.side, NECK.side) - gaze.yaw) * by;
    gaze.pitch += (THREE.MathUtils.clamp(to.pitch, -NECK.up, NECK.down) - gaze.pitch) * by;
    const thanks = n.doing === 'wave' && n.why === 'thanks';
    // A nod as the hand comes down.
    const nod = thanks ? 0.3 * swell(n.s - n.forS + 0.9, 0.8, 0.3, 0.4) : 0;
    for (const [bone, share] of [
      ['spine_03', 0.18],
      ['neck_01', 0.3],
      ['Head', 0.52],
    ] as const)
      this.#bones.turn(bone, X, (gaze.pitch + nod) * share).turn(bone, Y, gaze.yaw * share);
  }

  #wave(n: Neighbor): void {
    const { high, swing, hz } = WAVES[n.why];
    // Quicker for somebody who'll be gone in a moment.
    const up = swell(n.s, n.forS, n.why === 'passing' ? 0.25 : 0.42, 0.45);
    const wag = Math.sin((n.s - 0.3) * hz * Math.PI * 2) * swing * ease(0.2, 0.5, n.s);
    const bones = this.#bones;
    const way = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    bones.turn('spine_02', Z, (n.why === 'thanks' ? -0.09 : -0.04) * up);
    bones.aim('upperarm_r', 'lowerarm_r', way(-1, high, 0.3), up);
    bones.aim('lowerarm_r', 'hand_r', way(wag - 0.22, 1, 0.22), up, Z);
    bones.aim('hand_r', 'middle_01_r', way(wag * 1.5 - 0.12, 1, 0.08), up, Z);
    this.#fingers.forEach((f, i) => {
      f.quaternion.slerp(i % 3 ? FLAT : KNUCKLE, 0.85 * up);
    });
  }

  /** Both hands up in front of their face, and turning away from it. */
  #flinch(n: Neighbor): void {
    const k = swell(n.s, n.forS, 0.11, 0.55);
    const bones = this.#bones;
    bones.pose('hit', Math.min(n.s, 0.32), 0.6 * k);
    bones
      .turn('spine_01', Y, 0.22 * k)
      .turn('spine_01', X, 0.1 * k)
      .turn('spine_03', X, 0.18 * k);
    bones.turn('Head', X, 0.34 * k).turn('Head', Y, 0.4 * k);
    for (const [s, side] of SIDES) {
      const way = (x: number, y: number, z: number) => new THREE.Vector3(x * side, y, z);
      bones.aim(`upperarm_${s}`, `lowerarm_${s}`, way(0.3, -0.05, 1), k);
      bones.aim(`lowerarm_${s}`, `hand_${s}`, way(-0.85, 0.9, 0.4), k, Z);
    }
  }

  #breathe(dt: number, puff: (b: Burst) => void): void {
    this.#breathS -= dt;
    if (this.#breathS > 0) return;
    this.#breathS = BREATH_S * (0.85 + Math.random() * 0.3);
    this.#head.updateWorldMatrix(true, false);
    const way = Z.clone().applyQuaternion(this.#gazeWay()).multiplyScalar(0.42);
    const at = this.#head.getWorldPosition(new THREE.Vector3()).addScaledVector(way, 0.36);
    puff({
      at: { x: at.x, y: at.y + 0.05, z: at.z },
      n: 7,
      dir: { x: way.x, y: 0.06, z: way.z },
      spread: 0.07,
      size: 0.1,
      life: 1.3,
      mist: 1,
      alpha: 0.2,
    });
  }

  /** The way they're looking, out in the yard. */
  #gazeWay(): THREE.Quaternion {
    const { yaw, pitch } = this.#gaze;
    const own = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    const all = new THREE.Quaternion();
    this.group.matrixWorld.decompose(new THREE.Vector3(), all, new THREE.Vector3());
    return all.multiply(own);
  }
}
