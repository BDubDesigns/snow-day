import * as THREE from 'three';

/** What a piece of gear is made of. The shader gives each its own surface, so nothing needs a photo. */
export const GLOVE = 0;
export const NYLON = 1;
export const KNIT = 2;
export const WOOD = 3;
export const METAL = 4;
export const PLASTIC = 5;
export const SNOW = 6;
export const LENSED = 7;
export const WOOL = 8;
export const CHUNKY = 9;

/**
 * The material for everything held close to the eye. World things can be simple; these fill a third
 * of the screen, so they get real roughness, reflections of the sky (the view sets `envMap`), and a fine surface each.
 * `aGear` is (what it's made of, how much snow has stuck to it, soft shade).
 */
export function gearMaterial(noise: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
    envMapIntensity: 0.55,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uNoise'] = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aGear; varying vec3 vGear; varying vec3 vRestP; varying vec3 vRestN;
        #ifdef GEAR_REST
          attribute vec3 aRest;
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGear = aGear; vRestN = normal;
        #ifdef GEAR_REST
          vRestP = aRest; vRestN = vec3(0., 0., 1.);
        #else
          vRestP = position;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGear; varying vec3 vRestP; varying vec3 vRestN; uniform sampler2D uNoise;
        float gRough; float gMetal; float gSnow; float gHeight;
        vec4 wrapNoise(vec3 p, vec3 n, float k) {
          vec3 w = pow(abs(n), vec3(4.)); w /= (w.x + w.y + w.z);
          return texture2D(uNoise, p.zy * k) * w.x + texture2D(uNoise, p.xz * k) * w.y + texture2D(uNoise, p.xy * k) * w.z;
        }
        vec3 bump(vec3 n, vec3 at, float h, float faceSign) {
          vec3 sx = dFdx(at), sy = dFdy(at);
          vec3 r1 = cross(sy, n), r2 = cross(n, sx);
          float det = dot(sx, r1) * faceSign;
          vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          return normalize(abs(det) * n - g);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 rp = vRestP; vec3 rn = normalize(vRestN);
        float kind = floor(vGear.x + .5);
        vec4 big = wrapNoise(rp, rn, 5.);
        vec4 mid = wrapNoise(rp, rn, 21.);
        vec4 tiny = wrapNoise(rp, rn, 74.);
        gRough = .8; gMetal = 0.; gHeight = 0.;
        if (kind < .5) {
          // Work glove: tan leather on the palm and fingertips, dark softshell on the back.
          float edge = rn.y * .9 + (rp.z < -.118 ? -.35 : 0.) + (big.a - .5) * .1 + .12;
          float back = smoothstep(-.03, .03, edge);
          float stitch = smoothstep(.10, .06, abs(edge - .07));
          vec3 leather = mix(vec3(.33, .19, .095), vec3(.47, .30, .16), mid.a) * (.72 + .5 * tiny.b);
          leather = mix(leather, leather * .55, smoothstep(.62, .3, big.b));
          float weave = sin(rp.x * 2600.) * sin(rp.z * 2600.);
          vec3 shell = vec3(.030, .034, .042) * (.8 + .5 * mid.a + .12 * weave);
          // A padded panel across the knuckles.
          float pad = smoothstep(.0, .006, .021 - abs(rp.z + .083)) * back;
          shell = mix(shell, vec3(.075, .078, .085), pad * .8);
          diffuseColor.rgb = mix(leather, shell, back);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), stitch * .7);
          gHeight = mix((mid.a - .5) * .0016 + (tiny.b - .5) * .0009, weave * .00012 + (mid.a - .5) * .0012, back);
          gHeight += pad * .0016 - stitch * .0009;
          gRough = mix(.62 + .2 * mid.b, .88, back);
        } else if (kind < 1.5) {
          // Insulated nylon: creases that pull toward the seams, and a faint ripstop grid.
          vec4 pull = texture2D(uNoise, vec2(rp.x * 1.1, rp.y * 3.4));
          vec4 pull2 = texture2D(uNoise, vec2(rp.x * 2.3 + .3, rp.y * 8.));
          gHeight = (pull.a - .5) * .0065 + (pull2.a - .5) * .0016 + (tiny.b - .5) * .00015;
          diffuseColor.rgb *= .82 + .36 * pull.a;
          gRough = .62 + .16 * mid.b;
        } else if (kind < 2.5) {
          // Ribs and stitches fade out before they're too fine to draw, so they never shimmer.
          float rib = sin(rp.x * 40.) * (1. - smoothstep(.5, 1.6, fwidth(rp.x * 40.)));
          float loop = sin(rp.y * 1100.) * (1. - smoothstep(.4, 1.3, fwidth(rp.y * 1100.)));
          gHeight = rib * .0012 + loop * .0002;
          diffuseColor.rgb *= .95 + .4 * rib + .12 * loop;
          gRough = .95;
        } else if (kind < 3.5) {
          vec4 grain = texture2D(uNoise, vec2(atan(rp.x, rp.y) * .5, rp.z * .33));
          vec4 line = texture2D(uNoise, vec2(atan(rp.x, rp.y) * 2.2, rp.z * .55 + .4));
          diffuseColor.rgb *= .62 + .55 * grain.a + .3 * (line.b - .5);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .08, .05), smoothstep(.66, .82, mid.a) * .35);
          gHeight = (line.a - .5) * .0008;
          gRough = .58 + .2 * grain.b;
        } else if (kind < 4.5) {
          // Scuffed aluminium: scratches run the way the snow slides, brighter where it's worn.
          vec4 scratch = texture2D(uNoise, vec2(rp.x * 26., rp.z * 1.1));
          vec4 scratch2 = texture2D(uNoise, vec2(rp.x * 61. + rp.z * 2., rp.z * 2.6));
          diffuseColor.rgb *= .7 + .35 * scratch.a + .25 * (scratch2.b - .5) - .25 * smoothstep(.6, .8, big.a);
          gHeight = (scratch.b - .5) * .0004 + (big.a - .5) * .0022;
          gRough = .34 + .3 * scratch.a + .15 * big.b;
          gMetal = .82;
        } else if (kind < 5.5) {
          vec4 scratch = texture2D(uNoise, vec2(rp.x * 19., rp.z * 1.3));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .5 + vec3(.3), smoothstep(.62, .8, scratch.a) * .5);
          diffuseColor.rgb *= .86 + .25 * mid.a;
          gHeight = (tiny.b - .5) * .00025 + (scratch.b - .5) * .0004;
          gRough = .42 + .3 * scratch.a;
        } else if (kind > 8.5) {
          // Thick wool knitted by hand: rows of little Vs round whoever's in it. Too far off to tell, it's plain.
          vec2 st = vec2(atan(rp.x, rp.z + .01) * 11., rp.y * 105.);
          float lean = abs(fract(st.x) - .5) * 2.;
          float row = fract(st.y - lean * .8) - .5;
          float yarn = (1. - row * row * 4.) * (1. - pow(abs(lean * 2. - 1.), 3.));
          float near = 1. - smoothstep(.25, .8, max(fwidth(st.y), fwidth(rp.x) * 110.));
          yarn = mix(.55, yarn, near);
          gHeight = yarn * .0021 + (tiny.b - .5) * .0006 * near + (mid.a - .5) * .002;
          diffuseColor.rgb *= .55 + .55 * yarn + .2 * (tiny.b - .5) + .14 * mid.a;
          gRough = 1.;
        } else if (kind > 7.5) {
          // Wool, canvas or denim on somebody across the yard: a soft flat weave and slow folds.
          vec4 fold = texture2D(uNoise, vec2(rp.x * .9 + rp.z * .7, rp.y * 1.6));
          float weave = 1. - smoothstep(.001, .004, length(fwidth(rp)));
          gHeight = (fold.a - .5) * .012 + (tiny.a - .5) * .0009 * weave;
          diffuseColor.rgb *= .78 + .3 * fold.a + .18 * (tiny.b - .5) + .1 * mid.a;
          gRough = .96;
        } else if (kind > 6.5) {
          // A dark mirrored lens.
          gRough = .12 + .06 * mid.a; gMetal = .9;
        } else {
          // Fine grain fades out where it's smaller than a pixel, or it breaks up into blocks.
          float px = length(fwidth(rp));
          gHeight = (mid.a - .5) * .0075 * (1. - .7 * smoothstep(.0012, .004, px)) +
            (tiny.a - .5) * .0036 * (1. - smoothstep(.0006, .002, px)) + (big.a - .5) * .012;
          // White, unless it's been told it's slush or ice, which are wetter too.
          float dry = min(1., diffuseColor.r * 1.05);
          diffuseColor.rgb *= mix(vec3(.80, .87, .97), vec3(.97, .985, 1.), smoothstep(.2, .75, mid.a * .6 + tiny.b * .4));
          gRough = mix(.3, .96, dry);
        }
        // Snow caught in the grain.
        gSnow = (kind > 5.5 && kind < 7.5) || (kind > 7.5 && vGear.y <= 0.) ? 0. : smoothstep(.64, .78, big.a * .35 + mid.a * .3 + tiny.b * .2 + vGear.y * .3);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .94, 1.), gSnow);
        gHeight += gSnow * .0011;
        gRough = mix(gRough, .95, gSnow); gMetal *= 1. - gSnow;
        diffuseColor.rgb *= 1. - vGear.z * .55;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = clamp(gRough, .05, 1.);',
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace(
        '#include <normal_fragment_maps>',
        'normal = bump(normal, -vViewPosition, gHeight, gl_FrontFacing ? 1. : -1.);',
      )
      .replace(
        '#include <aomap_fragment>',
        `float open = 1. - vGear.z;
        reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open * open;
        if (vGear.x > 6.5 && vGear.x < 7.5) reflectedLight.indirectSpecular *= 1.7;
        if (vGear.x > 5.5 && vGear.x < 6.5) totalEmissiveRadiance += vec3(.05, .075, .12);`,
      );
  };
  mat.customProgramCacheKey = () => 'gear';
  return mat;
}

/** Fills in the colour and `aGear` for a plain shape, so it can go straight into the gear material. */
export function asGear(
  geo: THREE.BufferGeometry,
  kind: number,
  colour: number,
  snow = 0,
  shade = 0,
): THREE.BufferGeometry {
  const n = geo.getAttribute('position').count;
  const c = new THREE.Color(colour);
  const col = new Float32Array(n * 3);
  const gear = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col.set([c.r, c.g, c.b], i * 3);
    gear.set([kind, snow, shade], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aGear', new THREE.BufferAttribute(gear, 3));
  geo.deleteAttribute('uv');
  return geo.index ? geo : geo;
}

/** Joins shapes that share the gear attributes into one draw. */
export function joinGear(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const index: number[] = [];
  let base = 0;
  const names = ['position', 'normal', 'color', 'aGear'] as const;
  const data: Record<(typeof names)[number], number[]> = {
    position: [],
    normal: [],
    color: [],
    aGear: [],
  };
  for (const g of parts) {
    const n = g.getAttribute('position').count;
    for (const name of names) {
      const a = g.getAttribute(name);
      for (let i = 0; i < n; i++) data[name].push(a.getX(i), a.getY(i), a.getZ(i));
    }
    const count = g.index ? g.index.count : n;
    for (let i = 0; i < count; i++) index.push(base + (g.index ? g.index.getX(i) : i));
    base += n;
  }
  for (const name of names) out.setAttribute(name, new THREE.Float32BufferAttribute(data[name], 3));
  out.setIndex(index);
  return out;
}
