import * as THREE from 'three';
import type { Look } from '../data';

/** The flag's size (m) and colours. */
const FLAG = { long: 1.85, tall: 1.05, red: 0xb22a35, white: 0xf0f1f2, blue: 0x2a3a68 };

/** Where a flag is tied on: the top corner of it, beside its pole. */
export interface Hoist {
  x: number;
  y: number;
  z: number;
  /** How far it is from the middle of the pole to the cloth (m). */
  r: number;
}

/** The breeze: how far the ripples have run along the cloth, how hard it's blowing (0 to 1), and which way. */
export interface Breeze {
  phase: number;
  gust: number;
  heading: number;
}

/**
 * The breeze at some moment. It comes and goes over a few seconds and swings about a little, always
 * smoothly. Ripples run faster in a gust, so their place adds up from the last moment.
 */
export function blow(was: Breeze, seconds: number, dt: number, wind: Look['wind']): Breeze {
  const t = seconds / wind.gustS;
  const gust = 0.5 + 0.27 * Math.sin(t * 6.283) + 0.23 * Math.sin(t * 14.9 + 1.3);
  const swing = Math.sin(t * 4.1 + 0.6) * 0.65 + Math.sin(t * 9.7) * 0.35;
  return {
    phase: (was.phase + dt * wind.ripplesPerS * 6.283 * (0.7 + 0.6 * gust)) % (6.283 * 100),
    gust,
    heading: ((wind.headingDeg + wind.swingDeg * swing) * Math.PI) / 180,
  };
}

/**
 * Where a spot on the cloth is, `u` along it from the pole and `v` down it, with ripples running out to
 * the loose end and getting bigger on the way. In a lull it sags. In a gust it lies out nearly flat.
 */
const CLOTH = /* glsl */ `
uniform vec3 uBreeze;
vec3 clothAt(vec2 at) {
  float u = at.x, v = at.y;
  float run = uBreeze.x, gust = uBreeze.y;
  float loose = pow(max(u, 0.), .75);
  float wave = sin(u * 7.4 - run + v * 1.5) * mix(.17, .11, gust)
    + sin(u * 13.7 - run * 1.73 - v * 2.6 + .8) * mix(.035, .055, gust);
  float along = u * ${FLAG.long.toFixed(2)} * (1. - mix(.2, .07, gust) * u);
  float down = v * ${FLAG.tall.toFixed(2)} + mix(.72, .2, gust) * pow(max(u, 0.), 1.6)
    + .035 * loose * sin(u * 6. - run * .9 + v * 2.);
  // The bottom corner curls in under it when there's little wind.
  along -= v * u * mix(.22, .04, gust);
  float side = loose * wave;
  float c = cos(uBreeze.z), s = sin(uBreeze.z);
  return vec3(along * c - side * s, -down, along * s + side * c);
}`;

const PLACE = /* glsl */ `
vec3 eastward = clothAt(aCloth.xy + vec2(.01, 0.)) - clothAt(aCloth.xy - vec2(.01, 0.));
vec3 downward = clothAt(aCloth.xy + vec2(0., .02)) - clothAt(aCloth.xy - vec2(0., .02));
vec3 outward = normalize(cross(downward, eastward));`;

/** One piece of cloth as flat strips, `at` how far along and down it each corner is, and how far off its face. */
function cloth(): { at: number[]; colours: number[]; index: number[] } {
  const at: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  const patch = (
    u0: number,
    u1: number,
    v0: number,
    v1: number,
    colour: number,
    off = 0,
    n = Math.max(1, Math.round((u1 - u0) * 26)),
  ): void => {
    c.set(colour);
    const base = at.length / 3;
    for (let i = 0; i <= n; i++)
      for (const v of [v0, v1]) {
        at.push(u0 + ((u1 - u0) * i) / n, v, off);
        colours.push(c.r, c.g, c.b);
      }
    for (let i = 0; i < n; i++) {
      const k = base + i * 2;
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  };
  const canton = 0.4;
  for (let i = 0; i < 13; i++)
    patch(i < 7 ? canton : 0, 1, i / 13, (i + 1) / 13, i % 2 ? FLAG.white : FLAG.red);
  // In rows as well, so it bends as finely as the stars on it do.
  for (let i = 0; i < 7; i++) patch(0, canton, i / 13, (i + 1) / 13, FLAG.blue);
  for (let row = 0; row < 9; row++)
    for (let i = 0; i < (row % 2 ? 5 : 6); i++) {
      const u = ((i + (row % 2 ? 1 : 0.5)) / 6) * canton;
      const v = ((row + 0.7) / 9.4) * (7 / 13);
      // Sewn on both sides.
      for (const off of [0.006, -0.006])
        patch(u - 0.009, u + 0.009, v - 0.014, v + 0.014, FLAG.white, off, 1);
    }
  return { at, colours, index };
}

/** The flags in a yard and across the road from it, all in the same breeze. One mesh, moved on the graphics chip. */
export class Flags {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  readonly #breeze = { value: new THREE.Vector3() };
  readonly #wind: Look['wind'];
  #now: Breeze = { phase: 0, gust: 0.5, heading: 0 };
  #seconds = 0;

  constructor(hoists: readonly Hoist[], wind: Look['wind']) {
    this.#wind = wind;
    const one = cloth();
    const n = one.at.length / 3;
    const pos: number[] = [];
    const at: number[] = [];
    const colours: number[] = [];
    const index: number[] = [];
    hoists.forEach(({ x, y, z, r }, h) => {
      for (let i = 0; i < n; i++) {
        pos.push(x, y, z);
        at.push(...one.at.slice(i * 3, i * 3 + 3), r);
      }
      colours.push(...one.colours);
      index.push(...one.index.map((k) => k + h * n));
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).fill(1), 3));
    geo.setAttribute('aCloth', new THREE.Float32BufferAttribute(at, 4));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geo.setIndex(index);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    // Its own shadow stays as it is in a steady breeze: drawing every shadow again for it costs too much.
    const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    const steady = { value: new THREE.Vector3(1.2, 0.6, (wind.headingDeg * Math.PI) / 180) };
    for (const [m, breeze] of [
      [mat, this.#breeze],
      [depth, steady],
    ] as const)
      m.onBeforeCompile = (shader: { uniforms: object; vertexShader: string }) => {
        Object.assign(shader.uniforms, { uBreeze: breeze });
        const lit = m === mat;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nattribute vec4 aCloth;${CLOTH}`)
          .replace('#include <beginnormal_vertex>', `${PLACE}\nvec3 objectNormal = outward;`)
          .replace(
            '#include <begin_vertex>',
            `${lit ? '' : PLACE}
            vec3 transformed = position + clothAt(aCloth.xy) + outward * aCloth.z
              + aCloth.w * vec3(cos(uBreeze.z), 0., sin(uBreeze.z));`,
          );
      };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.customDepthMaterial = depth;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    // three.js only knows where the poles are.
    this.mesh.frustumCulled = false;
    this.update(0);
  }

  update(dt: number): void {
    this.#seconds += dt;
    this.#now = blow(this.#now, this.#seconds, dt, this.#wind);
    this.#breeze.value.set(this.#now.phase, this.#now.gust, this.#now.heading);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.customDepthMaterial?.dispose();
  }
}
