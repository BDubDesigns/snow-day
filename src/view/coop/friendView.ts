import * as THREE from 'three';
import type { Friend } from '../../coop/friend';
import type { GameState, Player } from '../../core/state';
import { matAt } from '../../core/hop';
import type { GameData } from '../../data';
import { REACH_M } from '../gear/arm';
import { asGear, GLOVE, joinGear, KNIT, NYLON, PLASTIC } from '../gear/material';
import { Held } from '../held';

// The other player, as you see them across the yard: arms, gloves and tools just as they see their own,
// and round those the rest of somebody dressed for the snow.

const COAT = 0xb4701c;
const TROUSERS = 0x23272f;
const HAT = 0x8f2f2b;
const SCARF = 0x5f7a96;
const BOOT = 0x2a1f18;
const GOGGLES = 0x10151d;

/** Hips and ankles above the ground, how far apart the hips are, and the length of a thigh or a shin (m). */
const HIP_M = 0.72;
const ANKLE_M = 0.09;
const HIPS_M = 0.085;
const LEG_M = 0.33;
/** Half of how far apart the shoulders are, and how far above the middle of them the neck is (m). */
const SHOULDERS_M = 0.165;
const NECK_M = 0.1;
/** How long a back is, hips to neck, however far they lean (m). */
const BACK_M = 0.56;
/** The middle of the head's this far from the neck (m). */
const HEAD_M = 0.135;
/** Both feet's steps walking, and when they're running flat out (m). */
const STRIDE_M = 1.05;
const RUN_STRIDE_M = 1.9;

const UP = new THREE.Vector3(0, 1, 0);

type Ring = readonly [r: number, y: number];

/** Something round, by how thick it is at each height, with the padding pinched in at `seams` rows of stitching. */
function turned(
  rings: readonly Ring[],
  round: number,
  deep: number,
  seams = 0,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(rings.map(([r, y]) => new THREE.Vector3(r, y, 0)));
  const n = seams ? 30 : rings.length * 3;
  const points = curve.getPoints(n).map(({ x, y }) => {
    const puff = seams ? 0.93 + 0.07 * Math.sqrt(Math.abs(Math.sin(Math.PI * y * seams))) : 1;
    return new THREE.Vector2(Math.max(0, x * puff), y);
  });
  const g = new THREE.LatheGeometry(points, round);
  g.scale(1, 1, deep);
  g.computeVertexNormals();
  return g;
}

/** A trunk a metre tall, hem to neck, to be stretched between the hips and the shoulders. */
const coat = (): THREE.BufferGeometry =>
  asGear(
    turned(
      [
        [0.15, -0.16],
        [0.188, -0.14],
        [0.186, 0.05],
        [0.172, 0.3],
        [0.186, 0.62],
        [0.18, 0.82],
        [0.125, 0.96],
        [0.075, 1.03],
      ],
      22,
      0.72,
      7,
    ),
    NYLON,
    COAT,
    0.2,
  );

/** One length of a leg, a metre long, from its top end. */
const limb = (from: number, to: number): THREE.BufferGeometry =>
  asGear(
    turned(
      [
        [0, -0.04],
        [from * 0.8, -0.02],
        [from, 0.12],
        [(from + to) / 2, 0.55],
        [to, 0.95],
        [to * 0.7, 1.03],
        [0, 1.05],
      ],
      12,
      1,
    ),
    NYLON,
    TROUSERS,
    0.35,
  );

function boot(): THREE.BufferGeometry {
  const foot = new THREE.CapsuleGeometry(0.052, 0.13, 4, 12).rotateX(Math.PI / 2);
  foot.scale(1, 0.95, 1).translate(0, 0.045, -0.055);
  const shaft = turned(
    [
      [0.055, 0.03],
      [0.06, 0.1],
      [0.066, 0.2],
      [0.05, 0.22],
      [0, 0.22],
    ],
    12,
    1,
  );
  const sole = new THREE.CapsuleGeometry(0.056, 0.14, 3, 12).rotateX(Math.PI / 2);
  sole.scale(1, 0.32, 1).translate(0, 0.012, -0.057);
  return joinGear([
    asGear(foot, GLOVE, BOOT, 0.45),
    asGear(shaft, GLOVE, BOOT, 0.4),
    asGear(sole, PLASTIC, 0x15161a, 0.3),
  ]);
}

/** Wrapped up: a wool hat, a scarf up over the nose, and goggles. The middle of the head's at nought. */
function head(): THREE.BufferGeometry {
  const skull = new THREE.SphereGeometry(0.093, 20, 14).scale(0.92, 1.12, 1.04);
  const hat = turned(
    [
      [0.1, 0.018],
      [0.108, 0.03],
      [0.107, 0.062],
      [0.1, 0.07],
      [0.094, 0.105],
      [0.062, 0.147],
      [0.02, 0.163],
      [0, 0.164],
    ],
    20,
    1.1,
  );
  const bobble = new THREE.IcosahedronGeometry(0.03, 2).translate(0, 0.182, 0.004);
  const scarf = turned(
    [
      [0.05, -0.165],
      [0.102, -0.15],
      [0.108, -0.115],
      [0.097, -0.085],
      [0.1, -0.05],
      [0.092, -0.024],
      [0.06, -0.02],
    ],
    20,
    1.12,
  );
  const lens = new THREE.SphereGeometry(0.1, 22, 8, 0, Math.PI, Math.PI * 0.36, Math.PI * 0.2);
  lens.rotateY(Math.PI).scale(0.9, 0.92, 1.12).translate(0, -0.02, 0);
  const frame = new THREE.TorusGeometry(0.099, 0.008, 6, 24).rotateX(Math.PI / 2);
  frame.scale(0.94, 1.6, 1.06);
  return joinGear([
    asGear(skull, KNIT, SCARF),
    asGear(hat, KNIT, HAT, 0.35),
    asGear(bobble, KNIT, 0xe8e2d6, 0.2),
    asGear(scarf, KNIT, SCARF, 0.15),
    asGear(lens, PLASTIC, GOGGLES),
    asGear(frame.translate(0, 0.012, 0), PLASTIC, 0x1a1c20),
  ]);
}

export class FriendView {
  readonly group = new THREE.Group();
  readonly held: Held;
  readonly #body = new THREE.Group();
  readonly #data: GameData;
  readonly #coat: THREE.Mesh;
  readonly #head: THREE.Mesh;
  readonly #pads: THREE.Mesh[];
  readonly #legs: Record<'thigh' | 'shin' | 'boot', THREE.Mesh>[];
  /** Where their hips, chest and neck have got to, and which way across the shoulders is. */
  readonly #hips = new THREE.Vector3(0, -0.62, 0.05);
  readonly #chest = new THREE.Vector3(0, -0.25, 0.05);
  readonly #neck = new THREE.Vector3();
  readonly #across = new THREE.Vector3(1, 0, 0);
  /** How far round their stride they are, and how much of one they're taking (0 to 1). */
  #phase = 0;
  #stride = 0;
  readonly #way = new THREE.Vector3(0, 0, -1);
  #was = '';

  constructor(data: GameData, gear: THREE.Material, cloth: THREE.Material) {
    this.#data = data;
    this.held = new Held(data, gear, cloth, COAT);
    const part = (g: THREE.BufferGeometry): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, gear);
      this.#body.add(mesh);
      return mesh;
    };
    this.#coat = part(coat());
    this.#head = part(head());
    const pad = asGear(new THREE.SphereGeometry(0.08, 14, 10), NYLON, COAT, 0.2);
    this.#pads = [part(pad), part(pad)];
    const [thigh, shin, shoe] = [limb(0.082, 0.062), limb(0.064, 0.056), boot()];
    this.#legs = [0, 1].map(() => ({ thigh: part(thigh), shin: part(shin), boot: part(shoe) }));
    this.group.add(this.held.group, this.#body);
    this.group.traverse((o) => {
      o.castShadow = o.receiveShadow = true;
    });
    this.group.visible = false;
  }

  /** Which way they're looking, for whatever they throw. */
  static look({ yaw, pitch }: Player): THREE.Vector3 {
    const flat = Math.cos(pitch);
    return new THREE.Vector3(Math.sin(yaw) * flat, Math.sin(pitch), -Math.cos(yaw) * flat);
  }

  /** Puts them where they are by now, or away with nobody there. Says whether their shadow's moved. */
  update(friend: Friend | null, state: GameState, dt: number): boolean {
    const seen = friend !== null;
    if (seen !== this.group.visible) {
      this.group.visible = seen;
      if (!seen) return true;
    }
    if (!friend) return false;
    const p = friend.player;
    // Their arms and tools go by the same rules as your own, on the same yard.
    this.held.update({ ...state, player: p }, dt, false);
    this.#stand(p, dt);
    const now = `${p.x.toFixed(2)} ${p.z.toFixed(2)} ${p.up.toFixed(2)} ${p.yaw.toFixed(1)} ${p.pitch.toFixed(1)} ${p.act.kind}`;
    const moved = now !== this.#was || p.act.kind !== 'none';
    this.#was = now;
    return moved;
  }

  #stand(p: Player, dt: number): void {
    const { eyeM } = this.#data.player;
    const { lean, stoop, arms } = this.held;
    const body = this.#body;
    body.position.copy(this.held.group.position);
    body.rotation.copy(this.held.group.rotation);
    const ease = 1 - Math.exp(-14 * dt);

    // Each arm says where it would like its shoulder. One body has to do for both.
    const [r, l] = arms as [(typeof arms)[number], (typeof arms)[number]];
    const across = r.shoulder.clone().sub(l.shoulder);
    across.y *= 0.4;
    // They'd never turn their back on their own hands.
    across.x = Math.max(across.x, 0.12);
    this.#across.lerp(across.normalize(), ease).normalize();
    const chest = this.#chest;
    chest.lerp(r.shoulder.clone().add(l.shoulder).multiplyScalar(0.5), ease);
    const shoulder = (side: number): THREE.Vector3 =>
      chest.clone().addScaledVector(this.#across, side * SHOULDERS_M);
    for (let i = 0; i < 4; i++)
      for (const [side, { wrist }] of [
        [1, r],
        [-1, l],
      ] as const) {
        const way = wrist.clone().sub(shoulder(side));
        const over = way.length() - REACH_M;
        if (over > 0) chest.addScaledVector(way.normalize(), over);
      }
    this.held.hang(shoulder(1), shoulder(-1));
    this.#pads.forEach((pad, i) => {
      pad.position.copy(shoulder(i ? -1 : 1));
    });

    // Bent over, their hips go back and down a little to balance it.
    const low = Math.max(0, -0.24 - chest.y);
    const hips = new THREE.Vector3(
      chest.x * 0.3,
      -eyeM + HIP_M - 0.05 * stoop - 0.25 * low,
      0.05 + 0.1 * stoop - Math.min(0, chest.z) * 0.2,
    );
    this.#neck.copy(chest).add(chest.clone().sub(hips).setLength(NECK_M));
    const bow = this.#neck.clone().sub(hips);
    // Reaching a long way, they go with it from the knees.
    if (bow.length() > BACK_M) hips.add(bow.setLength(bow.length() - BACK_M));
    this.#hips.lerp(hips, ease);
    const trunk = this.#neck.clone().sub(this.#hips);
    const tall = trunk.length();
    const up = trunk.divideScalar(tall);
    const side = this.#across.clone().addScaledVector(up, -this.#across.dot(up)).normalize();
    const back = side.clone().cross(up);
    this.#coat.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, back));
    this.#coat.position.copy(this.#hips);
    this.#coat.scale.set(1, tall, 1);

    const skull = this.#head;
    const eyes = new THREE.Vector3(lean.x, lean.y + 0.01, lean.z + 0.085);
    // It never comes off the neck, however far over the work is.
    skull.position.copy(this.#neck).add(eyes.sub(this.#neck).setLength(HEAD_M));
    skull.rotation.set(Math.max(-0.95, Math.min(0.8, p.pitch * 0.9)), 0, lean.roll);

    this.#walk(p, stoop, dt);
  }

  #walk(p: Player, stoop: number, dt: number): void {
    const { eyeM } = this.#data.player;
    const speed = Math.hypot(p.vx, p.vz);
    const run = Math.min(1, Math.max(0, (speed - 1.6) / 2));
    this.#phase += (dt * speed * Math.PI * 2) / (STRIDE_M + (RUN_STRIDE_M - STRIDE_M) * run);
    this.#stride += (Math.min(1, speed / 1.2) - this.#stride) * (1 - Math.exp(-9 * dt));
    if (speed > 0.2) {
      const way = new THREE.Vector3(p.vx / speed, 0, p.vz / speed).applyAxisAngle(UP, p.yaw);
      this.#way.lerp(way, 1 - Math.exp(-12 * dt));
    }
    // Off the ground their feet hang and their knees come up a little. As their knees give, or a mat does, they don't.
    const off = Math.max(0, p.up);
    const tuck = Math.min(0.14, off * 0.5);
    const give = p.up < 0 && !matAt(this.#data, p, true) ? -p.up : 0;
    const step = this.#stride * (1 - Math.min(1, off * 8));
    this.#legs.forEach((leg, i) => {
      const side = i ? -1 : 1;
      const at = this.#phase + (i ? Math.PI : 0);
      // Stood still over their work, the left foot's ahead, as it is with a shovel.
      const planted = (1 - step) * (0.03 + 0.13 * stoop) * side;
      const swing = Math.sin(at) * step * (0.2 + 0.16 * run);
      const lift = Math.max(0, Math.cos(at)) * step * (0.09 + 0.1 * run);
      const foot = new THREE.Vector3(
        side * (HIPS_M + 0.02 + 0.03 * stoop),
        -eyeM + lift + tuck + give,
        this.#hips.z * 0.6,
      )
        .addScaledVector(this.#way, swing)
        .add(new THREE.Vector3(0, 0, planted));
      const hip = this.#hips.clone().add(new THREE.Vector3(side * HIPS_M, -0.02, 0));
      const ankle = foot.clone().addScaledVector(UP, ANKLE_M);
      const knee = bend(hip, ankle);
      between(leg.thigh, hip, knee);
      between(leg.shin, knee, ankle);
      leg.boot.position.copy(foot);
      // The heel comes up first behind them, and the toe on the way through.
      leg.boot.rotation.set(-lift * 3.2 * Math.sign(-Math.sin(at) || 1), -side * 0.12, 0);
    });
  }
}

/** Where a knee is, between a hip and an ankle: always out ahead. */
function bend(hip: THREE.Vector3, ankle: THREE.Vector3): THREE.Vector3 {
  const down = ankle.clone().sub(hip);
  const far = Math.min(LEG_M * 1.995, down.length());
  const out = Math.sqrt(Math.max(0, LEG_M ** 2 - (far / 2) ** 2));
  const ahead = new THREE.Vector3(0, 0, -1);
  const along = down.clone().normalize();
  ahead.addScaledVector(along, -ahead.dot(along)).normalize();
  return hip.clone().addScaledVector(down, 0.5).addScaledVector(ahead, out);
}

/** Stretches a part made a metre long from one place to another. */
function between(part: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3): void {
  const way = to.clone().sub(from);
  const long = way.length();
  part.position.copy(from);
  part.quaternion.setFromUnitVectors(UP, way.divideScalar(long || 1));
  part.scale.set(1, long, 1);
}
