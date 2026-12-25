import * as THREE from 'three';
import { bladeOf, eyeOf } from '../core/aim';
import type { GameState } from '../core/state';
import type { GameData, ShovelId } from '../data';
import { Arm, REACH_M } from './gear/arm';
import { SHAPES, type HandShape } from './gear/hand';
import { Heap } from './gear/heap';
import { asGear, SNOW } from './gear/material';
import {
  blend,
  clamp01,
  copyPose,
  handPose,
  mirrored,
  mix,
  newPose,
  shovelPose,
  smooth,
  tipped,
  track,
  type Pose,
  type V3,
} from './gear/pose';
import { shovelGeometry, shovelShape, type ShovelShape } from './gear/shovel';
import { lumpyBall } from './snowmanView';

const COAT = 0x1d3557;
const BALL_R = 0.046;
/** How far the middle of a gripped bar sits from the palm. */
const GRIP_M = 0.03;
/** Half the view on a phone held sideways (radians), which the carried poses are set for. */
const HALF_VIEW = (29 * Math.PI) / 180;
/** How far below the bottom of the picture a shoulder stays, so the end of its sleeve never shows. */
const OUT_OF_SIGHT_M = 0.1;
/** How far forward they'll bend over the shovel to see straight down past it. */
const BEND_M = 0.27;

const RIGHT = new THREE.Vector3(1, 0, 0);

// Poses for the right hand (the left mirrors them), in metres from the eyes: right, up, back.
const REST = handPose([0.23, -0.225, -0.46], [-0.35, 0.12, -0.93], [0.7, 0.7, 0.1]);
const READY = handPose([0.19, -0.2, -0.43], [-0.3, 0.42, -0.86], [0.35, -0.88, -0.35]);
const UNDER = handPose([0.07, -0.325, -0.45], [-0.62, 0.12, -0.78], [0.22, -0.97, -0.1]);
const HIP = handPose([0.27, -0.6, -0.08], [-0.2, -0.9, -0.4], [0.9, 0, -0.4]);

// Winding up: out and back past the ear, wrist laid back, palm up under the ball.
const DRAWN = handPose([0.3, -0.12, -0.24], [0.1, 0.8, -0.35], [0.1, -0.5, -0.85]);
const COCKED = handPose([0.32, 0.1, 0.06], [0.1, 0.5, 0.85], [0.1, -0.85, 0.5]);
// Then through. The elbow is ahead of the hand until the wrist snaps over at the release.
const LED = handPose([0.27, 0.14, -0.14], [0.05, 0.75, 0.65], [0.05, -0.65, 0.75]);
const AWAY = handPose([0.16, 0.07, -0.5], [-0.08, 0.92, -0.38], [0.1, 0.38, 0.92]);
const SNAP = handPose([0.05, -0.12, -0.6], [-0.25, -0.35, -0.9], [0.05, 0.93, -0.36]);
const ACROSS = handPose([-0.13, -0.38, -0.44], [-0.6, -0.7, -0.4], [-0.35, 0.65, -0.68]);
// The other arm points the way during the windup, then tucks in.
const POINT = mirrored(handPose([0.13, -0.17, -0.5], [-0.1, 0.18, -1], [0.45, 0.88, 0.1]));
const TUCK = mirrored(handPose([0.21, -0.38, -0.3], [-0.6, 0.1, -0.8], [0.6, 0.75, 0.2]));

/** What the body adds to the camera: small moves in metres and radians that never change the aim. */
export interface Lean {
  x: number;
  y: number;
  z: number;
  pitch: number;
  roll: number;
}

/** What you see of yourself: gloves, sleeves, the shovel, and whatever snow you're holding. */
export class Held {
  readonly group = new THREE.Group();
  readonly lean: Lean = { x: 0, y: 0, z: 0, pitch: 0, roll: 0 };
  readonly #data: GameData;
  readonly #shovels: Record<ShovelId, { mesh: THREE.Mesh; shape: ShovelShape }>;
  readonly #right: Arm;
  readonly #left: Arm;
  readonly #heap: Heap;
  readonly #ball: THREE.Mesh;

  // Where everything is now, and where it was when the current move began.
  #now = { r: copyPose(REST), l: mirrored(REST), s: newPose() };
  #from = { r: copyPose(REST), l: mirrored(REST), s: newPose() };
  #mode = '';
  #since = 0;
  #shovel: ShovelId | null = null;
  #fill = 0;
  #slide = 0;
  #slip = 0.4;
  #bob = 0;
  #time = 0;
  #stoop = 0;
  #pitch = 0;
  /** Half of how tall the view is (radians). */
  #halfView = 0.52;
  /** How far past reach the work is, for someone looking down at it. They bend over it to make that up. */
  #strain = 0;
  /** Where the hand was when it closed on a handful. */
  #scooped = newPose();

  constructor(data: GameData, gear: THREE.Material, cloth: THREE.Material) {
    this.#data = data;
    const shovel = (id: ShovelId) => {
      const mesh = new THREE.Mesh(shovelGeometry(id, data), gear);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return { mesh, shape: shovelShape(id, data) };
    };
    this.#shovels = { red: shovel('red'), steel: shovel('steel') };
    this.#right = new Arm(1, gear, cloth, COAT);
    this.#left = new Arm(-1, gear, cloth, COAT);
    this.#heap = new Heap(gear);
    this.#ball = new THREE.Mesh(asGear(lumpyBall(BALL_R, 3, 0.05, 9), SNOW, 0xffffff), gear);
    this.#ball.frustumCulled = false;
    this.group.add(this.#right.group, this.#left.group, this.#heap.mesh, this.#ball);
    this.#right.hand.shape(SHAPES.relaxed, 1e6, 1);
    this.#left.hand.shape(SHAPES.relaxed, 1e6, 1);
  }

  /** The middle of the snow being held, in the world: where a toss throws its powder from. */
  heapAt(): THREE.Vector3 {
    this.group.updateMatrixWorld();
    const at = this.#shovel ? this.#now.s.p : this.#now.r.p.clone().lerp(this.#now.l.p, 0.5);
    return at.clone().applyMatrix4(this.group.matrixWorld);
  }

  /** Where the hands and the shovel are, in the player's own space. */
  get poses(): Readonly<{ r: Pose; l: Pose; s: Pose }> {
    return this.#now;
  }

  /** Where each arm starts and ends, in the player's own space. */
  get arms(): readonly Arm['ends'][] {
    return [this.#right.ends, this.#left.ends];
  }

  /** The throwing hand, in the world. */
  palm(): THREE.Vector3 {
    this.group.updateMatrixWorld();
    return this.#now.r.p.clone().applyMatrix4(this.group.matrixWorld);
  }

  update(state: GameState, dt: number, upright: boolean, halfView = 0.52): void {
    const p = state.player;
    this.#pitch = p.pitch;
    this.#halfView = halfView;
    const { kind, s } = p.act;
    const eye = eyeOf(state, this.#data);
    this.#time += dt;
    const speed = Math.hypot(p.vx, p.vz);
    this.#bob += dt * speed * 6.2;
    const amp = Math.min(1, speed / 2.4) * 0.014;
    this.group.position.set(eye.x, eye.y, eye.z);
    this.group.rotation.set(0, -p.yaw, 0);

    // A new move starts from wherever the last one had got to.
    const mode = `${kind}/${p.shovel ?? ''}/${p.load > 0 && kind === 'none' ? 'full' : ''}/${p.ball && kind === 'none' ? 'ball' : ''}`;
    if (mode !== this.#mode) {
      this.#mode = mode;
      this.#since = 0;
      if (p.shovel !== this.#shovel) {
        this.#shovel = p.shovel;
        if (p.shovel) this.#now.s = shovelPose([0.1, -1.05, -0.75], 30, 30, 20);
        this.#fill = 0;
      }
      this.#from = {
        r: copyPose(this.#now.r),
        l: copyPose(this.#now.l),
        s: copyPose(this.#now.s),
      };
    }
    this.#since += dt;
    this.#body(state, dt);

    const bob = new THREE.Vector3(
      Math.sin(this.#bob * 0.5) * amp,
      -Math.abs(Math.cos(this.#bob * 0.5)) * amp + Math.sin(this.#time * 1.6) * 0.0025,
      0,
    );
    // An upright phone sees far less to the sides, so carried things come in toward the middle.
    const narrow = upright ? 0.62 : 1;
    const carried = (a: Pose, follow = 1): Pose => {
      const out = tipped({ p: a.p.clone().add(bob), q: a.q }, this.#tip(follow));
      out.p.x *= narrow;
      return out;
    };

    this.#load(state, dt);
    for (const id of ['red', 'steel'] as const) {
      this.#shovels[id].mesh.visible = p.shovel === id;
    }
    if (p.shovel) this.#withShovel(state, p.shovel, carried, dt, s);
    else this.#withHands(state, carried, dt, s);
  }

  /** How the body moves: it stoops to dig, leans back to wind up, and drives forward into a throw. */
  #body(state: GameState, dt: number): void {
    const p = state.player;
    const { kind, s } = p.act;
    const t = this.#data.throwing;
    const to: Lean = { x: 0, y: 0, z: 0, pitch: 0, roll: 0 };
    let rate = 9;
    let stoop = 0;
    if (kind === 'dig') {
      const bend = Math.min(BEND_M, Math.max(0.07, this.#strain));
      Object.assign(to, { y: -0.1, z: -bend, pitch: -0.02, roll: 0.012 });
      stoop = 1;
    } else if (kind === 'lift') {
      Object.assign(to, { y: 0.012, z: 0.03, pitch: 0.012, roll: -0.008 });
      stoop = 0.25;
      rate = 6;
    } else if (kind === 'toss') {
      const { releaseS } = this.#data.tools.toss;
      if (s < releaseS * 0.45) Object.assign(to, { y: -0.035, z: 0.03, roll: -0.014 });
      else if (s < releaseS + 0.08) Object.assign(to, { y: 0.02, z: -0.06, roll: 0.022 });
      rate = 16;
    } else if (kind === 'gather' && s < t.scoopS) {
      Object.assign(to, { y: -0.13, z: -0.05, roll: -0.012 });
      stoop = 1;
    } else if (kind === 'wind') {
      const w = p.power;
      Object.assign(to, { x: 0.025 * w, z: 0.06 * w, y: -0.01 * w, roll: -0.03 * w });
      rate = 8;
    } else if (kind === 'throw' && s < t.releaseS + 0.1) {
      const w = 0.45 + 0.55 * p.power;
      Object.assign(to, {
        x: -0.03 * w,
        z: -0.12 * w,
        y: -0.035 * w,
        pitch: -0.02 * w,
        roll: 0.05 * w,
      });
      rate = 20;
    }
    const k = 1 - Math.exp(-rate * dt);
    for (const key of ['x', 'y', 'z', 'pitch', 'roll'] as const) {
      this.lean[key] += (to[key] - this.lean[key]) * k;
    }
    this.#stoop += (stoop - this.#stoop) * (1 - Math.exp(-10 * dt));
  }

  /** Keeps the mound in step with the load the rules say is there. */
  #load(state: GameState, dt: number): void {
    const p = state.player;
    const want = p.load / bladeOf(state, this.#data).liftM3;
    if (p.load <= 0) this.#fill = 0;
    else this.#fill += (want - this.#fill) * (1 - Math.exp(-26 * dt));
    if (p.act.kind === 'dig') this.#slide = p.scoop.pushed;
  }

  /**
   * Where a shoulder is, for a wrist there. The body leans or steps in to keep the hand in reach, so
   * an arm is always its own length, and it stays below the bottom of the picture.
   */
  #shoulder(side: 1 | -1, wrist: THREE.Vector3): THREE.Vector3 {
    const b = this.#stoop;
    // A shovel's lower hand leads, and that side of the body with it.
    const lead = this.#shovel && side < 0 ? 0.14 * (1 - b) : 0;
    const at = new THREE.Vector3(side * 0.2, -0.27 - 0.06 * b, 0.05 - 0.05 * b - lead);
    // Leaning back to look up brings the shoulders round too. Looking down is partly the neck, and all
    // of it once they're stooped over the work.
    at.applyAxisAngle(RIGHT, this.#tip(0.7 * (1 - b)));
    const up = this.#up();
    const above = this.#above(wrist, up);
    // Staring straight down, even bending over it may not be enough. Better a longish upper arm, end on,
    // than one that stops in mid-air.
    const far = Math.max(Math.min(REACH_M, at.distanceTo(wrist)), above + OUT_OF_SIGHT_M);
    const way = at.sub(wrist).normalize();
    const down = Math.max(-1, (-OUT_OF_SIGHT_M - above) / far);
    if (way.dot(up) > down) {
      way.addScaledVector(up, -way.dot(up)).normalize();
      way.multiplyScalar(Math.sqrt(1 - down * down)).addScaledVector(up, down);
    }
    return wrist.clone().addScaledVector(way, far);
  }

  /** How far something is above the bottom edge of the picture. */
  #above(v: THREE.Vector3, up = this.#up()): number {
    return v.dot(up) - this.lean.x * up.x - this.lean.y * up.y - this.lean.z * up.z;
  }

  /** Straight up from the bottom edge of the picture. */
  #up(): THREE.Vector3 {
    const up = new THREE.Vector3(0, Math.cos(this.#halfView), -Math.sin(this.#halfView));
    return up.applyAxisAngle(RIGHT, this.#pitch);
  }

  /**
   * How far carried things tip with the view (radians). Looking up, they come all the way, so your
   * hands are always there. A very thin window shows less below the middle, so they sit higher in it.
   */
  #tip(follow: number): number {
    const thin = Math.max(0, HALF_VIEW - this.#halfView);
    return (this.#pitch > 0 ? this.#pitch : this.#pitch * follow) + thin;
  }

  #withShovel(
    state: GameState,
    id: ShovelId,
    carried: (a: Pose, follow?: number) => Pose,
    dt: number,
    s: number,
  ): void {
    const p = state.player;
    const { kind } = p.act;
    const { mesh, shape } = this.#shovels[id];
    const blade = bladeOf(state, this.#data);
    const { releaseS, totalS } = this.#data.tools.toss;
    const eye = eyeOf(state, this.#data);
    const heavy = id === 'steel' ? 1 : 0.55;
    const from = this.#from.s;
    const back = 0.09 * (id === 'steel' ? 0 : 1);

    const empty = carried(shovelPose([-0.27, -0.375, -1.16 + back], -6, 26, -14));
    const full = carried(shovelPose([-0.09, -0.36, -1.22 + back], -13, 10, 2));
    // Where the rules say the blade's front edge is.
    const edge = new THREE.Vector3(p.digAt.x - eye.x, p.digAt.y - eye.y, p.digAt.z - eye.z);
    edge.applyAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw);

    let to: Pose;
    let slip = 0.36;
    if (kind === 'dig') {
      const steep = 25;
      const flat = 7;
      if (s < blade.plungeS) {
        // Up a touch, then down and in, picking up speed.
        const t = clamp01(s / blade.plungeS);
        const low = Math.max(-eye.y, edge.y - blade.biteM);
        const goal = shovelPose([edge.x, low, edge.z], steep, 5, 0);
        to = blend(from, goal, t * t * (1.6 - 0.6 * t));
        to.p.y += Math.sin(Math.PI * clamp01(t * 1.25)) * 0.05;
      } else {
        // Then it levels out and drives forward under the snow.
        const run = smooth(p.scoop.pushed / 0.24);
        const judder = Math.sin(this.#time * 61) * Math.sin(this.#time * 23);
        to = shovelPose(
          [edge.x, edge.y + 0.006 + judder * 0.0025, edge.z],
          mix(steep, flat, run),
          5 + judder * 0.5,
          judder * 0.7,
        );
      }
      slip = 0.4;
    } else if (kind === 'lift') {
      // Tip the front up to hold the load, then heave: slow off the ground, quicker once it's moving.
      const t = clamp01(s / blade.liftS);
      const tip = blend(
        from,
        shovelPose([from.p.x, from.p.y + 0.16, from.p.z + 0.05], -9, 7, 0),
        smooth(t / 0.42),
      );
      to = blend(tip, full, smooth((t - 0.2) / 0.8) ** (1 + 0.5 * heavy));
      slip = 0.27;
    } else if (kind === 'toss') {
      // Thrown, it swings back, heaves up and flips. Set down close by, it stays low and just tips.
      const soft = p.tossTo.gentle;
      const wind = blend(
        carried(shovelPose([-0.02, -0.53, -1.06 + back], -5, 18, 4), 0.7),
        shovelPose([-0.06, -0.95, -0.98 + back], -8, 7, 0),
        soft,
      );
      const heave = blend(
        carried(shovelPose([-0.05, -0.33, -1.42 + back], -36, 3, 0), 0.55),
        shovelPose([-0.05, -1.0, -1.06 + back], 0, 4, -18),
        soft,
      );
      const dump = blend(
        carried(shovelPose([-0.08, -0.27, -1.5 + back], -12, 0, -16), 0.55),
        shovelPose([0, -0.97, -1.06 + back], 4, 4, -62),
        soft,
      );
      to = track(
        [
          [0, from],
          [releaseS * 0.5, wind],
          [releaseS, heave],
          [releaseS + 0.09, dump],
          [totalS, empty],
        ],
        s,
      );
      slip = s < releaseS ? 0.24 : 0.36;
    } else if (p.load > 0) {
      to = full;
      // The weight settles, then sways a little with each step.
      const sag = Math.exp(-5 * this.#since) * Math.sin(this.#since * 13) * 0.026 * heavy;
      to.p.y -= sag;
      slip = 0.27;
    } else {
      to = blend(from, empty, smooth(this.#since / 0.32));
    }
    this.#now.s = to;
    this.#slip += (slip - this.#slip) * (1 - Math.exp(-12 * dt));
    mesh.matrix.compose(to.p, to.q, new THREE.Vector3(1, 1, 1));

    // Hands go where the shovel is: one on the grip, one on the shaft from below.
    const turn = (v: THREE.Vector3): THREE.Vector3 => v.clone().applyQuaternion(to.q);
    const on = (d: number): THREE.Vector3 =>
      turn(shape.neck.clone().addScaledVector(shape.along, d)).add(to.p);
    const along = turn(shape.along);
    // Looking at your boots, the lower hand comes up the shaft to where that arm can reach from below.
    const up = this.#up();
    const rise = along.dot(up) * shape.shaftM;
    const spare = REACH_M - OUT_OF_SIGHT_M;
    const over = this.#above(on(this.#slip * shape.shaftM), up) - spare + 0.05;
    const held = over > 0 && rise < 0 ? Math.min(0.82, this.#slip - over / rise) : this.#slip;
    this.#strain = (on(held * shape.shaftM).dot(up) - spare + 0.05) / Math.max(0.5, -up.z);
    this.#grip(
      1,
      on(shape.shaftM),
      turn(new THREE.Vector3(1, 0, 0)),
      new THREE.Vector3(0.8, -0.55, 0.45),
    );
    this.#grip(-1, on(held * shape.shaftM), along.negate(), new THREE.Vector3(-0.85, -0.6, 0.2));
    this.#right.hand.shape(SHAPES.grip, 20, dt);
    this.#left.hand.shape(SHAPES.grip, 20, dt);

    // Snow comes on at the front edge and works its way back.
    const f = this.#fill;
    const v = Math.sqrt(f);
    const digging = kind === 'dig';
    const backTo = digging ? mix(0.35, 0.92, smooth(f * 1.5)) : mix(0.62, 0.92, v);
    const front = digging ? 0 : mix(0.16, 0.02, v);
    this.#heap.shape(
      shape.w * mix(0.8, 0.95, v),
      shape.l,
      front,
      backTo,
      f > 0 ? mix(0.035, id === 'steel' ? 0.2 : 0.15, f ** 0.8) : 0,
      this.#slide,
      { floor: shape.floor },
    );
    this.#heap.mesh.matrix.copy(mesh.matrix);
    this.#heap.mesh.matrixWorldNeedsUpdate = true;
    this.#ball.visible = false;
  }

  /** Closes a hand round a bar. `bar` runs from the little finger to the thumb's side, mirrored for the left. */
  #grip(side: 1 | -1, at: THREE.Vector3, bar: THREE.Vector3, pole: THREE.Vector3): void {
    const arm = side > 0 ? this.#right : this.#left;
    pole.applyAxisAngle(RIGHT, this.#pitch);
    let palm = at;
    let pose: Pose = newPose();
    for (let i = 0; i < 2; i++) {
      const fore = Arm.elbow(this.#shoulder(side, palm), palm, pole).sub(palm).normalize();
      // A fist can hold a bar at a slant, so the wrist only bends part of the way.
      const lean = Math.max(-0.45, Math.min(0.45, fore.dot(bar) * 0.55));
      const x = bar.clone().addScaledVector(fore, -lean).normalize();
      const z = fore.addScaledVector(x, -fore.dot(x)).normalize();
      const y = z.clone().cross(x);
      palm = at.clone().addScaledVector(y, GRIP_M);
      pose = {
        p: palm,
        q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)),
      };
    }
    this.#now[side > 0 ? 'r' : 'l'] = pose;
    arm.set(pose, (wrist) => this.#shoulder(side, wrist), pole);
  }

  #withHands(
    state: GameState,
    carried: (a: Pose, follow?: number) => Pose,
    dt: number,
    s: number,
  ): void {
    const p = state.player;
    const { kind } = p.act;
    const t = this.#data.throwing;
    const { toss, hands } = this.#data.tools;
    const eye = eyeOf(state, this.#data);
    const from = this.#from;
    const spot = new THREE.Vector3(p.digAt.x - eye.x, p.digAt.y - eye.y, p.digAt.z - eye.z);
    spot.applyAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw);
    const near = (a: Pose, by: number): Pose => ({
      p: a.p
        .clone()
        .add(spot)
        .setZ(a.p.z + spot.z + by),
      q: a.q,
    });

    const restR = carried(REST);
    const restL = carried(mirrored(REST));
    let r = blend(from.r, restR, smooth(this.#since / 0.26));
    let l = blend(from.l, restL, smooth(this.#since / 0.26));
    let shapeR: HandShape = SHAPES.relaxed;
    let shapeL: HandShape = SHAPES.relaxed;
    let quick = 14;
    let poleR = new THREE.Vector3(0.75, -0.95, 0.35);
    const poleL = new THREE.Vector3(-0.75, -0.95, 0.35);
    let ball = p.ball ? 1 : 0;
    let ballAt: THREE.Vector3 | null = null;
    let heap: { p: THREE.Vector3; share: number } | null = null;

    /** Both hands round a ball of snow, turning and squeezing it. `go` runs 0 to 1. */
    const packing = (go: number): THREE.Vector3 => {
      const mid = carried(handPose([0.03, -0.18, -0.41], [0, 0, -1], [0, 1, 0])).p;
      const squeeze = Math.cos(go * Math.PI * 4) * 0.5 + 0.5;
      const twist = Math.sin(go * Math.PI * 2) * 0.55;
      const gap = BALL_R + 0.017 + squeeze * 0.014;
      const turned = (at: V3, f: V3, b: V3, turn: number): Pose => {
        const pose = carried(handPose(at, f, b));
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn);
        return { p: pose.p.sub(mid).applyQuaternion(q).add(mid), q: q.multiply(pose.q) };
      };
      const under = turned(
        [0.045, -0.18 - gap, -0.4],
        [-0.45, 0.22, -0.86],
        [0.12, -1, -0.12],
        twist,
      );
      const over = turned([0.0, -0.18 + gap, -0.395], [0.6, -0.05, -0.8], [-0.12, 1, 0.05], -twist);
      const into = smooth(this.#since / 0.2);
      r = kind === 'pack' ? blend(from.r, under, into) : under;
      l = kind === 'pack' ? blend(from.l, over, into) : over;
      shapeR = shapeL = SHAPES.ball;
      return mid;
    };

    if (kind === 'dig') {
      // Both hands go in at arm's length and drag the snow back to the body.
      const in0 = near(handPose([0.08, 0.1, 0.03], [-0.12, -0.86, -0.5], [0.25, 0.5, -0.83]), 0);
      const in1 = near(handPose([0.075, 0.09, 0.02], [-0.3, -0.45, -0.84], [0.25, -0.5, -0.83]), 0);
      if (s < hands.plungeS) {
        const k = clamp01(s / hands.plungeS);
        const over = copyPose(in0);
        over.p.y += 0.12 * (1 - k) - hands.biteM * 0.6 * k * k;
        r = blend(from.r, over, smooth(k));
        l = blend(from.l, mirrored(over), smooth(k));
        shapeR = shapeL = SHAPES.press;
      } else {
        const k = smooth(p.scoop.pushed / Math.abs(hands.strokeM));
        r = blend(in0, in1, k);
        l = mirrored(r);
        shapeR = shapeL = SHAPES.cup;
        heap = {
          p: r.p
            .clone()
            .lerp(l.p, 0.5)
            .add(new THREE.Vector3(0, -0.01, 0.05)),
          share: this.#fill,
        };
      }
    } else if (p.load > 0 && kind !== 'pack') {
      const up = carried(UNDER);
      const upL = carried(mirrored(UNDER));
      if (kind === 'toss') {
        const dip = carried(
          handPose([0.08, -0.43, -0.36], [-0.45, 0.1, -0.88], [0.3, -0.95, 0]),
          0.7,
        );
        const go = carried(
          handPose([0.085, -0.2, -0.62], [-0.3, 0.5, -0.81], [0.25, -0.81, -0.5]),
          0.6,
        );
        const keys = (a: Pose, b: Pose, c: Pose): [number, Pose][] => [
          [0, a],
          [toss.releaseS * 0.5, b],
          [toss.releaseS, c],
        ];
        r = track(keys(from.r, dip, go), s);
        l = track(keys(from.l, mirrored(dip), mirrored(go)), s);
      } else {
        const k = kind === 'lift' ? smooth(s / hands.liftS) : 1;
        r = blend(from.r, up, k);
        l = blend(from.l, upL, k);
      }
      shapeR = shapeL = SHAPES.cup;
      heap = {
        p: r.p
          .clone()
          .lerp(l.p, 0.5)
          .add(new THREE.Vector3(0, 0.018, -0.005)),
        share: this.#fill,
      };
    } else if (kind === 'toss') {
      const go = carried(
        handPose([0.13, -0.15, -0.68], [-0.05, 0.55, -0.83], [0.4, -0.75, -0.5]),
        0.6,
      );
      const k = s - toss.releaseS;
      r = track(
        [
          [
            0,
            carried(handPose([0.085, -0.2, -0.62], [-0.3, 0.5, -0.81], [0.25, -0.81, -0.5]), 0.6),
          ],
          [0.08, go],
          [toss.totalS - toss.releaseS, restR],
        ],
        k,
      );
      l = mirrored(r);
      shapeR = shapeL = k < 0.16 ? SHAPES.cup : SHAPES.relaxed;
    } else if (kind === 'gather') {
      if (s < t.scoopS) {
        // One hand down into the snow, fingers first, and round under a handful.
        const k = s / t.scoopS;
        const reach = near(handPose([0.05, 0.1, -0.05], [-0.1, -0.85, -0.5], [0.2, 0.5, -0.85]), 0);
        const under = near(
          handPose([0.03, 0.02, 0.05], [-0.25, -0.3, -0.92], [0.2, -0.85, -0.4]),
          0,
        );
        r = track(
          [
            [0, from.r],
            [0.72, reach],
            [1, under],
          ],
          k,
        );
        this.#scooped = r;
        shapeR = k < 0.7 ? SHAPES.press : SHAPES.cup;
        const wait = carried(
          mirrored(handPose([0.1, -0.24, -0.37], [-0.4, 0.2, -0.9], [0.5, 0.8, 0])),
        );
        l = blend(from.l, wait, smooth(k));
      } else {
        const k = (s - t.scoopS) / (t.gatherS - t.scoopS);
        const upR = this.#scooped;
        const mid = packing(clamp01((k - 0.42) / 0.58));
        const rise = smooth(k / 0.54);
        r = blend(upR, r, rise);
        l = blend(
          carried(mirrored(handPose([0.1, -0.16, -0.37], [-0.4, 0.2, -0.9], [0.5, 0.8, 0]))),
          l,
          smooth(k / 0.5),
        );
        shapeR = SHAPES.ball;
        ball = mix(0.72, 1, smooth(k));
        ballAt = this.#inPalm(r).lerp(mid, smooth((k - 0.38) / 0.2));
      }
      quick = 18;
    } else if (kind === 'pack') {
      const k = clamp01(s / t.packS);
      const mid = packing(k);
      ball = smooth(k * 2);
      ballAt = mid;
      heap = null;
      if (k < 0.45)
        heap = {
          p: mid.clone().add(new THREE.Vector3(0, -0.03, 0)),
          share: this.#fill * (1 - k / 0.45),
        };
    } else if (kind === 'draw') {
      const k = s / t.drawS;
      r = track(
        [
          [0, from.r],
          [0.42, carried(HIP, 0)],
          [1, carried(READY)],
        ],
        k,
      );
      shapeR = SHAPES.ball;
      if (k < 0.45) ball = 0;
      else ball = 1;
      quick = 20;
    } else if (kind === 'wind') {
      const w = p.power;
      const arm = track(
        [
          [0, carried(READY, 1)],
          [0.42, carried(DRAWN, 1)],
          [1, carried(COCKED, 1)],
        ],
        w,
      );
      arm.p.y += w >= 1 ? Math.sin(this.#time * 50) * 0.0012 : 0;
      const into = smooth(this.#since / 0.16);
      r = blend(from.r, arm, into);
      l = blend(from.l, blend(restL, carried(POINT, 1), smooth(w * 1.5)), into);
      shapeR = SHAPES.ball;
      shapeL = w > 0.3 ? SHAPES.open : SHAPES.relaxed;
      poleR = poleR.lerp(new THREE.Vector3(1, 0.12, 0.1), smooth(w * 1.6));
    } else if (kind === 'throw') {
      const R = t.releaseS;
      // A soft throw uses less of the swing: it starts nearer and stops sooner.
      const w = smooth(p.power * 1.3);
      const led = blend(carried(DRAWN, 1), carried(LED, 1), mix(0.45, 1, w));
      const away = carried(AWAY, 1);
      // The ball leaves from where the rules say, whatever the screen's shape.
      away.p.x = AWAY.p.x;
      const snap = blend(away, carried(SNAP, 0.9), mix(0.7, 1, w));
      const across = blend(restR, carried(ACROSS, 0.8), mix(0.25, 1, w));
      r = track(
        [
          [0, from.r],
          [R * 0.45, led],
          [R, away],
          [R + 0.075, snap],
          [R + 0.17, across],
          [t.recoverS, restR],
        ],
        s,
      );
      l = track(
        [
          [0, from.l],
          [R + 0.05, carried(TUCK, 0.8)],
          [t.recoverS, restL],
        ],
        s,
      );
      shapeR = s < R - 0.012 ? SHAPES.ball : s < R + 0.13 ? SHAPES.open : SHAPES.relaxed;
      quick = s < R + 0.05 ? 60 : 14;
      poleR = new THREE.Vector3(1, 0.12, 0.1).lerp(poleR, smooth((s - R - 0.05) / 0.2));
    } else if (p.ball) {
      r = blend(from.r, carried(READY), smooth(this.#since / 0.22));
      shapeR = SHAPES.ball;
    }

    this.#now.r = r;
    this.#now.l = l;
    const tipUp = (pole: THREE.Vector3): THREE.Vector3 =>
      pole.applyAxisAngle(RIGHT, Math.max(0, this.#pitch));
    this.#right.hand.shape(shapeR, quick, dt);
    this.#left.hand.shape(shapeL, quick, dt);
    this.#right.set(r, (wrist) => this.#shoulder(1, wrist), tipUp(poleR));
    this.#left.set(l, (wrist) => this.#shoulder(-1, wrist), tipUp(poleL));

    this.#ball.visible = ball > 0.02;
    this.#ball.position.copy(ballAt ?? this.#inPalm(r));
    this.#ball.quaternion.copy(r.q);
    this.#ball.scale.setScalar(Math.max(0.01, ball));

    if (heap && heap.share > 0) {
      const f = heap.share;
      const w = mix(0.1, 0.21, Math.sqrt(f));
      const long = mix(0.08, 0.19, Math.sqrt(f));
      this.#heap.shape(w, long, 0, 1, mix(0.025, 0.1, f), this.#slide, { round: true });
      const m = this.#heap.mesh;
      m.matrix.makeTranslation(heap.p.x, heap.p.y, heap.p.z - long / 2);
      m.matrixWorldNeedsUpdate = true;
    } else this.#heap.shape(1, 1, 0, 0, 0, 0);
  }

  #inPalm(hand: Pose): THREE.Vector3 {
    return new THREE.Vector3(0, -0.017 - BALL_R, -0.022).applyQuaternion(hand.q).add(hand.p);
  }
}
