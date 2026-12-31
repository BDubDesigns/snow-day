import * as THREE from 'three';
import type { CarSnow } from '../../core/carSnow';
import type { GameData, Look } from '../../data';
import { asGear, SNOW } from '../gear/material';
import { lumpyBall } from '../snowmanView';
import { ORDER } from '../order';
import { SPARKLE } from '../snowMesh';
import { bodySkin, Shell } from './body';
import { carMaterial, glassMaterial } from './paint';
import { fittings } from './parts';

/** The parked car you see: paint, glass, wheels, and the snow the rules say is on it. */
export class CarView {
  readonly group = new THREE.Group();
  readonly #snow: CarSnow;
  readonly #top: { px: Uint16Array; tex: THREE.DataTexture };
  /** The snow as it's drawn, always a moment behind the rules, so it flows instead of jumping. */
  readonly #shown: { amount: Float32Array; loose: Float32Array };
  #flowing = true;
  /** The columns from and to, then the rows, whose drawn snow just changed. */
  readonly #box: [number, number, number, number] = [0, 0, 0, 0];
  readonly #cling: { px: Uint8Array; tex: THREE.DataTexture };
  readonly #caps: THREE.Mesh[] = [];
  readonly #eye = { value: new THREE.Vector3() };
  readonly #sun = { value: new THREE.Vector3() };
  /** What reflects the sky, and the picture of it they reflect. */
  readonly #glow = { uGlow: { value: 0 }, uGlowCol: { value: new THREE.Color() } };
  readonly #shiny: readonly THREE.MeshStandardMaterial[];
  readonly #colours = {
    fresh: { value: new THREE.Color() },
    churned: { value: new THREE.Color() },
    deep: { value: new THREE.Color() },
    sparkle: { value: 1 },
  };

  constructor(snow: CarSnow, data: GameData, noise: THREE.Texture, gear: THREE.Material) {
    this.#snow = snow;
    const { shape } = snow;

    this.#shown = { amount: snow.amount.slice(), loose: snow.loose.slice() };
    const linear = (tex: THREE.DataTexture): THREE.DataTexture => {
      tex.magFilter = tex.minFilter = THREE.LinearFilter;
      return tex;
    };
    const topPx = new Uint16Array(snow.cols * snow.rows * 4);
    this.#top = {
      px: topPx,
      tex: linear(
        new THREE.DataTexture(topPx, snow.cols, snow.rows, THREE.RGBAFormat, THREE.HalfFloatType),
      ),
    };
    const clingPx = new Uint8Array(snow.wide * snow.tall);
    this.#cling = {
      px: clingPx,
      tex: linear(new THREE.DataTexture(clingPx, snow.wide, snow.tall, THREE.RedFormat)),
    };
    const uniforms = {
      uNoise: { value: noise },
      uCling: { value: this.#cling.tex },
      uClingCell: { value: snow.cell },
      uClingSize: { value: new THREE.Vector2(snow.wide, snow.tall) },
      ...this.#glow,
    };
    this.#glow.uGlowCol.value.set(data.look.left.colour);
    const { paint } = data.look.car;
    const { geo, pane } = modelled(shape, paint);
    const body = new THREE.Mesh(geo, carMaterial(shape, uniforms, paint));
    body.castShadow = body.receiveShadow = true;
    body.renderOrder = ORDER.car;
    const glass = new THREE.Mesh(pane, glassMaterial(shape, uniforms));
    glass.receiveShadow = true;
    glass.renderOrder = 1;
    this.#shiny = [body.material, glass.material];
    this.group.add(body, glass, this.#blanket(noise));
    const { mirror } = shape.data;
    for (const s of [1, -1]) {
      const cap = lumpyBall(1, 3, 0.12, 3 + s);
      cap.scale(mirror.outM * 0.52, 0.052, mirror.w * 0.66);
      const mesh = new THREE.Mesh(asGear(cap, SNOW, 0xffffff), gear);
      mesh.position.set(
        s * (shape.halfW + mirror.outM * 0.5 - 0.005),
        mirror.y + mirror.h / 2 + 0.012,
        mirror.z,
      );
      mesh.castShadow = true;
      this.#caps.push(mesh);
      this.group.add(mesh);
    }
    this.group.position.set(shape.x, 0, shape.z);
    this.update(Infinity);
  }

  /** The deep snow on top: one sheet over the car, lifted by however much is there. */
  #blanket(noise: THREE.Texture): THREE.Mesh {
    const s = this.#snow;
    const pos: number[] = [];
    const index: number[] = [];
    for (let j = 0; j < s.rows; j++) {
      for (let i = 0; i < s.cols; i++) {
        pos.push(s.xOf(i), 0, s.zOf(j));
        if (i === s.cols - 1 || j === s.rows - 1) continue;
        const k = j * s.cols + i;
        const n = k + s.cols;
        if (![k, k + 1, n, n + 1].some((c) => s.holds[c])) continue;
        if ((i + j) % 2) index.push(k, n, k + 1, k + 1, n, n + 1);
        else index.push(k, n, n + 1, k, n + 1, k + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).fill(1), 3));
    geo.setIndex(index);
    const uniforms = {
      uTop: { value: this.#top.tex },
      uSize: { value: new THREE.Vector2(s.cols, s.rows) },
      uCell: { value: s.cell },
      uNoise: { value: noise },
      uEye: this.#eye,
      uSun: this.#sun,
      uAt: { value: new THREE.Vector3(this.#snow.shape.x, 0, this.#snow.shape.z) },
      uFresh: this.#colours.fresh,
      uChurned: this.#colours.churned,
      uDeep: this.#colours.deep,
      uSparkle: this.#colours.sparkle,
      ...this.#glow,
    };
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const place = `vec4 topAt = texture2D(uTop, (position.xz / uCell + (uSize - 1.) * .5 + .5) / uSize);`;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uTop; uniform vec2 uSize; uniform float uCell; uniform vec3 uAt; varying vec3 vAt; varying vec3 vWorldAt;`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `vec2 tuv = (position.xz / uCell + (uSize - 1.) * .5 + .5) / uSize; vec2 tpx = 1. / uSize;
          vec3 objectNormal = normalize(vec3(
            texture2D(uTop, tuv - vec2(tpx.x, 0.)).r - texture2D(uTop, tuv + vec2(tpx.x, 0.)).r, 2. * uCell,
            texture2D(uTop, tuv - vec2(0., tpx.y)).r - texture2D(uTop, tuv + vec2(0., tpx.y)).r));`,
        )
        .replace(
          '#include <begin_vertex>',
          `${place}
          vec3 transformed = vec3(position.x, topAt.r, position.z);
          vAt = transformed; vWorldAt = transformed + uAt;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uTop, uNoise; uniform vec2 uSize; uniform float uCell, uSparkle;
          uniform vec3 uGlowCol; uniform float uGlow;
          uniform mat3 normalMatrix;
          uniform vec3 uEye, uSun, uFresh, uChurned, uDeep;
          varying vec3 vAt; varying vec3 vWorldAt;
          ${SPARKLE}`,
        )
        .replace(
          '#include <color_fragment>',
          `vec2 uv = (vAt.xz / uCell + (uSize - 1.) * .5 + .5) / uSize;
          vec2 px = 1. / uSize;
          vec4 field = texture2D(uTop, uv);
          vec4 wide = texture2D(uNoise, vAt.xz * .9);
          vec4 near = texture2D(uNoise, vAt.xz * 3.3 + vAt.y);
          vec4 grain = texture2D(uNoise, vec2(vAt.x + vAt.y * .7, vAt.z - vAt.y * .6) * 11.);
          // Thin edges break up rather than ending in a line.
          if (field.g < .007 + (near.a - .5) * .009 + (grain.b - .5) * .006) discard;
          float loose = field.b;
          float hL = texture2D(uTop, uv - vec2(px.x, 0.)).r, hR = texture2D(uTop, uv + vec2(px.x, 0.)).r;
          float hN = texture2D(uTop, uv - vec2(0., px.y)).r, hS = texture2D(uTop, uv + vec2(0., px.y)).r;
          vec3 upW = normalize(vec3(hL - hR, 2. * uCell, hN - hS));
          float away = distance(uEye, vWorldAt);
          vec2 lumps = (near.rg - .5) * mix(.3, 1.5, loose) + (wide.rg - .5) * .35 + (grain.rg - .5) * mix(.25, 1.3, loose);
          vec3 nW = normalize(upW + vec3(-lumps.x, 0., -lumps.y));
          vec3 snowCol = mix(uFresh, uChurned, loose * .75) * (.97 + (wide.a - .5) * .05 + (grain.b - .5) * .07 * loose);
          // The cut side of a deep layer lets blue through.
          float cut = smoothstep(.75, .25, upW.y);
          snowCol = mix(snowCol, uDeep, clamp(field.a, 0., 1.) * .55 + cut * .16);
          float left = uGlow * smoothstep(.008, .014, field.g);
          diffuseColor.rgb = mix(snowCol, uGlowCol * .55, left * .92);`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `vec3 normal = normalize(normalMatrix * nW);
          vec3 nonPerturbedNormal = normal;`,
        )
        .replace(
          '#include <aomap_fragment>',
          `vec3 lit = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(.05));
          float sunlit = clamp(dot(lit, vec3(.333)) * .5, 0., 1.);
          float glint = sparkle(vWorldAt, normalize(uEye - vWorldAt), away) * (1. - smoothstep(10., 26., away));
          totalEmissiveRadiance += vec3(1., .96, .88) * glint * uSparkle * sunlit * mix(1., .5, loose) + uGlowCol * left * .5;`,
        );
    };
    mat.customProgramCacheKey = () => 'car-snow';
    const mesh = new THREE.Mesh(geo, mat);
    // three.js would measure the flat sheet, so tell it not to.
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.renderOrder = ORDER.carSnow;
    const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    depth.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform sampler2D uTop; uniform vec2 uSize; uniform float uCell;',
        )
        .replace(
          '#include <begin_vertex>',
          `${place} vec3 transformed = vec3(position.x, topAt.r, position.z);`,
        );
    };
    mesh.customDepthMaterial = depth;
    return mesh;
  }

  /** Takes on a new day's light: the snow's colours, and `env`, the sky and the yard in the paint and glass. */
  setLook({ snow, sun }: Look, env: THREE.Texture): void {
    this.#sun.value.set(sun.x, sun.y, sun.z).normalize();
    this.#colours.fresh.value.set(snow.fresh);
    this.#colours.churned.value.set(snow.churned);
    this.#colours.deep.value.set(snow.deep);
    this.#colours.sparkle.value = snow.sparkle;
    for (const m of this.#shiny) m.envMap = env;
  }

  /** How far its yard is turned from the way things are drawn (radians), so what's in the paint turns with it. */
  turn(by: number): void {
    for (const m of this.#shiny) m.envMapRotation.y = by;
  }

  /** The pictures it's drawn from, to be sent to the graphics chip one by one. */
  get pictures(): THREE.Texture[] {
    return [this.#top.tex, this.#cling.tex];
  }

  /** Lets go of what's only its own: its shape, its paint and its snow. */
  dispose(): void {
    for (const tex of this.pictures) tex.dispose();
    for (const m of this.#shiny) m.dispose();
    this.group.removeFromParent();
    for (const o of this.group.children) {
      if (!(o instanceof THREE.Mesh)) continue;
      const mat = o.material as THREE.Material;
      // The bodywork's shape is every car's.
      if ((this.#shiny as readonly THREE.Material[]).includes(mat)) continue;
      (o.geometry as THREE.BufferGeometry).dispose();
      // The caps on the mirrors are drawn with what every tool is.
      if (!(this.#caps as readonly THREE.Object3D[]).includes(o)) mat.dispose();
      o.customDepthMaterial?.dispose();
    }
  }

  /** Lights up the snow still on it, this brightly (0 to 1). */
  light(on: number): void {
    this.#glow.uGlow.value = on;
  }

  /** Where the eyes are, in its own yard. */
  setEye(eye: THREE.Vector3): void {
    this.#eye.value.copy(eye);
  }

  /** Moves the drawn snow toward where the rules have it. Returns true once it's all there. */
  #flow(dt: number): boolean {
    const { amount, loose, cols, rows } = this.#snow;
    const shown = this.#shown;
    const up = 1 - Math.exp(-dt / RISES_S);
    const down = 1 - Math.exp(-dt / FALLS_S);
    const box = this.#box;
    box[0] = cols;
    box[2] = rows;
    box[1] = box[3] = -1;
    let there = true;
    for (let j = 0, k = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++, k++) {
        const to = amount[k] as number;
        const was = shown.amount[k] as number;
        const turned = loose[k] as number;
        const looked = shown.loose[k] as number;
        if (to === was && turned === looked) continue;
        const by = to - was;
        const near = Math.abs(by) < 2e-4 && Math.abs(turned - looked) < 0.01;
        shown.amount[k] = near ? to : was + by * (by > 0 ? up : down);
        shown.loose[k] = near ? turned : looked + (turned - looked) * up;
        there &&= near;
        if (i < box[0]) box[0] = i;
        if (i > box[1]) box[1] = i;
        if (j < box[2]) box[2] = j;
        box[3] = j;
      }
    }
    return there;
  }

  /** Brings the picture up to date with the rules. Returns true if shadows need redrawing. */
  update(dt: number): boolean {
    const s = this.#snow;
    let moved = false;
    this.#caps.forEach((cap, i) => {
      const on = s.caps[i] === true;
      if (cap.visible !== on) moved = true;
      cap.visible = on;
    });
    if (s.changed.cling) {
      s.changed.cling = false;
      const { px, tex } = this.#cling;
      for (let k = 0; k < px.length; k++) px[k] = Math.min(255, (s.cling[k] as number) * 230);
      tex.needsUpdate = true;
    }
    if (!s.changed.top && !this.#flowing) return moved;
    s.changed.top = false;
    this.#flowing = !this.#flow(dt);
    // The first time, all of it. After that, what changed and the squares that look at it.
    const box = dt === Infinity ? [0, s.cols - 1, 0, s.rows - 1] : this.#box;
    const [i0, i1, j0, j1] = box as [number, number, number, number];
    if (i1 < i0) return moved;
    const { amount, loose } = this.#shown;
    const { px, tex } = this.#top;
    const half = (v: number): number => THREE.DataUtils.toHalfFloat(v);
    for (let j = Math.max(0, j0 - LOOKS); j <= Math.min(s.rows - 1, j1 + LOOKS); j++) {
      for (let i = Math.max(0, i0 - LOOKS); i <= Math.min(s.cols - 1, i1 + LOOKS); i++) {
        const k = j * s.cols + i;
        const a = amount[k] as number;
        const h = (s.base[k] as number) + a;
        let round = 0;
        for (const [di, dj] of AROUND) {
          const ii = Math.min(s.cols - 1, Math.max(0, i + di));
          const jj = Math.min(s.rows - 1, Math.max(0, j + dj));
          const n = jj * s.cols + ii;
          round += Math.max(h, (s.base[n] as number) + (amount[n] as number));
        }
        // Where there's next to none, the sheet drops out of sight under the paint.
        px[k * 4] = half(h - 0.012 * Math.max(0, 1 - a / 0.01));
        px[k * 4 + 1] = half(a);
        px[k * 4 + 2] = half(loose[k] as number);
        px[k * 4 + 3] = half(Math.min(1, (round / AROUND.length - h) * 4));
      }
    }
    tex.needsUpdate = true;
    return true;
  }
}

/** The bodywork and the panes, worked out once for each colour and shared by every car that's painted it. */
const models = new Map<string, { geo: THREE.BufferGeometry; pane: THREE.BufferGeometry }>();

export function modelled(
  shape: CarSnow['shape'],
  paint: number,
  wheels = true,
): { geo: THREE.BufferGeometry; pane: THREE.BufferGeometry } {
  const key = `${String(paint)}${wheels ? '' : ' bare'}`;
  const had = models.get(key);
  if (had) return had;
  const shell = new Shell();
  const windows = shape.parked(() => {
    bodySkin(shape, shell);
    const n = shell.index.length;
    fittings(shape, shell, paint, wheels);
    return n;
  });
  const geo = shell.geometry();
  const pane = geo.clone();
  pane.setIndex(
    shell.index.slice(0, windows).filter((_, i, all) => {
      const t = i - (i % 3);
      return [0, 1, 2].some((n) => (shell.pos[(all[t + n] as number) * 3 + 1] as number) > 0.93);
    }),
  );
  models.set(key, { geo, pane });
  return { geo, pane };
}

/** About how long the drawn snow takes to rise, and to go down where the bristles took it (s). */
const RISES_S = 0.075;
const FALLS_S = 0.035;

/** How many squares off a square looks to tell how deep a hollow it's in. */
const LOOKS = 3;
const AROUND = [
  [LOOKS, 0],
  [-LOOKS, 0],
  [0, LOOKS],
  [0, -LOOKS],
] as const;
