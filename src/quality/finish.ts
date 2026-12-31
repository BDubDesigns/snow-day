import * as THREE from 'three';

export interface FinishLook {
  /** How many samples an edge is smoothed with. */
  samples: number;
  /** How far apart two things can be and still take light from each other (m): close to, and in the large. */
  nearM: number;
  wideM: number;
  /** How dark it gets where the least light gets in, 0 to 1. 0 leaves it out. */
  dark: number;
  /** The same under a roof, where the light comes from all over. */
  darkInside: number;
  /** How many spots are looked at round each one. */
  spots: number;
  /** Anything nearer than this is in their hands, and takes no light from what's beyond it (m). */
  handsM: number;
  /** It fades out by this far off (m). */
  farM: number;
}

const VERT = /* glsl */ `
out vec2 vUv;
void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

const DEPTH = /* glsl */ `
precision highp float;
uniform highp sampler2D uDepth; uniform vec2 uRange;
float off(vec2 uv) { float d = texture(uDepth, uv).r; return uRange.x * uRange.y / (uRange.y - (uRange.y - uRange.x) * d); }`;

/**
 * How much of the sky's light gets to each spot, going by how far off everything round it is: McGuire's scalable
 * ambient obscurance, at half size. It looks close by for the cracks and further round for the corners.
 */
const SHADE = /* glsl */ `
${DEPTH}
out vec4 shade;
uniform vec2 uTan, uPx, uReach; uniform float uPxPerM, uFar, uHands; uniform vec3 uLens;
vec2 snap(vec2 uv) { return (floor(uv / uPx) + .5) * uPx; }
vec3 at(vec2 uv) { float d = off(uv); return vec3(((uv * 2. - 1.) * uTan + uLens.xy) * d, d); }
void main() {
  // Right on a dot of the picture, or it's between two of them and can't make up its mind.
  vec2 here = (floor(gl_FragCoord.xy) * 2. + .5) * uPx;
  vec3 p = at(here);
  // How far off it is goes along, for smoothing it over later without crossing any edges.
  vec2 kept = vec2(floor(min(p.z / uFar, 1.) * 255.) / 255., fract(min(p.z / uFar, 1.) * 255.));
  if (p.z > uFar) { shade = vec4(1., 1., 0., 1.); return; }
  vec3 l = p - at(here - vec2(uPx.x, 0.)), r = at(here + vec2(uPx.x, 0.)) - p;
  vec3 b = p - at(here - vec2(0., uPx.y)), t = at(here + vec2(0., uPx.y)) - p;
  vec3 dx = abs(l.z) < abs(r.z) ? l : r, dy = abs(b.z) < abs(t.z) ? b : t;
  vec3 n = normalize(cross(dx, dy));
  if (dot(n, p) > 0.) n = -n;
  // Every spot in a block of 4 by 4 looks a different way, and that block is smoothed out afterwards.
  ivec2 px = ivec2(gl_FragCoord.xy) & 3;
  float turn = float((px.x * 4 + px.y * 7 + px.x * px.y * 3) & 15) / 16.;
  // Further round there's too much to miss for that: every picket in a fence would leave a stripe for each way that's
  // looked. So each block looks between the ways that the 15 round it do, and those are smoothed out as well.
  ivec2 block = (ivec2(gl_FragCoord.xy) >> 2) & 3;
  float between = float((block.x * 4 + block.y * 7 + block.x * block.y * 3) & 15) / 16.;
  vec2 dark = vec2(0.);
  for (int i = 0; i < SPOTS; i++) {
    bool wide = (i & 1) == 1;
    float k = (float(i) + .5 + (wide ? fract(turn + between * 7.) * 2. - 1. : turn * .9)) / float(SPOTS);
    float reach = wide ? uReach.y : uReach.x;
    float out2 = min(reach * uPxPerM / p.z, .22 / uPx.y);
    float a = float(i) * 2.399963 + (turn + (wide ? between / 16. : 0.)) * 6.2831853;
    vec2 uv = snap(here + vec2(cos(a), sin(a)) * max(k * out2, 1.5) * uPx);
    if (uv != clamp(uv, 0., 1.)) continue;
    vec3 v = at(uv) - p;
    if (v.z < -.3 && p.z + v.z < uHands) continue;
    float vv = dot(v, v), rr = reach * reach;
    float f = max(rr - vv, 0.) / rr;
    float lean = max(dot(v, n) - .012 * p.z * .1 - .012, 0.) / sqrt(vv + 1e-5);
    dark[wide ? 1 : 0] += f * f * lean;
  }
  dark = dark * 2. / float(SPOTS);
  vec2 open = 1. - clamp(dark * 3.4, 0., 1.);
  shade = vec4(open.x, kept, open.y);
}`;

/** Smooths out what's further round, over a block of blocks. The cracks close by are left as sharp as they are. */
const SMOOTH = /* glsl */ `
precision highp float;
uniform sampler2D uShade; uniform float uFar;
out vec4 shade;
float off(vec4 s) { return (s.g + s.b / 255.) * uFar; }
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy), size = textureSize(uShade, 0);
  shade = texelFetch(uShade, here, 0);
  float mine = off(shade), open = 0., all = 0.;
  if (mine >= uFar) return;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec4 s = texelFetch(uShade, clamp(here + ivec2(x, y) * 4 - ivec2(6), ivec2(0), size - 1), 0);
    float w = 1e-3 + max(0., 1. - abs(off(s) - mine) / (.1 * mine + .05));
    open += s.a * w; all += w;
  }
  shade.a = open / all;
}`;

/** The picture, with that laid over it. */
const OVER = /* glsl */ `
${DEPTH}
in vec2 vUv; out vec4 colour;
uniform sampler2D uPicture, uShade; uniform float uDark, uFar; uniform vec3 uLeft;
void main() {
  vec4 c = texture(uPicture, vUv);
#ifdef SHADED
  float here = off(vUv);
  if (uDark > 0. && here < uFar) {
    ivec2 size = textureSize(uShade, 0);
    ivec2 mid = ivec2(vUv * vec2(size) - .5) - 1;
    float open = 0., all = 0.;
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
      vec4 s = texelFetch(uShade, clamp(mid + ivec2(x, y), ivec2(0), size - 1), 0);
      float d = (s.g + s.b / 255.) * uFar;
      float w = 1e-3 + max(0., 1. - abs(d - here) / (.04 * here + .02));
      open += s.r * s.a * w; all += w;
    }
    float shut = (1. - open / all) * uDark * (1. - smoothstep(uFar * .5, uFar, here));
    // What the sun's full on is lit by that and hardly by the sky, so it's touched the least.
    float bright = dot(c.rgb, vec3(.3, .55, .15));
    shut *= mix(1., .6, smoothstep(.7, .95, bright));
    c.rgb *= mix(vec3(1.), uLeft, shut);
  }
#endif
  colour = vec4(c.rgb, 1.);
}`;

/** What's left where the light can't get in. Out in the snow only the sky's goes missing, so that's blue. */
const SKY = new THREE.Vector3(0.16, 0.24, 0.4);
const LAMPS = new THREE.Vector3(0.27, 0.25, 0.23);

/**
 * What's done to a picture once it's drawn, for a machine with power to spare. It's drawn off the screen, with its
 * edges smoothed there, and then the light that can't get into corners and under things is taken off it. The picture
 * itself comes out just as three.js would put it on the screen.
 */
export class Finish {
  readonly #renderer: THREE.WebGLRenderer;
  #look: FinishLook | null = null;
  #picture: THREE.WebGLRenderTarget | null = null;
  #shade: THREE.WebGLRenderTarget | null = null;
  #smooth: THREE.WebGLRenderTarget | null = null;
  readonly #quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  #shading: THREE.ShaderMaterial | null = null;
  #smoothing: THREE.ShaderMaterial | null = null;
  #over: THREE.ShaderMaterial | null = null;
  readonly #camera = new THREE.Camera();
  readonly #size = new THREE.Vector2(1, 1);
  /** How much of it shows, 0 to 1. */
  strength = 1;
  /** Does all the work even with none of it showing, to see how long it takes. */
  busy = false;

  constructor(renderer: THREE.WebGLRenderer) {
    this.#renderer = renderer;
    const all = new THREE.BufferGeometry();
    all.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    this.#quad = new THREE.Mesh(all);
    this.#quad.frustumCulled = false;
  }

  get on(): boolean {
    return this.#look !== null;
  }

  set look(look: FinishLook | null) {
    if (look === this.#look) return;
    this.#drop();
    this.#look = look;
    if (!look) return;
    const make = (fragmentShader: string, uniforms: string[], defines = {}): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VERT,
        fragmentShader,
        defines,
        uniforms: Object.fromEntries(uniforms.map((u) => [u, { value: null }])),
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
    const shared = ['uDepth', 'uRange', 'uFar'];
    this.#over = make(
      OVER,
      [...shared, 'uPicture', 'uShade', 'uDark', 'uLeft'],
      look.dark > 0 ? { SHADED: '' } : {},
    );
    if (look.dark <= 0) return;
    const own = ['uTan', 'uPx', 'uReach', 'uPxPerM', 'uLens', 'uHands'];
    this.#shading = make(SHADE, [...shared, ...own], { SPOTS: look.spots });
    this.#smoothing = make(SMOOTH, ['uShade', 'uFar']);
  }

  /** From here on, what's drawn goes off the screen. */
  begin(): void {
    const look = this.#look;
    if (!look) return;
    const { x: w, y: h } = this.#renderer.getDrawingBufferSize(this.#size);
    if (this.#picture?.width !== w || this.#picture.height !== h) {
      this.#picture?.dispose();
      this.#picture?.depthTexture?.dispose();
      this.#shade?.dispose();
      this.#smooth?.dispose();
      const flat = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
      const shaded = look.dark > 0;
      const depth = shaded ? new THREE.DepthTexture(w, h, THREE.UnsignedIntType) : null;
      this.#picture = new THREE.WebGLRenderTarget(w, h, {
        samples: look.samples,
        generateMipmaps: false,
        colorSpace: THREE.SRGBColorSpace,
        ...flat,
        depthTexture: depth,
        resolveDepthBuffer: shaded,
      });
      // It's then painted as the screen is, the same colours to the bit, and with the same shaders. The browser mustn't
      // turn those colours into anything on the way in or out, and won't smooth the edges if only one side of it does.
      Object.assign(this.#picture, { isXRRenderTarget: true });
      this.#picture.texture.internalFormat = 'RGBA8';
      const half = (): THREE.WebGLRenderTarget | null => {
        if (!shaded) return null;
        const size = [Math.ceil(w / 2), Math.ceil(h / 2)] as const;
        return new THREE.WebGLRenderTarget(...size, { ...flat, depthBuffer: false });
      };
      [this.#shade, this.#smooth] = [half(), half()];
    }
    this.#renderer.setRenderTarget(this.#picture);
  }

  /** Puts it on the screen, finished. `inside` is under a roof. */
  end(camera: THREE.PerspectiveCamera, inside = false): void {
    const [look, picture, over] = [this.#look, this.#picture, this.#over];
    const [shading, smoothing] = [this.#shading, this.#smoothing];
    if (!look || !picture || !over) return;
    const r = this.#renderer;
    const { width: w, height: h } = picture;
    const set = (m: THREE.ShaderMaterial, values: Record<string, unknown>): void => {
      for (const [name, value] of Object.entries(values)) {
        const u = m.uniforms[name];
        if (u) u.value = value;
      }
    };
    const shared = {
      uDepth: picture.depthTexture,
      uRange: new THREE.Vector2(camera.near, camera.far),
      uFar: look.farM,
    };
    const { autoClear } = r;
    r.autoClear = false;
    const seen = this.busy || this.strength > 0.004;
    if (shading && smoothing && this.#shade && seen) {
      const { elements: e } = camera.projectionMatrix;
      const [ex, ey] = [e[0], e[5]];
      set(shading, {
        ...shared,
        uTan: new THREE.Vector2(1 / ex, 1 / ey),
        uLens: new THREE.Vector3(e[8] / ex, e[9] / ey, 0),
        uPx: new THREE.Vector2(1 / w, 1 / h),
        uPxPerM: (h / 2) * ey,
        uHands: look.handsM,
        uReach: new THREE.Vector2(look.nearM, look.wideM),
      });
      this.#paint(shading, this.#shade);
      set(smoothing, { uShade: this.#shade.texture, uFar: look.farM });
      this.#paint(smoothing, this.#smooth);
    }
    set(over, {
      ...shared,
      uPicture: picture.texture,
      uShade: this.#smooth?.texture ?? null,
      uDark: seen ? Math.max(1e-6, (inside ? look.darkInside : look.dark) * this.strength) : 0,
      uLeft: inside ? LAMPS : SKY,
    });
    this.#paint(over, null);
    r.autoClear = autoClear;
  }

  #paint(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.#quad.material = material;
    this.#renderer.setRenderTarget(to);
    this.#renderer.render(this.#quad, this.#camera);
  }

  #drop(): void {
    this.#picture?.dispose();
    this.#picture?.depthTexture?.dispose();
    this.#shade?.dispose();
    this.#smooth?.dispose();
    this.#shading?.dispose();
    this.#smoothing?.dispose();
    this.#over?.dispose();
    this.#picture = this.#shade = this.#smooth = null;
    this.#shading = this.#smoothing = this.#over = null;
  }
}
