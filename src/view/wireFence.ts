import * as THREE from 'three';
import { Bumps } from '../core/ground';
import { Rng } from '../core/rng';
import type { Box } from '../data';
import { type Pieces, WHITE } from './propKit';

// A low chain-link fence: steel posts, a rail along the top, and wire woven between them. The wire is one
// flat sheet that the shader cuts the holes in, so a whole street of it costs next to nothing.

const STEEL = 0x8b9298;
const RUST = 0x7d5a49;

/** How wide one diamond of the wire is, and how thick the wire (m). */
const DIAMOND_M = 0.078;
const WIRE_M = 0.0042;
/** The wire stops this far under the top rail (m). */
const UNDER_M = 0.02;

/** The sheets of wire, in one mesh. */
export class Wire {
  readonly #pos: number[] = [];
  readonly #uv: number[] = [];
  readonly #norm: number[] = [];
  readonly #index: number[] = [];

  /** An upright sheet from one spot on the ground to another. */
  sheet(a: THREE.Vector3, b: THREE.Vector3, high: number): void {
    const k = this.#pos.length / 3;
    const long = a.distanceTo(b);
    const out = b
      .clone()
      .sub(a)
      .normalize()
      .cross(new THREE.Vector3(0, 1, 0));
    for (const [at, u] of [
      [a, 0],
      [b, long],
    ] as const)
      for (const v of [0, high]) {
        this.#pos.push(at.x, at.y + v, at.z);
        this.#uv.push(u, v);
        this.#norm.push(out.x, out.y, out.z);
      }
    this.#index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }

  geometry(): THREE.BufferGeometry | undefined {
    if (!this.#index.length) return undefined;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.#pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.#norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.#uv, 2));
    g.setIndex(this.#index);
    return g;
  }
}

/** Wire with holes in it, and the clumps of snow that stuck there. Far off, both ease into a thin haze. */
export function wireMaterial(noise: THREE.Texture): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color: 0x99a0a6,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uNoise'] = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec2 vAt; uniform sampler2D uNoise;
        /** How much of a pixel one set of slanting wires covers. */
        float strands(float run) {
          const float w = ${(WIRE_M / DIAMOND_M).toFixed(4)};
          float px = max(fwidth(run), .02);
          float a = run - .5 * px; float b = run + .5 * px;
          float upTo = floor(b) * w + min(fract(b), w);
          return clamp((upTo - floor(a) * w - min(fract(a), w)) / px, 0., 1.);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          vec2 d = vAt / ${DIAMOND_M.toFixed(4)};
          float wire = 1. - (1. - strands(d.x + d.y * .92)) * (1. - strands(d.x - d.y * .92));
          // What stuck fills whole diamonds: most of them low down, and here and there above.
          vec2 cell = vec2(floor(d.x + d.y * .92), floor(d.x - d.y * .92));
          float each = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5);
          float patchy = texture2D(uNoise, vAt * vec2(.21, .5)).r;
          float stuck = step(each * .55 + vAt.y * .95, patchy * 1.05 - .16);
          float far = smoothstep(.25, .7, fwidth(d.x));
          stuck = mix(stuck, clamp((patchy * 1.05 - .16 - vAt.y * .95) / .55, 0., 1.), far) * .9;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .95, 1.), stuck);
          diffuseColor.a = max(wire, stuck);
          if (diffuseColor.a < .01) discard;
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'wire';
  return mat;
}

/** One post, with a cap on it and a tuft of snow on that. */
function post(p: Pieces, x: number, h: number, r: number): void {
  p.post(r, r, h, { colour: STEEL, at: [x, h / 2, 0] }, 9);
  p.ball(r * 1.25, { colour: STEEL, at: [x, h, 0], scale: [1, 0.7, 1] }, 9);
  p.ball(r * 1.35, { colour: WHITE, at: [x, h + r * 0.75, 0], scale: [1, 0.85, 1] }, 9);
}

/** Snow lying along a rail in a thin ridge, broken off here and there. */
function ridge(p: Pieces, x0: number, x1: number, y: number, bumps: Bumps): void {
  const across = 5;
  const n = Math.max(2, Math.round((x1 - x0) / 0.12));
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const ends = Math.min(1, i / 1.5, (n - i) / 1.5);
    const thick =
      ends * Math.max(0, 0.034 + 0.03 * bumps.at(x * 1.3, 3) + 0.012 * bumps.at(x * 5, 9));
    for (let j = 0; j <= across; j++) {
      const a = (j / across - 0.5) * Math.PI;
      pos.push(x, y + Math.cos(a) * thick - 0.004, Math.sin(a) * Math.min(0.024, thick * 0.8));
    }
  }
  const w = across + 1;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < across; j++) {
      const k = i * w + j;
      index.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  p.add(g, { colour: WHITE });
}

/** A length of it along local x, with its middle at the origin. */
export function wireFence(p: Pieces, wire: Wire, box: Box): void {
  const long = Math.max(box.w, box.d);
  const { h } = box;
  const bumps = new Bumps(`wire${box.x}`);
  const gaps = Math.max(1, Math.round(long / 2.6));
  const rail = h - 0.03;
  for (let i = 0; i <= gaps; i++)
    post(p, -long / 2 + (i * long) / gaps, h, i % gaps ? 0.024 : 0.034);
  p.add(new THREE.CylinderGeometry(0.018, 0.018, long, 7), {
    // Steel, gone to rust along one stretch.
    colour: box.x > 0 && box.w > box.d ? RUST : STEEL,
    at: [0, rail, 0],
    turn: [0, 0, Math.PI / 2],
  });
  for (let i = 0; i < gaps; i++) {
    const [a, b] = [i, i + 1].map((n) => -long / 2 + (n * long) / gaps) as [number, number];
    ridge(p, a + 0.03, b - 0.03, rail + 0.016, bumps);
  }
  const at = (x: number): THREE.Vector3 => new THREE.Vector3(x, 0, 0.026).applyMatrix4(p.frame);
  wire.sheet(at(-long / 2), at(long / 2), rail - UNDER_M);
}

/** Its gate, hung on local x = 0 and running along +x: a frame of pipe with the same wire in it. */
export function wireGate(p: Pieces, wire: Wire, wide: number, h: number): void {
  const r = 0.017;
  const [low, top] = [0.1, h - 0.05];
  const o = { colour: STEEL };
  for (const x of [0.03, wide - 0.03])
    p.post(r, r, top - low, { ...o, at: [x, (top + low) / 2, 0] }, 7);
  for (const y of [low, top])
    p.add(new THREE.CylinderGeometry(r, r, wide - 0.06, 7), {
      ...o,
      at: [wide / 2, y, 0],
      turn: [0, 0, Math.PI / 2],
    });
  // The latch.
  p.box(0.09, 0.035, 0.05, { colour: 0x6d747a, at: [wide - 0.02, h * 0.62, 0] });
  ridge(p, 0.05, wide - 0.05, top + 0.015, new Bumps(new Rng('gate').next().toString()));
  const at = (x: number): THREE.Vector3 => new THREE.Vector3(x, low, 0).applyMatrix4(p.frame);
  wire.sheet(at(0.04), at(wide - 0.04), top - low);
}
