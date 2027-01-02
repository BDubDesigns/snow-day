import * as THREE from 'three';
import type { Spot } from '../../core/town';
import { RISEN } from '../haze';

// A lot of one thing, spread over the town. It's drawn a square at a time, so what's behind them or lost in the haze costs nothing,
// and only what's in the squares close by is drawn with everything that's on it.

/** How big the squares are (m), and how near to one they have to be for the better ones, and to go back again. */
const SQUARE_M = 88;
const NEAR_M = 20;
const BACK_M = 6;

/** Where the eyes are in the town, and how far they can see (m), for everything that rises out of the haze. */
export type Seen = { value: THREE.Vector3 };

/** The same as a material, but things drawn many at a time with it rise up out of the haze where that begins. */
export function rising(from: THREE.MeshLambertMaterial, seen: Seen): THREE.MeshLambertMaterial {
  const mat = from.clone();
  const usual = from.onBeforeCompile.bind(from);
  mat.onBeforeCompile = (shader, renderer) => {
    usual(shader, renderer);
    shader.uniforms['uSeen'] = seen;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uSeen;${RISEN}`)
      .replace(
        '#include <project_vertex>',
        `transformed.y *= risen(distance(instanceMatrix[3].xz, uSeen.xy), uSeen.z);
        #include <project_vertex>`,
      );
  };
  mat.customProgramCacheKey = () => `${from.customProgramCacheKey()}-rising`;
  return mat;
}

const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0);

interface Square extends Spot {
  /** How far out from its middle any of them is (m). */
  r: number;
  mesh: THREE.InstancedMesh;
  near: boolean;
}

interface Where {
  mesh: THREE.InstancedMesh;
  n: number;
}

export class Strewn {
  readonly group = new THREE.Group();
  readonly #squares: Square[] = [];
  /** Which mesh each of them is in, and where in that. */
  readonly #where: Where[] = [];
  readonly #at: readonly THREE.Matrix4[];
  readonly #fine: THREE.BufferGeometry;
  readonly #plain: THREE.BufferGeometry;
  shade = false;

  constructor(
    at: readonly THREE.Matrix4[],
    fine: THREE.BufferGeometry,
    plain: THREE.BufferGeometry,
    material: THREE.Material,
  ) {
    this.#at = at;
    this.#fine = fine;
    this.#plain = plain;
    const squares = new Map<string, number[]>();
    at.forEach(({ elements: e }, i) => {
      const key = [e[12], e[14]].map((v) => Math.floor(v / SQUARE_M)).join();
      const all = squares.get(key) ?? [];
      squares.set(key, all);
      all.push(i);
    });
    for (const all of squares.values()) {
      const mesh = new THREE.InstancedMesh(plain, material, all.length);
      all.forEach((i, n) => {
        mesh.setMatrixAt(n, at[i] as THREE.Matrix4);
        this.#where[i] = { mesh, n };
      });
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      const { center, radius } = mesh.boundingSphere as THREE.Sphere;
      this.#squares.push({ x: center.x, z: center.z, r: radius, mesh, near: false });
      this.group.add(mesh);
    }
  }

  /** Takes one away, or puts it back. */
  show(i: number, on: boolean): void {
    const { mesh, n } = this.#where[i] as Where;
    mesh.setMatrixAt(n, on ? (this.#at[i] as THREE.Matrix4) : NOTHING);
    mesh.instanceMatrix.addUpdateRange(n * 16, 16);
    mesh.instanceMatrix.needsUpdate = true;
  }

  seenFrom({ x, z }: Spot, seenM: number): void {
    for (const s of this.#squares) {
      const off = Math.hypot(s.x - x, s.z - z) - s.r;
      s.mesh.visible = off < seenM;
      const near = off < NEAR_M + (s.near ? BACK_M : 0);
      s.mesh.castShadow = near || (this.shade && off < seenM);
      if (near === s.near) continue;
      s.near = near;
      s.mesh.geometry = near ? this.#fine : this.#plain;
    }
  }
}
