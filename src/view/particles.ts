import * as THREE from 'three';
import { HAZE } from './haze';

const VERT = `attribute vec4 aLook; varying vec4 vLook; uniform float uScale; uniform float uMost;
void main() { vLook = aLook; vec4 mv = modelViewMatrix * vec4(position, 1.);
  gl_PointSize = clamp(aLook.x * uScale / max(-mv.z, .05), 0., aLook.w > 0. ? uMost : 160.); gl_Position = projectionMatrix * mv; }`;
const FRAG = `varying vec4 vLook; uniform vec3 uTint; uniform sampler2D uNoise;
void main() { vec2 q = gl_PointCoord * 2. - 1.; float d = dot(q, q); if (d > 1.) discard;
  vec3 white = vec3(1., .97, .92);
  float lit = .55 - q.y * .5 - q.x * .25;
  float soft = mix(smoothstep(1., .55, d), (1. - d) * (1. - d), vLook.z);
  // A cloud of powder is ragged, and no two of them alike.
  if (vLook.w > 0.) {
    float n = texture2D(uNoise, q * .15 + vLook.w * vec2(3.7, 9.1)).a;
    soft = smoothstep(.05, .8, 1. - d + (n - .5) * 1.4) * smoothstep(1., .45, d);
    lit += (n - .5) * 1.1 - q.y * .35 - .12;
    white = vec3(.985, .99, 1.);
  }
  vec3 col = mix(uTint, white, clamp(lit, 0., 1.));
  gl_FragColor = vec4(col, soft * vLook.y);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  left: number;
  size: number;
  grow: number;
  alpha: number;
  mist: number;
  fall: number;
  drag: number;
  /** Which bit of the noise it's ragged with. 0 leaves it round. */
  ragged: number;
}

export interface Burst {
  at: { x: number; y: number; z: number };
  n: number;
  /** The main direction it flies, and how much it spreads (m/s). */
  dir?: { x: number; y: number; z: number };
  spread: number;
  size: number;
  life: number;
  /** 0 is crumbs that fall, 1 is powder that hangs. */
  mist?: number;
  alpha?: number;
  /** A ragged cloud, that can be drawn bigger than the rest. */
  fluffy?: boolean;
  /** Warm, so it goes on up at this speed (m/s) and blows about as it goes, where anything else soon hangs still. */
  rises?: number;
}

/** Crumbs and powder: everything the snow throws off. A fixed pool, so it never costs more than this. */
export class Particles {
  readonly points: THREE.Points;
  #max: number;
  readonly #live: Puff[] = [];
  readonly #pos: THREE.BufferAttribute;
  readonly #look: THREE.BufferAttribute;
  readonly #mat: THREE.ShaderMaterial;

  /**
   * `noise` is what the clouds are ragged with, and `most` how wide one of them can get (px). `ever` is how many it could be asked for.
   */
  constructor(max: number, noise: THREE.Texture, most: number, ever = max) {
    this.#max = max;
    const g = new THREE.BufferGeometry();
    this.#pos = new THREE.BufferAttribute(new Float32Array(ever * 3), 3);
    this.#look = new THREE.BufferAttribute(new Float32Array(ever * 4), 4);
    g.setAttribute('position', this.#pos);
    g.setAttribute('aLook', this.#look);
    this.#mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uScale: { value: 500 },
        uMost: { value: most },
        uNoise: { value: noise },
        uTint: { value: new THREE.Color(0xa9c4ec) },
      },
    });
    this.points = new THREE.Points(g, this.#mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** How many there can be from now on, and how wide. */
  limit(max: number, most: number): void {
    this.#max = max;
    if (this.#live.length > max) this.#live.splice(0, this.#live.length - max);
    (this.#mat.uniforms['uMost'] as THREE.IUniform<number>).value = most;
  }

  /** Point sizes follow the screen: pixels per metre, one metre away. */
  setScale(pxPerM: number): void {
    (this.#mat.uniforms['uScale'] as THREE.IUniform<number>).value = pxPerM;
  }

  burst(b: Burst): void {
    const r = (): number => Math.random() * 2 - 1;
    const mist = b.mist ?? 0;
    const drag = b.rises === undefined ? 0.6 + mist * 3.4 : 0.45;
    for (let i = 0; i < b.n; i++) {
      if (this.#live.length >= this.#max) this.#live.shift();
      const life = b.life * (0.6 + Math.random() * 0.8);
      this.#live.push({
        x: b.at.x + r() * 0.04,
        y: b.at.y + r() * 0.03,
        z: b.at.z + r() * 0.04,
        vx: (b.dir?.x ?? 0) * (0.5 + Math.random() * 0.8) + r() * b.spread,
        vy: (b.dir?.y ?? 0) * (0.5 + Math.random() * 0.8) + r() * b.spread * 0.8,
        vz: (b.dir?.z ?? 0) * (0.5 + Math.random() * 0.8) + r() * b.spread,
        life,
        left: life,
        size: b.size * (0.5 + Math.random()),
        grow: mist * 2.4,
        alpha: b.alpha ?? 1,
        mist,
        fall: b.rises === undefined ? 9.8 * (1 - mist * 0.94) : -b.rises * drag,
        drag,
        ragged: b.fluffy ? 0.05 + Math.random() : 0,
      });
    }
  }

  /** Goes on in another yard's metres: `by` takes a spot from the old ones to the new. */
  move(by: THREE.Matrix4): void {
    const v = new THREE.Vector3();
    for (const p of this.#live) {
      ({ x: p.x, y: p.y, z: p.z } = v.set(p.x, p.y, p.z).applyMatrix4(by));
      const speed = Math.hypot(p.vx, p.vy, p.vz);
      v.set(p.vx, p.vy, p.vz).transformDirection(by).multiplyScalar(speed);
      ({ x: p.vx, y: p.vy, z: p.vz } = v);
    }
  }

  update(dt: number): void {
    let n = 0;
    for (let i = this.#live.length - 1; i >= 0; i--) {
      const p = this.#live[i] as Puff;
      p.left -= dt;
      if (p.left <= 0) {
        this.#live.splice(i, 1);
        continue;
      }
      const slow = Math.exp(-p.drag * dt);
      p.vx *= slow;
      p.vy = p.vy * slow - p.fall * dt;
      p.vz *= slow;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = 1 - p.left / p.life;
      this.#pos.setXYZ(n, p.x, p.y, p.z);
      this.#look.setXYZW(
        n,
        p.size * (1 + p.grow * t),
        p.alpha * Math.min(1, (1 - t) * 2.2),
        p.mist,
        p.ragged,
      );
      n++;
    }
    this.points.geometry.setDrawRange(0, n);
    this.#pos.needsUpdate = true;
    this.#look.needsUpdate = true;
  }
}

/** For nowhere at all to be under a roof. */
export const NO_ROOF = [-1e9, -1e9] as const;

/** Snow still falling, a few slow flakes. They wrap round the camera, so a small number fill the sky. */
export function fallingSnow(count: number): THREE.Points {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3).map(() => Math.random());
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uEye: { value: new THREE.Vector3() },
      uScale: { value: 500 },
      uSize: { value: 1 },
      // None falls under a roof: where that is, and how far out along x and z it goes.
      uRoof: { value: new THREE.Matrix4() },
      uRoofTo: { value: new THREE.Vector2(...NO_ROOF) },
    },
    vertexShader: `uniform float uTime; uniform vec3 uEye; uniform float uScale; uniform float uSize; varying float vA;
      uniform mat4 uRoof; uniform vec2 uRoofTo;
      void main() { vec3 box = vec3(22., 13., 22.);
        vec3 drift = vec3(uTime * .35 + sin(uTime * .7 + position.y * 40.) * .35, -uTime * (.55 + position.x * .4), sin(uTime * .5 + position.x * 50.) * .4);
        vec3 p = mod(position * box + drift - uEye, box) - box * .5 + uEye;
        vec4 mv = viewMatrix * vec4(p, 1.); float d = -mv.z;
        vA = smoothstep(.3, 1.4, d) * smoothstep(11., 6., d);
        gl_PointSize = clamp((.016 + position.z * .014) * uSize * uScale / max(d, .1), 1., 14.);
        gl_Position = projectionMatrix * mv;
        vec2 under = (uRoof * vec4(p, 1.)).xz;
        if (under.x < uRoofTo.x && under.y < uRoofTo.y) gl_Position = vec4(0., 0., 2., 1.); }`,
    fragmentShader: `varying float vA; void main() { vec2 q = gl_PointCoord * 2. - 1.; float d = dot(q, q);
      if (d > 1.) discard; gl_FragColor = vec4(vec3(1.), (1. - d) * vA * .9); }`,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  points.renderOrder = 6;
  return points;
}

/** Soft halos round bulbs and windows. */
export function glowPoints(
  glows: { x: number; y: number; z: number; colour: number; size: number }[],
): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      glows.flatMap((v) => [v.x, v.y, v.z]),
      3,
    ),
  );
  g.setAttribute(
    'aTint',
    new THREE.Float32BufferAttribute(
      glows.flatMap((v) => new THREE.Color(v.colour).toArray()),
      3,
    ),
  );
  g.setAttribute(
    'aSize',
    new THREE.Float32BufferAttribute(
      glows.map((v) => v.size),
      1,
    ),
  );
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 500 }, uHaze: HAZE },
    // A light carries further through the haze than what it's on, but not out the far side.
    vertexShader: `attribute vec3 aTint; attribute float aSize; varying vec3 vTint; uniform float uScale; uniform vec2 uHaze;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.);
        vTint = aTint * sqrt(1. - smoothstep(uHaze.x, uHaze.y, length(mv.xyz)));
        gl_PointSize = clamp(aSize * uScale / max(-mv.z, .1), 0., 220.); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vTint; void main() { vec2 q = gl_PointCoord * 2. - 1.; float d = 1. - dot(q, q);
      if (d < 0.) discard; gl_FragColor = vec4(vTint, d * d * d * .5);
      #include <colorspace_fragment>
    }`,
  });
  const p = new THREE.Points(g, m);
  p.renderOrder = 4;
  return p;
}
