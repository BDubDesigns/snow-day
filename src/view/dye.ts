import * as THREE from 'three';
import type { Gps } from '../core/gps';
import type { GameData } from '../data';
import type { High } from './ruts';

/** It lies this much over the snow (m). */
const OVER_M = 0.02;
/** How many spots along it are looked at again each frame, for snow that's been moved since. */
const EACH = 4;
/** How many spots back along it the nearest one to the car may be, or on (they're only counted now and then). */
const NEAR = 6;

/**
 * The way to wherever they're off to, on the road itself. It's sprayed on, like the dye that marks out a ski run: it
 * tints the snow it's on, so it's in the light and the shadows that are there already. On top of that goes a little light
 * of its own, which nobody can see by day, and which keeps it green once the snow's too dark for a tint to show.
 * In the town's own metres.
 */
export class Dye {
  readonly mesh = new THREE.Group();
  readonly #data: GameData['gps'];
  readonly #pos: THREE.BufferAttribute;
  readonly #on: THREE.BufferAttribute;
  readonly #many: number;
  readonly #uniforms: Record<
    'uAt' | 'uNoise' | 'uDye' | 'uEnds' | 'uDash' | 'uGlow',
    THREE.IUniform
  >;
  /** How far over to the left of the way there it lies (m). */
  readonly #leftM: number;
  /** The line it was laid from, which spot on that it starts with, and how high the snow was at each side of each. */
  #path: Gps['path'] | null = null;
  #from = -1;
  #high = new Float32Array(0);
  #again = 0;

  /** The job's, or the one to somewhere they've picked `own`. */
  constructor({ gps }: GameData, noise: THREE.Texture, own = false) {
    this.#data = gps;
    const { strong, aheadM, fadeM, fromM } = gps.dye;
    const { colour, glow } = own ? gps.dye.own : gps.dye;
    this.#leftM = own ? gps.dye.own.leftM : 0;
    this.#many = Math.ceil(aheadM / gps.stepM) + NEAR + 2;
    const geo = new THREE.BufferGeometry();
    this.#pos = new THREE.BufferAttribute(new Float32Array(this.#many * 6), 3);
    this.#on = new THREE.BufferAttribute(new Float32Array(this.#many * 4), 2);
    for (const a of [this.#pos, this.#on]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.#pos);
    geo.setAttribute('aOn', this.#on);
    const index: number[] = [];
    for (let i = 0; i < this.#many - 1; i++) {
      const k = i * 2;
      index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    geo.setIndex(index);
    this.#uniforms = {
      uAt: { value: 0 },
      uNoise: { value: noise },
      uDye: { value: new THREE.Vector4(...new THREE.Color(colour).toArray(), strong) },
      uEnds: { value: new THREE.Vector3(fromM, aheadM, fadeM) },
      // Not in dashes at all is one that never ends.
      uDash: { value: own ? gps.dye.own.dashM : 0 },
      uGlow: { value: glow },
    };
    const mat = (tints: boolean): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        uniforms: this.#uniforms,
        vertexShader: `attribute vec2 aOn; varying vec2 vOn; varying vec2 vSpot;
        void main() {
          vOn = aOn; vSpot = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
        fragmentShader: `varying vec2 vOn; varying vec2 vSpot;
        uniform float uAt; uniform sampler2D uNoise; uniform vec4 uDye; uniform vec3 uEnds;
        uniform float uDash; uniform float uGlow;
        void main() {
          float ahead = vOn.y - uAt;
          // Sprayed by hand: thick down the middle, speckled out at the sides, and never quite even.
          float rough = texture2D(uNoise, vSpot * .9).a - .5;
          float fine = texture2D(uNoise, vSpot * 5.3).b - .5;
          float a = smoothstep(1., .25, abs(vOn.x) + rough * .45 + fine * .6);
          a *= clamp(.92 + rough * .5 + fine * .3, 0., 1.);
          a *= smoothstep(uEnds.x - 1., uEnds.x + 3., ahead);
          a *= 1. - smoothstep(uEnds.y - uEnds.z, uEnds.y, ahead);
          // Two parts of each dash are paint, and one's bare.
          if (uDash > 0.) a *= 1. - smoothstep(.62, .7, abs(fract(vOn.y / uDash) * 2. - 1.) + fine * .1);
          if (a < .01) discard;
          ${
            tints
              ? 'gl_FragColor = vec4(mix(vec3(1.), uDye.rgb, a * uDye.a), 1.);'
              : 'gl_FragColor = vec4(uDye.rgb * a * uGlow, 1.);'
          }
          #include <colorspace_fragment>
        }`,
        blending: tints ? THREE.MultiplyBlending : THREE.AdditiveBlending,
        premultipliedAlpha: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
      });
    for (const tints of [true, false]) {
      const mesh = new THREE.Mesh(geo, mat(tints));
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.mesh.add(mesh);
    }
    this.mesh.visible = false;
  }

  /** What it's sprayed on in from now on. */
  set colour(colour: number) {
    if (colour === this.#colour) return;
    this.#colour = colour;
    const { r, g, b } = new THREE.Color(colour);
    const dye = this.#uniforms.uDye.value as THREE.Vector4;
    dye.set(r, g, b, dye.w);
  }
  #colour: number | null = null;

  /** It stops this far short of where it goes (m), where there's something else sprayed on the road. */
  shortM = 0;

  /** One frame: down on the road ahead of a car that's here, or taken up. */
  lay(gps: Gps | null, car: { x: number; z: number }, lies: High): void {
    const { path = [], at = 0 } = gps ?? {};
    this.mesh.visible = path.length > 1;
    if (!this.mesh.visible) {
      this.#path = null;
      return;
    }
    const { stepM } = this.#data;
    if (path !== this.#path) {
      this.#path = path;
      this.#from = -1;
      this.#high = new Float32Array(path.length * 2).fill(NaN);
    }
    // Which spot they've got to only changes now and then, and the ends of it have to keep up with every frame.
    let best = { s: at, m: Infinity };
    for (let n = Math.max(0, at - NEAR); n < Math.min(path.length - 1, at + NEAR); n++) {
      const [a, b] = [path[n], path[n + 1]] as [{ x: number; z: number }, { x: number; z: number }];
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const long = Math.max(1e-6, dx * dx + dz * dz);
      const t = Math.min(1, Math.max(0, ((car.x - a.x) * dx + (car.z - a.z) * dz) / long));
      const m = Math.hypot(a.x + dx * t - car.x, a.z + dz * t - car.z);
      if (m < best.m) best = { s: n + t, m };
    }
    this.#uniforms.uAt.value = best.s * stepM;
    const from = Math.max(0, at - NEAR);
    this.#look(from, lies);
    if (from === this.#from) return;
    this.#from = from;
    for (let i = 0; i < this.#many; i++) this.#put(i, lies);
    this.#pos.needsUpdate = this.#on.needsUpdate = true;
  }

  /** Looks at a few spots again each frame. Somebody may have plowed the road since it was laid. */
  #look(from: number, lies: High): void {
    if (from !== this.#from) return;
    for (let k = 0; k < EACH; k++) {
      const i = this.#again;
      this.#again = (i + 1) % this.#many;
      const n = from + i;
      const was = this.#high[n * 2];
      if (was === undefined || Number.isNaN(was)) continue;
      this.#high[n * 2] = this.#high[n * 2 + 1] = NaN;
      this.#put(i, lies);
      if (Math.abs((this.#high[n * 2] as number) - was) > 0.004) this.#pos.needsUpdate = true;
    }
  }

  /** The two sides of it at one spot. Past the end it's all in the one place, so nothing's drawn. */
  #put(i: number, lies: High): void {
    const path = this.#path ?? [];
    const last = Math.max(0, path.length - 1 - Math.round(this.shortM / this.#data.stepM));
    const n = Math.min(last, this.#from + i);
    const [p, a, b] = [path[n], path[Math.max(0, n - 1)], path[Math.min(last, n + 1)]];
    if (!p || !a || !b) return;
    const long = Math.max(1e-6, Math.hypot(b.x - a.x, b.z - a.z));
    const half = this.#data.dye.wideM / 2;
    // Out to the right of it.
    const [rx, rz] = [-(b.z - a.z) / long, (b.x - a.x) / long];
    for (const side of [0, 1]) {
      const over = (side ? half : -half) - this.#leftM;
      const [x, z] = [p.x + rx * over, p.z + rz * over];
      if (Number.isNaN(this.#high[n * 2 + side])) this.#high[n * 2 + side] = lies(x, z);
      const k = i * 2 + side;
      this.#pos.setXYZ(k, x, (this.#high[n * 2 + side] as number) + OVER_M, z);
      this.#on.setXY(k, side ? 1 : -1, n * this.#data.stepM);
    }
  }
}
