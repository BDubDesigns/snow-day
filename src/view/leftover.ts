import * as THREE from 'three';
import type { Left } from '../core/job';

/** The most places it'll light at once: the legs of a walk, or a driveway and the way out of it. */
const MOST = 8;
/** How close together its points are (m), and how much of anything counts as in the way of it (m). */
const EVERY_M = 0.1;
const CLEAR_OF_M = 0.16;

/** What the snow's own shader and the one for behind things share: whether a spot still wants clearing. */
export const LEFT_PARTS = /* glsl */ `
uniform vec4 uLeft[${MOST}]; uniform float uLeftOver[${MOST}]; uniform vec3 uLeftCol; uniform float uLeftOn;
uniform vec4 uCarAt; uniform sampler2D uCold;
float leftAt(vec2 at, float deep, vec2 uv, float icy) {
  // Under the car nobody's looking.
  vec2 byCar = abs(at - uCarAt.xy) - uCarAt.zw;
  if (max(byCar.x, byCar.y) < 0.) return 0.;
  vec4 cold = icy > .5 ? texture2D(uCold, uv) : vec4(0.);
  float most = 0.;
  for (int i = 0; i < ${MOST}; i++) {
    vec2 within = uLeft[i].zw - abs(at - uLeft[i].xy);
    float over = uLeftOver[i];
    float much = smoothstep(over * .75, over * 1.2, deep);
    // Ice, and slush lying on the concrete, want clearing too.
    if (over < .05) much = max(much, max(smoothstep(.03, .1, cold.r), step(.25, cold.g + cold.b) * smoothstep(.004, .01, deep)));
    most = max(most, much * smoothstep(0., .03, min(within.x, within.y)));
  }
  return most;
}`;

export type LeftUniforms = Record<
  'uLeft' | 'uLeftOver' | 'uLeftCol' | 'uLeftOn',
  THREE.IUniform<unknown>
>;

export function leftUniforms(colour: number): LeftUniforms {
  return {
    uLeft: { value: Array.from({ length: MOST }, () => new THREE.Vector4(0, 0, -1, -1)) },
    uLeftOver: { value: new Array<number>(MOST).fill(1) },
    uLeftCol: { value: new THREE.Color(colour) },
    uLeftOn: { value: 0 },
  };
}

/** Marks the places to light in the shader. */
export function setLeft(uniforms: LeftUniforms, left: readonly Left[]): void {
  const boxes = uniforms.uLeft.value as THREE.Vector4[];
  const over = uniforms.uLeftOver.value as number[];
  boxes.forEach((box, i) => {
    const at = left[i];
    if (at) box.set(at.x, at.z, at.w / 2, at.d / 2);
    else box.set(0, 0, -1, -1);
    over[i] = at?.overM ?? 1;
  });
}

/**
 * The same glow where something's in front of it: the house, the snowman, a bank of snow. It's a sheet
 * over each place, drawn only where it's hidden, and fainter. It goes on after everything in the yard and
 * before what's in their hands (see `HANDS_LAST`), or it would shine through those too.
 */
export function throughSheet(
  left: readonly Left[],
  uniforms: Record<string, THREE.IUniform>,
  through: number,
): THREE.Mesh {
  const pos: number[] = [];
  const index: number[] = [];
  for (const { x, z, w, d } of left) {
    const base = pos.length / 3;
    const nx = Math.ceil(w / EVERY_M);
    const nz = Math.ceil(d / EVERY_M);
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        pos.push(x + (i / nx - 0.5) * w, 0, z + (j / nz - 0.5) * d);
        if (i === nx || j === nz) continue;
        const k = base + j * (nx + 1) + i;
        index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  const place = 'uniform float uMidZ, uCell; uniform vec2 uHalf, uTexel; uniform sampler2D uField;';
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uThrough: { value: through } },
    vertexShader: `${place} varying vec2 vAt; varying vec2 vUv2;
      void main() {
        vAt = position.xz;
        vUv2 = (vAt - vec2(0., uMidZ) + uHalf) / (2. * uHalf + uCell) + uTexel * .5;
        vec4 seen = viewMatrix * vec4(vAt.x, texture2D(uField, vUv2).r, vAt.y, 1.);
        // A little nearer than it is, so it's never hidden by its own snow.
        seen.xyz *= max(.1, 1. - ${CLEAR_OF_M.toFixed(2)} / max(length(seen.xyz), .3));
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: `uniform sampler2D uField; uniform float uIcy, uThrough; varying vec2 vAt; varying vec2 vUv2;
      ${LEFT_PARTS}
      void main() {
        float left = leftAt(vAt, texture2D(uField, vUv2).g, vUv2, uIcy);
        if (left < .02) discard;
        gl_FragColor = vec4(uLeftCol, left * uLeftOn * uThrough);
        #include <colorspace_fragment>
      }`,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    // Mixed in like glass, yet drawn along with the solid things, so the order below holds.
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = HANDS_LAST - 1;
  return mesh;
}

/** Whatever's in their hands is drawn after everything else that's solid. */
export const HANDS_LAST = 3;

/** How brightly the leftovers are lit: up with the clipboard, and a few seconds longer than it. */
export class Lit {
  readonly #lingerS: number;
  readonly #fadeS: number;
  #sinceS = Infinity;
  /** 0 to 1. */
  on = 0;

  constructor({ lingerS, fadeS }: { lingerS: number; fadeS: number }) {
    this.#lingerS = lingerS;
    this.#fadeS = fadeS;
  }

  /** Lights it without the clipboard, for as long as it would stay lit after one. */
  show(): void {
    this.#sinceS = 0;
  }

  update(up: boolean, over: boolean, dt: number): void {
    this.#sinceS = up ? 0 : this.#sinceS + dt;
    const want = !over && this.#sinceS <= this.#lingerS;
    this.on = Math.max(0, Math.min(1, this.on + (want ? dt / 0.25 : -dt / this.#fadeS)));
  }
}
