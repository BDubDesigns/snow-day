import * as THREE from 'three';
import { Bumps } from '../core/ground';
import { LAST, ORDER } from './order';

const DIST_M = 150;
/** Corners all the way round: enough that the treetops show along the ridge. */
const AROUND = 1500;

/**
 * What's on the side of them, worked out for each pixel. `vUp` is how high it is (m), `vTop` how high the
 * hill is there, and `vAround` how far round, in metres along the ring.
 */
const SIDES = /* glsl */ `
float up = clamp(vUp / vTop, 0., 1.);
vec2 at = vec2(vAround, vUp);
vec4 broad = texture2D(uNoise, at * vec2(.0085, .012));
vec4 rough = texture2D(uNoise, at * vec2(.034, .03) + broad.a * .06);
vec4 trees = texture2D(uNoise, at * vec2(.31, .17));
vec4 tops = texture2D(uNoise, at * vec2(.9, .42));
vec3 wood = vec3(.105, .165, .2) * (.7 + .6 * trees.a + .35 * (tops.b - .5));
// Snow in the trees: a dusting on every one, and white where a hillside has been logged.
float dusted = smoothstep(.42, .8, trees.b * .6 + tops.a * .5) * .3;
float logged = smoothstep(.58, .63, broad.a + (rough.a - .5) * .28) * (.75 + .25 * trees.a);
vec3 side = mix(wood, vec3(.72, .8, .92), max(dusted, logged * .75));
// Spurs run down from the top. The side of each that leans to the west has the sun on it.
float lean = (broad.r - .5) * 1.1 + (rough.r - .5) * 1.5 + (trees.r - .5) * .35;
float lit = smoothstep(-.2, .24, lean);
if (vFar > .5) {
  vec3 white = mix(vec3(.3, .44, .72), vec3(.95, .97, 1.), .12 + .88 * lit);
  // Bare rock, where it's too steep for snow to stay.
  float rock = smoothstep(.62, .7, rough.b * .5 + trees.a * .5) * smoothstep(.35, .7, up) * .5;
  white = mix(white, vec3(.23, .29, .4), rock);
  // The trees thin out toward the top.
  float line = 15. + 9. * (broad.a - .5) + 7. * (rough.a - .5);
  side = mix(side * (.75 + .5 * lit), white, smoothstep(-2.5, 2.5, vUp - line + (trees.a - .5) * 6.));
} else side *= .82 + .36 * lit;
// The air in between, thickest down low.
float air = mix(uAir.x, uAir.y, exp(-max(vUp, 0.) / 7.)) + vFar * .06;
diffuseColor.rgb = mix(side * vec3(1., 1.02, 1.06) * diffuse, uHaze, clamp(air, 0., 1.));`;

/**
 * The mountains all round the town, a long way off, in the town's own directions: a long, low, wooded ridge
 * to the north, and steep white ones across the river to the south. The main street points straight at both.
 * They stay as far away wherever they go.
 */
export class Hills {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly #haze = { value: new THREE.Color() };
  readonly #air = { value: new THREE.Vector2() };

  constructor(noise: THREE.Texture) {
    const mat = new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide,
      fog: false,
      // Everything in the town is in front of them, however far down the street it is.
      depthWrite: false,
    });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        uNoise: { value: noise },
        uHaze: this.#haze,
        uAir: this.#air,
      });
      const passed = 'varying float vUp, vTop, vFar; varying vec2 vWay;';
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float aTop, aFar; ${passed}`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vUp = position.y; vTop = aTop; vFar = aFar; vWay = position.xz;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          gl_Position.z = gl_Position.w * ${LAST};`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${passed} uniform sampler2D uNoise; uniform vec3 uHaze; uniform vec2 uAir;`,
        )
        .replace(
          '#include <color_fragment>',
          `float vAround = atan(vWay.y, vWay.x) * ${DIST_M.toFixed(1)};\n${SIDES}`,
        );
    };
    this.mesh = new THREE.Mesh(skyline(), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = ORDER.hills;
  }

  /** What's in the air in front of them, and the light on them. Thick weather hides them altogether. */
  dress({ color, far }: THREE.Fog, light: THREE.Color): void {
    const clear = THREE.MathUtils.smoothstep(far, 60, 240);
    this.#haze.value.copy(color);
    this.#air.value.set(0.97 - 0.77 * clear, 1 - 0.2 * clear);
    this.mesh.material.color.copy(light);
  }
}

/** Both lines of them, each a strip with its bottom edge out of sight. */
function skyline(): THREE.BufferGeometry {
  const bumps = new Bumps('mountains');
  const { smoothstep } = THREE.MathUtils;
  /** Bumps that meet up again all the way round. */
  const loop = (a: number, f: number, s: number): number =>
    bumps.at(Math.cos(a) * f + s, Math.sin(a) * f + s * 1.7);
  /** The same, but sharp along the top. */
  const crest = (a: number, f: number, s: number): number => 1 - Math.abs(loop(a, f, s)) * 2;
  const south = (a: number): number => smoothstep(Math.sin(a), -0.1, 0.8);
  const north = (a: number): number => smoothstep(-Math.sin(a), 0.1, 0.8);
  const peaks = (a: number): number =>
    7 +
    2 * loop(a, 3, 5) +
    14 * south(a) +
    (1.5 + 9.5 * south(a)) * (0.75 * crest(a, 4.3, 9) + 0.36 * crest(a, 11, 2)) +
    (0.3 + 1.6 * south(a)) * (loop(a, 27, 3) + 0.5 * loop(a, 63, 8));
  const ridge = (a: number): number =>
    3.4 +
    1.2 * loop(a, 4, 7) +
    north(a) * (10 + 2.4 * loop(a, 2.6, 3) + 1.1 * loop(a, 8, 1)) +
    2.2 * south(a) +
    // The treetops along it.
    0.3 * loop(a, 150, 5) +
    0.22 * loop(a, 340, 1);

  const pos: number[] = [];
  const top: number[] = [];
  const far: number[] = [];
  const index: number[] = [];
  // The far ones first, so the near ones are drawn over them.
  [peaks, ridge].forEach((high, i) => {
    const base = pos.length / 3;
    for (let k = 0; k <= AROUND; k++) {
      const a = (k / AROUND) * Math.PI * 2;
      const h = high(a);
      for (const y of [-2, h]) {
        pos.push(Math.cos(a) * DIST_M, y, Math.sin(a) * DIST_M);
        top.push(h);
        far.push(1 - i);
      }
      const b = base + k * 2;
      if (k < AROUND) index.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1));
  g.setAttribute('aFar', new THREE.Float32BufferAttribute(far, 1));
  g.setIndex(index);
  return g;
}
