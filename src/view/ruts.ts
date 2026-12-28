import * as THREE from 'three';

/** How many lengths of rut each wheel leaves before the oldest goes, and how long one is (m). */
const MOST = 260;
const LONG_M = 0.55;
const HALF_M = 0.12;

/**
 * What the wheels leave behind them out in the town, where the snow's only a picture and can't be pressed.
 * They're in the town's own metres: a pressed strip behind each wheel, darker the deeper it went.
 */
export class Ruts {
  readonly mesh: THREE.Mesh;
  readonly #pos: THREE.BufferAttribute;
  readonly #look: THREE.BufferAttribute;
  readonly #wheels: { x: number; z: number; end: number[]; next: number; on: boolean }[];

  constructor(noise: THREE.Texture, wheels = 4) {
    const all = wheels * MOST;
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

  /** Takes a wheel on to a spot. `lies` is how high the snow is there, or null where it needs no picture. */
  roll(which: number, x: number, z: number, lies: number | null, dark: number): void {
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
    const y = lies + 0.014;
    const end = [x + nx * HALF_M, y, z + nz * HALF_M, x - nx * HALF_M, y, z - nz * HALF_M, dark];
    // The first length after a gap has nothing to start from.
    if (w.on && far < 4 && w.end.length) this.#put(which * MOST + w.next, w.end, end);
    if (w.on && w.end.length) w.next = (w.next + 1) % MOST;
    Object.assign(w, { x, z, end: w.on ? end : [], on: true });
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
    this.#pos.addUpdateRange(k * 3, 12);
    this.#look.addUpdateRange(k * 2, 8);
    this.#pos.needsUpdate = this.#look.needsUpdate = true;
  }

  clear(): void {
    this.#look.array.fill(0);
    this.#look.clearUpdateRanges();
    this.#look.needsUpdate = true;
    for (const w of this.#wheels) w.on = false;
  }
}
