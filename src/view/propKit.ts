import * as THREE from 'three';

/** How a surface is patterned in the shader, so walls and wood need no picture files. */
export const PLAIN = 0;
export const SIDING = 1;
export const PLANKS = 2;
export const BRICK = 3;
export const SHINGLES = 4;
export const BARK = 5;

export interface PieceOptions {
  colour: number;
  /** How readily snow sits on its upward faces (0 none, 1 plenty). */
  snow?: number;
  pattern?: number;
  at?: [number, number, number];
  turn?: [number, number, number];
  scale?: [number, number, number] | number;
}

/** Collects simple shapes into one mesh, so a whole house is a single draw. */
export class Pieces {
  readonly #pos: number[] = [];
  readonly #norm: number[] = [];
  readonly #col: number[] = [];
  readonly #kind: number[] = [];
  readonly #index: number[] = [];
  /** Moves everything added after it, for building at the origin and placing later. */
  frame = new THREE.Matrix4();

  add(geo: THREE.BufferGeometry, o: PieceOptions): this {
    const m = new THREE.Matrix4();
    const s = o.scale ?? 1;
    const at = o.at ?? [0, 0, 0];
    m.compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.turn ?? [0, 0, 0]), 'YXZ')),
      typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s),
    );
    m.premultiply(this.frame);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const base = this.#pos.length / 3;
    const v = new THREE.Vector3();
    const c = new THREE.Color(o.colour);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.#pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.#norm.push(v.x, v.y, v.z);
      this.#col.push(c.r, c.g, c.b);
      this.#kind.push(o.snow ?? 0, o.pattern ?? PLAIN);
    }
    const flip = m.determinant() < 0;
    const count = geo.index ? geo.index.count : p.count;
    const idx = (i: number): number => base + (geo.index ? geo.index.getX(i) : i);
    for (let i = 0; i < count; i += 3) {
      if (flip) this.#index.push(idx(i), idx(i + 2), idx(i + 1));
      else this.#index.push(idx(i), idx(i + 1), idx(i + 2));
    }
    return this;
  }

  box(w: number, h: number, d: number, o: PieceOptions): this {
    return this.add(new THREE.BoxGeometry(w, h, d), o);
  }

  /** A box with rounded edges: snow caps, mittens, the car. */
  soft(w: number, h: number, d: number, r: number, o: PieceOptions, steps = 5): this {
    return this.add(softBox(w, h, d, r, steps), o);
  }

  post(r0: number, r1: number, h: number, o: PieceOptions, sides = 10): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, sides), o);
  }

  ball(r: number, o: PieceOptions, detail = 16): this {
    return this.add(new THREE.SphereGeometry(r, detail, Math.ceil(detail * 0.7)), o);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.#pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.#norm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.#col, 3));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.#kind, 2));
    g.setIndex(this.#index);
    return g;
  }
}

/** A box whose edges are rounded to `r`, by pulling a finely cut box in and pushing it back out. */
export function softBox(
  w: number,
  h: number,
  d: number,
  r: number,
  steps = 5,
): THREE.BufferGeometry {
  const rr = Math.min(r, w / 2, h / 2, d / 2);
  const g = new THREE.BoxGeometry(w, h, d, steps, steps, steps);
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const v = new THREE.Vector3();
  const inner = new THREE.Vector3();
  // Gather the cuts toward the edges, where the curve is.
  const bunch = (x: number, half: number): number => {
    const t = x / half;
    return half * Math.sign(t) * (1 - Math.max(0, 1 - Math.abs(t)) ** 1.7);
  };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.set(bunch(v.x, w / 2), bunch(v.y, h / 2), bunch(v.z, d / 2));
    inner.set(
      THREE.MathUtils.clamp(v.x, rr - w / 2, w / 2 - rr),
      THREE.MathUtils.clamp(v.y, rr - h / 2, h / 2 - rr),
      THREE.MathUtils.clamp(v.z, rr - d / 2, d / 2 - rr),
    );
    v.sub(inner);
    if (v.lengthSq() < 1e-12) v.fromBufferAttribute(n, i);
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    p.setXYZ(i, inner.x + v.x * rr, inner.y + v.y * rr, inner.z + v.z * rr);
  }
  return g;
}

/**
 * The one material every solid thing shares. It draws siding, planks, brick and bark from numbers,
 * and lays snow on whatever faces the sky.
 */
export function propMaterial(
  noise: THREE.Texture,
  extra: { snowy?: boolean } = {},
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const snowy = extra.snowy ?? true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uNoise'] = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aKind; varying vec2 vKind; varying vec3 vUpN; varying vec3 vWorld; varying vec3 vLocal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vKind = aKind; vLocal = position;
        mat4 toWorld = modelMatrix;
        #ifdef USE_INSTANCING
          toWorld = modelMatrix * instanceMatrix;
        #endif
        vUpN = mat3(toWorld) * objectNormal;
        vWorld = (toWorld * vec4(position, 1.)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vKind; varying vec3 vUpN; varying vec3 vWorld; varying vec3 vLocal; uniform sampler2D uNoise;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wn = normalize(vUpN);
        vec3 flat3 = abs(wn);
        vec2 wall = flat3.x > flat3.z ? vWorld.zy : vWorld.xy;
        if (flat3.y > .75) wall = vWorld.xz;
        vec4 nz = texture2D(uNoise, wall * .55);
        vec4 fine = texture2D(uNoise, wall * 2.3);
        float kind = vKind.y;
        if (kind > .5 && kind < 1.5) {
          float lap = fract(vWorld.y * 5.2);
          diffuseColor.rgb *= .93 + .11 * lap - .3 * smoothstep(.1, 0., lap);
        } else if (kind > 1.5 && kind < 2.5) {
          float plank = (flat3.x > flat3.z ? vWorld.z : vWorld.x) * 6.5;
          float edge = abs(fract(plank) - .5);
          diffuseColor.rgb *= .84 + .3 * fract(sin(floor(plank) * 12.9898) * 43.5) - .35 * smoothstep(.44, .5, edge);
          diffuseColor.rgb *= .9 + .25 * texture2D(uNoise, wall * vec2(3.4, .35)).a;
        } else if (kind > 2.5 && kind < 3.5) {
          vec2 b = wall * vec2(4.6, 12.); b.x += step(1., mod(b.y, 2.)) * .5;
          vec2 e = abs(fract(b) - .5);
          float mortar = max(smoothstep(.44, .5, e.x), smoothstep(.38, .5, e.y));
          diffuseColor.rgb = mix(diffuseColor.rgb * (.8 + .5 * fract(sin(dot(floor(b), vec2(12.98, 78.2))) * 43758.5)), vec3(.55, .54, .54), mortar);
        } else if (kind > 4.5) {
          diffuseColor.rgb *= .65 + .8 * texture2D(uNoise, vLocal.xy * vec2(3., .6) + vLocal.z).a;
        }
        diffuseColor.rgb *= .93 + .14 * nz.a;
        ${
          snowy
            ? `float sit = wn.y + (nz.a - .5) * .55 + (fine.b - .5) * .3;
               float snowOn = smoothstep(.52, .66, sit) * step(.01, vKind.x) * smoothstep(0., .35, vKind.x + (nz.a - .5) * .5);
               // Wind plasters a little on the west side of everything.
               snowOn = max(snowOn, smoothstep(.75, .95, vKind.x * (.55 + nz.a * .5) + max(-wn.x, 0.) * .2) * smoothstep(.1, .35, wn.y));
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.92, .95, 1.), snowOn);`
            : ''
        }`,
      );
  };
  mat.customProgramCacheKey = () => `prop-${snowy ? 'snowy' : 'bare'}`;
  return mat;
}
