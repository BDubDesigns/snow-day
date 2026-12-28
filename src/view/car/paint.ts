import * as THREE from 'three';
import type { CarShape } from '../../core/carShape';

const f = (n: number): string => n.toFixed(4);

/**
 * Where the glass is, and every line and lamp on the skin, worked out from the spot's place on the
 * car, so edges stay crisp however close you stand. `glassAt` is below zero on glass.
 */
function skinMap(shape: CarShape): string {
  const { bumper } = shape.data;
  const top = bumper.y;
  return /* glsl */ `
  float quad(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d, float r) {
    // Corners in order. Each side pushes out, and the corners are rounded off by r.
    vec2 e0 = b - a, e1 = c - b, e2 = d - c, e3 = a - d;
    vec2 v0 = p - a, v1 = p - b, v2 = p - c, v3 = p - d;
    vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0., 1.);
    vec2 q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0., 1.);
    vec2 q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0., 1.);
    vec2 q3 = v3 - e3 * clamp(dot(v3, e3) / dot(e3, e3), 0., 1.);
    float s = sign(e0.x * e2.y - e0.y * e2.x + e0.x * e3.y - e0.y * e3.x + .00001);
    vec2 m = min(min(vec2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))),
      min(vec2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)), vec2(dot(q3, q3), s * (v3.x * e3.y - v3.y * e3.x))));
    return -sqrt(m.x) * sign(m.y) - r;
  }
  float boxAt(vec2 p, vec2 mid, vec2 size, float r) {
    vec2 q = abs(p - mid) - size + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
  }
  float lineAt(vec2 p, vec2 a, vec2 b) {
    vec2 v = p - a, e = b - a; return length(v - e * clamp(dot(v, e) / dot(e, e), 0., 1.));
  }
  float glassAt(vec3 p, vec3 n) {
    if (p.y < .87) return 1.;
    float ax = abs(p.x);
    float side = max(
      -1.,
      min(
        quad(p.zy, vec2(-.155, .957), vec2(.735, .957), vec2(.125, 1.262), vec2(-.155, 1.262), .022),
        quad(p.zy, vec2(-.285, .957), vec2(-.285, 1.262), vec2(-.72, 1.25), vec2(-1.105, .985), .03)
      )
    );
    float ends = min(
      quad(vec2(ax, p.z), vec2(-1., .285), vec2(.47, .27), vec2(.6, .865), vec2(-1., .905), .035),
      quad(vec2(ax, p.z), vec2(-1., -.86), vec2(.46, -.85), vec2(.565, -1.345), vec2(-1., -1.365), .035)
    );
    return abs(n.x) > n.y * .9 ? side : ends;
  }
  /** The gaps between panels: how far off the nearest one is. */
  float seamAt(vec3 p, vec3 n) {
    float ax = abs(p.x); float d = 1.;
    if (abs(n.x) > .55 && ax > .56) {
      vec2 q = p.zy;
      d = min(d, lineAt(q, vec2(.775, .3), vec2(.79, .9)));
      d = min(d, lineAt(q, vec2(-.215, .285), vec2(-.22, 1.3)));
      d = min(d, lineAt(q, vec2(-.79, .285), vec2(-.8, .5)));
      d = min(d, lineAt(q, vec2(-.8, .5), vec2(-1.045, .74)));
      d = min(d, lineAt(q, vec2(-1.045, .74), vec2(-1.1, .93)));
      d = min(d, lineAt(q, vec2(-.79, .285), vec2(.775, .285)));
      if (p.x < 0.) d = min(d, abs(boxAt(q, vec2(-1.62, .775), vec2(.075, .06), .02)));
      d = min(d, lineAt(q, vec2(1.69, .62), vec2(1.7, .79)));
    }
    if (n.y > .4 && p.y > .68) {
      d = min(d, lineAt(vec2(ax, p.z), vec2(.71, 1.0), vec2(.66, 2.01)));
      d = min(d, lineAt(vec2(ax, p.z), vec2(0., 1.0), vec2(.71, 1.0)));
      d = min(d, lineAt(vec2(ax, p.z), vec2(.68, -1.47), vec2(.65, -2.06)));
      d = min(d, lineAt(vec2(ax, p.z), vec2(0., -1.49), vec2(.68, -1.47)));
    }
    if (p.z < -1.95 && n.y < .75) {
      d = min(d, lineAt(vec2(ax, p.y), vec2(.65, .84), vec2(.65, .94)));
      d = min(d, lineAt(vec2(ax, p.y), vec2(.335, .6), vec2(.335, .645)));
      d = min(d, lineAt(vec2(ax, p.y), vec2(0., .6), vec2(.335, .6)));
    }
    return d;
  }
  const float BUMPER = ${f(top)};`;
}

const COMMON = /* glsl */ `
  varying vec3 vCar; varying vec3 vCarN; varying float vKind;
  uniform sampler2D uNoise; uniform sampler2D uCling;
  /** The snow still clinging to a spot, from the rules' own picture of the car, face by face. */
  float clingAt(vec3 p, vec3 n) {
    vec3 a = abs(n);
    if (n.y > .62 || (n.y > a.x && n.y > a.z))
      return texture2D(uCling, (vec2(p.x, p.z) / uClingCell + vec2(24.5, 56.5)) / uClingSize).r;
    float up = (p.y - .16) / uClingCell + .5;
    // Round a corner, one face's snow runs into the next.
    float side = smoothstep(-.3, .3, a.x - a.z);
    float flank = texture2D(uCling, vec2(106.5 + p.z / uClingCell, up + (p.x > 0. ? 0. : 32.)) / uClingSize).r;
    float end = texture2D(uCling, vec2(74.5 + (p.z > 0. ? 0. : 52.) + p.x / uClingCell, 64. + up) / uClingSize).r;
    return mix(end, flank, side);
  }
  vec3 dent(vec3 n, vec3 at, float h, float faceSign) {
    vec3 sx = dFdx(at), sy = dFdy(at);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1) * faceSign;
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - g);
  }
  /** Turns "how much is clinging" into patches with ragged edges and brushed streaks. */
  float patchy(vec3 p, vec3 n, float cling) {
    vec2 q = abs(n.x) > .6 ? p.zy : abs(n.z) > .7 ? p.xy : p.xz;
    float big = texture2D(uNoise, q * 1.7).a;
    float mid = texture2D(uNoise, q * 6.1 + .3).a;
    float fine = texture2D(uNoise, q * 23.).b;
    float hold = big * .45 + mid * .33 + fine * .22;
    return smoothstep(-.06, .1, cling * 1.25 - hold);
  }`;

const VERTEX = [
  [
    '#include <common>',
    `#include <common>
    attribute float aKind; varying vec3 vCar; varying vec3 vCarN; varying float vKind;`,
  ],
  [
    '#include <begin_vertex>',
    `#include <begin_vertex>
    vCar = position; vCarN = normal; vKind = aKind;`,
  ],
] as const;

export interface CarLook {
  paint: number;
}

/** The body, trim, wheels and cabin. The windows are holes in it, for the glass to fill. */
export function carMaterial(
  shape: CarShape,
  uniforms: Record<string, THREE.IUniform>,
  paint: number,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(
      shader.uniforms,
      { uPaint: { value: new THREE.Color(paint) }, uBrake: { value: 0 } },
      uniforms,
    );
    for (const [a, b] of VERTEX) shader.vertexShader = shader.vertexShader.replace(a, b);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uGlowCol; uniform float uGlow; uniform float uClingCell; uniform vec2 uClingSize; uniform vec3 uPaint; uniform float uBrake;
        ${COMMON}
        ${skinMap(shape)}
        float cRough; float cMetal; float cHeight; float cDark; vec3 cGlow;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 cp = vCar; vec3 cn = normalize(vCarN);
        cRough = .8; cMetal = 0.; cHeight = 0.; cDark = 0.; cGlow = vec3(0.);
        vec4 nA = texture2D(uNoise, (abs(cn.x) > .6 ? cp.zy : abs(cn.z) > .7 ? cp.xy : cp.xz) * 3.1);
        vec4 nB = texture2D(uNoise, (abs(cn.x) > .6 ? cp.zy : abs(cn.z) > .7 ? cp.xy : cp.xz) * 17.);
        float sticks = 0.;
        if (vKind < .7) {
          float ax = abs(cp.x);
          bool skin = vKind < .2;
          float g = skin ? glassAt(cp, cn) : 1.;
          if (g < 0.) discard;
          vec3 col = uPaint * (.96 + .08 * nA.a);
          cRough = .3 + .06 * nB.b; cMetal = .35;
          sticks = 1.;
          if (!gl_FrontFacing) { col = vec3(.035, .036, .04); cRough = .95; cMetal = 0.; sticks = 0.; }
          else if (skin) {
            // The rubber round each window, and the black pillar between the doors.
            float rubber = smoothstep(.019, .014, g);
            if (abs(cn.x) > .5 && cp.y > .95 && cp.y < 1.268 && cp.z > -.3 && cp.z < -.14) rubber = 1.;
            col = mix(col, vec3(.014), rubber); cRough = mix(cRough, .62, rubber); cMetal *= 1. - rubber;
            cHeight -= .003 * smoothstep(.02, .012, g) * smoothstep(.0, .008, g);
            float seam = seamAt(cp, cn);
            float w = max(length(fwidth(cp)) * .75, .0006);
            // From further off, a gap that's thinner than a dot only darkens it a little.
            float gap = (1. - smoothstep(.0022, .0022 + w * 1.4, seam)) * clamp(.005 / w, .22, 1.);
            col *= 1. - .93 * gap; cRough = mix(cRough, .9, gap); cMetal *= 1. - gap; cDark = gap * .8;
            cHeight -= .0035 * exp(-pow(seam / .005, 2.));
            float nose = smoothstep(1.6, 1.75, cp.z), tail = smoothstep(-1.6, -1.75, cp.z);
            // The crease down the doors, and a rubber strip where other doors would hit.
            float flank = smoothstep(.6, .9, abs(cn.x));
            cHeight += flank * .0035 * (smoothstep(-.012, .012, cp.y - .715) - .57 * smoothstep(.0, .05, cp.y - .715));
            float strip = smoothstep(.0205, .0185, abs(cp.y - .515)) * step(.5, abs(cn.x)) * step(ax, 2.) * step(cp.z, .93) * step(-.87, cp.z);
            col = mix(col, vec3(.02), strip); cRough = mix(cRough, .55, strip); cMetal *= 1. - strip;
            cHeight += .006 * smoothstep(.022, .016, abs(cp.y - .515)) * step(.01, strip + smoothstep(.023, .02, abs(cp.y - .515))) * step(.5, abs(cn.x)) * step(cp.z, .93) * step(-.87, cp.z);
            // Bumpers: painted, with a black strip and an air intake below.
            float low = step(cp.y, BUMPER);
            float bstrip = smoothstep(.0185, .0165, abs(cp.y - .455)) * max(step(1.66, cp.z), step(cp.z, -1.6)) * step(-.5, cn.z * sign(cp.z));
            col = mix(col, vec3(.02), bstrip); cRough = mix(cRough, .55, bstrip); cMetal *= 1. - bstrip;
            cHeight += .005 * bstrip;
            // Nose: lamps that wrap the corner, a slim grille between, and the intake.
            if (cp.z > 1.5 && cp.y < .8) {
              float lampY = .612;
              float lamp = max(boxAt(vec2(ax, cp.y), vec2(.63, lampY), vec2(.215, .064), .022), -(cp.z - 1.87));
              float turnl = max(boxAt(vec2(cp.z, cp.y), vec2(1.79, lampY), vec2(.066, .064), .018), .5 - ax);
              float grille = boxAt(vec2(ax, cp.y), vec2(0., lampY), vec2(.385, .05), .02);
              float intake = boxAt(vec2(ax, cp.y), vec2(0., .315), vec2(.46, .04), .02);
              float rim = min(min(abs(lamp), abs(grille)), min(abs(intake), abs(turnl)));
              if (grille < 0. || intake < 0.) {
                float bars = intake < 0. ? fract(cp.y * 38.) : fract((cp.y - .562) * 33.);
                col = mix(vec3(.004), vec3(.055), smoothstep(.55, .7, bars)); cRough = .5; cMetal = .2; cDark = .6;
                cHeight = -.004 + .003 * smoothstep(.5, .75, bars);
                if (grille < 0. && ax < .036) { col = vec3(.35); cMetal = .9; cRough = .3; cDark = 0.; }
              }
              if (lamp < 0.) {
                // Fluted glass over a bright bowl, darker toward its edges.
                float bowl = 1. - smoothstep(.0, .062, length(vec2((ax - .56) * .62, cp.y - lampY)));
                float bowl2 = 1. - smoothstep(.0, .055, length(vec2((ax - .74) * .7, cp.y - lampY)));
                float flute = sin(ax * 330.);
                col = mix(vec3(.16, .17, .18), vec3(.85, .88, .9), max(bowl, bowl2 * .7)) * (.86 + .14 * flute);
                col *= .55 + .45 * smoothstep(.0, -.02, lamp);
                cRough = .13; cMetal = .55; cHeight = .0006 * flute;
              }
              if (turnl < 0. && lamp > 0.) {
                col = vec3(.85, .28, .02) * (.7 + .3 * sin(cp.z * 420.)); cRough = .16; cMetal = .1;
                cGlow = vec3(.10, .03, .0);
              }
              float edge = 1. - smoothstep(.002, .0065, rim);
              col *= 1. - .85 * edge; cDark = max(cDark, edge * .6);
            }
            // Tail: red lamps with a clear stripe, either side of the plate.
            if (cp.z < -1.5 && cp.y < .9) {
              float lampY = .735;
              float lamp = max(boxAt(vec2(ax, cp.y), vec2(.64, lampY), vec2(.3, .075), .024), cp.z + 1.93);
              float panel = boxAt(vec2(ax, cp.y), vec2(0., lampY), vec2(.325, .088), .02);
              if (panel < 0. && cp.z < -1.9) { col = vec3(.03); cRough = .6; cMetal = 0.; cHeight = -.003; }
              if (lamp < 0.) {
                float grid = (.82 + .18 * sin(cp.x * 380.)) * (.85 + .15 * sin(cp.y * 380.));
                float clear = step(abs(ax - .445), .05) * step(cp.y, lampY - .012);
                float amber = step(abs(ax - .445), .05) * step(lampY - .008, cp.y);
                col = mix(mix(vec3(.42, .012, .016), vec3(.75, .77, .78), clear), vec3(.7, .24, .02), amber) * grid;
                col *= 1. - .7 * step(abs(cp.y - lampY + .01), .002) * step(abs(ax - .445), .05);
                col *= 1. - .7 * step(abs(ax - .497), .002);
                cRough = .14; cMetal = .05; cGlow = vec3(.07 + .85 * uBrake, .03 * uBrake, .002 + .02 * uBrake) * (1. - clear) * (1. - amber);
              }
              float edge = 1. - smoothstep(.002, .0065, min(abs(lamp), abs(panel) + step(-1.9, cp.z)));
              col *= 1. - .85 * edge; cDark = max(cDark, edge * .6);
            }
            // Winter: road salt up the sills and behind the wheels.
            float salt = smoothstep(.5, .18, cp.y + (nA.a - .5) * .3 + (nB.a - .5) * .12);
            salt *= .5 + .3 * nB.b;
            col = mix(col, vec3(.42, .42, .41), salt * .62); cRough = mix(cRough, .85, salt); cMetal *= 1. - salt * .8;
          }
          diffuseColor.rgb = col;
        } else if (vKind < 1.5) {
          cRough = .6 + .2 * nB.a;
        } else if (vKind < 2.7) {
          cRough = vKind > 2.2 ? .5 : .33 + .25 * nB.a; cMetal = vKind > 2.2 ? 0. : .85;
          float road = smoothstep(.34, .1, cp.y) * step(cp.y, .62) * step(.6, abs(cp.x));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.4), road * .5); cRough = mix(cRough, .9, road); cMetal *= 1. - road;
          if (vKind > 2.2) sticks = 1.;
        } else if (vKind < 3.5) {
          cRough = .95; diffuseColor.rgb *= .8 + .4 * nB.a;
        } else {
          // Tread: blocks across the face, ribs round the wall, and snow packed in the grooves.
          float d0 = distance(cp.yz, vec2(${f(shape.data.tyre.r)}, ${f(shape.data.axles[0])}));
          float d1 = distance(cp.yz, vec2(${f(shape.data.tyre.r)}, ${f(shape.data.axles[1])}));
          vec2 hub = d0 < d1 ? vec2(${f(shape.data.tyre.r)}, ${f(shape.data.axles[0])}) : vec2(${f(shape.data.tyre.r)}, ${f(shape.data.axles[1])});
          float rr = min(d0, d1) / ${f(shape.data.tyre.r)};
          float turn = atan(cp.y - hub.x, cp.z - hub.y);
          float face = smoothstep(.955, .985, rr);
          float bite = smoothstep(.32, .4, abs(fract(turn * 11.5 + abs(cp.x) * 9.) - .5));
          float groove = max(bite, smoothstep(.36, .42, abs(fract(abs(cp.x) * 21.) - .5)));
          diffuseColor.rgb *= .8 + .35 * nB.a;
          cHeight = -.005 * groove * face + .0012 * smoothstep(.3, .5, abs(fract(rr * 22.) - .5)) * (1. - face);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .82, .88), groove * face * smoothstep(.5, .75, nA.a) * .7);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .3, .31), (1. - face) * smoothstep(.4, .8, nA.a) * .35);
          cRough = .92;
        }
        if (sticks > .5) {
          float on = patchy(cp, cn, clingAt(cp, cn));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .825, .905) * (.9 + .16 * nB.b), on);
          float left = uGlow * on * step(.3, clingAt(cp, cn));
          diffuseColor.rgb = mix(diffuseColor.rgb, uGlowCol * .5, left * .9);
          cRough = mix(cRough, .95, on); cMetal *= 1. - on; cGlow = mix(cGlow, uGlowCol * uGlow * .5, on); cDark *= 1. - on;
          cHeight = mix(cHeight, .004 + (nB.a - .5) * .006 + (nA.a - .5) * .008, on);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = clamp(cRough, .06, 1.);',
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cMetal;')
      .replace(
        '#include <normal_fragment_maps>',
        'normal = dent(normal, -vViewPosition, cHeight, gl_FrontFacing ? 1. : -1.);',
      )
      .replace(
        '#include <aomap_fragment>',
        `// The closer to the ground under it, the less sky it sees.
        float open = 1. - cDark;
        if (vKind > 2.6 && vKind < 3.5) open *= .5;
        open *= mix(.35, 1., smoothstep(.05, .5, vCar.y));
        reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open;
        totalEmissiveRadiance += cGlow;`,
      );
  };
  mat.customProgramCacheKey = () => 'car';
  return mat;
}

/** The windows: dark, shiny, see-through, and white where snow still clings. */
export function glassMaterial(
  shape: CarShape,
  uniforms: Record<string, THREE.IUniform>,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0c1416,
    roughness: 0.06,
    metalness: 0,
    transparent: true,
    depthWrite: false,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    for (const [a, b] of VERTEX) shader.vertexShader = shader.vertexShader.replace(a, b);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uGlowCol; uniform float uGlow; uniform float uClingCell; uniform vec2 uClingSize; ${COMMON} ${skinMap(shape)}
        float cRough; float cHeight; float cOn;`,
      )
      .replace(
        '#include <color_fragment>',
        `vec3 cp = vCar; vec3 cn = normalize(vCarN);
        float g = vKind < .2 ? glassAt(cp, cn) : 1.;
        if (g > .001) discard;
        vec2 q = abs(cn.x) > .6 ? cp.zy : cp.xz;
        vec4 nA = texture2D(uNoise, q * 3.1); vec4 nB = texture2D(uNoise, q * 17.);
        float cling = clingAt(cp, cn);
        // Glass holds less than paint does: it shows dark through the thin spots.
        cOn = patchy(cp, cn, cling - (abs(cn.x) > .6 ? .1 : 0.));
        // Between snow and clean there's a wet, frosty smear, combed the way a brush goes.
        float comb = texture2D(uNoise, vec2(q.x * 1.3 + q.y * .6, q.y * 19. - q.x * 5.)).a * .55 + nA.a * .45;
        float smear = smoothstep(.03, .34, cling) * smoothstep(.34, .72, comb + cling * .2) * .42;
        float seal = smoothstep(-.012, -.002, g);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .86, .93), max(smear, 0.));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.004), seal);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .825, .905) * (.9 + .16 * nB.b), cOn);
        diffuseColor.rgb = mix(diffuseColor.rgb, uGlowCol * .7, uGlow * cOn * .9);
        vec3 toEye = normalize(vViewPosition);
        float glance = pow(1. - abs(dot(toEye, normalize(vNormal))), 4.);
        diffuseColor.a = max(max(.5 + .45 * glance, smear * .8), max(cOn, seal));
        cRough = mix(mix(.05, .55, smear), .95, cOn);
        cHeight = cOn * (.004 + (nB.a - .5) * .006 + (nA.a - .5) * .008) + smear * .0008;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cRough;')
      .replace(
        '#include <normal_fragment_maps>',
        'normal = dent(normal, -vViewPosition, cHeight, 1.);',
      );
  };
  mat.customProgramCacheKey = () => 'car-glass';
  return mat;
}

/** What the car's paint and glass reflect: the sky, a line of trees and roofs, and snowy ground. */
export function surroundings(sky: THREE.Object3D): THREE.Scene {
  const s = new THREE.Scene();
  s.add(sky);
  const ring = (y0: number, y1: number, r: number, colour: number): void => {
    const g = new THREE.CylinderGeometry(r, r, y1 - y0, 48, 1, true);
    const m = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({ color: colour, side: THREE.BackSide }),
    );
    m.position.y = (y0 + y1) / 2;
    s.add(m);
  };
  ring(-1, 4.2, 40, 0x3c4f52);
  const jag = (a: number, w: number, h: number, colour: number): void => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 1),
      new THREE.MeshBasicMaterial({ color: colour }),
    );
    m.position.set(Math.sin(a) * 36, h / 2 - 1, Math.cos(a) * 36);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  // The house and garage to the north, the neighbours' across the street, and the fence to the east.
  jag(Math.PI, 42, 9, 0x8f7f5c);
  jag(Math.PI + 0.75, 22, 7, 0x7d93a1);
  jag(0.35, 14, 8, 0x8a5548);
  jag(-0.5, 14, 8, 0x74858c);
  jag(Math.PI / 2, 40, 4.5, 0x7d6249);
  for (let i = 0; i < 26; i++) {
    const m = new THREE.Mesh(
      new THREE.ConeGeometry(2.4 + (i % 3), 9 + ((i * 5) % 7), 5),
      new THREE.MeshBasicMaterial({ color: i % 2 ? 0x2e4a45 : 0x51686a }),
    );
    const a = i * 2.4;
    m.position.set(Math.sin(a) * 39, 3, Math.cos(a) * 39);
    s.add(m);
  }
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(60, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xc3d3ea }),
  );
  ground.position.y = -1;
  s.add(ground);
  return s;
}
