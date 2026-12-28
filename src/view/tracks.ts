import * as THREE from 'three';

/** How many prints there are before the oldest goes. */
const MOST = 160;
/** A boot's print, across and along (m). */
const BOOT = { w: 0.13, d: 0.31 };

/**
 * Bootprints out between the yards, where the snow's only a picture and can't be trodden down. They're in
 * the town's own metres, each a soft dark hollow lying on the snow.
 */
export class Tracks {
  readonly mesh: THREE.InstancedMesh;
  #next = 0;
  readonly #put = new THREE.Matrix4();
  readonly #turn = new THREE.Quaternion();

  constructor() {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x5d7299,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vOn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = position.xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vOn;')
        .replace(
          '#include <color_fragment>',
          // A sole and a heel, with a little left between them.
          `float heel = length((vOn - vec2(0., .32)) / vec2(.36, .17));
          float sole = length((vOn - vec2(0., -.14)) / vec2(.46, .33));
          diffuseColor.a = .5 * smoothstep(1., .55, min(heel, sole));
          if (diffuseColor.a < .02) discard;`,
        );
    };
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      mat,
      MOST,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** One more, going this way round (radians, 0 is north). */
  add(at: { x: number; y: number; z: number }, yaw: number): void {
    this.#put.compose(
      new THREE.Vector3(at.x, at.y + 0.012, at.z),
      this.#turn.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw),
      new THREE.Vector3(BOOT.w, 1, BOOT.d),
    );
    this.mesh.setMatrixAt(this.#next, this.#put);
    this.mesh.count = Math.max(this.mesh.count, this.#next + 1);
    this.#next = (this.#next + 1) % MOST;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.mesh.count = this.#next = 0;
  }
}
