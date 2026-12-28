import * as THREE from 'three';
import hand from '../../assets/hand.json';
import { GLOVE } from './material';

const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;
const THUMB = ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal'] as const;

/** How a hand is held, in degrees: knuckle, middle and end joints, how far the fingers fan, and the thumb. */
export interface HandShape {
  curl: readonly [number, number, number];
  /** Extra curl from the index to the little finger. */
  lean: number;
  fan: number;
  thumb: readonly [number, number, number];
}

export const SHAPES = {
  relaxed: { curl: [20, 30, 18], lean: 14, fan: 2, thumb: [8, 12, 12] },
  grip: { curl: [58, 84, 48], lean: 6, fan: -2, thumb: [34, 26, 34] },
  ball: { curl: [26, 46, 28], lean: 4, fan: 7, thumb: [26, 14, 16] },
  cup: { curl: [22, 26, 16], lean: 8, fan: -1, thumb: [4, 4, 6] },
  press: { curl: [30, 38, 24], lean: 4, fan: 1, thumb: [14, 10, 14] },
  /** Round a pencil: the first two fingers and the thumb out to it, the rest tucked under. */
  pen: { curl: [44, 52, 30], lean: 12, fan: -3, thumb: [30, 20, 22] },
  /** Round the edge of a board, thumb on top. */
  hold: { curl: [4, 8, 6], lean: 2, fan: 3, thumb: [54, 20, 8] },
  open: { curl: [2, 10, 6], lean: 6, fan: 8, thumb: [-8, 0, 0] },
} as const satisfies Record<string, HandShape>;

const bytes = (s: string): ArrayBuffer => {
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
};

/**
 * A gloved hand with working fingers. In its own space the fingers point along −z, the back of the
 * hand faces +y, and the wrist is at the origin.
 */
export class Hand {
  readonly mesh: THREE.SkinnedMesh;
  readonly #bones = new Map<string, THREE.Bone>();
  readonly #axis = new Map<string, THREE.Vector3>();
  readonly #side: 1 | -1;
  /** The shape it's in now, as numbers that can be eased. */
  readonly #now: number[] = [20, 30, 18, 14, 2, 8, 12, 12];

  constructor(side: 1 | -1, material: THREE.Material) {
    this.#side = side;
    const at = (name: string): THREE.Vector3 => {
      const p = (hand.joints as unknown as Record<string, [number, number, number]>)[name];
      if (!p) throw new Error(`No hand joint ${name}`);
      return new THREE.Vector3(p[0] * side, p[1], p[2]);
    };
    const names = Object.keys(hand.joints);
    const parentOf = (name: string): string | null => {
      if (name === 'wrist') return null;
      const chain = names.filter((n) => n.split('-')[0] === name.split('-')[0]);
      const i = chain.indexOf(name);
      return i === 0 ? 'wrist' : (chain[i - 1] as string);
    };
    for (const name of names) {
      const bone = new THREE.Bone();
      const parent = parentOf(name);
      bone.position.copy(at(name));
      if (parent) {
        bone.position.sub(at(parent));
        (this.#bones.get(parent) as THREE.Bone).add(bone);
      }
      this.#bones.set(name, bone);
    }
    const back = new THREE.Vector3(0, 1, 0);
    for (const f of FINGERS) {
      const base = at(`${f}-finger-phalanx-proximal`);
      const along = at(`${f}-finger-phalanx-distal`).sub(base).normalize();
      this.#axis.set(f, back.clone().cross(along).normalize());
    }
    // The thumb folds across the palm, toward the little finger.
    const thumb = at(THUMB[2]).sub(at(THUMB[0])).normalize();
    this.#axis.set('thumb', thumb.cross(new THREE.Vector3(side, -0.55, -0.35)).normalize());

    const geo = new THREE.BufferGeometry();
    const pos = new Int16Array(bytes(hand.position));
    const nor = new Int8Array(bytes(hand.normal));
    const shade = new Uint8Array(bytes(hand.shade));
    const n = pos.length / 3;
    const p3 = new Float32Array(n * 3);
    const n3 = new Float32Array(n * 3);
    const gear = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) {
      const flip = i % 3 === 0 ? side : 1;
      p3[i] = ((pos[i] as number) / hand.scale) * flip;
      n3[i] = ((nor[i] as number) / 127) * flip;
    }
    for (let i = 0; i < n; i++) gear.set([GLOVE, 0.3, (shade[i] as number) / 255], i * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(p3, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(n3, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    geo.setAttribute('aGear', new THREE.BufferAttribute(gear, 3));
    geo.setAttribute(
      'skinIndex',
      new THREE.BufferAttribute(new Uint8Array(bytes(hand.skinIndex)), 4),
    );
    geo.setAttribute(
      'skinWeight',
      new THREE.BufferAttribute(new Uint8Array(bytes(hand.skinWeight)), 4, true),
    );
    const index = new Uint16Array(bytes(hand.index));
    if (side < 0) {
      for (let i = 0; i < index.length; i += 3) {
        const t = index[i + 1] as number;
        index[i + 1] = index[i + 2] as number;
        index[i + 2] = t;
      }
    }
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.mesh = new THREE.SkinnedMesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    const wrist = this.#bones.get('wrist') as THREE.Bone;
    this.mesh.add(wrist);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton([...this.#bones.values()]));
  }

  /** Eases the fingers toward a shape. `rate` is how quickly, per second. */
  shape(to: HandShape, rate: number, dt: number): void {
    const goal = [...to.curl, to.lean, to.fan, ...to.thumb];
    const k = 1 - Math.exp(-rate * dt);
    goal.forEach((g, i) => {
      this.#now[i] = (this.#now[i] as number) + (g - (this.#now[i] as number)) * k;
    });
    const [a, b, c, lean, fan, t0, t1, t2] = this.#now as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const rad = Math.PI / 180;
    const spread = new THREE.Quaternion();
    FINGERS.forEach((f, i) => {
      const axis = this.#axis.get(f) as THREE.Vector3;
      const more = lean * (i / 3);
      const bone = (part: string): THREE.Bone =>
        this.#bones.get(`${f}-finger-phalanx-${part}`) as THREE.Bone;
      bone('proximal').quaternion.setFromAxisAngle(axis, (a + more) * rad);
      spread.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(i - 1.2) * fan * rad * this.#side);
      bone('proximal').quaternion.premultiply(spread);
      bone('intermediate').quaternion.setFromAxisAngle(axis, (b + more * 0.6) * rad);
      bone('distal').quaternion.setFromAxisAngle(axis, c * rad);
    });
    const axis = this.#axis.get('thumb') as THREE.Vector3;
    [t0, t1, t2].forEach((deg, i) => {
      (this.#bones.get(THUMB[i] as string) as THREE.Bone).quaternion.setFromAxisAngle(
        axis,
        deg * rad,
      );
    });
  }

  /** Puts the middle of the palm at `palm`, turned by `turn`. */
  place(palm: THREE.Vector3, turn: THREE.Quaternion): void {
    this.mesh.matrix.compose(this.wrist(palm, turn), turn, ONE);
    this.mesh.matrixWorldNeedsUpdate = true;
  }

  /** Where the wrist is when the palm is there. */
  wrist(palm: THREE.Vector3, turn: THREE.Quaternion): THREE.Vector3 {
    return new THREE.Vector3(0, 0, PALM).applyQuaternion(turn).add(palm);
  }
}

const ONE = new THREE.Vector3(1, 1, 1);
/** From the wrist to the middle of the palm (m). */
const PALM = 0.082;
