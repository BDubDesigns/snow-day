import * as THREE from 'three';
import { jobColour, type Park } from '../core/parking';
import type { GameData } from '../data';
import type { High } from './ruts';

/** It lies this much over the snow (m), and there's a corner of it this often (m). */
const OVER_M = 0.03;
const EACH_M = 0.45;
/** How round its corners are (m), and how many pieces each is made of. */
const ROUND_M = 0.6;
const BITS = 5;
/** How many corners are looked at again each frame, for snow that's been moved since. */
const AGAIN = 6;
/** How long it takes to swell and fade again, and to go once they've parked (s). */
const EVERY_S = 1.9;
const GOES_S = 0.7;

/** How far outside the spot something is, or inside it with a minus (m). */
const EDGE = /* glsl */ `
uniform vec2 uHalf;
float edgeAt(vec2 at) {
  vec2 q = abs(at) - uHalf + ${ROUND_M.toFixed(2)};
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - ${ROUND_M.toFixed(2)};
}`;

/**
 * Where they park for a job. It's sprayed on the road in the job's own colour, the same as the line that took them there, with
 * light standing up round its edge that shows from down the road. In the town's own metres.
 */
export class ParkSpot {
  readonly group = new THREE.Group();
  readonly #data: GameData;
  readonly #cols: number;
  readonly #rows: number;
  readonly #pos: THREE.BufferAttribute;
  readonly #wall: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly #uniforms: {
    uHalf: THREE.IUniform<THREE.Vector2>;
    uNoise: THREE.IUniform<THREE.Texture>;
    uColour: THREE.IUniform<THREE.Color>;
    uTime: THREE.IUniform<number>;
    uIn: THREE.IUniform<number>;
    uShow: THREE.IUniform<number>;
    uHigh: THREE.IUniform<number>;
  };
  #at: Park | null = null;
  #next = 0;

  constructor(data: GameData, noise: THREE.Texture) {
    this.#data = data;
    const { w, d } = data.parking.spot;
    // A little over on every side, for the spray to fade out on.
    const [wide, long] = [w + 0.7, d + 0.7];
    this.#cols = Math.ceil(wide / EACH_M) + 1;
    this.#rows = Math.ceil(long / EACH_M) + 1;
    const geo = new THREE.PlaneGeometry(wide, long, this.#cols - 1, this.#rows - 1);
    geo.rotateX(-Math.PI / 2);
    this.#pos = geo.getAttribute('position') as THREE.BufferAttribute;
    this.#pos.setUsage(THREE.DynamicDrawUsage);
    this.#uniforms = {
      uHalf: { value: new THREE.Vector2(w / 2, d / 2) },
      uNoise: { value: noise },
      uColour: { value: new THREE.Color() },
      uTime: { value: 0 },
      uIn: { value: 0 },
      uShow: { value: 1 },
      uHigh: { value: 1 },
    };
    const paint = (tints: boolean): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        uniforms: this.#uniforms,
        vertexShader: `varying vec2 vAt;
        void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `varying vec2 vAt; uniform sampler2D uNoise; uniform vec3 uColour;
        uniform float uIn; uniform float uShow;
        ${EDGE}
        // A plain P, for whoever can't go by the colour.
        float letter(vec2 p) {
          float stem = max(abs(p.x + .34) - .13, abs(p.y) - .85);
          vec2 q = vec2(max(p.x + .1, 0.), p.y + .38);
          float bowl = abs(length(q) - .34) - .13;
          bowl = max(bowl, -p.x - .34);
          return min(stem, bowl);
        }
        void main() {
          float rough = texture2D(uNoise, vAt * .9).a - .5;
          float fine = texture2D(uNoise, vAt * 5.3).b - .5;
          float d = edgeAt(vAt) + rough * .1 + fine * .1;
          float a = max(1. - smoothstep(.06, .17, abs(d + .12)), (.2 + .3 * uIn) * (1. - smoothstep(-.1, .02, d)));
          a = max(a, 1. - smoothstep(-.03, .05, letter(vAt) + fine * .06));
          a *= clamp(.93 + rough * .4 + fine * .3, 0., 1.) * uShow;
          if (a < .01) discard;
          ${
            tints
              ? 'gl_FragColor = vec4(mix(vec3(1.), uColour, a * .95), 1.);'
              : 'gl_FragColor = vec4(uColour * a * .07, 1.);'
          }
          #include <colorspace_fragment>
        }`,
        blending: tints ? THREE.MultiplyBlending : THREE.AdditiveBlending,
        premultipliedAlpha: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      });
    for (const tints of [true, false]) {
      const mesh = new THREE.Mesh(geo, paint(tints));
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.group.add(mesh);
    }
    this.#wall = new THREE.Mesh(
      wallRound(w, d),
      new THREE.ShaderMaterial({
        uniforms: this.#uniforms,
        vertexShader: `attribute float aUp; varying float vUp; uniform float uHigh;
        void main() {
          vUp = aUp;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, aUp * uHigh, position.z, 1.);
        }`,
        fragmentShader: `varying float vUp; uniform vec3 uColour; uniform float uTime; uniform float uIn; uniform float uShow;
        void main() {
          float swell = .5 - .5 * cos(uTime * 6.2832 / ${EVERY_S.toFixed(2)});
          float a = pow(1. - vUp, 1.5) * (.62 + .16 * swell + .2 * uIn) * uShow;
          gl_FragColor = vec4(mix(uColour, vec3(1.), .12 * swell), a);
          #include <colorspace_fragment>
        }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.#wall.frustumCulled = false;
    this.#wall.renderOrder = 2;
    this.group.add(this.#wall);
    this.group.visible = false;
  }

  /** One frame: where it is, from somebody who's here. Once they've parked it fades, and with nowhere to park it's gone. */
  update(park: Park | null, from: { x: number; z: number }, lies: High, dt: number): void {
    const u = this.#uniforms;
    if (!park) {
      this.#at = null;
      this.group.visible = false;
      return;
    }
    if (park !== this.#at) {
      this.#at = park;
      u.uShow.value = park.started ? 0 : 1;
      u.uColour.value.set(jobColour(this.#data, park.mission));
      this.group.position.set(park.x, 0, park.z);
      this.group.rotation.y = -park.yaw;
      for (let i = 0; i < this.#pos.count; i++) this.#lie(i, park, lies);
      this.#pos.needsUpdate = true;
    }
    if (park.started) u.uShow.value = Math.max(0, u.uShow.value - dt / GOES_S);
    this.group.visible = u.uShow.value > 0;
    if (!this.group.visible) return;
    const { stopS, light } = this.#data.parking;
    u.uTime.value = (u.uTime.value + dt) % EVERY_S;
    const full = park.started ? 1 : Math.min(1, park.stillS / stopS);
    u.uIn.value += (full - u.uIn.value) * Math.min(1, dt * 12);
    const far = Math.hypot(from.x - park.x, from.z - park.z);
    u.uHigh.value = Math.min(light.mostM, light.highM + far * light.perM);
    // Somebody may have plowed it since, or driven all over it.
    for (let k = 0; k < AGAIN; k++) {
      this.#next = (this.#next + 1) % this.#pos.count;
      this.#lie(this.#next, park, lies);
    }
    this.#pos.needsUpdate = true;
    this.#wall.position.y = this.#pos.getY(Math.floor(this.#pos.count / 2)) - OVER_M;
  }

  /** Puts one corner of it on top of whatever snow's there. */
  #lie(i: number, { x, z, yaw }: Park, lies: High): void {
    const [a, b] = [this.#pos.getX(i), this.#pos.getZ(i)];
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    this.#pos.setY(i, lies(x + a * c - b * s, z + a * s + b * c) + OVER_M);
  }
}

/** A wall with no thickness round a box with its corners rounded off. `aUp` is 0 at its foot and 1 at the top. */
function wallRound(w: number, d: number): THREE.BufferGeometry {
  const at: [number, number][] = [];
  const [hw, hd] = [w / 2 - ROUND_M, d / 2 - ROUND_M];
  for (const [n, [sx, sz]] of (
    [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ] as const
  ).entries())
    for (let i = 0; i <= BITS; i++) {
      const a = ((n + i / BITS) * Math.PI) / 2;
      at.push([sx * hw + Math.cos(a) * ROUND_M, sz * hd + Math.sin(a) * ROUND_M]);
    }
  const pos: number[] = [];
  const up: number[] = [];
  const index: number[] = [];
  at.forEach(([x, z], i) => {
    for (const u of [0, 1]) {
      pos.push(x, 0, z);
      up.push(u);
    }
    const [k, next] = [i * 2, ((i + 1) % at.length) * 2];
    index.push(k, next, k + 1, k + 1, next, next + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aUp', new THREE.Float32BufferAttribute(up, 1));
  g.setIndex(index);
  return g;
}
