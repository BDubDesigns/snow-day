import * as THREE from 'three';
import { newSnowman, type Snowman, standingParts } from '../core/snowman';
import type { Body, GameState } from '../core/state';
import type { GameData } from '../data';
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

/** What he's made of, each piece round its own middle. With `far` it's how he looks from over the road. */
function parts(data: GameData, far: boolean): Record<'base' | 'middle' | 'head' | 'hat', Pieces> {
  const s = data.snowman;
  const fine = far ? 2 : 5;
  const base = new Pieces(far);
  base.add(lumpyBall(s.base.r, fine, 0.035, 1), { colour: SNOW });

  const middle = new Pieces(far);
  middle.add(lumpyBall(s.middle.r, fine, 0.035, 2), { colour: SNOW });
  for (const [i, y] of [0.17, 0.02, -0.13].entries()) {
    const z = Math.sqrt(s.middle.r ** 2 - y ** 2);
    middle.ball(
      0.036,
      { colour: COAL, keep: true, at: [0.012 * (i - 1), y, z * 0.99], scale: [1, 1, 0.7] },
      8,
    );
  }
  for (const side of [-1, 1]) {
    const arm = (from: [number, number, number], to: [number, number, number], r: number): void => {
      const a = new THREE.Vector3(...from);
      const b = new THREE.Vector3(...to);
      const dir = b.clone().sub(a);
      const e = new THREE.Euler().setFromQuaternion(
        new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          dir.clone().normalize(),
        ),
        'YXZ',
      );
      middle.twig(
        r,
        r * 0.7,
        dir.length(),
        {
          colour: STICK,
          snow: 0.7,
          at: a.lerp(b, 0.5).toArray(),
          turn: [e.x, e.y, e.z],
        },
        6,
      );
    };
    const lift = side > 0 ? 0.42 : 0.2;
    arm([side * 0.34, 0.08, 0.03], [side * 0.86, lift, 0.12], 0.022);
    arm([side * 0.72, lift * 0.82, 0.1], [side * 0.98, lift + 0.2, 0.05], 0.014);
    arm([side * 0.76, lift * 0.88, 0.1], [side * 1.04, lift - 0.02, 0.2], 0.013);
  }

  const head = new Pieces(far);
  const hr = s.head.r;
  head.add(lumpyBall(hr, fine, 0.03, 3), { colour: SNOW });
  for (const side of [-1, 1]) {
    head.ball(
      0.034,
      { colour: COAL, keep: true, at: [side * 0.095, 0.07, hr * 0.94], scale: [1, 1.15, 0.7] },
      8,
    );
  }
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.21;
    const y = -0.1 + Math.abs(i) ** 1.6 * 0.011;
    head.ball(
      0.016,
      {
        colour: COAL,
        at: [Math.sin(a) * 0.17, y, Math.sqrt(hr ** 2 - y ** 2 - (Math.sin(a) * 0.17) ** 2) * 0.99],
      },
      6,
    );
  }
  head.add(new THREE.ConeGeometry(0.036, 0.27, far ? 5 : 10), {
    colour: 0xf07a28,
    at: [0.005, 0.005, hr + 0.1],
    turn: [Math.PI / 2 + 0.08, 0, 0],
  });
  // His scarf, with two tails.
  const scarf = { colour: 0xc8352f };
  head.add(new THREE.TorusGeometry(0.205, 0.058, far ? 4 : 8, far ? 10 : 24), {
    ...scarf,
    at: [0, -hr * 0.86, 0],
    turn: [Math.PI / 2, 0, 0],
    scale: [1.08, 1.08, 1],
  });
  head.soft(
    0.12,
    0.34,
    0.045,
    0.02,
    { ...scarf, at: [0.13, -hr - 0.13, 0.27], turn: [-0.2, 0.3, 0.12] },
    3,
  );
  head.soft(
    0.11,
    0.24,
    0.045,
    0.02,
    { colour: 0xe7e2d5, at: [0.045, -hr - 0.09, 0.285], turn: [-0.2, 0.2, -0.14] },
    3,
  );

  const hat = new Pieces(far);
  hat.post(0.25, 0.25, 0.028, { colour: 0x2b2d35, snow: 0.6, at: [0, -0.115, 0] }, 24);
  hat.post(0.155, 0.17, 0.27, { colour: 0x2b2d35, snow: 0.9, at: [0, 0.03, 0] }, 20);
  hat.post(0.16, 0.162, 0.055, { colour: 0xc8352f, at: [0, -0.07, 0] }, 20);
  return { base, middle, head, hat };
}

type Part = 'base' | 'middle' | 'head' | 'hat';

/** There's one in every yard and they're all alike, so each shape is made once. They're never thrown away. */
const made = new Map<string, unknown>();
function once<T>(name: string, data: GameData, make: () => T): T {
  const key = `${name} ${JSON.stringify(data.snowman)}`;
  if (!made.has(key)) made.set(key, make());
  return made.get(key) as T;
}

const shapes = (data: GameData): Record<Part, THREE.BufferGeometry> =>
  once('near', data, () => {
    const { base, middle, head, hat } = parts(data, false);
    return {
      ...{ base: base.geometry(), middle: middle.geometry() },
      ...{ head: head.geometry(), hat: hat.geometry() },
    };
  });

const farShape = (data: GameData, man: Snowman): THREE.BufferGeometry => {
  const standing = standingParts(man, data);
  return once(`far ${standing.map(({ part }) => part).join()}`, data, () => {
    const all = once('far', data, () => parts(data, true));
    const whole = new Pieces();
    for (const { part, y } of standing)
      whole.join(all[part], new THREE.Matrix4().makeTranslation(0, y, 0));
    return whole.geometry();
  });
};

/** Has him made, a little at a time, before there's one to be put in a yard. */
export function* readySnowman(data: GameData): Generator<void> {
  shapes(data);
  yield;
  farShape(data, newSnowman(data));
  yield;
}

/** Him from over the road, in the yard's own metres, with whatever he still has on him. It's one small mesh. */
export class FarSnowman {
  readonly mesh: THREE.Mesh;
  readonly #data: GameData;
  /** How he was when it was last made. */
  #was = '';

  constructor(data: GameData, material: THREE.Material) {
    this.#data = data;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.update(newSnowman(data));
  }

  update(man: Snowman): void {
    this.mesh.position.set(man.x, 0, man.z);
    this.mesh.rotation.y = man.yaw;
    const standing = standingParts(man, this.#data);
    const now = standing.map(({ part }) => part).join();
    if (now === this.#was) return;
    this.#was = now;
    this.mesh.geometry = farShape(this.#data, man);
  }
}

/** The snowman you see: his parts, a wobble when he's hit, and a bounce as he puts himself back. */
export class SnowmanView {
  readonly group = new THREE.Group();
  readonly #lean = new THREE.Group();
  readonly #middle: THREE.Mesh;
  readonly #head: THREE.Mesh;
  readonly #hat: THREE.Mesh;
  readonly #loose = { head: new THREE.Group(), hat: new THREE.Group() };
  readonly #data: GameData;
  #pushes = 0;
  readonly #tilt = { x: 0, z: 0, vx: 0, vz: 0 };
  #grow = 1;
  #whole = true;

  constructor(data: GameData, material: THREE.Material) {
    this.#data = data;
    const s = data.snowman;
    const { base, middle, head, hat } = shapes(data);
    const mesh = (shape: THREE.BufferGeometry, y: number): THREE.Mesh => {
      const m = new THREE.Mesh(shape, material);
      m.position.y = y;
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    this.#middle = mesh(middle, s.middle.y);
    this.#head = mesh(head, s.head.y);
    this.#hat = mesh(hat, s.hat.y);
    this.#lean.add(mesh(base, s.base.y), this.#middle, this.#head, this.#hat);
    this.group.add(this.#lean);
    const looseHead = new THREE.Mesh(this.#head.geometry, material);
    const looseHat = new THREE.Mesh(this.#hat.geometry, material);
    looseHead.castShadow = looseHat.castShadow = true;
    this.#loose.head.add(looseHead);
    this.#loose.hat.add(looseHat);
  }

  get looseParts(): THREE.Object3D[] {
    return [this.#loose.head, this.#loose.hat];
  }

  /** Returns true while his shape is changing, so the shadows keep up. */
  update(state: Pick<GameState, 'snowman' | 'bodies'>, dt: number): boolean {
    const man: Snowman = state.snowman;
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
    this.#head.rotation.set(t.x * 1.5, 0, t.z * 1.5);

    const whole = man.headHp > 0 && man.middleHp > 0 && man.hatOn;
    if (whole && !this.#whole) this.#grow = 0;
    this.#whole = whole;
    this.#grow = Math.min(1, this.#grow + dt / 0.55);
    const g = this.#grow;
    const pop = g >= 1 ? 1 : 1 + 2.7 * (g - 1) ** 3 + 1.7 * (g - 1) ** 2;
    for (const [m, on, y] of [
      [this.#middle, man.middleHp > 0, this.#data.snowman.middle.y],
      [this.#head, man.headHp > 0, this.#data.snowman.head.y],
      [this.#hat, man.hatOn && man.headHp > 0, this.#data.snowman.hat.y],
    ] as const) {
      m.visible = on;
      m.scale.setScalar(Math.max(0.01, pop));
      m.position.y = y;
    }

    this.#loose.head.visible = this.#loose.hat.visible = false;
    let flying = false;
    for (const b of state.bodies) {
      if (b.kind !== 'head' && b.kind !== 'hat') continue;
      const o = this.#loose[b.kind];
      o.visible = true;
      o.position.set(b.x, b.y + (b.kind === 'hat' ? 0.05 : 0), b.z);
      this.#spin(o, b, man.yaw);
      flying ||= !b.resting;
    }
    return flying || g < 1 || Math.abs(t.x) + Math.abs(t.z) + Math.abs(t.vx) * 0.05 > 0.004;
  }

  #spin(o: THREE.Object3D, b: Body, yaw: number): void {
    if (b.resting) {
      o.rotation.set(0.28, yaw + b.id, 0.2);
      return;
    }
    const k = b.kind === 'hat' ? 7 : 4;
    o.rotation.set(b.ageS * k, yaw, b.ageS * k * 0.6);
  }
}
