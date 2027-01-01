import * as THREE from 'three';
import { bladeOf, eyeOf } from '../core/aim';
import { jobOn } from '../core/job';
import type { GameState, Player } from '../core/state';
import type { GameData, ShovelId } from '../data';
import { Arm, REACH_M } from './gear/arm';
import { SHAPES, type HandShape } from './gear/hand';
import { Heap } from './gear/heap';
import { asGear, SNOW } from './gear/material';
import { Board } from './clipboard/board';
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
import { bristleGeometry, BRISTLE_M, handleGeometry, headGeometry, JOINT_M } from './gear/brush';
import { FUSE_TIP, firecrackerGeometry, lighterGeometry, WICK } from './gear/firecracker';
import { SALT_GRIP_M, saltGeometry } from './gear/salt';
import { Slabs } from './gear/slabs';
import { BAR, BlowerView } from './gear/blower';
import { shovelGeometry, shovelShape, type Handheld, type ShovelShape } from './gear/shovel';
import { ORDER } from './order';
import { lumpyBall } from './snowmanView';

const COAT = 0x1d3557;
const BALL_R = 0.046;
/** How far the middle of a gripped bar sits from the palm. */
const GRIP_M = 0.03;
/** Half the view on a phone held sideways (radians), which the carried poses are set for. */
const HALF_VIEW = (29 * Math.PI) / 180;
/** Further than this in one go, and a blade has slipped round something (m). */
const SLIPPED_M = 0.07;
/** How far below the bottom of the picture a shoulder stays, so the end of its sleeve never shows. */
const OUT_OF_SIGHT_M = 0.1;
/** The furthest they bow their head to see a step right below them, and how far up into view the blade comes then (radians). */
const NOD = 0.42;
const SEE_BLADE = 0.16;
/** The steepest a blade gets stood up to go in close under a step (degrees). */
const STOOD = 42;
/** How much of the way round a pusher's handle goes with its blade (0 to 1). */
const HANDLE_TURNS = 0.24;

/** How far forward they'll bend over the shovel to see straight down past it. */
const BEND_M = 0.27;

const SHOVELS = ['red', 'steel', 'pusher'] as const;

/** The clipboard up in front of them, and where it comes from: down by the hip. */
const BOARD_UP = tipped(
  { p: new THREE.Vector3(-0.012, -0.004, -0.322), q: new THREE.Quaternion() },
  0,
);
const BOARD_DOWN = {
  p: new THREE.Vector3(-0.1, -0.42, -0.26),
  q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.05, 0.25, 0.2)),
};
/** How long it takes to come up, and to go (s). */
const BOARD_S = 0.3;
/** Lowered while they walk, this is how far down it goes (0 to 1), and how long they've to stand still before it's back (s). */
const LOW = 0.86;
const STAND_S = 0.25;
/** The way a pencil runs back from its point, and the hand round it, on a page that faces them. */
const PENCIL_BACK = new THREE.Vector3(0.52, -0.16, 0.84).normalize();
const HOLDING = handPose([-0.124, -0.1, -0.03], [0.34, 0.94, -0.05], [-0.2, 0.05, -0.98]);
const WRITING = handPose([0.06, 0.002, 0.106], [-0.66, 0.36, -0.66], [0.3, 0.4, 0.86]);

const RIGHT = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

/** The brush: where its joint is, the way the handle runs back from there, and how the head is turned. */
interface BrushPose {
  p: THREE.Vector3;
  d: THREE.Vector3;
  q: THREE.Quaternion;
}
/** How many points along the handle get checked against the car. */
/** The most a brush's handle swings round (radians a second). */
const SWING_PER_S = 4;

const HANDLE_POINTS = 12;
/** Carried: head up ahead on the left, bristles turned out. */
const CARRIED = {
  p: new THREE.Vector3(-0.24, -0.235, -0.86),
  d: new THREE.Vector3(0.5, -0.12, 0.72).normalize(),
  n: new THREE.Vector3(0.35, 0.8, 0.45).normalize(),
};
/** The brush drawn in across the body, for the same. */
const NEAR = {
  p: new THREE.Vector3(-0.27, -0.17, -0.36),
  d: new THREE.Vector3(0.86, -0.36, 0.22).normalize(),
};
/** The shovel held across the body, blade on edge, for standing right up against something. */
const ACROSS_BODY = shovelPose([-0.6, -0.4, -0.36], -4, 76, -62);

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
// Lighting a firecracker: it's held up in front, with the other hand bringing the lighter in under its fuse.
const OFFERED = handPose([0.125, -0.165, -0.42], [-0.25, 0.62, -0.74], [0.2, -0.72, -0.66]);
const LIGHTING = mirrored(
  handPose([0.075, -0.235, -0.39], [-0.3, 0.35, -0.88], [0.94, 0.2, -0.24]),
);
/** How far along the fingers it lies from the palm, and how far out past the little one its fuse end sticks (m). */
const CRACKER_AT = new THREE.Vector3(0.03, -GRIP_M * 0.95, -0.012);
/** Where the middle of the lighter is in the fist round it, and how far under the end of the fuse that stops. */
const FIST = new THREE.Vector3(0, -GRIP_M * 0.9, -0.03);
const LIT_BY = new THREE.Vector3(0, 0.066, -0.004);
/** A fresh one comes out of the pocket by then, and the lighter's lit by then (s). */
const POCKET_S = 0.34;
const STRIKE_S = 0.2;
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
  readonly #shovels: Record<Handheld, { mesh: THREE.Mesh; shape: ShovelShape }>;
  /** The pusher's blade, which goes along with its handle. */
  readonly #head: THREE.Mesh;
  readonly #blower: BlowerView;
  /** Where the snowblower was last, in the yard, and how high its wheels ride on the snow (m). */
  #blowerAt: { x: number; z: number; y: number } | null = null;
  /** The snowblower has rolled or swung round since the last frame, and its shadow with it. */
  rolled = false;
  readonly #brush: { head: THREE.Mesh; bristles: THREE.Mesh; handle: THREE.Mesh };
  readonly #salt: THREE.Mesh;
  readonly #toy: Record<'firecracker' | 'lighter', THREE.Mesh>;
  /** They've let go of the last one, and the next is still in their pocket. */
  #threw = false;
  readonly #right: Arm;
  readonly #left: Arm;
  readonly #heap: Heap;
  readonly #slabs: Slabs;
  readonly #ball: THREE.Mesh;

  // Where everything is now, and where it was when the current move began.
  #now = { r: copyPose(REST), l: mirrored(REST), s: newPose() };
  #from = { r: copyPose(REST), l: mirrored(REST), s: newPose() };
  #mode = '';
  #since = 0;
  #shovel: ShovelId | null = null;
  #fill = 0;
  /** Which side of the blade it lies on (-1 to 1). */
  #lean = 0;
  /** How far above where it should be the blade was, the moment it was in (m). */
  #landed: number | null = null;
  /** The height the blade is heading for as it goes in, from the eye (m). */
  #heading: number | null = null;
  #slide = 0;
  #slip = 0.4;
  /** How high the ice under the blade holds it (m). */
  #onIce = 0;
  /** Where the rules had the blade a moment ago, and how far what's drawn still has to go to get there. */
  #wasAt: THREE.Vector3 | null = null;
  readonly #behind = new THREE.Vector3();
  #bob = 0;
  #time = 0;
  #stoop = 0;
  #pitch = 0;
  /** How far they've bowed their head to see the step they're clearing (radians, and never up). */
  #nod = 0;
  /** Half of how tall the view is (radians). */
  #halfView = 0.52;
  /** How far past reach the work is, for someone looking down at it. They bend over it to make that up. */
  #strain = 0;
  /** The brush's pose, how far it has come down onto the car (0 to 1), and how far its bristles lean. */
  #sweep: BrushPose = { p: CARRIED.p.clone(), d: CARRIED.d.clone(), q: new THREE.Quaternion() };
  #touch = 0;
  /** Where the brush was when it started down, or over an edge onto another face, and how long ago that was (s). */
  #reached: { from: BrushPose; s: number; face: string } | null = null;
  #flex = 0;
  #brushOut = 0;
  /** How far the shovel has turned across the body to keep off the car (0 to 1). */
  #aside = 0;
  /** Whether a point in the player's own space is inside the car or the snow on it. Set every frame. */
  #solid: (v: THREE.Vector3) => boolean = () => false;
  /** The same for the car alone: a brush's handle can lie in the snow it's working through. */
  #metal: (v: THREE.Vector3) => boolean = () => false;
  /** The way from the car to the player, in their own space, or null when it's too far off to matter. */
  #back: THREE.Vector3 | null = null;
  /** The clipboard, how far up it is (0 to 1), and where its pencil has got to on the page. */
  readonly board: Board;
  #boardUp = 0;
  /** They're walking with it, so it's down out of the way, and how far that's got (0 to 1). */
  boardLow = false;
  #low = 0;
  #stoodS = 0;
  readonly #point = Board.rest(false);
  /** Where the hand was when it closed on a handful. */
  #scooped = newPose();

  /** It's somebody else's, seen from outside, in a coat of this colour. */
  readonly #seen: boolean;

  constructor(data: GameData, gear: THREE.Material, cloth: THREE.Material, theirCoat?: number) {
    this.#data = data;
    this.#seen = theirCoat !== undefined;
    const coat = theirCoat ?? COAT;
    const shovel = (id: Handheld) => {
      // The pusher's blade turns on its handle, so that's a piece of its own.
      const only = id === 'pusher' ? 'handle' : undefined;
      const mesh = new THREE.Mesh(shovelGeometry(id, data, only), gear);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.name = `${id} shovel`;
      this.group.add(mesh);
      return { mesh, shape: shovelShape(id, data) };
    };
    this.#shovels = { red: shovel('red'), steel: shovel('steel'), pusher: shovel('pusher') };
    this.#head = new THREE.Mesh(shovelGeometry('pusher', data, 'blade'), gear);
    this.#head.frustumCulled = false;
    this.#head.matrixAutoUpdate = false;
    this.#head.receiveShadow = true;
    this.#head.name = 'pusher blade';
    this.#shovels.pusher.mesh.add(this.#head);
    this.#blower = new BlowerView(data, gear);
    this.group.add(this.#blower.group);
    const part = (g: THREE.BufferGeometry, name = ''): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, gear);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.visible = false;
      mesh.name = name;
      this.group.add(mesh);
      return mesh;
    };
    this.#brush = {
      head: part(headGeometry(data), 'brush head'),
      bristles: part(bristleGeometry(data)),
      handle: part(handleGeometry(data), 'brush handle'),
    };
    this.#salt = part(saltGeometry(), 'salt');
    this.#toy = {
      firecracker: part(firecrackerGeometry(), 'firecracker'),
      lighter: part(lighterGeometry(), 'lighter'),
    };
    this.board = new Board(gear);
    this.board.group.visible = this.board.pencil.visible = false;
    this.group.add(this.board.group, this.board.pencil);
    this.#right = new Arm(1, gear, cloth, coat);
    this.#left = new Arm(-1, gear, cloth, coat);
    this.#heap = new Heap(gear);
    this.#heap.mesh.name = 'load';
    this.#slabs = new Slabs(gear);
    this.#ball = new THREE.Mesh(asGear(lumpyBall(BALL_R, 3, 0.05, 9), SNOW, 0xffffff), gear);
    this.#ball.frustumCulled = false;
    this.#ball.name = 'snowball';
    this.group.add(
      this.#right.group,
      this.#left.group,
      this.#heap.mesh,
      this.#slabs.mesh,
      this.#ball,
    );
    this.#right.hand.shape(SHAPES.relaxed, 1e6, 1);
    this.#left.hand.shape(SHAPES.relaxed, 1e6, 1);
    this.after(false);
  }

  /** Whether they're painted after everything else that's solid, for once, and not before it. */
  after(on: boolean): void {
    if (this.#seen || on === this.#after) return;
    this.#after = on;
    this.group.traverse((part) => {
      part.renderOrder = on ? ORDER.handsAfter : ORDER.hands;
    });
  }
  #after: boolean | null = null;

  /** The middle of the snow being held, in the world: where a toss throws its powder from. */
  heapAt(): THREE.Vector3 {
    this.group.updateMatrixWorld();
    const at = this.#shovel ? this.#now.s.p : this.#now.r.p.clone().lerp(this.#now.l.p, 0.5);
    return at.clone().applyMatrix4(this.group.matrixWorld);
  }

  /** The bottom of the salt spreader, in the world. */
  spout(): THREE.Vector3 {
    this.group.updateMatrixWorld();
    return new THREE.Vector3(0, 0.01, 0).applyMatrix4(this.#salt.matrixWorld);
  }

  /** The end of the fuse of what's in their hand, and the lighter's flame, in the world. Null for any that isn't burning. */
  fire(p: Player): { fuse: THREE.Vector3 | null; flame: THREE.Vector3 | null } {
    const { firecracker, lighter } = this.#toy;
    const fuse = firecracker.visible && p.lit !== null;
    const flame = lighter.visible && p.act.kind === 'light' && p.act.s > STRIKE_S;
    if (!fuse && !flame) return { fuse: null, flame: null };
    this.group.updateMatrixWorld();
    return {
      fuse: fuse ? FUSE_TIP.clone().applyMatrix4(firecracker.matrixWorld) : null,
      flame: flame ? WICK.clone().applyMatrix4(lighter.matrixWorld) : null,
    };
  }

  /** Where the hands and the shovel are, in the player's own space. */
  get poses(): Readonly<{ r: Pose; l: Pose; s: Pose }> {
    return this.#now;
  }

  /** The brush's joint and its head, in the player's own space, and how far down it is. */
  get brush(): Readonly<BrushPose> & { touch: number } {
    return { ...this.#sweep, touch: this.#touch };
  }

  /** How far they're bent over their work (0 to 1). */
  get stoop(): number {
    return this.#stoop;
  }

  /** Where each arm starts and ends, in the player's own space. */
  get arms(): readonly Arm['ends'][] {
    return [this.#right.ends, this.#left.ends];
  }

  /** Hangs both arms from shoulders that are one body's, for somebody who's seen from outside. */
  hang(right: THREE.Vector3, left: THREE.Vector3): void {
    this.#right.hang(right);
    this.#left.hang(left);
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
    const mode = `${kind}/${p.shovel ?? ''}${p.brush ? 'brush' : p.salting ? 'salt' : (p.toy ?? '')}/${p.load > 0 && kind === 'none' ? 'full' : ''}/${p.ball && kind === 'none' ? 'ball' : ''}`;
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
    this.#surroundings(state);
    this.#body(state, dt);
    this.#pitch += this.#nod;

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

    this.#wheelBlower(state, dt);
    const wrote = this.board.update(
      state,
      dt,
      p.board && this.#boardUp > 0.9 && this.#low < 0.1,
      p.board || this.#boardUp > 0,
    );
    this.#boardUp = clamp01(this.#boardUp + (p.board ? dt : -dt * 1.4) / BOARD_S);
    this.#stoodS = this.boardLow ? 0 : this.#stoodS + dt;
    const lower = p.board && this.#stoodS < STAND_S;
    this.#low = clamp01(this.#low + (lower ? dt : -dt) / BOARD_S);
    const boarding = this.#boardUp > 0;
    this.board.group.visible = this.board.pencil.visible = boarding;
    if (boarding) {
      this.#withBoard(state, wrote, dt);
      return;
    }

    this.#load(state, dt);
    for (const id of SHOVELS) this.#shovels[id].mesh.visible = p.shovel === id;
    this.#brush.head.visible = this.#brush.bristles.visible = this.#brush.handle.visible = p.brush;
    if (!p.brush) this.#brushOut = 0;
    if (!p.brush && !p.salting) this.#touch = 0;
    this.#salt.visible = p.salting;
    if (!p.toy) this.#toy.firecracker.visible = this.#toy.lighter.visible = false;
    if (!p.shovel) this.#slabs.mesh.visible = false;
    this.#heap.colour(p.load > 0 ? p.wet : 0, p.load > 0 ? p.broken : 0);
    if (p.brush) this.#withBrush(state, carried, dt);
    else if (p.salting) this.#withSalt(carried, kind === 'salt', dt);
    else if (p.shovel === 'blower') this.#withBlower(state, carried, dt);
    else if (p.shovel) this.#withShovel(state, p.shovel, carried, dt, s);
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
      // Standing over a step they stay back from it, so the step isn't under their chin.
      if (p.scoop.drop) Object.assign(to, { y: -0.03, z: 0.06, roll: 0.008 });
      else Object.assign(to, { y: -0.1, z: -bend, pitch: -0.02, roll: 0.012 });
      stoop = 1;
      const { work } = p.scoop;
      const popped = Math.exp(-9 * work.sinceS);
      if (work.on || popped > 0.05) {
        // They rock their weight from side to side to work it under, and give a little as it lets go.
        const rock = work.on ? Math.sin(Math.PI * work.wiggle) : 0;
        to.x = 0.016 * rock;
        to.roll += 0.012 * rock;
        to.y += 0.03 * popped - 0.015 * (work.on ? work.loose : 0);
        rate = 16;
      }
    } else if (kind === 'chop') {
      const { hitS } = this.#data.ice.chop;
      const down = s >= hitS && s < hitS + 0.12;
      Object.assign(to, {
        y: down ? -0.12 : 0.01,
        z: down ? -0.1 : -0.03,
        pitch: down ? -0.02 : 0,
      });
      stoop = 0.6;
      rate = down ? 26 : 9;
    } else if (kind === 'shove' || kind === 'heave') {
      // Shoulders behind it, and more so the harder it pushes back.
      const push = p.shove.strain;
      const jolt = Math.sin(this.#time * 17) * 0.004 * push;
      // Into each short shove they put a little of their weight, straight ahead so the view stays level.
      const { beat } = p.shove;
      const heft = this.#data.tools.shovels.pusher.push?.heft;
      const shoved = kind === 'shove' && beat?.shoving && heft ? beat.s / heft.shoveS : 0;
      const into = 0.05 * Math.sin(Math.PI * clamp01(shoved));
      Object.assign(to, {
        y: -0.05 - 0.05 * push + jolt,
        z: -0.05 - 0.09 * push - into,
        pitch: -0.012,
      });
      stoop = 0.35 + 0.35 * push;
      rate = 7;
    } else if (kind === 'blow') {
      // It does the pulling. They lean back on the bar a little, and feel it dig in.
      const dug = p.blow.strain * Math.sin(this.#time * 31) * 0.0018;
      Object.assign(to, { y: -0.015 + dug, z: -0.02 - 0.03 * p.blow.strain });
      rate = 7;
    } else if (kind === 'lift') {
      Object.assign(to, { y: 0.012, z: 0.03, pitch: 0.012, roll: -0.008 });
      stoop = 0.25;
      rate = 6;
    } else if (kind === 'toss') {
      const { releaseS } = this.#data.tools.toss;
      if (s < releaseS * 0.45) Object.assign(to, { y: -0.035, z: 0.03, roll: -0.014 });
      else if (s < releaseS + 0.08) Object.assign(to, { y: 0.02, z: -0.06, roll: 0.022 });
      rate = 16;
    } else if (kind === 'dump') {
      if (s < this.#data.tools.dump.tipS + 0.1)
        Object.assign(to, { x: 0.03 * p.dumpTo, y: -0.02, roll: -0.012 * p.dumpTo });
      stoop = 0.2;
      rate = 9;
    } else if (kind === 'sweep') {
      // Up on their toes for the roof, and leaning in for the far side of it.
      const high = p.sweep.y > eyeOf(state, this.#data).y - 0.3 ? 0.1 : 0;
      Object.assign(to, { y: high, z: -Math.min(0.2, Math.max(0, this.#strain)), roll: 0.01 });
      stoop = high ? 0 : 0.3;
      rate = 7;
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
    this.lean.pitch -= this.#nod;
    for (const key of ['x', 'y', 'z', 'pitch', 'roll'] as const) {
      this.lean[key] += (to[key] - this.lean[key]) * k;
    }
    // On steps the work's right down by their boots, so they bow their head as far as it takes to see the blade. It stays
    // down between one step and the next.
    const { drop, onward } = p.scoop;
    let nod = kind === 'none' && typeof onward === 'number' ? this.#nod : 0;
    if (kind === 'dig' && drop) {
      const below = eyeOf(state, this.#data).y - p.digAt.y;
      const down = -Math.atan2(below, Math.max(0.3, p.scoop.reach)) + this.#halfView - SEE_BLADE;
      nod = Math.max(-NOD, Math.min(0, down - p.pitch));
    }
    this.#nod += (nod - this.#nod) * (1 - Math.exp(-(nod < this.#nod ? 9 : 5) * dt));
    if (nod === 0 && this.#nod > -1e-4) this.#nod = 0;
    this.lean.pitch += this.#nod;
    this.#stoop += (stoop - this.#stoop) * (1 - Math.exp(-10 * dt));
  }

  /** What's near enough for a tool to run into. */
  #surroundings(state: GameState): void {
    const p = state.player;
    const { car } = state;
    const { shape } = car;
    this.#back = null;
    this.#solid = this.#metal = () => false;
    const x = p.x - shape.x;
    const z = p.z - shape.z;
    if (shape.outside(x, z) > 2.2) return;
    const eye = eyeOf(state, this.#data).y;
    const sin = Math.sin(p.yaw);
    const cos = Math.cos(p.yaw);
    const out = shape.away(x, z);
    this.#back = new THREE.Vector3(out.x * cos + out.z * sin, 0, -out.x * sin + out.z * cos);
    const placed = (v: THREE.Vector3): [number, number, number] => [
      x + v.x * cos - v.z * sin,
      eye + v.y,
      z + v.x * sin + v.z * cos,
    ];
    this.#metal = (v) => shape.inside(...placed(v), 0.012);
    this.#solid = (v) => {
      const [lx, y, lz] = placed(v);
      return shape.inside(lx, y, lz, 0.012) || (y > 0.9 && y < car.surface(lx, lz) + 0.01);
    };
  }

  /** How far back toward the player something has to come for none of these points to be in the car. */
  #tooFar(points: readonly THREE.Vector3[]): number {
    if (!this.#back) return 0;
    let most = 0;
    const v = new THREE.Vector3();
    // Round again, since moving one point clear can bring another one in.
    for (const p of [...points, ...points]) {
      const inThere = (s: number): boolean =>
        this.#solid(v.copy(p).addScaledVector(this.#back as THREE.Vector3, s));
      if (!inThere(most)) continue;
      let s = most;
      while (s < 1.1 && inThere(s)) s += 0.04;
      // Then to the nearest millimetre or so, so it glides rather than steps.
      let low = s - 0.04;
      for (let i = 0; i < 5; i++) {
        const mid = (low + s) / 2;
        if (inThere(mid)) low = mid;
        else s = mid;
      }
      most = s;
    }
    return most;
  }

  /** Keeps a shovel out of the car: it turns across the body as they walk up, and draws back. */
  #keepOff(to: Pose, shape: ShovelShape, kind: string, load: number, dt: number): Pose {
    if (!this.#back) {
      this.#aside *= Math.exp(-6 * dt);
      return this.#aside < 0.001 ? to : blend(to, ACROSS_BODY, smooth(this.#aside));
    }
    const { w, l, neck, along, shaftM } = shape;
    const points: THREE.Vector3[] = [];
    // Close enough together that a corner of the car can't poke between them.
    for (const u of [-1, -0.67, -0.33, 0, 0.33, 0.67, 1]) {
      for (const t of [-0.02, 0.2, 0.4, 0.6, 0.8, 1])
        points.push(new THREE.Vector3((u * w) / 2, shape.floor(u, Math.max(0, t)), t * l));
      if (load > 0)
        for (const t of [0.3, 0.6, 0.9]) points.push(new THREE.Vector3(u * w * 0.42, 0.14, t * l));
    }
    for (const t of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1, 1.06])
      points.push(neck.clone().addScaledVector(along, t * shaftM));
    const at = (a: Pose): THREE.Vector3[] =>
      points.map((v) => v.clone().applyQuaternion(a.q).add(a.p));
    const working =
      kind === 'chop' || kind === 'dig' || kind === 'lift' || kind === 'shove' || kind === 'heave';
    const facing = clamp01(this.#back.z * 1.5 - 0.35);
    const want = working ? 0 : clamp01((this.#tooFar(at(to)) - 0.02) / 0.3) * facing;
    this.#aside += (want - this.#aside) * (1 - Math.exp(-(want > this.#aside ? 13 : 5) * dt));
    const pose = this.#aside < 0.001 ? copyPose(to) : blend(to, ACROSS_BODY, smooth(this.#aside));
    const back = this.#tooFar(at(pose));
    if (back > 0) pose.p.addScaledVector(this.#back, back);
    return pose;
  }

  /** The same for a bare hand. */
  #keepHandOff(a: Pose): Pose {
    if (!this.#back) return a;
    const tip = new THREE.Vector3(0, 0, -0.1).applyQuaternion(a.q).add(a.p);
    const back = this.#tooFar([a.p, tip]);
    return back > 0 ? { p: a.p.clone().addScaledVector(this.#back, back), q: a.q } : a;
  }

  /** The clipboard in the left hand and a pencil in the right. What they had is put by till it's away again. */
  #withBoard(state: GameState, wrote: THREE.Vector3 | null, dt: number): void {
    const { hand: left } = this.#left;
    const { hand: right } = this.#right;
    for (const id of SHOVELS) this.#shovels[id].mesh.visible = false;
    for (const m of [this.#brush.head, this.#brush.bristles, this.#brush.handle, this.#salt])
      m.visible = false;
    this.#ball.visible = this.#slabs.mesh.visible = false;
    this.#heap.shape(1, 1, 0, 0, 0, 0);
    // Whatever comes back out comes up from below, as if it had just been picked up.
    this.#shovel = null;
    this.#mode = '';
    this.#brushOut = this.#touch = this.#aside = this.#strain = 0;

    const k = smooth(this.#boardUp) * (1 - LOW * smooth(this.#low));
    const pose = tipped(blend(BOARD_DOWN, BOARD_UP, k), this.#pitch);
    // It stays where they're looking however the body moves, with the least bit of sway.
    const lean = new THREE.Vector3(this.lean.x, this.lean.y, this.lean.z);
    pose.p.add(lean).add(new THREE.Vector3(0, Math.sin(this.#time * 1.6) * 0.0009, 0));
    this.board.group.position.copy(pose.p);
    this.board.group.quaternion.copy(pose.q);
    const placed = (a: Pose): Pose => ({
      p: a.p.clone().applyQuaternion(pose.q).add(pose.p),
      q: pose.q.clone().multiply(a.q),
    });

    const job = jobOn(state);
    const to = wrote ?? Board.rest(job.ready && !job.done);
    // Straight to it while it's writing, and an easy move between times.
    this.#point.lerp(to, 1 - Math.exp(-(wrote ? 60 : 12) * dt));
    const back = PENCIL_BACK.clone();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), back);
    const pen = placed({ p: this.#point.clone(), q });
    this.board.pencil.matrix.compose(pen.p, pen.q, new THREE.Vector3(1, 1, 1));
    this.board.pencil.matrixWorldNeedsUpdate = true;

    const r = placed({ p: WRITING.p.clone().add(this.#point), q: WRITING.q.clone() });
    const l = placed(HOLDING);
    this.#now.r = r;
    this.#now.l = l;
    const pole = (x: number): THREE.Vector3 =>
      new THREE.Vector3(x, -0.95, 0.35).applyAxisAngle(RIGHT, this.#pitch);
    this.#right.set(r, (wrist) => this.#shoulder(1, wrist), pole(0.75));
    this.#left.set(l, (wrist) => this.#shoulder(-1, wrist), pole(-0.75));
    right.shape(SHAPES.pen, 18, dt);
    left.shape(SHAPES.hold, 60, dt);
  }

  /** The spreader hangs from the right hand, and gets shaken from side to side to use it. */
  #withSalt(carried: (a: Pose, follow?: number) => Pose, on: boolean, dt: number): void {
    this.#ball.visible = false;
    this.#heap.shape(1, 1, 0, 0, 0, 0);
    this.#aside = 0;
    this.#touch += ((on ? 1 : 0) - this.#touch) * (1 - Math.exp(-12 * dt));
    const t = this.#touch;
    const rise = 1 - smooth(this.#since / 0.3);
    const shake = Math.sin(this.#time * 21) * t;
    const pose = carried(
      shovelPose(
        [
          mix(0.24, 0.1, t) + shake * 0.028,
          mix(-0.5, -0.47, t) - 0.4 * (on || t > 0.05 ? 0 : rise),
          mix(-0.62, -0.74, t),
        ],
        mix(4, 24, t),
        mix(-14, -4, t) + shake * 5,
        mix(3, 0, t) + shake * 8,
      ),
      0.75,
    );
    const m = this.#salt;
    m.matrix.compose(pose.p, pose.q, new THREE.Vector3(1, 1, 1));
    m.matrixWorldNeedsUpdate = true;
    const turn = (v: THREE.Vector3): THREE.Vector3 => v.applyQuaternion(pose.q);
    this.#grip(
      1,
      turn(new THREE.Vector3(0, SALT_GRIP_M, 0)).add(pose.p),
      turn(new THREE.Vector3(1, 0, 0)),
      new THREE.Vector3(0.8, -0.6, 0.4),
    );
    const l = blend(this.#from.l, carried(mirrored(REST)), smooth(this.#since / 0.26));
    this.#now.l = l;
    this.#left.set(
      l,
      (wrist) => this.#shoulder(-1, wrist),
      new THREE.Vector3(-0.75, -0.95, 0.35).applyAxisAngle(RIGHT, Math.max(0, this.#pitch)),
    );
    this.#right.hand.shape(SHAPES.grip, 20, dt);
    this.#left.hand.shape(SHAPES.relaxed, 14, dt);
  }

  /** Both hands on the brush: carried, or with the head down on the car where the rules have it. */
  #withBrush(state: GameState, carried: (a: Pose, follow?: number) => Pose, dt: number): void {
    const p = state.player;
    const { sweep } = p;
    const { longM } = this.#data.tools.brush;
    const eye = eyeOf(state, this.#data);
    const mine = (v: { x: number; y: number; z: number }): THREE.Vector3 =>
      new THREE.Vector3(v.x, v.y, v.z).applyAxisAngle(UP, p.yaw);
    const down = p.act.kind === 'sweep' && sweep.on;
    if (!down) this.#reached = null;
    this.#touch += ((down ? 1 : 0) - this.#touch) * (1 - Math.exp(-(down ? 22 : 11) * dt));
    // Taking it out, it comes up from the belt.
    this.#brushOut = Math.min(1, this.#brushOut + dt / 0.3);
    const rise = 1 - smooth(this.#brushOut);

    const tip = carried({
      p: CARRIED.p.clone().add(new THREE.Vector3(0.12 * rise, -0.6 * rise, 0.25 * rise)),
      q: new THREE.Quaternion(),
    });
    const idleD = CARRIED.d.clone().applyQuaternion(tip.q);
    const idleN = CARRIED.n.clone().applyQuaternion(tip.q);
    const turned = (n: THREE.Vector3, wide: THREE.Vector3): THREE.Quaternion => {
      const x = wide.clone().addScaledVector(n, -wide.dot(n)).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(x, n, x.clone().cross(n)),
      );
    };
    const idle: BrushPose = {
      p: tip.p,
      d: idleD,
      q: turned(idleN, idleD.clone().cross(idleN)),
    };
    if (this.#back) {
      // Carried near the car, it draws back the way the shovel does.
      const facing = clamp01(this.#back.z * 1.5 - 0.35);
      const want = down
        ? 0
        : clamp01((this.#tooFar(this.#ends(idle, longM)) - 0.02) / 0.3) * facing;
      this.#aside += (want - this.#aside) * (1 - Math.exp(-(want > this.#aside ? 13 : 5) * dt));
      const turn = smooth(this.#aside);
      const shift = new THREE.Vector3()
        .copy(NEAR.p)
        .applyAxisAngle(RIGHT, Math.max(-0.35, this.#pitch))
        .sub(idle.p)
        .multiplyScalar(turn);
      const d0 = idle.d.clone();
      idle.p.add(shift);
      idle.d.lerp(NEAR.d, turn).normalize();
      idle.q.premultiply(new THREE.Quaternion().setFromUnitVectors(d0, idle.d));
      idle.p.addScaledVector(this.#back, this.#tooFar(this.#ends(idle, longM)));
    } else this.#aside = 0;

    const now = this.#sweep;
    if (this.#touch > 0.002 && (down || this.#touch < 1)) {
      const n = mine({ x: sweep.nx, y: sweep.ny, z: sweep.nz });
      const at = mine({ x: sweep.x - eye.x, y: sweep.y - eye.y, z: sweep.z - eye.z });
      // It comes down through whatever snow is lying there.
      const { shape } = state.car;
      const deep =
        sweep.face === 'top' ? state.car.depthAt(sweep.x - shape.x, sweep.z - shape.z) : 0;
      const lift = Math.max(0, sweep.hopS / this.#data.tools.brush.hopS) * (deep + 0.05);
      const joint = at.addScaledVector(n, JOINT_M + lift);
      // The right hand stays by the ribs, or up by the shoulder for the roof.
      const hand = new THREE.Vector3(0.27, Math.max(-0.4, Math.min(0.02, joint.y + 0.05)), -0.22);
      const d = hand.clone().sub(joint);
      this.#strain = d.length() - longM * 0.9;
      d.normalize();
      for (let i = 0; i < 14; i++) {
        const low = 0.27 - d.dot(n);
        if (low > 0) d.addScaledVector(n, low).normalize();
        const hits = [0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1].some((t) =>
          this.#metal(joint.clone().addScaledVector(d, t * longM)),
        );
        if (!hits) break;
        d.addScaledVector(n, 0.05).addScaledVector(UP, 0.05).normalize();
      }
      // The head swivels to lie across the way it's going. Either way round will do.
      const wide = mine(sweep.head).cross(n);
      const was = new THREE.Vector3(1, 0, 0).applyQuaternion(now.q);
      if (wide.lengthSq() < 0.05) wide.copy(was);
      if (wide.dot(was) < 0) wide.negate();
      const q = turned(n, wide);
      if (down) {
        // It swings out to the car in the time the rules give it, then stays on it.
        if (this.#reached?.face !== sweep.face)
          this.#reached = {
            from: { p: now.p.clone(), d: now.d.clone(), q: now.q.clone() },
            s: 0,
            face: sweep.face,
          };
        const { from } = this.#reached;
        this.#reached.s += dt;
        const there = smooth(clamp01(this.#reached.s / this.#data.tools.brush.hopS));
        // It goes over on a bow, up off the one side and down onto the other, not through the edge.
        const bow = Math.min(0.24, from.p.distanceTo(joint) * 0.35) * Math.sin(Math.PI * there);
        now.p
          .lerpVectors(from.p, joint, there)
          .addScaledVector(UP.clone().applyQuaternion(from.q).add(n).normalize(), bow);
        // The handle comes round at an arm's pace, and wide of their face when it has far to go.
        const far = now.d.angleTo(d);
        if (far > 1e-4) {
          const by = Math.min(far * (1 - Math.exp(-11 * dt)), SWING_PER_S * dt);
          const way = d
            .clone()
            .addScaledVector(RIGHT, Math.min(0.9, far * far * 0.4))
            .normalize();
          now.d.lerp(way, Math.min(1, by / Math.max(1e-4, now.d.angleTo(way)))).normalize();
        }
        now.q.slerp(q, 1 - Math.exp(-20 * dt));
        // Turning with the car's curves takes it a moment, so until then it rides a little proud.
        const block = this.#ends(now, longM).slice(HANDLE_POINTS);
        const v = new THREE.Vector3();
        const way = n.clone();
        // Coming up round an edge, it goes out toward them as well.
        if (this.#back) way.addScaledVector(this.#back, 1 - there).normalize();
        let off = 0;
        while (off < 0.4 && block.some((e) => this.#metal(v.copy(e).addScaledVector(way, off))))
          off += 0.012;
        now.p.addScaledVector(way, off);
        this.#clearHandle(now, longM);
      }
    } else this.#strain = 0;
    if (!down) {
      const k = 1 - Math.exp(-11 * dt);
      now.p.lerp(idle.p, k);
      now.d.lerp(idle.d, k).normalize();
      now.q.slerp(idle.q, k);
      if (rise > 0 || this.#touch < 0.01) {
        now.p.copy(idle.p);
        now.d.copy(idle.d);
        now.q.copy(idle.q);
      } else {
        // Coming away, it goes up and over the edge rather than through the roof.
        const ends = this.#ends(now, longM);
        const v = new THREE.Vector3();
        const hits = (up: number): boolean =>
          ends.some((e) => this.#metal(v.copy(e).addScaledVector(UP, up)));
        let up = 0;
        while (up < 0.5 && hits(up)) up += 0.015;
        now.p.y += up;
        this.#clearHandle(now, longM);
      }
    }

    // The bristles drag behind the way it's going, and splay a little under the push.
    const { head, bristles, handle } = this.#brush;
    const fore = new THREE.Vector3(0, 0, 1).applyQuaternion(now.q).dot(mine(sweep.go));
    const lean = down && sweep.hopS <= 0 ? -fore * Math.min(1, sweep.speed / 0.8) * 0.62 : 0;
    this.#flex += (lean - this.#flex) * (1 - Math.exp(-24 * dt));
    const one = new THREE.Vector3(1, 1, 1);
    const base = now.p.clone().add(new THREE.Vector3(0, -JOINT_M, 0).applyQuaternion(now.q));
    // Bent over, they reach less far, so the block rides lower.
    const sink = BRISTLE_M * (1 - 1 / Math.sqrt(1 + this.#flex ** 2));
    base.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(now.q), -sink);
    head.matrix.compose(base, now.q, one);
    const f = this.#flex;
    const shear = new THREE.Matrix4().set(
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      -f,
      1,
      f * BRISTLE_M,
      0,
      0,
      0,
      1,
    );
    const squash = 1 / Math.sqrt(1 + f * f);
    shear.elements[5] = squash;
    shear.elements[13] = BRISTLE_M * (1 - squash);
    bristles.matrix.copy(head.matrix).multiply(shear);
    // The handle keeps its flat side to the car, so the scraper at its end does too.
    const top = new THREE.Vector3(0, 1, 0).applyQuaternion(now.q);
    const x = top.clone().cross(now.d);
    if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
    x.normalize();
    const turn = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, now.d.clone().cross(x), now.d),
    );
    const joint = now.p.clone().addScaledVector(top, -sink);
    handle.matrix.compose(joint, turn, one);
    for (const m of [head, bristles, handle]) m.matrixWorldNeedsUpdate = true;

    const along = (t: number): THREE.Vector3 => joint.clone().addScaledVector(now.d, t);
    // Hands slide along it as it reaches and comes back.
    const reach = new THREE.Vector3(0.27, -0.3, -0.26).sub(joint).dot(now.d);
    const right = Math.min(longM - 0.17, Math.max(0.5, reach));
    this.#slip += (right - this.#slip) * (1 - Math.exp(-14 * dt));
    const bar = now.d.clone().negate();
    this.#grip(1, along(this.#slip), bar, new THREE.Vector3(0.85, -0.6, 0.3));
    this.#grip(
      -1,
      along(Math.max(0.2, this.#slip - 0.36)),
      bar,
      new THREE.Vector3(-0.85, -0.6, 0.2),
    );
    this.#right.hand.shape(SHAPES.grip, 20, dt);
    this.#left.hand.shape(SHAPES.grip, 20, dt);
    this.#heap.shape(1, 1, 0, 0, 0, 0);
    this.#ball.visible = false;
  }

  /** Points all over the head and along the handle, for telling whether it's clear of the car. */
  #ends(b: BrushPose, longM: number): THREE.Vector3[] {
    const { headW, headM } = this.#data.tools.brush;
    const out = Array.from(
      { length: HANDLE_POINTS },
      (_, i) => (i / (HANDLE_POINTS - 1)) * 1.1,
    ).map((t) => b.p.clone().addScaledVector(b.d, t * longM));
    for (const u of [-0.5, -0.375, -0.25, -0.125, 0, 0.125, 0.25, 0.375, 0.5])
      for (const y of [0, BRISTLE_M - JOINT_M])
        for (const z of [-0.5, 0.5])
          out.push(new THREE.Vector3(u * headW, y, z * headM).applyQuaternion(b.q).add(b.p));
    return out;
  }

  /** Lifts a handle until none of it is in the car. The head stays where it is. */
  #clearHandle(b: BrushPose, longM: number): void {
    const n = new THREE.Vector3(0, 1, 0).applyQuaternion(b.q);
    for (let i = 0; i < 16; i++) {
      const hits = this.#ends(b, longM)
        .slice(1, HANDLE_POINTS)
        .some((e) => this.#metal(e));
      if (!hits) return;
      b.d.addScaledVector(n, 0.04).addScaledVector(UP, 0.05).normalize();
    }
  }

  /** Keeps the mound in step with the load the rules say is there. */
  #load(state: GameState, dt: number): void {
    const p = state.player;
    const want = p.load / bladeOf(state, this.#data).liftM3;
    if (p.load <= 0) this.#fill = 0;
    else this.#fill += (want - this.#fill) * (1 - Math.exp(-26 * dt));
    if (this.#fill < 0.03) this.#lean = p.lean;
    else this.#lean += (p.lean - this.#lean) * (1 - Math.exp(-12 * dt));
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
    const at = new THREE.Vector3(
      side * 0.2,
      (this.#seen ? -0.24 : -0.27) - 0.06 * b,
      0.05 - 0.05 * b - lead,
    );
    // Leaning back to look up brings the shoulders round too. Looking down is partly the neck, and all
    // of it once they're stooped over the work.
    at.applyAxisAngle(RIGHT, this.#tip(0.7 * (1 - b)));
    if (this.#seen) {
      // From outside it goes where a shoulder would, and only as far to the work as the arm needs it to.
      const reach = Math.min(REACH_M, at.distanceTo(wrist));
      return at.sub(wrist).setLength(reach).add(wrist);
    }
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

  /** Puts the snowblower on the ground in front of them, wherever it's got to. */
  #wheelBlower(state: GameState, dt: number): void {
    const { group } = this.#blower;
    const { blow, x, z, yaw, act, shovel } = state.player;
    // Taken out or put away, its shadow comes or goes too.
    this.rolled = group.visible !== (shovel === 'blower');
    group.visible = shovel === 'blower';
    if (!group.visible) {
      this.#blowerAt = null;
      return;
    }
    const at = { x: x + Math.sin(blow.yaw) * blow.reach, z: z - Math.cos(blow.yaw) * blow.reach };
    // Its wheels ride up on snow it hasn't cleared, but they sink in further than a boot does.
    const under = {
      x: x + Math.sin(blow.yaw) * (blow.reach - 0.7),
      z: z - Math.cos(blow.yaw) * (blow.reach - 0.7),
    };
    const floor = state.snow.footing(under.x, under.z, blow.yaw, 0.4);
    const rides = Math.max(0, state.snow.heightAt(under.x, under.z, true) - floor) * 0.55;
    const was = this.#blowerAt ?? { ...at, y: floor + rides };
    const y = was.y + (floor + rides - was.y) * (1 - Math.exp(-8 * dt));
    this.#blowerAt = { ...at, y };
    this.rolled = Math.hypot(at.x - was.x, y - was.y, at.z - was.z) > 0.0015;
    const went = (at.x - was.x) * Math.sin(blow.yaw) - (at.z - was.z) * Math.cos(blow.yaw);
    group.position.copy(this.group.worldToLocal(new THREE.Vector3(at.x, y, at.z)));
    group.rotation.y = yaw - blow.yaw;
    this.#blower.update(blow, went, act.kind === 'blow', dt);
  }

  /** Both hands on the bar across the end of its handles. */
  #withBlower(state: GameState, carried: (a: Pose, follow?: number) => Pose, dt: number): void {
    this.#ball.visible = this.#slabs.mesh.visible = false;
    this.#heap.shape(1, 1, 0, 0, 0, 0);
    this.#aside = 0;
    const { blow, yaw } = state.player;
    const { position } = this.#blower.group;
    // Swung right round, they can't keep hold of it till it catches up.
    const off = Math.atan2(Math.sin(yaw - blow.yaw), Math.cos(yaw - blow.yaw));
    const turn = Math.max(-0.7, Math.min(0.7, off));
    const mouth = new THREE.Vector3(0, position.y, -blow.reach);
    const hold = (x: number): THREE.Vector3 =>
      new THREE.Vector3(x, BAR.y, BAR.z).add(mouth).applyAxisAngle(UP, turn);
    const bar = new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, turn);
    const t = smooth(this.#since / 0.24);
    if (t < 1) {
      // Reaching for it.
      const pose = (side: 1 | -1): Pose => {
        const rest = side > 0 ? REST : mirrored(REST);
        const to: Pose = { p: hold(side * BAR.x), q: rest.q };
        return blend(blend(this.#from[side > 0 ? 'r' : 'l'], carried(rest), t), to, t);
      };
      const pole = (x: number): THREE.Vector3 => new THREE.Vector3(x, -0.6, 0.45);
      this.#now.r = pose(1);
      this.#now.l = pose(-1);
      this.#right.set(this.#now.r, (wrist) => this.#shoulder(1, wrist), pole(0.8));
      this.#left.set(this.#now.l, (wrist) => this.#shoulder(-1, wrist), pole(-0.8));
    } else {
      this.#grip(1, hold(BAR.x), bar, new THREE.Vector3(0.9, -0.5, 0.45));
      this.#grip(-1, hold(-BAR.x), bar, new THREE.Vector3(-0.9, -0.5, 0.45));
    }
    this.#right.hand.shape(SHAPES.grip, 20, dt);
    this.#left.hand.shape(SHAPES.grip, 20, dt);
    this.#strain = 0;
  }

  #withShovel(
    state: GameState,
    id: Handheld,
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
    const { push: pusher } = blade;
    const heavy = id === 'steel' ? 1 : 0.55;
    const from = this.#from.s;
    const back = 0.09 * (id === 'steel' ? 0 : 1);

    const empty = carried(
      pusher
        ? shovelPose([-0.22, -0.66, -1.24], -26, 18, -5)
        : shovelPose([-0.27, -0.375, -1.16 + back], -6, 26, -14),
    );
    const full = carried(shovelPose([-0.09, -0.36, -1.22 + back], -13, 10, 2));
    // Where the rules say the blade's front edge is.
    const edge = new THREE.Vector3(p.digAt.x - eye.x, p.digAt.y - eye.y, p.digAt.z - eye.z);
    edge.applyAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw);
    // Slipping round a tree or the end of a hedge, it's past it all at once. The arms take a moment over that.
    const was = s > dt && (kind === 'dig' || kind === 'shove') ? this.#wasAt : null;
    this.#wasAt = edge.clone();
    const slipped = was ? was.sub(edge).setY(0) : null;
    if (!slipped) this.#behind.set(0, 0, 0);
    else if (slipped.length() > SLIPPED_M) this.#behind.add(slipped);
    edge.add(this.#behind.multiplyScalar(Math.exp(-11 * dt)));

    // Turned to one side, the handle comes round a little way to the other, and the blade swivels on it for the rest.
    const turned = ((p.shove.angle * 180) / Math.PI) * HANDLE_TURNS;
    const swivel = new THREE.Matrix4().makeRotationY(-p.shove.angle * (1 - HANDLE_TURNS));
    swivel.setPosition(shape.hinge.clone().sub(shape.hinge.clone().applyMatrix4(swivel)));
    if (pusher) {
      this.#head.matrix.copy(swivel);
      this.#head.matrixWorldNeedsUpdate = true;
    }
    let to: Pose;
    let slip = 0.36;
    if (kind === 'dig') {
      const steep = 25;
      const flat = 7;
      // Close in under the step above, it stands up on its edge, and a little off the step, so the back of it's clear of
      // that one. Any steeper and the grip would be up in their face.
      const { drop } = p.scoop;
      const out = drop ? drop.backM + drop.wentM : 0;
      const under = drop?.riseM ? smooth((blade.bladeL * 1.15 - out) / 0.1) : 0;
      const clear = (drop?.riseM ?? 0) + 0.05;
      const stood = Math.min(STOOD, (Math.atan2(clear, out) * 180) / Math.PI) * under;
      const off = Math.max(0, clear - out * Math.tan((STOOD * Math.PI) / 180)) * under;
      if (s < blade.plungeS) {
        // Up a touch, then down and in, picking up speed.
        const t = clamp01(s / blade.plungeS);
        // Walking over lumps, it heads for the snow's general level.
        const low = Math.max(-eye.y, edge.y - blade.biteM);
        if (s <= dt || this.#heading === null) this.#heading = low;
        this.#heading += (low - this.#heading) * (1 - Math.exp(-14 * dt));
        const goal = shovelPose(
          [edge.x, this.#heading + off, edge.z],
          Math.max(steep, stood),
          5,
          0,
        );
        to = blend(from, goal, t * t * (1.6 - 0.6 * t));
        to.p.y += Math.sin(Math.PI * clamp01(t * 1.25)) * 0.05;
        this.#landed = null;
      } else {
        // Then it levels out and drives forward under the snow.
        const { work } = p.scoop;
        const run = work.on ? 1 : smooth(p.scoop.pushed / 0.24);
        const judder = Math.sin(this.#time * 61) * Math.sin(this.#time * 23);
        // Ice holds it up, until it finds a way under. There it wiggles, the handle going down to lift
        // the edge, and kicks up as the slab lets go.
        let ice = 0;
        for (const u of [-0.42, 0, 0.42])
          for (const back of [0.05, 0.2]) {
            const { x, z } = p.digAt;
            const side = u * blade.bladeW;
            const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
            ice = Math.max(
              ice,
              state.snow.iceAt(x + cos * side - sin * back, z + sin * side + cos * back),
            );
          }
        this.#onIce += (ice - this.#onIce) * (1 - Math.exp(-30 * dt));
        const rock = work.on ? Math.sin(Math.PI * work.wiggle) * (0.55 + 0.45 * work.loose) : 0;
        const pop = Math.exp(-10 * work.sinceS);
        const along = work.on ? 0.03 + 0.1 * work.loose : 0;
        const lifts = this.#data.ice.pry.liftM * (work.on ? work.loose : 0);
        to = shovelPose(
          [
            edge.x + rock * 0.018,
            edge.y + 0.006 + off + this.#onIce + lifts * 0.8 + 0.06 * pop + judder * 0.0025,
            edge.z - along,
          ],
          Math.max(mix(steep, flat, run), stood) - 7 * (work.on ? work.loose : 0) - 9 * pop,
          5 + judder * 0.5 + rock * 6.5,
          judder * 0.7 + rock * 4,
        );
        // Coming down on the side of a pile, it can end up lower than it looked. It gets there smoothly.
        this.#landed ??= this.#now.s.p.y - to.p.y;
        to.p.y += this.#landed * (1 - smooth((s - blade.plungeS) / 0.12));
      }
      slip = 0.4;
    } else if (kind === 'shove' && pusher) {
      // Close in, the handle stands up. At arm's length it lies down behind the blade.
      const out = clamp01((p.shove.reach - pusher.nearM) / blade.strokeM);
      const shake = Math.sin(this.#time * 53) * Math.sin(this.#time * 19) * (0.3 + p.shove.strain);
      const goal = shovelPose(
        [edge.x, edge.y + 0.004, edge.z],
        mix(11, 0, out) + shake * 0.5,
        shake * 0.7 - turned,
        shake * 0.5,
      );
      // It's the middle of the blade's edge that's there, once it has swivelled.
      goal.p.sub(new THREE.Vector3().setFromMatrixPosition(swivel).applyQuaternion(goal.q));
      const t = clamp01(s / blade.plungeS);
      to = blend(from, goal, t * t * (3 - 2 * t));
      slip = 0.42;
    } else if (kind === 'heave' && pusher) {
      // The blade slides back off the pile, tips and comes up.
      const lifted = shovelPose([edge.x, edge.y + 0.12, edge.z + 0.16], -12, 4 - turned, 0);
      to = blend(from, lifted, smooth(clamp01(s / pusher.doneS)));
      slip = 0.42;
    } else if (kind === 'chop') {
      // The blade goes up on end, comes straight down on its edge, bites and rocks back out.
      const { raiseS, hitS, doneS } = this.#data.ice.chop;
      const high = shovelPose([edge.x - 0.02, edge.y + 0.3, edge.z + 0.08], 30, 33, 0);
      const hit = shovelPose([edge.x, edge.y + 0.012, edge.z], 42, 30, 0);
      const rock = shovelPose([edge.x, edge.y + 0.03, edge.z + 0.02], 30, 31, 3);
      if (s < raiseS) to = blend(from, high, smooth(s / raiseS));
      else if (s < hitS) to = blend(high, hit, clamp01((s - raiseS) / (hitS - raiseS)) ** 2);
      else to = blend(hit, rock, Math.sin(Math.PI * 0.5 * clamp01((s - hitS) / (doneS - hitS))));
      slip = 0.45;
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
    } else if (kind === 'dump') {
      // It swings a little to that side, rolls right over on its handle and lets the load slide off.
      const { tipS, totalS } = this.#data.tools.dump;
      const way = p.dumpTo;
      const over = (x: number, y: number, roll: number): Pose =>
        carried(
          shovelPose([-0.07 + x * way, y, -1.2 + back], -9, 8 - 13 * way * (x / 0.2), -roll * way),
        );
      to = track(
        [
          [0, from],
          [tipS * 0.45, over(0.07, -0.33, -8)],
          [tipS, over(0.17, -0.36, 62)],
          [tipS + 0.12, over(0.2, -0.38, 108)],
          [totalS, empty],
        ],
        s,
      );
      slip = 0.3;
    } else if (p.load > 0) {
      to = full;
      // The weight settles, then sways a little with each step.
      const sag = Math.exp(-5 * this.#since) * Math.sin(this.#since * 13) * 0.026 * heavy;
      to.p.y -= sag;
      slip = 0.27;
    } else {
      to = blend(from, empty, smooth(this.#since / 0.32));
    }
    to = this.#keepOff(to, shape, kind, p.load, dt);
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
    // A little is a small patch, and it spreads as it grows, so a tenth of a load looks like a tenth.
    const wide = mix(0.26, 0.95, f ** 0.45);
    const backTo = (digging ? 0 : mix(0.16, 0.02, v)) + mix(0.14, 0.9, v);
    const front = digging ? 0 : mix(0.16, 0.02, v);
    // It lies on the side that caught it, and spreads across from there. A full load covers the blade.
    const lean = Math.abs(this.#lean) < 0.08 ? 0 : this.#lean - Math.sign(this.#lean) * 0.08;
    const room = 0.96 - wide;
    const sideways = Math.max(-room, Math.min(room, lean));
    // Ice lies there in plates, with only the crumbs of it heaped up underneath.
    const ice = p.load > 0 ? p.broken : 0;
    this.#heap.shape(
      shape.w * wide,
      shape.l,
      front,
      backTo,
      f > 0 ? mix(0.035, id === 'steel' ? 0.2 : 0.15, f ** 0.8) * (1 - 0.8 * ice) : 0,
      this.#slide,
      {
        floor: (x, y) => shape.floor(x * wide, y),
        coat: 1 - f,
        over: sideways / wide,
        tilt: lean * (1 - f ** 2),
      },
    );
    this.#slabs.show(f * ice, shape.w, shape.l, shape.floor, dt);
    this.#slabs.mesh.matrix.copy(mesh.matrix);
    this.#slabs.mesh.matrixWorldNeedsUpdate = true;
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
    const grasp = p.toy ? SHAPES.grip : SHAPES.ball;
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
      shapeR = grasp;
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
      shapeR = s < R - 0.012 ? grasp : s < R + 0.13 ? SHAPES.open : SHAPES.relaxed;
      quick = s < R + 0.05 ? 60 : 14;
      poleR = new THREE.Vector3(1, 0.12, 0.1).lerp(poleR, smooth((s - R - 0.05) / 0.2));
    } else if (kind === 'light') {
      const k = smooth(s / 0.22);
      r = blend(from.r, carried(OFFERED), k);
      // The lighter goes to wherever the end of the fuse is, and the hand goes with it.
      const held = carried(OFFERED);
      const wick = FUSE_TIP.clone().add(CRACKER_AT).applyQuaternion(held.q).add(held.p);
      const thumb = carried(LIGHTING);
      thumb.p.copy(wick.sub(LIT_BY)).sub(FIST.clone().applyQuaternion(thumb.q));
      l = blend(from.l, thumb, k);
      shapeR = shapeL = SHAPES.grip;
      quick = 24;
    } else if (p.toy) {
      // The last one's gone, so there's another to get out.
      const k = this.#threw ? this.#since / POCKET_S : 1;
      r =
        k < 1
          ? track(
              [
                [0, from.r],
                [0.45, carried(HIP, 0)],
                [1, carried(READY)],
              ],
              k,
            )
          : blend(from.r, carried(READY), smooth(this.#since / 0.22));
      shapeR = SHAPES.grip;
    } else if (p.ball) {
      r = blend(from.r, carried(READY), smooth(this.#since / 0.22));
      shapeR = SHAPES.ball;
    }

    r = this.#keepHandOff(r);
    l = this.#keepHandOff(l);
    this.#now.r = r;
    this.#now.l = l;
    const tipUp = (pole: THREE.Vector3): THREE.Vector3 =>
      pole.applyAxisAngle(RIGHT, Math.max(0, this.#pitch));
    this.#right.hand.shape(shapeR, quick, dt);
    this.#left.hand.shape(shapeL, quick, dt);
    this.#right.set(r, (wrist) => this.#shoulder(1, wrist), tipUp(poleR));
    this.#left.set(l, (wrist) => this.#shoulder(-1, wrist), tipUp(poleL));

    if (p.toy) this.#withToy(p, r, l);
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

  /** The firecracker across their fingers, its fuse out to the left, and the lighter in the other hand while it's wanted. */
  #withToy({ act }: Player, r: Pose, l: Pose): void {
    const { firecracker, lighter } = this.#toy;
    if (act.kind === 'throw' && act.done) this.#threw = true;
    else if (act.kind === 'light' || act.kind === 'wind') this.#threw = false;
    const out = !this.#threw || (act.kind === 'none' && this.#since > POCKET_S * 0.45);
    if (out && this.#since > POCKET_S) this.#threw = false;
    const put = (mesh: THREE.Mesh, { p, q }: Pose, at: THREE.Vector3): void => {
      mesh.matrix.compose(at.applyQuaternion(q).add(p), q, new THREE.Vector3(1, 1, 1));
      mesh.matrixWorldNeedsUpdate = true;
    };
    firecracker.visible = out;
    put(firecracker, r, CRACKER_AT.clone());
    lighter.visible = act.kind === 'light';
    if (!lighter.visible) return;
    // It stands up in the fist, whichever way that's turned.
    lighter.matrix.compose(
      FIST.clone().applyQuaternion(l.q).add(l.p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, 0.3, -0.12)),
      new THREE.Vector3(1, 1, 1),
    );
    lighter.matrixWorldNeedsUpdate = true;
  }

  #inPalm(hand: Pose): THREE.Vector3 {
    return new THREE.Vector3(0, -0.017 - BALL_R, -0.022).applyQuaternion(hand.q).add(hand.p);
  }
}
