import * as THREE from 'three';
import {
  broken,
  type ManPart,
  newSnowman,
  shapeOf,
  type Snowman,
  standingParts,
  STUMP,
} from '../core/snowman';
import type { Body } from '../core/state';
import type { GameData, SnowmanKind } from '../data';
import { Pieces } from './propKit';

const SNOW = 0xf5f8ff;
const COAL = 0x23242a;
const STICK = 0x5b4333;

/** A ball that looks rolled by hand, not turned on a lathe. */
export function lumpyBall(
  r: number,
  detail: number,
  bump: number,
  seed: number,
): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().multiplyScalar(1 / r);
    const w =
      Math.sin(n.x * 5.1 + seed) * Math.sin(n.y * 4.3 + seed * 2) * Math.sin(n.z * 4.7 + seed * 3) +
      0.4 * Math.sin(n.x * 11 + seed) * Math.sin(n.y * 13 - seed) * Math.sin(n.z * 12);
    v.multiplyScalar(1 + w * bump);
    p.setXYZ(i, v.x, v.y, v.z);
    // Close enough to the true slope at this size, and it keeps the ball smooth.
    n.multiplyScalar(1 - w * bump * 1.5);
    g.getAttribute('normal').setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

/** What one of them has on, and how he was put together. How big each ball is, and where, is in data/play.ts. */
interface Looks {
  /** So no two of them have the same lumps, and how lumpy they are. */
  seed: number;
  lumps: number;
  /** How much of its height each ball has kept. */
  flat: { base: number; middle: number; head: number };
  hat: 'top' | 'knit' | 'straw' | 'bucket' | 'helmet';
  scarf: { colour: number; tail: number } | null;
  /** How high he holds each arm, and how big they are. */
  arms: { left: number; right: number; size: number };
  buttons: { n: number; colour: number };
  mouth: 'smile' | 'oh' | 'flat';
  /** How long his nose is, and how far it hangs down (radians). */
  nose: { long: number; droops: number };
}

const LOOKS: Record<SnowmanKind, Looks> = {
  tall: {
    ...{ seed: 1, lumps: 0.035, flat: { base: 1, middle: 1, head: 1 } },
    ...{ hat: 'top', scarf: { colour: 0xc8352f, tail: 0xe7e2d5 } },
    arms: { left: 0.2, right: 0.42, size: 1 },
    buttons: { n: 3, colour: COAL },
    ...{ mouth: 'smile', nose: { long: 0.27, droops: 0.08 } },
  },
  crooked: {
    ...{ seed: 5, lumps: 0.075, flat: { base: 0.92, middle: 0.95, head: 1 } },
    ...{ hat: 'knit', scarf: { colour: 0xe0a02c, tail: 0xe0a02c } },
    arms: { left: 0.62, right: -0.16, size: 0.92 },
    buttons: { n: 2, colour: 0xb5382e },
    ...{ mouth: 'oh', nose: { long: 0.2, droops: -0.3 } },
  },
  round: {
    ...{ seed: 8, lumps: 0.022, flat: { base: 0.97, middle: 1, head: 0.96 } },
    ...{ hat: 'straw', scarf: null },
    arms: { left: 0.44, right: 0.44, size: 1.02 },
    buttons: { n: 3, colour: 0x3f7f6e },
    ...{ mouth: 'smile', nose: { long: 0.17, droops: 0 } },
  },
  tiny: {
    ...{ seed: 11, lumps: 0.06, flat: { base: 0.95, middle: 0.95, head: 1 } },
    ...{ hat: 'bucket', scarf: null },
    arms: { left: 0.5, right: 0.5, size: 0.5 },
    buttons: { n: 1, colour: COAL },
    ...{ mouth: 'oh', nose: { long: 0.2, droops: 0.05 } },
  },
  melted: {
    ...{ seed: 14, lumps: 0.09, flat: { base: 0.62, middle: 0.72, head: 0.88 } },
    ...{ hat: 'helmet', scarf: { colour: 0x4d6b57, tail: 0x4d6b57 } },
    arms: { left: -0.34, right: -0.22, size: 0.95 },
    buttons: { n: 2, colour: COAL },
    ...{ mouth: 'flat', nose: { long: 0.25, droops: 0.75 } },
  },
};

type Part = ManPart | 'arm' | 'stump';
type Vec = [number, number, number];

/** A stick from one spot to another. */
function stick(to: Pieces, a: Vec, b: Vec, r: number): void {
  const from = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const dir = end.clone().sub(from);
  const up = new THREE.Vector3(0, 1, 0);
  const e = new THREE.Euler().setFromQuaternion(
    new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize()),
    'YXZ',
  );
  to.twig(
    r,
    r * 0.7,
    dir.length(),
    { colour: STICK, snow: 0.7, at: from.lerp(end, 0.5).toArray(), turn: [e.x, e.y, e.z] },
    6,
  );
}

/** An arm and its two fingers, out from his side. */
function arm(to: Pieces, side: number, lift: number, size: number, out = 0): void {
  const at = (x: number, y: number, z: number): Vec => [
    side * (x * size + out),
    y * size,
    z * size,
  ];
  stick(to, at(0.34, 0.08, 0.03), at(0.86, lift, 0.12), 0.022 * size);
  stick(to, at(0.72, lift * 0.82, 0.1), at(0.98, lift + 0.2, 0.05), 0.014 * size);
  stick(to, at(0.76, lift * 0.88, 0.1), at(1.04, lift - 0.02, 0.2), 0.013 * size);
}

/** What he has on his head. Each is round its own middle, and as big as `k` makes it. */
function hatOf(hat: Pieces, which: Looks['hat'], k: number): void {
  const felt = { colour: 0x2b2d35 };
  const up = (y: number): Vec => [0, y * k, 0];
  const far = hat.far;
  switch (which) {
    case 'top':
      hat.post(0.25 * k, 0.25 * k, 0.028 * k, { ...felt, snow: 0.6, at: up(-0.115) }, 24);
      hat.post(0.155 * k, 0.17 * k, 0.27 * k, { ...felt, snow: 0.9, at: up(0.03) }, 20);
      hat.post(0.16 * k, 0.162 * k, 0.055 * k, { colour: 0xc8352f, at: up(-0.07) }, 20);
      break;
    case 'knit': {
      const wool = { colour: 0x2f6f8f, snow: 0.35 };
      const dome = new THREE.SphereGeometry(
        0.235 * k,
        far ? 8 : 18,
        far ? 5 : 10,
        0,
        Math.PI * 2,
        0,
        1.6,
      );
      hat.add(dome, { ...wool, at: up(-0.13), scale: [1, 1.12, 1] });
      hat.add(new THREE.TorusGeometry(0.222 * k, 0.04 * k, far ? 4 : 8, far ? 10 : 22), {
        ...{ colour: 0xe9e4d6, at: up(-0.12), turn: [Math.PI / 2, 0, 0] },
      });
      hat.ball(0.07 * k, { colour: 0xe9e4d6, snow: 0.5, keep: true, at: up(0.17) }, 10);
      break;
    }
    case 'straw': {
      const straw = { colour: 0xd9b66a, snow: 0.25 };
      hat.post(0.44 * k, 0.47 * k, 0.03 * k, { ...straw, at: up(-0.09), turn: [0.1, 0, 0.05] }, 26);
      hat.post(0.2 * k, 0.25 * k, 0.17 * k, { ...straw, at: up(0), turn: [0.1, 0, 0.05] }, 20);
      hat.post(
        0.243 * k,
        0.256 * k,
        0.05 * k,
        { colour: 0xb8473f, at: up(-0.05), turn: [0.1, 0, 0.05] },
        20,
      );
      break;
    }
    case 'bucket': {
      // His own seaside bucket, upside down and a good deal too big for him.
      const tin = { colour: 0xe0562f, snow: 0.5 };
      hat.post(0.13 * k, 0.19 * k, 0.27 * k, { ...tin, at: up(0.02), turn: [0.06, 0, -0.14] }, 18);
      hat.post(
        0.2 * k,
        0.2 * k,
        0.025 * k,
        { ...tin, at: [-0.015 * k, -0.11 * k, 0], turn: [0.06, 0, -0.14] },
        18,
      );
      hat.add(new THREE.TorusGeometry(0.16 * k, 0.009 * k, far ? 3 : 6, far ? 8 : 18, Math.PI), {
        ...{ colour: 0xe9e4d6, at: [0, -0.1 * k, 0.05 * k], turn: [1.9, 0, Math.PI] },
      });
      break;
    }
    case 'helmet': {
      const shell = { colour: 0xe8b923, snow: 0.55 };
      const turn: Vec = [0.18, 0, 0.16];
      const dome = new THREE.SphereGeometry(
        0.24 * k,
        far ? 8 : 20,
        far ? 4 : 9,
        0,
        Math.PI * 2,
        0,
        Math.PI / 2,
      );
      hat.add(dome, { ...shell, at: up(-0.1), turn, scale: [1, 0.86, 1.1] });
      hat.post(0.27 * k, 0.28 * k, 0.02 * k, { ...shell, at: [0, -0.1 * k, 0.03 * k], turn }, 22);
      hat.box(0.05 * k, 0.05 * k, 0.4 * k, { ...shell, at: up(0.09), turn });
      break;
    }
  }
}

/** What he's made of, each piece round its own middle. With `far` it's how he looks from over the road. */
function parts(data: GameData, kind: SnowmanKind, far: boolean): Record<Part, Pieces> {
  const s = data.snowman.kinds[kind];
  const { seed, lumps, flat, hat: on, scarf, arms, buttons, mouth, nose } = LOOKS[kind];
  const fine = far ? 2 : 5;
  const all = {
    ...{ base: new Pieces(far), middle: new Pieces(far), head: new Pieces(far) },
    ...{ hat: new Pieces(far), arm: new Pieces(far), stump: new Pieces(far) },
  };
  const { base, middle, head } = all;
  const ball = (to: Pieces, r: number, k: number, n: number, bump: number): void => {
    to.add(lumpyBall(r, fine, bump, seed + n), { colour: SNOW, scale: [1, k, 1] });
  };
  ball(base, s.base.r, flat.base, 0, lumps);
  // What's left of him: a low mound with a ragged top.
  all.stump.add(lumpyBall(s.base.r, fine, 0.12, seed + 7), {
    ...{ colour: SNOW, scale: [1.12, STUMP, 1.12], at: [0, -s.base.y * 0.75, 0] },
  });
  if (s.middle) ball(middle, s.middle.r, flat.middle, 1, lumps);

  // His arms and his buttons are on whatever's under his head.
  const body = s.middle ? middle : base;
  const { r } = s.middle ?? s.base;
  const tall = r * (s.middle ? flat.middle : flat.base);
  const up = s.middle ? 0 : tall * 0.45;
  for (let i = 0; i < buttons.n; i++) {
    const y = up + tall * (0.425 - 0.375 * i);
    const z = Math.sqrt(1 - (y / tall) ** 2) * r;
    const size = 0.036 * Math.max(0.7, Math.cbrt(r / 0.4));
    body.ball(
      size,
      {
        colour: buttons.colour,
        keep: true,
        at: [0.012 * (i - 1), y, z * 0.99],
        scale: [1, 1, 0.7],
      },
      8,
    );
  }
  for (const side of [-1, 1]) {
    const lift = side > 0 ? arms.right : arms.left;
    if (s.middle) arm(body, side, lift, arms.size);
    else {
      // Higher up a ball this big, and further out.
      const shoulder = new Pieces(far);
      arm(shoulder, side, lift, arms.size, r * 0.9 - 0.34 * arms.size);
      body.join(shoulder, new THREE.Matrix4().makeTranslation(0, up * 0.8, 0));
    }
  }
  const loose = new Pieces(far);
  arm(loose, 1, 0.1, arms.size);
  all.arm.join(loose, new THREE.Matrix4().makeTranslation(-0.66 * arms.size, -0.06, -0.1));

  const hr = s.head.r;
  const k = hr / 0.28;
  ball(head, hr, flat.head, 2, lumps * 0.86);
  for (const side of [-1, 1]) {
    head.ball(
      0.034 * k,
      {
        ...{ colour: COAL, keep: true, scale: [1, 1.15, 0.7] },
        at: [side * 0.095 * k, 0.07 * k * flat.head, hr * 0.94],
      },
      8,
    );
  }
  const coal = (x: number, y: number, size: number): void => {
    const z = Math.sqrt(Math.max(0, hr ** 2 - (y / flat.head) ** 2 - x ** 2)) * 0.99;
    head.ball(size * k, { colour: COAL, at: [x, y, z] }, 6);
  };
  if (mouth === 'oh') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      coal(Math.cos(a) * 0.042 * k, (-0.115 + Math.sin(a) * 0.036) * k, 0.014);
    }
  } else {
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.21;
      const y = -0.1 + Math.abs(i) ** 1.6 * (mouth === 'smile' ? 0.011 : -0.004);
      coal(Math.sin(a) * 0.17 * k, y * k * flat.head, 0.016);
    }
  }
  const long = nose.long * k;
  const down = nose.droops;
  head.add(new THREE.ConeGeometry(0.036 * k, long, far ? 5 : 10), {
    colour: 0xf07a28,
    at: [
      0.005,
      0.005 - Math.sin(down) * long * (down === 0.08 ? 0 : 0.5),
      hr + long * 0.37 * Math.cos(down),
    ],
    turn: [Math.PI / 2 + down, 0, 0],
  });
  if (scarf) {
    // With two tails.
    const wool = { colour: scarf.colour };
    const under = hr * flat.head;
    head.add(new THREE.TorusGeometry(0.205 * k, 0.058 * k, far ? 4 : 8, far ? 10 : 24), {
      ...wool,
      at: [0, -under * 0.86, 0],
      turn: [Math.PI / 2, 0, 0],
      scale: [1.08, 1.08, 1],
    });
    const at = (x: number, y: number, z: number): Vec => [x * k, -under - y * k, z * k];
    head.soft(
      ...([0.12 * k, 0.34 * k, 0.045 * k, 0.02 * k] as const),
      { ...wool, at: at(0.13, 0.13, 0.27), turn: [-0.2, 0.3, 0.12] },
      3,
    );
    head.soft(
      ...([0.11 * k, 0.24 * k, 0.045 * k, 0.02 * k] as const),
      { colour: scarf.tail, at: at(0.045, 0.09, 0.285), turn: [-0.2, 0.2, -0.14] },
      3,
    );
  }
  hatOf(all.hat, on, s.hat.r / 0.17);
  return all;
}

/** There's only ever one of each, and each of their shapes is made once. They're never thrown away. */
const made = new Map<string, unknown>();
function once<T>(name: string, data: GameData, make: () => T): T {
  const key = `${name} ${JSON.stringify(data.snowman)}`;
  if (!made.has(key)) made.set(key, make());
  return made.get(key) as T;
}

const shapes = (data: GameData, kind: SnowmanKind): Record<Part, THREE.BufferGeometry> =>
  once(`near ${kind}`, data, () => {
    const { base, middle, head, hat, arm, stump } = parts(data, kind, false);
    return {
      ...{ base: base.geometry(), middle: middle.geometry(), head: head.geometry() },
      ...{ hat: hat.geometry(), arm: arm.geometry(), stump: stump.geometry() },
    };
  });

/** Everything of his that there still is, and where. Blown to bits, it's only the stump. */
function there(man: Snowman, data: GameData): { part: Part; at: Vec }[] {
  const shape = shapeOf(data);
  if (!shape) return [];
  if (man.stump) return [{ part: 'stump', at: [0, shape.base.y, 0] }];
  return standingParts(man, data).flatMap(({ part }) => {
    const { x = 0, y, z = 0 } = shape[part] ?? shape.base;
    return [{ part, at: [x, y, z] }];
  });
}

const farShape = (data: GameData, kind: SnowmanKind, man: Snowman): THREE.BufferGeometry => {
  const standing = there(man, data);
  return once(`far ${kind} ${standing.map(({ part }) => part).join()}`, data, () => {
    const all = once(`far ${kind}`, data, () => parts(data, kind, true));
    const whole = new Pieces();
    for (const { part, at } of standing)
      whole.join(all[part], new THREE.Matrix4().makeTranslation(...at));
    return whole.geometry();
  });
};

/** Has him made, a little at a time, before he's put in this yard. Most yards haven't got one. */
export function* readySnowman(data: GameData): Generator<void> {
  const man = newSnowman(data);
  const kind = data.yard.snowman?.kind;
  if (!man || !kind) return;
  shapes(data, kind);
  yield;
  farShape(data, kind, man);
  yield;
}

/** Him from over the road, in the yard's own metres, with whatever he still has on him. It's one small mesh. */
export class FarSnowman {
  readonly mesh: THREE.Mesh;
  readonly #data: GameData;
  readonly #kind: SnowmanKind;
  /** How he was when it was last made. */
  #was = '';

  constructor(data: GameData, kind: SnowmanKind, material: THREE.Material) {
    this.#data = data;
    this.#kind = kind;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    const man = newSnowman(data);
    if (man) this.update(man);
  }

  update(man: Snowman): void {
    const now = there(man, this.#data)
      .map(({ part }) => part)
      .join();
    if (now === this.#was) return;
    this.#was = now;
    this.mesh.position.set(man.x, 0, man.z);
    this.mesh.rotation.y = man.yaw;
    this.mesh.geometry = farShape(this.#data, this.#kind, man);
  }
}

/** The snowman you see: his parts, a wobble when he's hit, and a bounce as he puts himself back. */
export class SnowmanView {
  readonly group = new THREE.Group();
  readonly #lean = new THREE.Group();
  readonly #parts: Partial<Record<Part, THREE.Mesh>> = {};
  readonly #data: GameData;
  #pushes = 0;
  readonly #tilt = { x: 0, z: 0, vx: 0, vz: 0 };
  #grow = 1;
  #whole = true;
  #stump = false;

  constructor(data: GameData, kind: SnowmanKind, material: THREE.Material) {
    this.#data = data;
    const all = shapes(data, kind);
    const shape = data.snowman.kinds[kind];
    for (const part of ['base', 'middle', 'head', 'hat', 'stump'] as const) {
      const at = part === 'stump' ? { y: shape.base.y } : shape[part];
      if (!at) continue;
      const m = new THREE.Mesh(all[part], material);
      const { x = 0, y, z = 0 } = { x: 0, z: 0, ...at };
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      m.visible = part !== 'stump';
      this.#parts[part] = m;
      this.#lean.add(m);
    }
    this.group.add(this.#lean);
  }

  /** Returns true while his shape is changing, so the shadows keep up. */
  update(man: Snowman, dt: number): boolean {
    this.group.position.set(man.x, 0, man.z);
    this.group.rotation.y = man.yaw;
    const t = this.#tilt;
    if (man.push.count !== this.#pushes) {
      this.#pushes = man.push.count;
      const c = Math.cos(man.yaw);
      const s = Math.sin(man.yaw);
      t.vx += (man.push.z * c + man.push.x * s) * 1.5;
      t.vz -= (man.push.x * c - man.push.z * s) * 1.5;
    }
    const h = Math.min(dt, 0.04);
    t.vx += (-t.x * 130 - t.vx * 7) * h;
    t.vz += (-t.z * 130 - t.vz * 7) * h;
    t.x += t.vx * h;
    t.z += t.vz * h;
    this.#lean.rotation.set(t.x, 0, t.z);
    this.#parts.head?.rotation.set(t.x * 1.5, 0, t.z * 1.5);

    const whole = !broken(man, this.#data);
    if (whole && !this.#whole) this.#grow = 0;
    this.#whole = whole;
    const blown = man.stump !== this.#stump;
    this.#stump = man.stump;
    this.#grow = Math.min(1, this.#grow + dt / 0.55);
    const g = this.#grow;
    const pop = g >= 1 ? 1 : 1 + 2.7 * (g - 1) ** 3 + 1.7 * (g - 1) ** 2;
    const standing = there(man, this.#data).map(({ part }) => part);
    for (const [part, m] of Object.entries(this.#parts)) {
      m.visible = standing.includes(part as Part);
      if (part !== 'base' && part !== 'stump') m.scale.setScalar(Math.max(0.01, pop));
    }
    return blown || g < 1 || Math.abs(t.x) + Math.abs(t.z) + Math.abs(t.vx) * 0.05 > 0.004;
  }
}

/**
 * What's come off a snowman and is flying about, or lying there: his head, his hat and his arms. It's drawn in the yard
 * they're in, whoever's yard he was standing in, and made the first time there's any.
 */
export class LooseParts {
  readonly group = new THREE.Group();
  readonly #data: GameData;
  readonly #material: THREE.Material;
  readonly #spare = new Map<string, THREE.Mesh[]>();

  constructor(data: GameData, material: THREE.Material) {
    this.#data = data;
    this.#material = material;
  }

  /** Returns true while any of it's on the move. */
  update(bodies: Body[]): boolean {
    for (const all of this.#spare.values()) for (const m of all) m.visible = false;
    let flying = false;
    for (const b of bodies) {
      if (b.kind !== 'head' && b.kind !== 'hat' && b.kind !== 'arm') continue;
      const m = this.#next(b.kind, b.man ?? this.#data.yard.snowman?.kind ?? 'tall');
      m.visible = true;
      m.position.set(b.x, b.y + (b.kind === 'hat' ? 0.05 : 0), b.z);
      spin(m, b);
      flying ||= !b.resting;
    }
    return flying;
  }

  #next(part: 'head' | 'hat' | 'arm', kind: SnowmanKind): THREE.Mesh {
    const key = `${kind} ${part}`;
    const all = this.#spare.get(key) ?? [];
    this.#spare.set(key, all);
    let m = all.find((one) => !one.visible);
    if (!m) {
      m = new THREE.Mesh(shapes(this.#data, kind)[part], this.#material);
      m.castShadow = true;
      all.push(m);
      this.group.add(m);
    }
    return m;
  }
}

/** How fast each of them turns over in the air. */
const SPINS = { head: 4, hat: 7, arm: 9 } as const;

function spin(o: THREE.Object3D, b: Body): void {
  const turned = b.id * 1.7;
  if (b.resting) {
    o.rotation.set(0.28, turned, 0.2);
    return;
  }
  const k = SPINS[b.kind as keyof typeof SPINS];
  o.rotation.set(b.ageS * k, turned, b.ageS * k * 0.6);
}
