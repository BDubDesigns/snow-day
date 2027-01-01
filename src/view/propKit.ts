import * as THREE from 'three';

/** How a surface is patterned in the shader, so walls and wood need no picture files. */
export const PLAIN = 0;
export const SIDING = 1;
export const PLANKS = 2;
export const BRICK = 3;
export const SHINGLES = 4;
export const BARK = 5;
/** Vinyl siding and ribbed skirting with real grooves in them, for the grooved material only. */
export const LAPS = 6;
export const RIBS = 7;
/** Narrow painted clapboard and laid brick, for the old-boards material only. */
export const BOARDS = 8;
export const LAID = 9;
/** Wide painted shingles with a wavy bottom edge, for the same one. */
export const WAVY = 10;

/** A metal roof with standing seams running down it, painted concrete block, and a wall of round field stones. */
export const SEAMS = 11;
export const BLOCK = 12;
export const STONES = 13;
/** Clipped evergreen: small leaves lying every way over each other, dark in between. */
export const LEAFY = 14;

export const WHITE = 0xf2f6ff;
export const TRIM = 0xe9edf2;
export const BULBS = [0xff5a4d, 0xffc34d, 0x5fd47a, 0x5aa9ff, 0xff8ad1];

/** A light to put a soft halo round. */
export interface Glow {
  x: number;
  y: number;
  z: number;
  colour: number;
  size: number;
}

export interface PieceOptions {
  colour: number;
  /** How readily snow sits on its upward faces (0 none, 1 plenty). */
  snow?: number;
  pattern?: number;
  at?: [number, number, number];
  turn?: [number, number, number];
  scale?: [number, number, number] | number;
  /** It shows from over the road, however small it is. */
  keep?: boolean;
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

  /** With `far`, anything too small to make out from over the road is left off, and round things have fewer sides. */
  constructor(readonly far = false) {}

  /** Everything another one has, moved. */
  join(other: Pieces, m: THREE.Matrix4): this {
    const base = this.#pos.length / 3;
    const normal = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    for (let i = 0; i < other.#pos.length; i += 3) {
      v.fromArray(other.#pos, i).applyMatrix4(m);
      this.#pos.push(v.x, v.y, v.z);
      v.fromArray(other.#norm, i).applyMatrix3(normal).normalize();
      this.#norm.push(v.x, v.y, v.z);
    }
    for (const c of other.#col) this.#col.push(c);
    for (const k of other.#kind) this.#kind.push(k);
    for (const i of other.#index) this.#index.push(base + i);
    return this;
  }

  add(geo: THREE.BufferGeometry, o: PieceOptions): this {
    if (this.far && !o.keep && speck(geo)) return this;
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
    return this.add(softBox(w, h, d, r, this.far ? 2 : steps), o);
  }

  post(r0: number, r1: number, h: number, o: PieceOptions, sides = 10): this {
    return this.add(
      new THREE.CylinderGeometry(r1, r0, h, this.far ? Math.min(sides, 8) : sides),
      o,
    );
  }

  /** A branch, a twig or a stake. From over the road it's a tube with as few sides as it can have. */
  twig(r0: number, r1: number, h: number, o: PieceOptions, sides: number): this {
    if (!this.far) return this.post(r0, r1, h, o, sides);
    const few = sides > 8 ? 5 : 3;
    return this.add(new THREE.CylinderGeometry(r1, r0, h, few, 1, true), { ...o, keep: true });
  }

  ball(r: number, o: PieceOptions, sides = 16): this {
    const detail = this.far ? Math.min(sides, 8) : sides;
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

/**
 * The same shape in blocks this wide (m), which share all their corners, so only the ones in sight are drawn. Everything
 * in a block stays in the order it was in. It's done a little at a time.
 */
export function* inBlocks(
  geo: THREE.BufferGeometry,
  wideM: number,
): Generator<void, THREE.BufferGeometry[]> {
  const index = geo.index?.array;
  const { array: pos } = geo.getAttribute('position');
  if (!index?.length) return [geo];
  const along = (t: number, axis: 0 | 2): number => {
    let sum = 0;
    for (let n = 0; n < 3; n++) sum += pos[(index[t + n] as number) * 3 + axis] as number;
    return Math.floor(sum / 3 / wideM);
  };
  const blocks = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) {
    const key = along(t, 0) * 4096 + along(t, 2);
    let block = blocks.get(key);
    if (!block) blocks.set(key, (block = []));
    block.push(index[t] as number, index[t + 1] as number, index[t + 2] as number);
    if (t % 15_000 === 0) yield;
  }
  const all: THREE.BufferGeometry[] = [];
  for (const own of blocks.values()) {
    const block = new THREE.BufferGeometry();
    for (const [name, list] of Object.entries(geo.attributes)) block.setAttribute(name, list);
    block.setIndex(own);
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const k of own)
      for (let n = 0; n < 3; n++) {
        const v = pos[k * 3 + n] as number;
        if (v < (low[n] as number)) low[n] = v;
        if (v > (high[n] as number)) high[n] = v;
      }
    block.boundingBox = new THREE.Box3(
      new THREE.Vector3().fromArray(low),
      new THREE.Vector3().fromArray(high),
    );
    block.boundingSphere = block.boundingBox.getBoundingSphere(new THREE.Sphere());
    all.push(block);
    yield;
  }
  return all;
}

/** Whether a shape is thinner than a finger both ways, or smaller than a hand. */
function speck(geo: THREE.BufferGeometry): boolean {
  geo.computeBoundingBox();
  const size = (geo.boundingBox as THREE.Box3).getSize(new THREE.Vector3()).toArray();
  const [, middle, long] = size.sort((a, b) => a - b);
  return middle < 0.028 || long < 0.14;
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
 * Siding and skirting you can see the shape of. Each works out which way its surface leans at every
 * spot, so the light catches the edges, and how much the course above shades it. Far off, where the
 * grooves are finer than the screen can show, both ease into their average.
 */
const GROOVES = /* glsl */ `
  bool sideways = flat3.x > flat3.z;
  float along = sideways ? vWorld.z : vWorld.x;
  if (kind > 5.5 && flat3.y < .5) {
    float upLean = 0.; float sideLean = 0.; float shade = 1.; float mean = 1.;
    float run, seen;
    if (kind < 6.5) {
      // Two laps to a sheet. Each lap's bottom edge stands out over the top of the one below.
      run = (vWorld.y - .74) * 8.4;
      seen = 1. - smoothstep(.22, .7, fwidth(run));
      float lap = fract(run);
      float lip = 1. - smoothstep(.03, .11, lap);
      float tucked = smoothstep(.8, .94, lap);
      upLean = .1 - 1.5 * lip + .5 * smoothstep(.07, .13, lap) * (1. - smoothstep(.13, .24, lap));
      shade = 1. - .58 * tucked - .22 * lip;
      mean = .89;
      // Sheets overlap end to end, somewhere different on each row, and none is quite flat.
      float sheet = floor(run * .5);
      float end = along / 3.66 + fract(sin(sheet * 12.9898) * 43758.5);
      float gap = (fract(end) - .5) * 3.66;
      float px = max(fwidth(along) * 1.5, .003);
      shade *= 1. - .5 * (1. - smoothstep(px * .5, px, abs(gap))) * smoothstep(.02, .004, fwidth(along));
      float tone = fract(sin(dot(vec2(floor(end), sheet), vec2(12.98, 78.2))) * 43758.5);
      diffuseColor.rgb *= .975 + .05 * tone;
      vec4 wave = texture2D(uNoise, vec2(along * .16 + tone * 7., vWorld.y * .5 + tone));
      sideLean = (wave.r - .5) * .16; upLean += (wave.g - .5) * .14;
      // Pressed-in wood grain, only near enough to see.
      upLean += (texture2D(uNoise, vec2(along * .7 + tone, vWorld.y * 13.)).r - .5) * .34 * smoothstep(.006, .001, fwidth(along));
    } else {
      // A narrow rib, then a flat, over and over.
      run = along * 7.4;
      seen = 1. - smoothstep(.22, .7, fwidth(run));
      float rib = fract(run);
      float into = smoothstep(0., .07, rib) * (1. - smoothstep(.1, .17, rib));
      float out_ = smoothstep(.33, .4, rib) * (1. - smoothstep(.43, .5, rib));
      sideLean = (out_ - into) * .95;
      shade = 1. - .3 * smoothstep(.47, .53, rib) * (1. - smoothstep(.56, .66, rib)) - .22 * into;
      mean = .95;
      vec4 wave = texture2D(uNoise, vec2(along * .3, vWorld.y * .7));
      sideLean += (wave.r - .5) * .12;
    }
    diffuseColor.rgb *= mix(mean, shade, seen);
    // Splashed and stained low down, and shaded right under the eave.
    float low = 1. - smoothstep(.0, .62, kind < 6.5 ? vWorld.y - .74 : vWorld.y);
    diffuseColor.rgb *= 1. - low * (.1 + .22 * smoothstep(.35, .75, texture2D(uNoise, vec2(along * .9, vWorld.y * .16)).a));
    diffuseColor.rgb *= 1. - .3 * smoothstep(2.62, 2.96, vWorld.y) * step(kind, 6.5);
    lean = (sideways ? vec3(0., upLean, sideLean) : vec3(sideLean, upLean, 0.)) * seen;
  }`;

/**
 * Brick laid flat, seen from above: `p` is where, in metres, with the rows running along x. Gives how red
 * or brown this brick is (0 to 1), how much of a joint this is, and which way the edge of it leans.
 */
export const BRICKWORK = /* glsl */ `
vec4 brickAt(vec2 p, vec2 size, float px) {
  vec2 b = p / size;
  b.x += .5 * mod(floor(b.y), 2.);
  vec2 id = floor(b);
  vec2 f = fract(b) - .5;
  vec2 in2 = (.5 - abs(f)) * size;
  float near = min(in2.x, in2.y);
  float joint = 1. - smoothstep(.0035, .0055 + px, near);
  float worn = 1. - smoothstep(.004, .017, near);
  vec2 way = in2.x < in2.y ? vec2(sign(f.x), 0.) : vec2(0., sign(f.y));
  return vec4(fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5), joint, way * worn);
}
/** What colour a brick is: mostly red, some of them burnt darker or gone pale. */
vec3 brickRed(vec3 red, float tone, vec4 rough) {
  vec3 c = red * (.74 + .46 * tone);
  c = mix(c, red * vec3(.62, .6, .68), step(.86, tone));
  c = mix(c, red * vec3(1.12, 1.24, 1.3), step(tone, .13));
  return c * (.8 + .4 * rough.a) * (.93 + .14 * rough.b);
}`;

const BOARD_BAND = /* glsl */ `
  float boardUpTo(float run, float from, float w) {
    return floor(run) * w + clamp(fract(run) - from, 0., w);
  }
  /** How much of what a pixel sees falls in one band of each board. */
  float boardBand(float run, float from, float w, float pixel) {
    float half_ = .5 * max(pixel, .06);
    return (boardUpTo(run + half_, from, w) - boardUpTo(run - half_, from, w)) / (2. * half_);
  }`;

/** Old painted clapboard, a board to every 11 cm, and brick floors. */
const OLD_BOARDS = /* glsl */ `
  bool sideways = flat3.x > flat3.z;
  float along = sideways ? vWorld.z : vWorld.x;
  if (kind > 7.5 && kind < 8.5 && flat3.y < .5) {
    float run = vWorld.y / .112;
    float wide = max(fwidth(run), .001);
    float seen = 1. - smoothstep(.14, .5, wide);
    float row = floor(run);
    float lap = fract(run);
    // Each board's bottom edge stands proud of the one under it, and throws a line of shade there. Both are
    // measured across the whole pixel, so far off they're faint even lines and never dashed ones.
    float lip = boardBand(run, .0, .1, wide);
    float under = boardBand(run, .89, .11, wide);
    float upLean = .13 - 1.5 * lip * seen;
    float shade = 1. - .6 * under - .14 * lip;
    // Boards butt end to end, somewhere different on every row, and none has quite the same paint left.
    float end = along / 3.1 + fract(sin(row * 12.9898) * 43758.5);
    float gap = (fract(end) - .5) * 3.1;
    float px = max(fwidth(along) * 1.5, .003);
    shade *= 1. - .4 * (1. - smoothstep(px * .5, px, abs(gap))) * smoothstep(.02, .004, fwidth(along));
    float tone = fract(sin(dot(vec2(floor(end), row), vec2(12.98, 78.2))) * 43758.5);
    diffuseColor.rgb *= .955 + .07 * tone;
    vec4 wave = texture2D(uNoise, vec2(along * .13 + tone * 7., vWorld.y * .4 + tone));
    float sideLean = (wave.r - .5) * .1;
    upLean += (wave.g - .5) * .1;
    upLean += (texture2D(uNoise, vec2(along * .6 + tone, vWorld.y * 15.)).r - .5) * .3 * smoothstep(.006, .001, fwidth(along));
    diffuseColor.rgb *= shade;
    // Grime: rain-streaked, and splashed low down.
    float streak = smoothstep(.5, .85, texture2D(uNoise, vec2(along * .8, vWorld.y * .07)).a);
    diffuseColor.rgb *= 1. - .07 * streak - .16 * (1. - smoothstep(.1, .8, vWorld.y)) * (.5 + streak);
    lean = (sideways ? vec3(0., upLean, sideLean) : vec3(sideLean, upLean, 0.)) * seen;
  } else if (kind > 9.5 && flat3.y < .5) {
    // Two courses to a sheet. Each is cut wavy along the bottom, and hangs over the one under it.
    float sway = texture2D(uNoise, vec2(along * .31, floor(vWorld.y / .265) * .37)).r - .5;
    float run = (vWorld.y + sway * .035) / .265;
    float wide = max(fwidth(run), .001);
    float seen = 1. - smoothstep(.2, .6, wide);
    float row = floor(run);
    float lip = boardBand(run, .0, .055, wide);
    float under = boardBand(run, .93, .07, wide);
    float shade = 1. - .46 * under - .08 * lip;
    float end = along / 1.22 + .5 * mod(row, 2.) + .13 * fract(sin(row * 12.9898) * 43758.5);
    float gap = (fract(end) - .5) * 1.22;
    float px = max(fwidth(along) * 1.5, .003);
    shade *= 1. - .3 * (1. - smoothstep(px * .5, px, abs(gap))) * smoothstep(.03, .006, fwidth(along));
    float tone = fract(sin(dot(vec2(floor(end), row), vec2(12.98, 78.2))) * 43758.5);
    diffuseColor.rgb *= .95 + .08 * tone;
    // Pressed to look like grain, running up and down.
    float grain = texture2D(uNoise, vec2(along * 9., vWorld.y * .8 + tone)).r - .5;
    diffuseColor.rgb *= shade * (1. + .1 * grain * smoothstep(.012, .002, fwidth(along)));
    diffuseColor.rgb *= 1. - .14 * (1. - smoothstep(.2, .8, vWorld.y));
    float upLean = .06 - .9 * lip * seen;
    lean = (sideways ? vec3(0., upLean, grain * .3) : vec3(grain * .3, upLean, 0.)) * seen;
  } else if (kind > 8.5 && kind < 9.5) {
    // A floor shows whole bricks lying flat. An edge shows the ends of the ones laid across it.
    bool floor_ = flat3.y > .5;
    vec2 p = floor_ ? vWorld.xz : vec2(along, vWorld.y);
    vec2 size = floor_ ? vec2(.2, .1) : vec2(.1, .08);
    float px = fwidth(p.x) + fwidth(p.y);
    vec4 b = brickAt(p, size, px);
    float seen = 1. - smoothstep(.03, .09, px);
    vec4 rough = texture2D(uNoise, p * 6.1);
    vec3 red = brickRed(diffuseColor.rgb, mix(.5, b.x, seen), rough);
    diffuseColor.rgb = mix(red, vec3(.17, .15, .14), b.y * (.35 + .45 * seen));
    lean = (floor_ ? vec3(b.z, 0., b.w) : sideways ? vec3(0., b.w, b.z) : vec3(b.z, b.w, 0.)) * .5 * seen;
  }`;

/**
 * From the metres things are drawn in to the town's own. Whatever's patterned goes by the town, so a plank is
 * the same plank whichever yard it's seen from.
 */
export const TOWN_FRAME = { value: new THREE.Matrix4() };

/** Walls that aren't drawn flat: a mobile home's vinyl, or an old house's boards and brick. */
export type Walls = 'vinyl' | 'boards';

/**
 * The one material every solid thing shares. It draws siding, planks, brick and bark from numbers,
 * and lays snow on whatever faces the sky.
 */
export function propMaterial(
  noise: THREE.Texture,
  extra: { snowy?: boolean; walls?: Walls | undefined } = {},
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const snowy = extra.snowy ?? true;
  const { walls } = extra;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uNoise'] = { value: noise };
    shader.uniforms['uTown'] = TOWN_FRAME;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform mat4 uTown; attribute vec2 aKind; varying vec2 vKind; varying vec3 vUpN; varying vec3 vWorld; varying vec3 vLocal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vKind = aKind; vLocal = position;
        mat4 toWorld = uTown * modelMatrix;
        #ifdef USE_INSTANCING
          toWorld = toWorld * instanceMatrix;
        #endif
        vUpN = mat3(toWorld) * objectNormal;
        vWorld = (toWorld * vec4(position, 1.)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vKind; varying vec3 vUpN; varying vec3 vWorld; varying vec3 vLocal; uniform sampler2D uNoise; uniform mat4 uTown;${walls === 'boards' ? BRICKWORK + BOARD_BAND : ''}`,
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
        } else if (kind > 4.5 && kind < 5.5) {
          diffuseColor.rgb *= .65 + .8 * texture2D(uNoise, vLocal.xy * vec2(3., .6) + vLocal.z).a;
        } else if (kind > 10.5 && kind < 11.5) {
          // Each seam stands up, so one side of it catches the light and the other's in its shade.
          float run = (flat3.x > flat3.z ? vWorld.z : vWorld.x) / .42;
          float px = fwidth(run);
          float at = fract(run);
          float seen = 1. - smoothstep(.12, .5, px);
          float lit = smoothstep(.04 + px, .02, abs(at - .5));
          float shade = smoothstep(.07 + px, .03, abs(at - .58));
          diffuseColor.rgb *= 1. + seen * (.45 * lit - .5 * shade);
          diffuseColor.rgb *= .94 + .1 * fract(sin(floor(run + .5) * 12.9898) * 43.5);
        } else if (kind > 11.5 && kind < 12.5) {
          vec2 b = wall / vec2(.4, .2); b.x += .5 * step(1., mod(b.y, 2.));
          vec2 e = (.5 - abs(fract(b) - .5)) * vec2(.4, .2);
          float px = fwidth(wall.x) + fwidth(wall.y);
          float joint = smoothstep(.009 + px, .003, min(e.x, e.y)) * (1. - smoothstep(.03, .14, px));
          diffuseColor.rgb *= (.985 + .03 * fract(sin(dot(floor(b), vec2(12.98, 78.2))) * 43758.5)) * (1. - .2 * joint);
          diffuseColor.rgb *= .95 + .1 * fine.a - .1 * (1. - smoothstep(.0, .5, vWorld.y)) * (.5 + nz.b);
        } else if (kind > 12.5 && kind < 13.5) {
          // The nearest stone, and the next nearest. Where they're as near as each other is the mortar.
          vec2 at = wall * vec2(3.4, 4.3) + (nz.rg - .5) * .5;
          float near1 = 9.; float near2 = 9.; float id = 0.;
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
            vec2 c = floor(at) + vec2(float(i), float(j));
            vec2 h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5);
            float d = distance(at, c + .15 + .7 * h);
            if (d < near1) { near2 = near1; near1 = d; id = h.x + h.y; } else near2 = min(near2, d);
          }
          float gap = near2 - near1;
          vec3 stone = mix(vec3(.13, .13, .125), vec3(.33, .31, .28), fract(id * 7.3));
          stone = mix(stone, vec3(.25, .19, .14), step(.72, fract(id * 3.1)));
          stone *= (.75 + .5 * fine.a) * (.72 + .4 * smoothstep(.05, .35, gap));
          diffuseColor.rgb = mix(vec3(.07, .068, .066), stone, smoothstep(.04, .11, gap)) * diffuseColor.rgb * .95;
        } else if (kind > 13.5) {
          // Three layers of them, each turned another way, the nearest one last.
          float px = fwidth(wall.x) + fwidth(wall.y);
          float seen = 1. - smoothstep(.02, .06, px);
          float light = .3;
          for (int i = 0; i < 3; i++) {
            float a = float(i) * 2.1 + .5;
            vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * (wall + float(i) * 3.7) * vec2(24., 40.);
            q.x += .5 * mod(floor(q.y), 2.) + (nz.r - .5) * 2.;
            vec2 id = floor(q);
            float h = fract(sin(dot(id, vec2(12.9898, 78.233)) + float(i)) * 43758.5);
            vec2 f = fract(q) - .5 + (h - .5) * .24;
            float leaf = smoothstep(.5, .36, length(f * vec2(.95, 1.25))) * step(.12, h);
            float tone = .62 + .62 * h + f.x * .55 - .28 * smoothstep(.07, .0, abs(f.y));
            light = mix(light, tone * (.7 + .15 * float(i)), leaf);
          }
          // Hollows in it, where the clippers went in further.
          diffuseColor.rgb *= mix(.72, light, seen) * (.62 + .76 * nz.b);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .86, .95), smoothstep(.62, .78, fine.a * .6 + nz.g * .45 + .1 * wn.y) * .75);
        }
        diffuseColor.rgb *= .93 + .14 * nz.a;
        ${walls ? `vec3 lean = vec3(0.);${walls === 'vinyl' ? GROOVES : OLD_BOARDS}` : ''}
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
    if (walls)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(normal + mat3(viewMatrix) * (lean * mat3(uTown)));`,
      );
  };
  mat.customProgramCacheKey = () => `prop-${snowy ? 'snowy' : 'bare'}${walls ? `-${walls}` : ''}`;
  return mat;
}
