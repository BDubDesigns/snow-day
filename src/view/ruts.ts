import * as THREE from 'three';

/** How many lengths of rut each wheel leaves before the oldest goes, and how long one is (m). */
const MOST = 260;
const LONG_M = 0.55;
const HALF_M = 0.12;
/** It lies this much over the snow (m). */
const OVER_M = 0.014;
/** Snow that's dropped less than this has only settled, and takes the rut down with it. Any more and it's gone, rut and all (m). */
export const SETTLES_M = 0.1;
/** How many lengths are looked at again each frame. */
const EACH = 16;

/** How high the snow lies at a spot in town (m). */
export type High = (x: number, z: number) => number;

/**
 * What the wheels leave behind them out in the town, where the snow's only a picture and can't be pressed.
 * They're in the town's own metres: a pressed strip behind each wheel, darker the deeper it went.
 */
export class Ruts {
  readonly mesh: THREE.Mesh;
  readonly #pos: THREE.BufferAttribute;
  readonly #look: THREE.BufferAttribute;
  /** How high the snow lay in the middle of each length when that was last looked at (m), or NaN for none. */
  readonly #laid: Float32Array;
  #again = 0;
  readonly #wheels: { x: number; z: number; end: number[]; next: number; on: boolean }[];

  constructor(noise: THREE.Texture, wheels = 4) {
    const all = wheels * MOST;
    this.#laid = new Float32Array(all).fill(NaN);
    const geo = new THREE.BufferGeometry();
    this.#pos = new THREE.BufferAttribute(new Float32Array(all * 12), 3);
    this.#look = new THREE.BufferAttribute(new Float32Array(all * 8), 2);
    this.#pos.setUsage(THREE.DynamicDrawUsage);
    this.#look.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.#pos);
    geo.setAttribute('aLook', this.#look);
    const index: number[] = [];
    for (let i = 0; i < all; i++) {
      const k = i * 4;
      index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    geo.setIndex(index);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x64789c,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms['uNoise'] = { value: noise };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec2 aLook; varying vec2 vLook; varying vec2 vOn;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvLook = aLook; vOn = position.xz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec2 vLook; varying vec2 vOn; uniform sampler2D uNoise;',
        )
        .replace(
          '#include <color_fragment>',
          `// Its edges crumble, and it's never pressed quite the same twice.
          float rough = texture2D(uNoise, vOn * 1.9).a - .5;
          float fine = texture2D(uNoise, vOn * 7.3).b - .5;
          diffuseColor.a = vLook.y * smoothstep(1., .6, abs(vLook.x) + rough * .5 + fine * .35);
          diffuseColor.a *= clamp(.8 + rough * .9 + fine * .5, 0., 1.);
          if (diffuseColor.a < .02) discard;`,
        );
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.#wheels = Array.from({ length: wheels }, () => ({
      x: 0,
      z: 0,
      end: [],
      next: 0,
      on: false,
    }));
  }

  /** Takes a wheel on to a spot. `lies` is how high the snow is, or null where it needs no picture. */
  roll(which: number, x: number, z: number, lies: High | null, dark: number): void {
    const w = this.#wheels[which];
    if (!w) return;
    if (lies === null) {
      w.on = false;
      return;
    }
    const [dx, dz] = [x - w.x, z - w.z];
    const far = Math.hypot(dx, dz);
    if (w.on && far < LONG_M) return;
    const [nx, nz] = far > 1e-6 ? [-dz / far, dx / far] : [0, 0];
    const [x0, z0, x1, z1] = [x + nx * HALF_M, z + nz * HALF_M, x - nx * HALF_M, z - nz * HALF_M];
    // Along the side of a bank, one edge of it is a good way higher than the other.
    const end = [x0, lies(x0, z0) + OVER_M, z0, x1, lies(x1, z1) + OVER_M, z1, dark];
    // The first length after a gap has nothing to start from.
    if (w.on && far < 4 && w.end.length) {
      const i = which * MOST + w.next;
      this.#put(i, w.end, end);
      this.#laid[i] = lies(...this.#middle(i));
    }
    if (w.on && w.end.length) w.next = (w.next + 1) % MOST;
    Object.assign(w, { x, z, end: w.on ? end : [], on: true });
  }

  /** The middle of a length. */
  #middle(i: number): [x: number, z: number] {
    const { array } = this.#pos;
    const of = (c: number): number => {
      let sum = 0;
      for (let n = 0; n < 4; n++) sum += array[(i * 4 + n) * 3 + c] as number;
      return sum / 4;
    };
    return [of(0), of(2)];
  }

  /** Looks at some of them again, a few each frame. A rut goes with the snow it's in, and never hangs where that was. */
  settle(lies: High): void {
    for (let n = 0; n < EACH; n++) {
      const i = this.#again;
      this.#again = (i + 1) % this.#laid.length;
      const laid = this.#laid[i] as number;
      if (Number.isNaN(laid)) continue;
      const now = lies(...this.#middle(i));
      const gone = laid - now > SETTLES_M;
      this.#laid[i] = gone ? NaN : Math.min(laid, now);
      let changed = gone;
      for (let k = i * 4; k < i * 4 + 4; k++) {
        if (gone) {
          this.#look.setY(k, 0);
          continue;
        }
        // Each corner by itself: one edge may have been up on a ridge that has fallen since.
        const most = lies(this.#pos.getX(k), this.#pos.getZ(k)) + OVER_M;
        if (this.#pos.getY(k) - most < 0.005) continue;
        this.#pos.setY(k, most);
        changed = true;
      }
      if (changed) this.#changed(i);
    }
  }

  #changed(i: number): void {
    this.#pos.addUpdateRange(i * 12, 12);
    this.#look.addUpdateRange(i * 8, 8);
    this.#pos.needsUpdate = this.#look.needsUpdate = true;
  }

  #put(i: number, a: readonly number[], b: readonly number[]): void {
    const k = i * 4;
    const from = (end: readonly number[], n: number): void => {
      for (let c = 0; c < 6; c++) this.#pos.array[(k + n) * 3 + c] = end[c] as number;
      this.#look.setXY(k + n, -1, end[6] as number);
      this.#look.setXY(k + n + 1, 1, end[6] as number);
    };
    from(a, 0);
    from(b, 2);
    this.#changed(i);
  }

  clear(): void {
    this.#look.array.fill(0);
    this.#laid.fill(NaN);
    this.#look.clearUpdateRanges();
    this.#look.needsUpdate = true;
    for (const w of this.#wheels) w.on = false;
  }
}
