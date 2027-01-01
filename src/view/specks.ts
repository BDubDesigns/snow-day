import * as THREE from 'three';

/** Smoke right in front of the eyes is a smear over everything, so it thins out on its way there. */
const VERT = `attribute vec4 aTint; attribute float aSize; varying vec4 vTint; uniform float uScale;
uniform float uNear;
void main() { vTint = aTint; vec4 mv = modelViewMatrix * vec4(position, 1.); vTint.a *= smoothstep(uNear * .4, uNear, -mv.z + 1e-4);
  gl_PointSize = clamp(aSize * uScale / max(-mv.z, .08), 1.2, 900.); gl_Position = projectionMatrix * mv; }`;
/** Something hot is brightest in the middle. Smoke is soft right across, and a little ragged. */
const HOT = `varying vec4 vTint; void main() { vec2 q = gl_PointCoord * 2. - 1.; float d = 1. - dot(q, q);
  if (d < 0.) discard; gl_FragColor = vec4(vTint.rgb * (d * d * .8 + pow(d, 9.) * 2.2), vTint.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const SMOKE = `varying vec4 vTint; uniform sampler2D uNoise; void main() { vec2 q = gl_PointCoord * 2. - 1.;
  float d = dot(q, q); if (d > 1.) discard;
  float n = texture2D(uNoise, q * .16 + vTint.a * vec2(.7, 1.9) + vTint.r * 3.).a;
  gl_FragColor = vec4(vTint.rgb * (.86 - q.y * .16 + (n - .5) * .5), vTint.a * smoothstep(.05, .9, 1. - d + (n - .5) * 1.3));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface Speck {
  p: THREE.Vector3;
  v: THREE.Vector3;
  s: number;
  life: number;
  size: number;
  /** How big it's grown by the end, as a share of how it began. */
  grows: number;
  from: THREE.Color;
  to: THREE.Color;
  alpha: number;
  fall: number;
  drag: number;
}

export interface Spray {
  at: { x: number; y: number; z: number };
  n: number;
  dir?: { x: number; y: number; z: number };
  spread: number;
  size: number;
  grows?: number;
  life: number;
  from: number;
  to?: number;
  alpha?: number;
  /** How much of its weight it falls with, which is below nought for smoke, and how fast the air stops it. */
  fall?: number;
  drag?: number;
}

/** Sparks, or smoke: dots with a colour of their own. A fixed pool, so they never cost more than that. */
export class Specks {
  readonly points: THREE.Points;
  most: number;
  readonly #live: Speck[] = [];
  readonly #pos: THREE.BufferAttribute;
  readonly #tint: THREE.BufferAttribute;
  readonly #size: THREE.BufferAttribute;
  readonly #mat: THREE.ShaderMaterial;

  constructor(most: number, noise: THREE.Texture | null) {
    this.most = most;
    const g = new THREE.BufferGeometry();
    this.#pos = new THREE.BufferAttribute(new Float32Array(most * 3), 3);
    this.#tint = new THREE.BufferAttribute(new Float32Array(most * 4), 4);
    this.#size = new THREE.BufferAttribute(new Float32Array(most), 1);
    g.setAttribute('position', this.#pos);
    g.setAttribute('aTint', this.#tint);
    g.setAttribute('aSize', this.#size);
    g.setDrawRange(0, 0);
    this.#mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: noise ? SMOKE : HOT,
      transparent: true,
      depthWrite: false,
      ...(!noise && { blending: THREE.AdditiveBlending }),
      uniforms: {
        uScale: { value: 500 },
        uNoise: { value: noise },
        uNear: { value: noise ? 1.4 : 1e-3 },
      },
    });
    this.points = new THREE.Points(g, this.#mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = noise ? 5 : 7;
  }

  setScale(pxPerM: number): void {
    (this.#mat.uniforms['uScale'] as THREE.IUniform<number>).value = pxPerM;
  }

  get any(): boolean {
    return this.#live.length > 0;
  }

  spray(b: Spray): void {
    const r = (): number => Math.random() * 2 - 1;
    const n = Math.floor(b.n) + (Math.random() < b.n % 1 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      if (this.#live.length >= this.most) this.#live.shift();
      const go = 0.5 + Math.random() * 0.8;
      // Out every way alike, so it's a ball of them and not a box.
      const out = new THREE.Vector3(r(), r(), r()).normalize().multiplyScalar(b.spread * go);
      this.#live.push({
        p: new THREE.Vector3(b.at.x, b.at.y, b.at.z).addScaledVector(out, 0.012),
        v: out.add(new THREE.Vector3(b.dir?.x ?? 0, b.dir?.y ?? 0, b.dir?.z ?? 0)),
        s: 0,
        life: b.life * (0.6 + Math.random() * 0.8),
        size: b.size * (0.6 + Math.random() * 0.8),
        grows: b.grows ?? 1,
        from: new THREE.Color(b.from),
        to: new THREE.Color(b.to ?? b.from),
        alpha: b.alpha ?? 1,
        fall: 9.8 * (b.fall ?? 0),
        drag: b.drag ?? 1,
      });
    }
  }

  /** Goes on in another yard's metres. */
  move(by: THREE.Matrix4): void {
    const turn = new THREE.Matrix4().extractRotation(by);
    for (const { p, v } of this.#live) {
      p.applyMatrix4(by);
      v.applyMatrix4(turn);
    }
  }

  update(dt: number): void {
    if (!this.#live.length && this.points.geometry.drawRange.count === 0) return;
    let n = 0;
    const c = new THREE.Color();
    for (let i = this.#live.length - 1; i >= 0; i--) {
      const s = this.#live[i] as Speck;
      s.s += dt;
      if (s.s >= s.life) {
        this.#live.splice(i, 1);
        continue;
      }
      s.v.multiplyScalar(Math.exp(-s.drag * dt));
      s.v.y -= s.fall * dt;
      s.p.addScaledVector(s.v, dt);
      const t = s.s / s.life;
      c.lerpColors(s.from, s.to, t);
      const a = s.alpha * Math.min(1, (1 - t) * 1.8);
      // Added to what's behind it, something hot fades by going dark.
      this.#pos.setXYZ(n, s.p.x, s.p.y, s.p.z);
      this.#tint.setXYZW(n, c.r, c.g, c.b, a);
      this.#size.setX(n, s.size * (1 + (s.grows - 1) * Math.sqrt(t)));
      n++;
    }
    this.points.geometry.setDrawRange(0, n);
    this.#pos.needsUpdate = this.#tint.needsUpdate = this.#size.needsUpdate = true;
  }
}
