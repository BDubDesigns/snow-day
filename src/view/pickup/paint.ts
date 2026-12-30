import * as THREE from 'three';
import type { Vehicle } from '../../data';

const f = (n: number): string => n.toFixed(4);

const VERTEX = [
  [
    '#include <common>',
    `#include <common>
    attribute float aKind; attribute float aWorn;
    varying vec3 vAt; varying vec3 vAtN; varying float vKind; varying float vWorn;`,
  ],
  [
    '#include <begin_vertex>',
    `#include <begin_vertex>
    vAt = position; vAtN = normal; vKind = aKind; vWorn = aWorn;`,
  ],
] as const;

const DENT = /* glsl */ `
  varying vec3 vAt; varying vec3 vAtN; varying float vKind; varying float vWorn;
  uniform sampler2D uNoise; uniform float uBrake;
  vec3 dent(vec3 n, vec3 at, float h, float faceSign) {
    vec3 sx = dFdx(at), sy = dFdy(at);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1) * faceSign;
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - g);
  }`;

/** Old paint, rust, dull chrome, rubber and the snow that's settled on it, each by what a panel's made of. */
export function pickupMaterial(
  { body, drive }: Vehicle,
  noise: THREE.Texture,
  brake: THREE.IUniform<number>,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const { tyre, archM, waistM, sillM } = body;
  const uniforms = {
    uNoise: { value: noise },
    uBrake: brake,
    uBand: { value: new THREE.Color(body.band) },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    for (const [a, b] of VERTEX) shader.vertexShader = shader.vertexShader.replace(a, b);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${DENT}
        uniform vec3 uBand;
        float cRough; float cMetal; float cHeight; float cDark; vec3 cGlow;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 cp = vAt; vec3 cn = normalize(vAtN);
        cRough = .85; cMetal = 0.; cHeight = 0.; cDark = 0.; cGlow = vec3(0.);
        vec2 q = abs(cn.x) > .6 ? cp.zy : abs(cn.z) > .7 ? cp.xy : cp.xz;
        vec4 nA = texture2D(uNoise, q * .9 + .13);
        vec4 nB = texture2D(uNoise, q * 4.3);
        vec4 nC = texture2D(uNoise, q * 19.);
        float up = smoothstep(.45, .85, cn.y);
        float side = smoothstep(.55, .8, abs(cn.x));
        vec3 rustCol = mix(vec3(.055, .02, .011), vec3(.25, .085, .026), nC.b * .65 + nB.b * .35);
        float d0 = distance(cp.zy, vec2(${f(drive.frontM)}, ${f(tyre.r)}));
        float d1 = distance(cp.zy, vec2(${f(-drive.rearM)}, ${f(tyre.r)}));
        // Which bits hold water: the bottoms of things, round the wheels, and wherever two panels meet.
        float wet = vWorn * .6 + side * (.34 * smoothstep(${f(archM + 0.24)}, ${f(archM)}, min(d0, d1)) + .46 * smoothstep(${f(sillM + 0.2)}, ${f(sillM)}, cp.y)) + .1 * up;
        float bite = nA.a * .42 + nB.a * .4 + nC.a * .18;
        float rust = smoothstep(.0, .05, wet + bite * .8 - .86);
        float blister = smoothstep(-.1, .0, wet + bite * .8 - .86);
        float snowOn = 0.;
        if (vKind < .5 || (vKind > 4.5 && vKind < 5.5)) {
          vec3 col = diffuseColor.rgb;
          cRough = .5 + .14 * nB.a;
          if (!gl_FrontFacing) { col = vec3(.012); cRough = .95; rust = blister = 0.; }
          else {
            if (vKind < .5) {
              // Two colours, with what's left of the bright strip between them.
              float w = fwidth(cp.y);
              float lowY = mix(${f(sillM)}, ${f(waistM)}, .4), highY = ${f(waistM - 0.012)};
              float band = smoothstep(lowY - w, lowY + w, cp.y) * smoothstep(highY + w, highY - w, cp.y) * side;
              col = mix(col, uBand, band);
              float d = min(abs(cp.y - lowY), abs(cp.y - highY));
              float gone = step(.2, fract(cp.z * .37 + .1) ) ;
              float strip = smoothstep(.0095 + w, .0095 - w * .3, d) * side * max(gone, step(highY - .1, cp.y));
              col = mix(col, vec3(.42, .44, .45), strip); cMetal = mix(cMetal, .8, strip); cRough = mix(cRough, .38, strip);
              cHeight += .004 * smoothstep(.013, .006, d) * side;
              float edge = smoothstep(.0095, .0125, d) * smoothstep(.02, .0125, d) * side;
              col *= 1. - .35 * edge;
            }
            // The sun's had the top coat off everything that faces up, in patches.
            float grey = dot(col, vec3(.3, .55, .15));
            float bleached = up * (.35 + .5 * smoothstep(.35, .7, nA.a)) + .18 * nA.a;
            col = mix(col, vec3(grey) * 1.25 + .05, bleached * .62);
            cRough = mix(cRough, .82, bleached);
            col *= .78 + .26 * nB.a + .1 * nC.a;
            // Years of dirt, washed down the sides in streaks.
            float grime = side * texture2D(uNoise, vec2(q.x * 3.1, q.y * .22)).a * smoothstep(1.25, .5, cp.y);
            col = mix(col, vec3(.085, .075, .06), grime * .42);
            // Chips, down to the grey under it.
            float chip = smoothstep(.79, .83, nC.a * .55 + nB.b * .45 + vWorn * .06);
            col = mix(col, vec3(.2, .21, .21), chip * .8);
            // It creeps out from under the paint, and runs down the sides.
            float run = texture2D(uNoise, vec2(q.x * 7., q.y * .5)).a;
            float stain = side * smoothstep(.5, .85, run) * smoothstep(.62, .95, wet + bite * .5) * .5;
            col = mix(col, col * vec3(.8, .47, .29), max(stain, blister * .75));
            col = mix(col, rustCol, rust);
            cRough = mix(cRough, .97, max(rust, blister * .5));
            cHeight += .0022 * blister * (1. - rust) + rust * (nC.a - .5) * .003 - .0012 * rust;
          }
          diffuseColor.rgb = col;
          snowOn = 1.;
        } else if (vKind < 1.5) {
          cRough = .72 + .2 * nB.a; diffuseColor.rgb *= .8 + .4 * nB.a; cDark = .3;
        } else if (vKind < 2.7) {
          // Chrome that's gone cloudy, with freckles.
          float pit = smoothstep(.62, .78, nC.a * .45 + nB.a * .35 + vWorn * .42 + nA.a * .12);
          diffuseColor.rgb = mix(diffuseColor.rgb * (.72 + .2 * nB.a), rustCol, pit * .9);
          cRough = mix(.2 + .22 * nB.a, .95, pit); cMetal = mix(.92, 0., pit);
          float wheel = smoothstep(${f(tyre.r * 0.75)}, ${f(tyre.r * 0.6)}, min(d0, d1)) * step(.6, abs(cp.x)) * step(cp.y, ${f(tyre.r * 1.8)});
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.36, .35, .32), rustCol, smoothstep(.36, .6, nB.a * .5 + nC.a * .5)), wheel * .92);
          cMetal *= 1. - wheel * .9; cRough = mix(cRough, .75, wheel);
          snowOn = .7;
        } else if (vKind < 3.5) {
          cRough = .9; diffuseColor.rgb *= .75 + .4 * nB.a; cDark = .45;
        } else if (vKind < 4.5) {
          vec2 hub = vec2(d0 < d1 ? ${f(drive.frontM)} : ${f(-drive.rearM)}, ${f(tyre.r)});
          float rr = min(d0, d1) / ${f(tyre.r)};
          float turn = atan(cp.y - hub.y, cp.z - hub.x);
          float face = smoothstep(.955, .985, rr);
          // Big square blocks, with the snow packed in between.
          float gap = smoothstep(.27, .36, abs(fract(turn * 8.5 + step(.5, fract(abs(cp.x) * 9.)) * .5) - .5));
          float groove = max(gap, smoothstep(.38, .44, abs(fract(abs(cp.x) * 9.) - .5)));
          diffuseColor.rgb *= .75 + .4 * nB.a;
          cHeight = -.007 * groove * face + .0014 * smoothstep(.3, .5, abs(fract(rr * 18.) - .5)) * (1. - face);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .82, .88), groove * face * smoothstep(.45, .7, nA.a) * .75);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .29, .28), (1. - face) * smoothstep(.35, .75, nA.a) * .4);
          cRough = .93;
        } else if (vKind < 6.5) {
          float r = smoothstep(.2, .62, vWorn * .55 + nB.a * .4 + nC.a * .3);
          diffuseColor.rgb = mix(diffuseColor.rgb * (.7 + .4 * nB.a), rustCol, r);
          cRough = mix(.62, .97, r); cHeight = (nC.a - .5) * .003 * r;
          snowOn = .6;
        } else if (vKind < 7.5) {
          float flute = sin(cp.x * 420.);
          diffuseColor.rgb = vec3(.62, .65, .66) * (.62 + .3 * nB.a + .1 * flute);
          cRough = .16; cMetal = .35; cHeight = .0005 * flute;
        } else if (vKind < 8.5) {
          float grid = (.8 + .2 * sin(cp.x * 420.)) * (.85 + .15 * sin(cp.y * 420.));
          diffuseColor.rgb *= grid; cRough = .2;
          cGlow = vec3(.05 + .85 * uBrake, .03 * uBrake, .002 + .02 * uBrake);
        } else if (vKind < 9.5) {
          diffuseColor.rgb *= .8 + .2 * sin(cp.x * 420.); cRough = .2; cGlow = vec3(.05, .015, 0.);
        } else if (vKind < 10.5) {
          cRough = .95; diffuseColor.rgb *= .9 + .16 * nB.a;
        } else {
          diffuseColor.rgb = vec3(.8, .845, .92) * (.93 + .1 * nC.b);
          cRough = .96; cHeight = (nB.a - .5) * .014 + (nC.a - .5) * .006;
        }
        // Road salt, thrown up behind the wheels and dried on.
        if (vKind < 6.5 && gl_FrontFacing) {
          float salt = smoothstep(.82, .4, cp.y + (nA.a - .5) * .42 + (nB.a - .5) * .16) * (.35 + .4 * nB.b);
          if (vKind > .5 && vKind < 1.5) salt *= .25;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.38, .375, .36), salt * .5);
          cRough = mix(cRough, .92, salt); cMetal *= 1. - salt * .7;
          // And whatever fell on it since they last bothered to brush it off.
          float lies = smoothstep(.55, .78, cn.y) * snowOn;
          float on = smoothstep(.42, .56, lies * (.1 + nA.a * .52 + nB.a * .26 + nC.a * .1) );
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .825, .905) * (.9 + .16 * nC.b), on);
          cRough = mix(cRough, .95, on); cMetal *= 1. - on;
          cHeight = mix(cHeight, .006 + (nC.a - .5) * .005 + (nB.a - .5) * .008, on);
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
        open *= mix(.35, 1., smoothstep(.05, .6, vAt.y));
        reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open;
        totalEmissiveRadiance += cGlow;`,
      );
  };
  mat.customProgramCacheKey = () => 'pickup';
  return mat;
}

/** Its windows: clear enough to see the seat through, frosted in from the corners. */
export function pickupGlass(noise: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0c1416,
    roughness: 0.07,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uNoise: { value: noise }, uBrake: { value: 0 } });
    for (const [a, b] of VERTEX) shader.vertexShader = shader.vertexShader.replace(a, b);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DENT}\nfloat cFrost;`)
      .replace(
        '#include <color_fragment>',
        `vec2 q = abs(vAtN.x) > .6 ? vAt.zy : vAt.xy;
        float rough = texture2D(uNoise, q * 2.3).a * .6 + texture2D(uNoise, q * 11.).a * .4;
        // It gathers along the bottom of the glass first.
        cFrost = smoothstep(.62, .95, rough + smoothstep(1.42, 1.22, vAt.y) * .42);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .86, .93), cFrost);
        float glance = pow(1. - abs(dot(normalize(vViewPosition), normalize(vNormal))), 4.);
        diffuseColor.a = max(.46 + .45 * glance, cFrost * .85);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.06, .8, cFrost);');
  };
  mat.customProgramCacheKey = () => 'pickup-glass';
  return mat;
}
