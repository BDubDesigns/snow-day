import * as THREE from 'three';

/** How far the light from it reaches past its edges (m). */
const REACH = 0.8;
/** How long it takes to swell and fade again (s). */
const EVERY_S = 1.3;

const VERT = `varying vec2 vAt; uniform vec2 uSize;
void main() {
  vAt = (uv - .5) * uSize;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;

const FRAG = `varying vec2 vAt; uniform vec2 uHalf; uniform float uTime; uniform vec3 uColour;
void main() {
  // How far outside its edge this is, or inside it with a minus.
  vec2 q = abs(vAt) - uHalf + .06;
  float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .06;
  float swell = .5 - .5 * cos(uTime * 6.2832 / ${EVERY_S.toFixed(2)});
  float line = 1. - smoothstep(.045, .075, abs(d));
  float glow = exp(-abs(d) * (d > 0. ? 4.2 : 6.));
  float a = max(line, glow * (.4 + .45 * swell)) + .1 * swell * step(d, 0.);
  a *= 1. - smoothstep(${(REACH * 0.7).toFixed(3)}, ${REACH.toFixed(3)}, d);
  if (a < .01) discard;
  gl_FragColor = vec4(uColour, min(1., a));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** A light round the edge of something they're looking for, the same amber as whatever a step's about on the screen. */
export class Beacon {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  /** Round something this big, with its middle where this is put. */
  constructor(w: number, h: number) {
    const size = new THREE.Vector2(w + REACH * 2, h + REACH * 2);
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size.x, size.y),
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uSize: { value: size },
          uHalf: { value: new THREE.Vector2(w / 2, h / 2) },
          uTime: { value: 0 },
          uColour: { value: new THREE.Color(0xffa51f) },
        },
      }),
    );
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }

  /** One frame, lit or not. */
  light(on: boolean, dt: number): void {
    this.mesh.visible = on;
    const time = this.mesh.material.uniforms['uTime'] as THREE.IUniform<number>;
    time.value = on ? (time.value + dt) % EVERY_S : 0;
  }
}
