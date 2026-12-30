import * as THREE from 'three';
import type { Spot } from '../core/town';
import type { Pine } from '../core/woods';
import { RISEN } from './haze';
import { Pieces } from './propKit';
import { type Finely, pine } from './yardProps';

/** The far ones are drawn a square of the town at a time (m), so what's behind them costs nothing. */
const SQUARE_M = 110;
/** The near ones are counted in rings this wide round them (m). */
const RING_M = 2;
const RINGS = 160;

/**
 * All the pines in the town's woods. The nearest are cut properly. Every other one that can be seen is the
 * same tree with next to nothing to it, and at the far edge they grow up out of the haze.
 */
export class TreesView {
  readonly group = new THREE.Group();
  readonly #trees: readonly Pine[];
  #most: number;
  readonly #near: THREE.InstancedMesh;
  readonly #squares: { x: number; z: number; r: number; mesh: THREE.InstancedMesh }[] = [];
  /** Where the near ones were last picked from, and how far out they go (m). */
  readonly #cut = { value: new THREE.Vector3(0, 0, -1) };
  /** Where the eyes are, and how far they can see (m). */
  readonly #seen = { value: new THREE.Vector3(0, 0, 1e4) };

  /** `most` is how many can be cut properly, and `ever` how many it could be asked for. `material` makes what solid things are drawn with. */
  constructor(
    trees: readonly Pine[],
    most: number,
    material: () => THREE.MeshLambertMaterial,
    ever = most,
  ) {
    this.#trees = trees;
    this.#most = most;
    this.#near = new THREE.InstancedMesh(onePine('plain'), material(), ever);
    this.#near.frustumCulled = false;
    this.group.add(this.#near);

    const squares = new Map<string, Pine[]>();
    for (const t of trees) {
      const key = `${Math.floor(t.x / SQUARE_M)},${Math.floor(t.z / SQUARE_M)}`;
      const all = squares.get(key) ?? [];
      squares.set(key, all);
      all.push(t);
    }
    const [faint, mat] = [onePine('faint'), this.#faint(material())];
    for (const all of squares.values()) {
      const mesh = new THREE.InstancedMesh(faint, mat, all.length);
      all.forEach((t, i) => {
        mesh.setMatrixAt(i, stands(t));
      });
      mesh.computeBoundingSphere();
      const { center, radius } = mesh.boundingSphere as THREE.Sphere;
      this.#squares.push({ x: center.x, z: center.z, r: radius, mesh });
      this.group.add(mesh);
    }
  }

  /** How many can be cut properly from now on. It shows the next time they're picked. */
  set most(most: number) {
    this.#most = Math.min(most, this.#near.instanceMatrix.count);
  }

  /** Whether the near ones throw shadows. */
  set shade(on: boolean) {
    this.#near.castShadow = on;
  }

  /** Leaves out the ones that are cut properly, and lets the furthest rise out of the haze. */
  #faint(material: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
    const mat = material.clone();
    const usual = material.onBeforeCompile.bind(material);
    mat.onBeforeCompile = (shader, renderer) => {
      usual(shader, renderer);
      Object.assign(shader.uniforms, { uCut: this.#cut, uSeen: this.#seen });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform vec3 uCut, uSeen;${RISEN}`)
        .replace(
          '#include <project_vertex>',
          `vec2 standsAt = instanceMatrix[3].xz;
          transformed.y *= risen(distance(standsAt, uSeen.xy), uSeen.z);
          transformed *= step(uCut.z, distance(standsAt, uCut.xy));
          #include <project_vertex>`,
        );
    };
    mat.customProgramCacheKey = () => `${material.customProgramCacheKey()}-faint`;
    return mat;
  }

  /** Picks which are near enough to be cut properly, from a spot in the town. */
  pick(at: Spot, seenM: number): void {
    const rings = new Uint16Array(RINGS);
    const ring = (t: Pine): number => Math.floor(Math.hypot(t.x - at.x, t.z - at.z) / RING_M);
    // Counted into rings instead of sorted, since there are thousands, and from the car this comes round a
    // few times a second.
    for (const t of this.#trees) {
      const r = ring(t);
      if (r < RINGS) (rings[r] as number)++;
    }
    let to = 0;
    // Nor any so far off that they'd be rising out of the haze.
    const last = Math.min(RINGS, Math.floor((seenM * 0.75) / RING_M));
    for (let n = 0; to < last; to++) {
      n += rings[to] as number;
      if (n > this.#most) break;
    }
    let n = 0;
    for (const t of this.#trees) if (ring(t) < to) this.#near.setMatrixAt(n++, stands(t));
    this.#near.count = n;
    this.#near.instanceMatrix.needsUpdate = true;
    this.#cut.value.set(at.x, at.z, to * RING_M);
  }

  /** Where the eyes are in the town, and how far off the haze hides everything (m). */
  setEye({ x, z }: Spot, seenM: number): void {
    this.#seen.value.set(x, z, seenM);
    for (const s of this.#squares) s.mesh.visible = Math.hypot(s.x - x, s.z - z) < seenM + s.r;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

const stands = ({ x, y, z, h, turn }: Pine): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(UP, turn),
    new THREE.Vector3(h * 0.95, h, h * 0.95),
  );

/** One pine a metre tall, for all of them. */
function onePine(how: Finely): THREE.BufferGeometry {
  const p = new Pieces();
  pine(p, 1, 'far', 5, 6, how);
  return p.geometry();
}
