import * as THREE from 'three';
import type { Spot } from '../../core/town';
import type { Farms } from '../../data';
import { stalk } from './shapes';

/** They have to go this far before it's worked out again (m). */
const STEP_M = 3;
/** None comes this near the edge of the field (m). */
const EDGE_M = 1.2;

/** A number from 0 to 1 that's always the same for a spot. */
const luck = (i: number, j: number, k: number): number => {
  let t = Math.imul(i, 374_761_393) + Math.imul(j, 668_265_263) + Math.imul(k, 1_274_126_177);
  t = Math.imul(t ^ (t >>> 13), 1_274_126_177);
  return ((t ^ (t >>> 16)) >>> 0) / 4_294_967_296;
};

/**
 * The stalks a combine leaves, sticking up out of the snow in rows. Only the ones round them stand up, and past those there's only
 * the colour of them on the ground.
 */
export class Stubble {
  readonly mesh: THREE.InstancedMesh;
  readonly #fields: Farms['fields'];
  readonly #corn: Farms['corn'];
  readonly #reach = { value: 1 };
  #from: Spot | null = null;
  #reachM = 0;

  /** The ground has the same rows painted on it (snowMesh.ts). `everM` is the furthest out they could be asked for. */
  constructor(
    { fields, corn }: Farms,
    from: THREE.MeshLambertMaterial,
    eye: { value: THREE.Vector3 },
    everM: number,
  ) {
    this.#fields = fields.filter((f) => f.grows === 'corn');
    this.#corn = corn;
    const mat = from.clone();
    mat.side = THREE.DoubleSide;
    const usual = from.onBeforeCompile.bind(from);
    mat.onBeforeCompile = (shader, renderer) => {
      usual(shader, renderer);
      Object.assign(shader.uniforms, { uSeen: eye, uReach: this.#reach });
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform vec3 uSeen; uniform float uReach;',
        )
        .replace(
          '#include <project_vertex>',
          `transformed.y *= 1. - smoothstep(uReach * .6, uReach, distance(instanceMatrix[3].xz, uSeen.xy));
          #include <project_vertex>`,
        );
    };
    mat.customProgramCacheKey = () => `${from.customProgramCacheKey()}-stubble`;
    this.mesh = new THREE.InstancedMesh(stalk(), mat, this.#room(everM));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** How far out from them any of it stands up (m). */
  set reachM(m: number) {
    this.#reachM = this.#reach.value = m;
    this.#from = null;
  }

  seenFrom(at: Spot): void {
    const from = this.#from;
    if (from && Math.hypot(at.x - from.x, at.z - from.z) < STEP_M) return;
    this.#from = { x: at.x, z: at.z };
    const r = this.#reachM;
    const { rowM, stalkM } = this.#corn;
    const to = this.mesh.instanceMatrix.array as Float32Array;
    const most = Math.min(this.mesh.instanceMatrix.count, this.#room(r));
    let n = 0;
    for (const f of this.#fields) {
      const [x0, x1] = [f.x - f.w / 2 + EDGE_M, f.x + f.w / 2 - EDGE_M];
      const [z0, z1] = [f.z - f.d / 2 + EDGE_M, f.z + f.d / 2 - EDGE_M];
      if (at.x < x0 - r || at.x > x1 + r || at.z < z0 - r || at.z > z1 + r) continue;
      const last = Math.floor(Math.min(z1, at.z + r) / rowM);
      for (let j = Math.ceil(Math.max(z0, at.z - r) / rowM); j <= last; j++) {
        const z = j * rowM;
        const wide = Math.sqrt(Math.max(0, r * r - (z - at.z) ** 2));
        const end = Math.floor(Math.min(x1, at.x + wide) / stalkM);
        for (let i = Math.ceil(Math.max(x0, at.x - wide) / stalkM); i <= end && n < most; i++) {
          const a = luck(i, j, 1);
          if (a < 0.22) continue;
          const b = luck(i, j, 2);
          const c = luck(i, j, 3);
          // Leaning a little, every way, and cut off anywhere from the shin to the knee.
          const [s, co] = [Math.sin(c * 6.28), Math.cos(c * 6.28)];
          const high = 0.24 + 0.24 * b;
          const lean = (a - 0.65) * 0.5;
          const k = n * 16;
          to[k] = co;
          to[k + 1] = 0;
          to[k + 2] = -s;
          to[k + 4] = lean * high;
          to[k + 5] = high;
          to[k + 6] = (b - 0.5) * 0.4 * high;
          to[k + 8] = s;
          to[k + 9] = 0;
          to[k + 10] = co;
          to[k + 12] = i * stalkM + (b - 0.5) * 0.3;
          to[k + 13] = 0;
          to[k + 14] = z + (c - 0.5) * 0.1;
          to[k + 15] = 1;
          n++;
        }
      }
    }
    this.mesh.visible = n > 0;
    if (!n && !this.mesh.count) return;
    this.mesh.count = n;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, n * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** How many there could be, this far out every way. */
  #room(m: number): number {
    const { rowM, stalkM } = this.#corn;
    return Math.ceil((Math.PI * m * m * 0.84) / (rowM * stalkM)) + 64;
  }
}
