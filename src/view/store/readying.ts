import * as THREE from 'three';
import type { Tier, WareId } from '../../data';
import type { Taker } from '../../quality/taker';

/** What a room is drawn with that isn't its own. */
export interface Uses {
  renderer: THREE.WebGLRenderer;
  taker: Taker;
  noise: THREE.Texture;
  tier: Tier;
  /** A shovel's own shape, if it's been made already. */
  shovel: (id: WareId) => THREE.BufferGeometry | undefined;
  /** Eyes like theirs, to get everything ready for. */
  camera: THREE.Camera;
}

/** How big a picture of the room its shiny things reflect (px). The yards' own are the same, so nothing's made twice. */
const ENV_PX = 256;

/** Gets a room indoors ready to be seen, a sliver at a time: whatever draws it, and what its shiny things reflect. */
export class Readying {
  readonly #uses: Uses;
  readonly #room: THREE.Scene;
  readonly #glass: THREE.Scene;
  /** They're at the door already, so nothing's to wait for anything. */
  rushed = false;

  constructor(uses: Uses, room: THREE.Scene, glass: THREE.Scene) {
    this.#uses = uses;
    this.#room = room;
    this.#glass = glass;
  }

  /** Has these reflect the room, as it's seen from a spot in the middle of it. */
  *mirror(
    shiny: readonly THREE.MeshStandardMaterial[],
    from: readonly [number, number, number],
  ): Generator<'wait' | undefined> {
    const { renderer, taker } = this.#uses;
    const scene = this.#room;
    // What shines reflects the room itself: a tiny picture of it from head height, taken once. The first one's
    // black, so everything's made ready for one that size before there is one.
    yield* this.#turn();
    taker.now((own) => {
      own.compileCubemapShader();
    });
    yield;
    yield* this.#turn();
    const black = taker.begin((own) =>
      own.fromScene(new THREE.Scene(), 0, 0.1, 1, { size: ENV_PX }),
    );
    yield* this.#turn();
    for (const m of shiny) m.envMap = black.texture;
    yield;
    // Out past the glass there's only pale daylight, for that.
    scene.background = new THREE.Color(0xc9d9ea);
    const round = new THREE.WebGLCubeRenderTarget(ENV_PX, { type: THREE.HalfFloatType });
    yield* this.#warm(round);
    const cube = new THREE.CubeCamera(0.05, 30, round);
    cube.position.set(...from);
    cube.coordinateSystem = renderer.coordinateSystem;
    cube.updateCoordinateSystem();
    cube.updateMatrixWorld();
    for (let i = 0; i < 6; i++) {
      this.#into(round, i, scene, cube.children[i] as THREE.PerspectiveCamera);
      yield;
    }
    yield* this.#turn();
    const env = taker.begin((own) => own.fromCubemap(round.texture));
    yield* this.#turn();
    for (const m of shiny) m.envMap = env.texture;
    // From here on what's past the glass is the real thing, and it's drawn over whatever was there.
    scene.background = null;
    black.dispose();
    round.dispose();
  }

  /** Waits for the picture that's being taken, this one or another. */
  *#turn(): Generator<'wait' | undefined> {
    const { taker } = this.#uses;
    const hurry = (): boolean => this.rushed;
    while (taker.busy && !hurry()) yield 'wait';
    taker.finish();
  }

  /**
   * Whatever draws it is made ready now, and sent over a piece at a time, or the first sight of it would hold
   * everything up.
   */
  *#warm(round: THREE.WebGLCubeRenderTarget): Generator<'wait' | undefined> {
    // Asked again each time, since they can turn up at the door while it's waiting.
    const hurry = (): boolean => this.rushed;
    if (hurry()) return;
    const { renderer, camera } = this.#uses;
    const parts = [...this.#room.children, ...this.#glass.children].filter(
      (o) => o instanceof THREE.Mesh,
    );
    // It's drawn onto the screen, and into the picture that its shiny things reflect.
    for (const target of [round, null]) {
      const drawn = { ready: false };
      const all: Promise<unknown>[] = [];
      for (const part of parts) {
        const was = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        all.push(renderer.compileAsync(part, camera, this.#room));
        renderer.setRenderTarget(was);
        yield;
      }
      void Promise.all(all).then(() => {
        drawn.ready = true;
      });
      while (!drawn.ready && !hurry()) yield 'wait';
    }
    const eye = new THREE.PerspectiveCamera(150, 1, 0.05, 40);
    eye.position.set(0, 2, 0);
    for (const part of parts) {
      for (const p of parts) p.visible = p === part;
      const { frustumCulled } = part;
      part.frustumCulled = false;
      this.#into(round, 0, this.#room, eye);
      part.frustumCulled = frustumCulled;
      for (const p of parts) p.visible = true;
      yield;
    }
  }

  /** Paints it into one side of a picture, shadows and all, and leaves the renderer as it was. */
  #into(
    round: THREE.WebGLCubeRenderTarget,
    side: number,
    scene: THREE.Scene,
    from: THREE.Camera,
  ): void {
    const { renderer } = this.#uses;
    const was = renderer.getRenderTarget();
    const { needsUpdate } = renderer.shadowMap;
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(round, side);
    renderer.render(scene, from);
    renderer.setRenderTarget(was);
    renderer.shadowMap.needsUpdate = needsUpdate;
  }
}
