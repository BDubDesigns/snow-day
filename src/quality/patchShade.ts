import * as THREE from 'three';

/** A light's own way of working out what it can see, and where three.js keeps that. */
type Aimed = THREE.DirectionalLightShadow & { getFrustum: () => THREE.Frustum };

/** A little more than what's changed is drawn again all round (px), and more of the map than this isn't worth telling apart. */
const PAD_PX = 2;
const MOST = 0.45;

/**
 * Draws the shadows again only where something's changed. All of them is a couple of hundred thousand triangles, many
 * times a second while they dig, and a shovelful only changes a patch a few feet wide. What's in the patch comes out just
 * as it would in the whole.
 */
export class PatchShade {
  readonly #light: THREE.DirectionalLight;
  readonly #boxes: THREE.Box3[] = [];
  #whole = true;
  /** The part that's drawn this time, across the map and up it (-1 to 1). Null for all of it. */
  #part: { x0: number; x1: number; y0: number; y1: number } | null = null;

  constructor(light: THREE.DirectionalLight) {
    this.#light = light;
    const shadow = light.shadow as Aimed;
    const aim = shadow.updateMatrices.bind(shadow);
    const [crop, sees] = [new THREE.Matrix4(), new THREE.Matrix4()];
    // Called as it's drawn, right before three.js looks for what's in sight of the light.
    shadow.updateMatrices = (of: THREE.Light) => {
      aim(of);
      const p = this.#part;
      if (!p) return;
      const { camera } = shadow;
      crop.makeScale(2 / (p.x1 - p.x0), 2 / (p.y1 - p.y0), 1);
      crop.setPosition(-(p.x0 + p.x1) / (p.x1 - p.x0), -(p.y0 + p.y1) / (p.y1 - p.y0), 0);
      sees.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).premultiply(crop);
      shadow.getFrustum().setFromProjectionMatrix(sees, camera.coordinateSystem);
    };
  }

  /** Something's changed in there, and nothing has anywhere else. */
  part(box: THREE.Box3): void {
    this.#boxes.push(box);
  }

  /** There's some of it to be drawn again. */
  get due(): boolean {
    return this.#boxes.length > 0;
  }

  /** It's about to be drawn: all of it, or only what's changed. */
  ready(whole: boolean): void {
    const { shadow } = this.#light;
    const { map } = shadow;
    // One that's only now being made has nothing in it yet.
    this.#part = whole || this.#whole || !map ? null : this.#bounds(map.width, map.height);
    this.#whole = false;
    this.#boxes.length = 0;
    if (!map) return;
    map.scissorTest = this.#part !== null;
    if (!this.#part) return;
    const { x0, x1, y0, y1 } = this.#part;
    const at = (v: number, px: number): number => ((v + 1) / 2) * px;
    const [x, y] = [at(x0, map.width), at(y0, map.height)];
    map.scissor.set(x, y, at(x1, map.width) - x, at(y1, map.height) - y).round();
  }

  /** What holds all of them, out to whole dots, or null if that's most of the map. */
  #bounds(w: number, h: number): { x0: number; x1: number; y0: number; y1: number } | null {
    const all = new THREE.Box2();
    const at = new THREE.Vector3();
    const spot = new THREE.Vector2();
    for (const { min, max } of this.#boxes)
      for (let i = 0; i < 8; i++) {
        at.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
        at.applyMatrix4(this.#light.shadow.matrix);
        all.expandByPoint(spot.set(at.x, at.y));
      }
    const low = (v: number, px: number): number => Math.max(0, Math.floor(v * px) - PAD_PX);
    const high = (v: number, px: number): number => Math.min(px, Math.ceil(v * px) + PAD_PX);
    const [x0, x1] = [low(all.min.x, w), high(all.max.x, w)];
    const [y0, y1] = [low(all.min.y, h), high(all.max.y, h)];
    // Off the map altogether, so there's a dot of it to draw and that's all.
    if (x1 <= x0 || y1 <= y0) return { x0: -1, x1: -1 + 2 / w, y0: -1, y1: -1 + 2 / h };
    if ((x1 - x0) * (y1 - y0) > w * h * MOST) return null;
    const to = (v: number, px: number): number => (v / px) * 2 - 1;
    return { x0: to(x0, w), x1: to(x1, w), y0: to(y0, h), y1: to(y1, h) };
  }
}
