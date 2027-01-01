import * as THREE from 'three';

/** One side of one layer of a picture, yet to be worked out. */
interface Side {
  target: THREE.WebGLCubeRenderTarget;
  lod: number;
  side: number;
  material: THREE.ShaderMaterial;
  values: [string, unknown][];
  /** How many times it looks something up, over all its dots. */
  looks: number;
}

/** What three.js's own has inside. Its version is pinned, and tests/taker.test.ts checks that this is still how it is. */
interface Insides {
  _renderCube: (
    target: THREE.WebGLCubeRenderTarget,
    lod: number,
    material: THREE.ShaderMaterial,
  ) => void;
  _cubeCamera: THREE.CubeCamera;
  _boxMesh: THREE.Mesh;
}

/** How many times each of its shaders looks something up for a single dot. */
const LOOKS: Record<string, number> = {
  PMREMGGXConvolution: 256,
  PMREMGGXIntegration: 768,
  PMREMSphericalGaussianBlur: 20,
};
/** As many of those as there's room for in a frame. All of a picture is about 55 million: far more than a frame of the game. */
const ROOM = 4.4e6;

/**
 * Takes the blurred pictures that shiny things reflect, a little of one every frame. three.js does all of one at once, and
 * on a phone that holds the game up for a good part of a second. What comes out is the same to the dot.
 */
export class Taker {
  readonly #renderer: THREE.WebGLRenderer;
  readonly #own: THREE.PMREMGenerator;
  readonly #in: Insides;
  #left: Side[] = [];
  #later = false;

  constructor(renderer: THREE.WebGLRenderer) {
    this.#renderer = renderer;
    this.#own = new THREE.PMREMGenerator(renderer);
    this.#in = this.#own as unknown as Insides;
    const atOnce = this.#in._renderCube.bind(this.#own);
    this.#in._renderCube = (target, lod, material) => {
      if (!this.#later) {
        atOnce(target, lod, material);
        return;
      }
      const values = Object.entries(material.uniforms).map(
        ([name, { value }]): [string, unknown] => [name, value],
      );
      const sharp = material.uniforms['roughness']?.value === 0;
      const looks = (sharp ? 1 : (LOOKS[material.name] ?? 1)) * (target.width >> lod) ** 2;
      for (let side = 0; side < 6; side++)
        this.#left.push({ target, lod, side, material, values, looks });
    };
  }

  /** Something's still being worked out. */
  get busy(): boolean {
    return this.#left.length > 0;
  }

  /** Takes one right now, all of it. */
  now<T>(take: (own: THREE.PMREMGenerator) => T): T {
    this.finish();
    return take(this.#own);
  }

  /** Starts on one. What it gives back isn't there to be seen till it's no longer `busy`. */
  begin<T>(take: (own: THREE.PMREMGenerator) => T): T {
    this.finish();
    this.#later = true;
    try {
      return take(this.#own);
    } finally {
      this.#later = false;
    }
  }

  /** Gets on with it, for a frame. A slow one has room for more than one share. */
  work(shares = 1): void {
    const room = ROOM * shares;
    let used = 0;
    for (let next = this.#left[0]; next; next = this.#left[0]) {
      if (used > 0 && used + next.looks > room) return;
      this.#left.shift();
      used += next.looks;
      this.#take(next);
    }
  }

  /** Gets it done. */
  finish(): void {
    if (this.busy) this.work(Infinity);
  }

  #take({ target, lod, side, material, values }: Side): void {
    const r = this.#renderer;
    const { _cubeCamera: cam, _boxMesh: box } = this.#in;
    if (cam.coordinateSystem !== r.coordinateSystem) {
      cam.coordinateSystem = r.coordinateSystem;
      cam.updateCoordinateSystem();
    }
    for (const [name, value] of values)
      (material.uniforms[name] as THREE.IUniform<unknown>).value = value;
    box.material = material;
    const px = target.width >> lod;
    target.viewport.set(0, 0, px, px);
    const [was, face, level] = [
      r.getRenderTarget(),
      r.getActiveCubeFace(),
      r.getActiveMipmapLevel(),
    ];
    // Its smaller copies are made from all six sides, so they wait for the last of them.
    const { texture } = target;
    const auto = texture.mipmapsAutoUpdate;
    texture.mipmapsAutoUpdate = auto && side === 5;
    r.setRenderTarget(target, side, lod);
    r.render(box, cam.children[side] as THREE.PerspectiveCamera);
    texture.mipmapsAutoUpdate = auto;
    r.setRenderTarget(was, face, level);
    target.viewport.set(0, 0, target.width, target.height);
  }
}
