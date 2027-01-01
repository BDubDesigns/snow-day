import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { GameData } from '../../data';
import { Pieces } from '../propKit';
import { softShade } from '../softShade';

// Miss Juniper's hens, once somebody's dug a way out to them. They potter about by their ramp, peck at the snow, and get out of
// the way of anybody who comes too close. Only for looks: nothing in the rules knows they're there.

interface Coat {
  body: number;
  wing: number;
  tail: number;
  neck: number;
}
/** Two reds, a buff one, a black one and a white. */
const COATS: readonly Coat[] = [
  { body: 0x8a4526, wing: 0x6f351d, tail: 0x3a2018, neck: 0x9c5630 },
  { body: 0xb98243, wing: 0xa06c33, tail: 0x6d4722, neck: 0xc99454 },
  { body: 0x2b2a2e, wing: 0x222126, tail: 0x18181c, neck: 0x35333a },
  { body: 0xd9d3c4, wing: 0xc9c2b1, tail: 0xb5ad9b, neck: 0xe4dfd2 },
  { body: 0x7c3d22, wing: 0x64301b, tail: 0x2f1a14, neck: 0x8d4a2a },
];
const COMB = 0xb3241f;
const HORN = 0xc9973f;

/** How near somebody gets before a hen thinks better of it (m), and how fast she goes then, and otherwise (m/s). */
const SHY_M = 1.1;
const RUNS = 1.7;
const WALKS = 0.34;
/** Nobody sees them past this (m), and nor do they move past that. */
const SEEN_M = 46;
const MOVES_M = 30;
/** How long between one of them coming down the ramp and the next, the first time (s). */
const APART_S = 1.1;

type Ring = readonly [y: number, z: number, wide: number, tall: number];

/** A tube through a row of ovals, closed at both ends: most of what a bird is. */
function loft(rings: readonly Ring[], sides = 12): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (const [y, z, wide, tall] of rings)
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      pos.push(Math.cos(a) * wide, y + Math.sin(a) * tall, z);
    }
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < sides; i++) {
      const [a, b] = [j * sides + i, j * sides + ((i + 1) % sides)];
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** Everything but the head and neck, facing +z with her feet on the ground. */
function bodyOf({ body, wing, tail }: Coat): THREE.BufferGeometry {
  const p = new Pieces();
  p.add(
    loft([
      [0.315, -0.185, 0.004, 0.006],
      [0.292, -0.15, 0.034, 0.042],
      [0.255, -0.1, 0.066, 0.07],
      [0.225, -0.04, 0.087, 0.091],
      [0.212, 0.03, 0.092, 0.098],
      [0.222, 0.085, 0.079, 0.092],
      [0.252, 0.125, 0.056, 0.07],
      [0.285, 0.145, 0.034, 0.045],
      [0.3, 0.155, 0.004, 0.006],
    ]),
    { colour: body },
  );
  // A wing folded down each side, and a fan of tail feathers held up.
  for (const s of [-1, 1])
    p.ball(
      0.1,
      { colour: wing, at: [s * 0.072, 0.236, -0.018], scale: [0.3, 0.58, 1.12], turn: [0.2, 0, 0] },
      12,
    );
  for (let i = -3; i <= 3; i++)
    p.ball(
      0.07,
      {
        colour: tail,
        at: [i * 0.0095, 0.338 - Math.abs(i) * 0.008, -0.178],
        scale: [0.13, 0.44, 1],
        turn: [0.92 - Math.abs(i) * 0.06, i * 0.1, 0],
      },
      8,
    );
  for (const s of [-1, 1]) {
    p.ball(0.036, { colour: body, at: [s * 0.042, 0.128, 0.012], scale: [0.8, 1.15, 0.9] }, 8);
    p.post(0.0065, 0.008, 0.11, { colour: HORN, at: [s * 0.042, 0.06, 0.014] }, 6);
    for (const turn of [-0.5, 0, 0.5, Math.PI])
      p.box(0.008, 0.007, turn === Math.PI ? 0.022 : 0.042, {
        colour: HORN,
        at: [
          s * 0.042 + Math.sin(turn) * 0.019,
          0.005,
          0.014 + Math.cos(turn) * (turn === Math.PI ? 0.012 : 0.021),
        ],
        turn: [0, turn, 0],
      });
  }
  return p.geometry();
}

/** Her neck and head, from where it joins on. */
function headOf({ neck }: Coat): THREE.BufferGeometry {
  const p = new Pieces();
  // Built lying along +z and stood up, since a neck goes more up than along.
  const up = loft([
    [0, -0.045, 0.004, 0.004],
    [0, -0.03, 0.047, 0.05],
    [0, 0.01, 0.045, 0.047],
    [0, 0.055, 0.033, 0.034],
    [0, 0.095, 0.0245, 0.026],
    [0, 0.12, 0.0265, 0.029],
    [0, 0.142, 0.0225, 0.025],
    [0, 0.158, 0.003, 0.003],
  ]);
  p.add(up, { colour: neck, turn: [-1.22, 0, 0] });
  const [y, z] = [0.118, 0.045];
  p.add(new THREE.ConeGeometry(0.0095, 0.03, 7), {
    colour: HORN,
    at: [0, y - 0.002, z + 0.038],
    turn: [Math.PI / 2 + 0.12, 0, 0],
  });
  // The comb, in points along the top, a red cheek either side with an eye in it, and two wattles.
  for (const [dz, r] of [
    [-0.016, 0.011],
    [-0.002, 0.0145],
    [0.012, 0.012],
  ] as const)
    p.ball(r, { colour: COMB, at: [0, y + 0.036, z + dz], scale: [0.34, 1.25, 0.72] }, 7);
  for (const s of [-1, 1]) {
    p.ball(0.0125, { colour: COMB, at: [s * 0.0185, y, z + 0.008], scale: [0.5, 1, 1.05] }, 8);
    p.ball(0.0046, { colour: 0x120d0a, at: [s * 0.0245, y + 0.003, z + 0.01] }, 6);
    p.ball(
      0.01,
      { colour: COMB, at: [s * 0.008, y - 0.025, z + 0.021], scale: [0.5, 1.35, 0.8] },
      7,
    );
  }
  return p.geometry();
}

/** Where a hen's neck joins on to the rest of her (m). */
const NECK = { y: 0.285, z: 0.115 };

interface Hen {
  root: THREE.Group;
  body: THREE.Mesh;
  head: THREE.Mesh;
  x: number;
  z: number;
  yaw: number;
  to: { x: number; z: number };
  doing: 'stand' | 'peck' | 'walk' | 'run';
  s: number;
  forS: number;
  /** How far through a stride, and how long before she's out of the door (s). */
  stride: number;
  waitS: number;
  /** She's up on the woodpile, and stays there. */
  up: boolean;
}

/** Where in the yard something is, how deep the snow lies, and how far off the player is. All in the yard's own metres. */
export interface Underfoot {
  heightAt: (x: number, z: number) => number;
  player: { x: number; z: number };
}

export class Hens {
  readonly group = new THREE.Group();
  readonly #hens: Hen[];
  readonly #rng = new Rng('hens');
  /** Where they potter about, and the foot of their ramp. */
  readonly #about: { minX: number; maxX: number; minZ: number; maxZ: number };
  readonly #ramp: { x: number; z: number };
  #clucks = 0;

  constructor(data: GameData, feathers: THREE.Material) {
    const coop = data.yard.blocks.find((b) => b.is === 'coop');
    const pile = data.yard.blocks.find((b) => b.is === 'woodpile');
    const { x, z, w, d } = coop ?? { x: 0, z: 0, w: 3, d: 2 };
    const front = z + d / 2;
    this.#ramp = { x: x + 0.78, z: front + 0.25 };
    this.#about = {
      minX: x - w / 2 - 0.5,
      maxX: x + w / 2 - 0.1,
      minZ: front + 0.3,
      maxZ: front + 2.3,
    };
    this.#hens = COATS.map((coat, i) => {
      const body = new THREE.Mesh(bodyOf(coat), feathers);
      const head = new THREE.Mesh(headOf(coat), feathers);
      head.position.set(0, NECK.y, NECK.z);
      body.receiveShadow = head.receiveShadow = true;
      const root = new THREE.Group();
      const up = i >= 3 && pile !== undefined;
      root.add(body, head);
      if (!up) root.add(softShade(0.26, 0.42, 0.15, 0.42));
      // One's never quite the size of another.
      root.scale.setScalar(1.12 + (i % 3) * 0.05);
      this.group.add(root);
      const at = up
        ? { x: pile.x + (i === 3 ? -0.55 : 0.34), z: pile.z + 0.06 }
        : { x: this.#rng.range(this.#about.minX, this.#about.maxX), z: this.#spotZ() };
      return {
        ...{ root, body, head, ...at, to: at, up, yaw: this.#rng.range(-1.2, 1.2) },
        ...{ doing: 'stand', s: 0, forS: this.#rng.range(0.5, 2.5), stride: i * 0.4, waitS: 0 },
      };
    });
    this.group.visible = false;
  }

  #spotZ(): number {
    return this.#rng.range(this.#about.minZ, this.#about.maxZ);
  }

  /** Somebody's just got through to them, so they come down the ramp one after another. The ones on the woodpile are for tomorrow. */
  letOut(): void {
    let n = 0;
    for (const hen of this.#hens) {
      if (hen.up) {
        hen.waitS = Infinity;
        continue;
      }
      Object.assign(hen, { ...this.#ramp, doing: 'walk', yaw: 0, s: 0, forS: 9 });
      hen.waitS = 0.35 + n++ * APART_S;
      hen.to = { x: this.#rng.range(this.#about.minX, this.#about.maxX), z: this.#spotZ() };
    }
  }

  /** How many of them had something to say about it since this was last asked. */
  clucked(): number {
    const n = this.#clucks;
    this.#clucks = 0;
    return n;
  }

  update(dt: number, { heightAt, player }: Underfoot): void {
    const away = Math.hypot(player.x - this.#ramp.x, player.z - this.#ramp.z);
    this.group.visible = away < SEEN_M;
    if (away > MOVES_M) return;
    for (const hen of this.#hens) {
      if (hen.waitS > 0) {
        hen.waitS -= dt;
        hen.root.visible = false;
        if (hen.waitS <= 0) this.#clucks++;
        continue;
      }
      hen.root.visible = true;
      this.#live(hen, dt, player);
      // On the woodpile it's the snow on top of that they're sitting in.
      const y = hen.up ? 1.155 : heightAt(hen.x, hen.z) - 0.012;
      hen.root.position.set(hen.x, y, hen.z);
      hen.root.rotation.y = hen.yaw;
    }
  }

  #live(hen: Hen, dt: number, player: { x: number; z: number }): void {
    const [dx, dz] = [hen.x - player.x, hen.z - player.z];
    const near = Math.hypot(dx, dz);
    hen.s += dt;
    if (!hen.up && near < SHY_M && hen.doing !== 'run') {
      // Away from them, and round the side if that's up against the fence.
      const a = Math.atan2(dx, dz) + this.#rng.range(-0.6, 0.6);
      hen.to = this.#within(hen.x + Math.sin(a) * 1.5, hen.z + Math.cos(a) * 1.5);
      Object.assign(hen, { doing: 'run', s: 0, forS: 1.4 });
      this.#clucks++;
    } else if (hen.s > hen.forS) this.#next(hen);
    const moves = hen.doing === 'walk' || hen.doing === 'run';
    if (moves) {
      const [tx, tz] = [hen.to.x - hen.x, hen.to.z - hen.z];
      const far = Math.hypot(tx, tz);
      if (far < 0.06) this.#next(hen);
      else {
        const go = Math.min(far, (hen.doing === 'run' ? RUNS : WALKS) * dt);
        const turn = Math.atan2(tx, tz) - hen.yaw;
        hen.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 7);
        hen.x += (tx / far) * go;
        hen.z += (tz / far) * go;
        hen.stride += go / 0.17;
      }
    }
    // A hen's head stays where it is while she walks out from under it, and then jumps to catch up.
    const t = hen.stride % 1;
    const bob = moves ? (t < 0.6 ? -t * 0.045 : -0.027 + ((t - 0.6) / 0.4) * 0.027) : 0;
    const dips = hen.doing === 'peck' ? pecking(hen.s, hen.forS) : 0;
    hen.head.position.set(0, NECK.y - dips * 0.07, NECK.z + bob + 0.014 + dips * 0.035);
    hen.head.rotation.x = dips * 1.95;
    hen.head.rotation.y = hen.doing === 'stand' ? glance(hen.s + hen.stride * 9) * 0.75 : 0;
    hen.body.rotation.x = dips * 0.3;
    hen.body.rotation.z = moves ? Math.sin(hen.stride * Math.PI) * 0.055 : 0;
  }

  #within(x: number, z: number): { x: number; z: number } {
    const { minX, maxX, minZ, maxZ } = this.#about;
    return { x: Math.min(maxX, Math.max(minX, x)), z: Math.min(maxZ + 1.2, Math.max(minZ, z)) };
  }

  #next(hen: Hen): void {
    const roll = this.#rng.next();
    hen.s = 0;
    if (hen.up || roll < 0.3) Object.assign(hen, { doing: 'stand', forS: this.#rng.range(1.5, 4) });
    else if (roll < 0.72) Object.assign(hen, { doing: 'peck', forS: this.#rng.range(1.2, 2.8) });
    else {
      const a = this.#rng.range(0, Math.PI * 2);
      const far = this.#rng.range(0.4, 1.4);
      hen.to = this.#within(hen.x + Math.sin(a) * far, hen.z + Math.cos(a) * far);
      Object.assign(hen, { doing: 'walk', forS: 6 });
    }
  }
}

/** Down, a few quick jabs, and up again (0 to 1). */
function pecking(s: number, forS: number): number {
  const down = Math.min(1, s / 0.22, (forS - s) / 0.3);
  return Math.max(0, down) * (0.86 + 0.14 * Math.abs(Math.sin(s * 9)));
}

/** Where she's looking (-1 to 1): a hen looks one way, holds it, and then all at once the other. */
function glance(s: number): number {
  const n = Math.floor(s / 0.9);
  return Math.sin(n * 12.9898) * Math.min(1, ((s / 0.9) % 1) * 9);
}
