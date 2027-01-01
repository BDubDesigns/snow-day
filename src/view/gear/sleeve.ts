import * as THREE from 'three';
import { KNIT, NYLON } from './material';

const RINGS = 34;
const ROUND = 20;
/** Where along the arm the glove's cuff ends and the coat begins (0 is the wrist, 1 the shoulder). */
const CUFF = 0.1;

/** A padded coat sleeve that bends with the arm, and the glove's ribbed cuff at the end of it. */
export class Sleeve {
  readonly mesh: THREE.Mesh;
  readonly #pos: THREE.BufferAttribute;
  readonly #geo = new THREE.BufferGeometry();

  constructor(side: 1 | -1, material: THREE.Material, colour: number) {
    const n = RINGS * (ROUND + 1);
    const rest = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const gear = new Float32Array(n * 3);
    const coat = new THREE.Color(colour);
    const cuff = new THREE.Color(0x34373d);
    const index: number[] = [];
    for (let j = 0; j < RINGS; j++) {
      const t = this.#t(j);
      const inCuff = t <= CUFF;
      for (let i = 0; i <= ROUND; i++) {
        const k = j * (ROUND + 1) + i;
        const a = (i / ROUND) * Math.PI * 2;
        // Where the cloth is at rest, unrolled: round the arm, then along it, for the creases.
        rest.set([inCuff ? a : a * 0.16, t * 0.62, side], k * 3);
        const c = inCuff ? cuff : coat;
        col.set([c.r, c.g, c.b], k * 3);
        gear.set([inCuff ? KNIT : NYLON, inCuff ? 0.4 : 0.16, 0], k * 3);
        if (j < RINGS - 1 && i < ROUND) {
          const b = k + ROUND + 1;
          index.push(k, b, k + 1, k + 1, b, b + 1);
        }
      }
    }
    const g = this.#geo;
    this.#pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    g.setAttribute('position', this.#pos);
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aRest', new THREE.BufferAttribute(rest, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGear', new THREE.BufferAttribute(gear, 3));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  /** Rings sit closer together at the wrist, where the eye is nearest. */
  #t(j: number): number {
    return (j / (RINGS - 1)) ** 1.25;
  }

  /** The arm's thickness, with the padding pinched in at each line of stitching. */
  #radius(t: number, dist: number): number {
    if (t <= CUFF) return 0.041 + 0.012 * (t / CUFF);
    const u = (t - CUFF) / (1 - CUFF);
    const puff = Math.abs(Math.sin((dist * Math.PI) / 0.062)) ** 0.55;
    const start = Math.min(1, u / 0.03);
    return (0.049 + 0.022 * Math.sqrt(u) + 0.0085 * puff) * (0.93 + 0.07 * start);
  }

  /** Runs the sleeve from the wrist, round the elbow, up to the shoulder. */
  bend(
    wrist: THREE.Vector3,
    back: THREE.Vector3,
    elbow: THREE.Vector3,
    shoulder: THREE.Vector3,
    up: THREE.Vector3,
  ): void {
    const fore = wrist.distanceTo(elbow);
    const upper = elbow.distanceTo(shoulder);
    const whole = fore + upper;
    // It leaves the glove the way the hand points, then turns toward the elbow.
    const start = wrist.clone().addScaledVector(back, -0.016);
    const out = wrist.clone().addScaledVector(back, 0.05);
    const mid = fore / whole;
    const soft = 0.16;
    // Every frame bends both arms, so the points on the way are worked out once and nothing's made anew for a ring.
    const cuff = 0.2;
    const far = start.clone().lerp(elbow, cuff / mid);
    // A rounded elbow, blended between the two straight runs.
    const before = start.clone().lerp(elbow, (mid - soft) / mid);
    const after = elbow.clone().lerp(shoulder, soft / (1 - mid));
    const on = new THREE.Vector3();
    const at = (t: number, to: THREE.Vector3): THREE.Vector3 => {
      if (t < cuff) {
        const s = t / cuff;
        return to.copy(start).lerp(out, s).lerp(on.copy(out).lerp(far, s), s);
      }
      if (t < mid - soft) return to.copy(start).lerp(elbow, t / mid);
      if (t > mid + soft) return to.copy(elbow).lerp(shoulder, (t - mid) / (1 - mid));
      const s = (t - (mid - soft)) / (2 * soft);
      return to.copy(before).lerp(elbow, s).lerp(on.copy(elbow).lerp(after, s), s);
    };
    const side = up.clone();
    const [v, p, dir, was, across] = [0, 1, 2, 3, 4].map(() => new THREE.Vector3()) as [
      THREE.Vector3,
      THREE.Vector3,
      THREE.Vector3,
      THREE.Vector3,
      THREE.Vector3,
    ];
    for (let j = 0; j < RINGS; j++) {
      const t = this.#t(j);
      at(t, p);
      at(Math.min(1, t + 0.02), dir)
        .sub(at(Math.max(0, t - 0.02), was))
        .normalize();
      side.addScaledVector(dir, -side.dot(dir)).normalize();
      across.copy(dir).cross(side);
      // The first ring closes up inside the glove, so there's never a gap at the wrist.
      const r = j === 0 ? 0.004 : this.#radius(t, t * whole);
      const squash = t <= CUFF ? 0.82 + 0.18 * (t / CUFF) : 1;
      for (let i = 0; i <= ROUND; i++) {
        const a = (i / ROUND) * Math.PI * 2;
        const lump = t > CUFF ? 1 + 0.035 * Math.sin(a * 3 + t * 31) * Math.sin(t * 47 + a) : 1;
        v.copy(p)
          .addScaledVector(across, Math.cos(a) * r * lump)
          .addScaledVector(side, Math.sin(a) * r * lump * squash);
        this.#pos.setXYZ(j * (ROUND + 1) + i, v.x, v.y, v.z);
      }
    }
    this.#pos.needsUpdate = true;
    this.#shade();
    // The seam runs under the arm; share its normals so it doesn't show.
    const n = this.#geo.getAttribute('normal');
    for (let j = 0; j < RINGS; j++) {
      const a = j * (ROUND + 1);
      const b = a + ROUND;
      v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
      n.setXYZ(a, v.x, v.y, v.z);
      n.setXYZ(b, v.x, v.y, v.z);
    }
  }

  /** What `computeVertexNormals` does, straight from the numbers. It runs every frame, for both arms. */
  #shade(): void {
    const pos = this.#pos.array;
    const normal = this.#geo.getAttribute('normal') as THREE.BufferAttribute;
    const out = normal.array;
    const { array: index } = this.#geo.index as THREE.BufferAttribute;
    out.fill(0);
    for (let f = 0; f < index.length; f += 3) {
      const a = (index[f] as number) * 3;
      const b = (index[f + 1] as number) * 3;
      const c = (index[f + 2] as number) * 3;
      const [bx, by, bz] = [pos[b] as number, pos[b + 1] as number, pos[b + 2] as number];
      const ux = (pos[c] as number) - bx;
      const uy = (pos[c + 1] as number) - by;
      const uz = (pos[c + 2] as number) - bz;
      const vx = (pos[a] as number) - bx;
      const vy = (pos[a + 1] as number) - by;
      const vz = (pos[a + 2] as number) - bz;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        out[k] = (out[k] as number) + nx;
        out[k + 1] = (out[k + 1] as number) + ny;
        out[k + 2] = (out[k + 2] as number) + nz;
      }
    }
    for (let k = 0; k < out.length; k += 3) {
      const [x, y, z] = [out[k] as number, out[k + 1] as number, out[k + 2] as number];
      const long = Math.sqrt(x * x + y * y + z * z) || 1;
      out[k] = x / long;
      out[k + 1] = y / long;
      out[k + 2] = z / long;
    }
    normal.needsUpdate = true;
  }
}
