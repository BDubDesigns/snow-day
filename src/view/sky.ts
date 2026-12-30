import * as THREE from 'three';
import type { Look } from '../data';
import { LAST, ORDER } from './order';

/** The day's sky: warm low down, bright round the sun, with thin streaks of cloud. */
export type Sky = THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;

export function makeSky(noise: THREE.Texture): Sky {
  const c = (): THREE.IUniform => ({ value: new THREE.Color() });
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: c(),
      uMiddle: c(),
      uLow: c(),
      uGlow: c(),
      uHaze: c(),
      uClear: { value: 1 },
      uNoise: { value: noise },
      uSun: { value: new THREE.Vector3(0, 1, 0) },
    },
    vertexShader: `varying vec3 vDir;
      void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = vec4(p.xy, p.w * ${LAST}, p.w); }`,
    fragmentShader: `varying vec3 vDir;
      uniform vec3 uTop, uMiddle, uLow, uGlow, uHaze, uSun; uniform sampler2D uNoise; uniform float uClear;
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.);
        float toSun = max(dot(d, uSun), 0.);
        vec3 col = mix(uMiddle, uTop, smoothstep(.12, .75, h));
        vec3 low = mix(uHaze, uLow, .35 + .65 * pow(toSun, 2.));
        col = mix(low, col, smoothstep(0., .3, h));
        vec2 p = d.xz / (h + .22);
        float cloud = texture2D(uNoise, p * vec2(.05, .16) + .3).a * .65 + texture2D(uNoise, p * vec2(.16, .4)).a * .35;
        col = mix(col, mix(vec3(.95, .97, 1.), uGlow, toSun * .7), smoothstep(.5, .78, cloud) * smoothstep(.04, .3, h) * .6);
        // Cloud spreads the sun out until there's only a paler patch where it is.
        col += uGlow * (pow(toSun, 9.) * mix(.1, .28, uClear) + (pow(toSun, 90.) * .4 + smoothstep(.9988, .9994, toSun) * 1.6) * uClear);
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = ORDER.sky;
  return mesh;
}

/** Puts a storm's colours on it, and its sun where that is. The same one's used again, since making its shader is slow. */
export function dressSky({ material }: Sky, { sky, sun, fog }: Look): void {
  const { uniforms: u } = material;
  const set = (name: string, hex: number): void => {
    (u[name] as THREE.IUniform<THREE.Color>).value.set(hex);
  };
  set('uTop', sky.top);
  set('uMiddle', sky.middle);
  set('uLow', sky.low);
  set('uGlow', sky.glow);
  set('uHaze', fog.colour);
  (u['uClear'] as THREE.IUniform<number>).value = sky.clear;
  (u['uSun'] as THREE.IUniform<THREE.Vector3>).value.set(sun.x, sun.y, sun.z).normalize();
}
