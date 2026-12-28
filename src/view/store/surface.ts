import * as THREE from 'three';
import type { GameData } from '../../data';
import { onTheFloor } from '../../core/store';
import { BAY_M, LIGHTS_M } from './sizes';

// What everything in the store but the tools is made of. Each has its own grain and shine, worked out in
// the shader, so the room needs no picture files.
export const PAINT = 0;
/** Square floor tiles, with every other one green in the aisle by the coolers. They shine under the lights. */
export const TILE = 1;
/** Bare wood, with the grain running along x, y or z. */
export const WOOD_X = 2;
export const WOOD_Y = 3;
export const WOOD_Z = 4;
export const IRON = 5;
export const CLOTH = 6;
/** Painted concrete block. */
export const BLOCK = 7;
/** Printed card and tin. */
export const LABEL = 8;
/** The front edge of a shelf, with yellow price tags along it. */
export const LIP = 9;
/** Steel or board with rows of little holes in it, for hanging things on. */
export const PEGS = 10;
/** Narrow planks overhead, running along the front of the store. */
export const CEILING = 11;

/**
 * One material for the whole room. Corners, and the floor round whatever stands on it, get darker the way
 * they do in a real room, worked out from the room's own sizes.
 */
export function storeMaterial(noise: THREE.Texture, data: GameData): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.7 });
  const { room, runs, solids: kept } = data.store;
  const [first] = runs;
  // Where the green tiles go: the aisle between the first run of shelves and the coolers.
  const checked = new THREE.Vector4(
    -room.w / 2,
    (first?.z ?? 0) + (first?.d ?? 0) / 2,
    kept.counter.x + kept.counter.w / 2,
    room.d / 2,
  );
  const solids = onTheFloor(data).map((b) => new THREE.Vector4(b.x, b.z, b.w / 2, b.d / 2));
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uNoise'] = { value: noise };
    shader.uniforms['uRoom'] = { value: new THREE.Vector3(room.w / 2, room.h, room.d / 2) };
    shader.uniforms['uSolids'] = { value: solids };
    shader.uniforms['uChecked'] = { value: checked };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 aKind; varying vec2 vKind; varying vec3 vAt; varying vec3 vFace;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvKind = aKind; vAt = position; vFace = normal;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vKind; varying vec3 vAt; varying vec3 vFace;
        uniform sampler2D uNoise; uniform vec3 uRoom; uniform vec4 uChecked;
        uniform vec4 uSolids[${String(solids.length)}];
        float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
        float sRough; float sMetal; float sShade; vec3 sLean; vec3 sShine;
        /** Wood: long streaks, finer lines in them, and a darker one here and there. */
        vec3 grain(vec3 c, float along, float across, float id) {
          vec4 slow = texture2D(uNoise, vec2(across * 1.7 + id * .37, along * .11 + id * .71));
          vec4 lines = texture2D(uNoise, vec2(across * 9. + id, along * .35 + slow.a * .2));
          c *= .8 + .24 * slow.a + .16 * lines.a;
          return mix(c, c * vec3(.74, .64, .55), smoothstep(.66, .86, lines.b) * .5);
        }
        /** The long lights overhead, seen in the floor: how much of one a ray off it lands on. */
        float lightsIn(vec3 from, vec3 way, float blur) {
          float t = (${LIGHTS_M.toFixed(2)} - from.y) / max(way.y, .05);
          vec2 hit = from.xz + way.xz * t;
          if (abs(hit.x) > uRoom.x || abs(hit.y) > uRoom.z) return 0.;
          float off = abs(mod(hit.x, ${BAY_M.toFixed(1)}) - ${(BAY_M / 2).toFixed(1)});
          float soft = .07 + blur * t;
          float gap = abs(fract((hit.y + uRoom.z - .375) / 3.05) - .5) * 3.05;
          return .1 / soft * smoothstep(soft, 0., off - .05) * smoothstep(1.24 + soft, 1.24 - soft, gap);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 fn = normalize(vFace); vec3 fa = abs(fn);
        float kind = floor(vKind.y + .5);
        vec2 flat2 = fa.y > .6 ? vAt.xz : fa.x > fa.z ? vAt.zy : vAt.xy;
        vec4 soft = texture2D(uNoise, flat2 * .5);
        vec4 fine = texture2D(uNoise, flat2 * 3.1);
        sRough = .82; sMetal = 0.; sShade = 1.; sLean = vec3(0.); sShine = vec3(0.);
        if (kind < .5) {
          diffuseColor.rgb *= .94 + .08 * soft.a + .04 * fine.a;
          sRough = .5 + .16 * fine.a;
        } else if (kind < 1.5) {
          vec2 run = vAt.xz / .305; vec2 id = floor(run); vec2 f = abs(fract(run) - .5);
          float px = max(fwidth(run.x), fwidth(run.y));
          float tone = hash(id.x * 3.1 + id.y * 7.7);
          bool inside = vAt.x > uChecked.x && vAt.z > uChecked.y && vAt.x < uChecked.z && vAt.z < uChecked.w;
          if (inside && mod(id.x + id.y, 2.) < .5) diffuseColor.rgb = vec3(.215, .255, .22);
          diffuseColor.rgb *= .97 + .05 * tone;
          // Little chips of colour all through it, and years of being walked on.
          vec4 chips = texture2D(uNoise, vAt.xz * 1.9 + tone);
          diffuseColor.rgb *= .88 + .22 * chips.b * smoothstep(.03, .006, px * .3) + .06 * fine.a;
          diffuseColor.rgb *= 1. - .16 * smoothstep(.45, .8, soft.a);
          float seam = 1. - smoothstep(.006, .006 + px, .5 - max(f.x, f.y));
          sShade = 1. - .13 * seam * (1. - smoothstep(.06, .3, px));
          vec3 sight = normalize(vAt - cameraPosition);
          vec3 up = normalize(vec3((soft.r - .5) * .014, 1., (soft.g - .5) * .014));
          float glance = pow(1. - max(0., -sight.y), 4.);
          sShine = vec3(.93, .97, 1.) * lightsIn(vAt, reflect(sight, up), .035 + .03 * soft.a) * (.45 + 2.6 * glance);
          sRough = .34 + .2 * fine.a;
        } else if (kind < 4.5) {
          float along = kind < 2.5 ? vAt.x : kind < 3.5 ? vAt.y : vAt.z;
          float across = kind < 2.5 ? vAt.y + vAt.z : kind < 3.5 ? vAt.x + vAt.z : vAt.x + vAt.y;
          // Beams are glued up out of planks, one on another.
          float layer = kind > 3.5 ? floor(vAt.y / .038) : floor(across * 2.);
          diffuseColor.rgb = grain(diffuseColor.rgb, along, across, layer);
          if (kind > 3.5) {
            float f = fract(vAt.y / .038);
            diffuseColor.rgb *= (.9 + .2 * hash(layer + floor(along / 2.7 + hash(layer)))) * (1. - .28 * smoothstep(.12, 0., f) * step(fa.y, .5));
          }
          sRough = .55 + .2 * fine.a;
        } else if (kind < 5.5) {
          diffuseColor.rgb *= .75 + .4 * soft.a;
          sMetal = .75; sRough = .42 + .3 * fine.a;
        } else if (kind < 6.5) {
          float weave = sin(flat2.x * 900.) * sin(flat2.y * 900.) * (1. - smoothstep(.4, 1.4, fwidth(flat2.x * 900.)));
          diffuseColor.rgb *= .8 + .3 * soft.a + .1 * weave;
          sLean = vec3(soft.r - .5, soft.g - .5, soft.g - .5) * .5;
          sRough = .95;
        } else if (kind < 7.5) {
          vec2 b = flat2 / vec2(.406, .203); b.x += .5 * mod(floor(b.y), 2.);
          vec2 f = .5 - abs(fract(b) - .5);
          vec2 px = max(fwidth(b), .001);
          vec2 joint = 1. - smoothstep(vec2(.012, .024), vec2(.012, .024) + px * 1.4, f);
          float seen = 1. - smoothstep(.12, .5, max(px.x, px.y));
          diffuseColor.rgb *= .95 + .06 * hash(floor(b.x) + floor(b.y) * 17.) + .05 * soft.a;
          sShade = 1. - .17 * max(joint.x, joint.y) * seen;
          // Rough under the paint.
          sLean = vec3(fine.r - .5, fine.g - .5, fine.b - .5) * .28 * smoothstep(.01, .002, fwidth(flat2.x));
          sRough = .6;
        } else if (kind < 8.5) {
          diffuseColor.rgb *= .92 + .12 * soft.a;
          sRough = .45 + .2 * fine.a;
        } else if (kind < 9.5) {
          float along = fa.x > fa.z ? vAt.z : vAt.x;
          float each = along / .115; float id = floor(each); float f = fract(each);
          float row = floor(vAt.y * 9.) + floor(fa.x > fa.z ? vAt.x : vAt.z) * 5.;
          float px = fwidth(each);
          float tagged = step(.42, hash(id * 1.7 + row));
          float in1 = smoothstep(.1, .1 + px, f) * smoothstep(.72 + px, .72, f) * tagged;
          vec3 card = mix(vec3(.93, .72, .06), vec3(.86, .85, .8), step(.86, hash(id + row * 3.)));
          float ink = step(.45, fract(f * 7. + hash(id))) * step(.32, f) * (1. - smoothstep(.05, .2, px));
          card *= 1. - .6 * ink;
          diffuseColor.rgb = mix(diffuseColor.rgb, card, in1);
          sRough = .4;
        } else if (kind < 10.5) {
          vec2 h = fract(flat2 / .0254 * .5) - .5;
          float px = fwidth(flat2.x / .0508);
          float hole = 1. - smoothstep(.11, .11 + px, length(h));
          sShade = 1. - mix(.06, .62 * hole, 1. - smoothstep(.2, .6, px));
          diffuseColor.rgb *= .95 + .07 * soft.a;
          sRough = .55;
        } else {
          float run = vAt.z / .13; float id = floor(run); float f = fract(run);
          float px = max(fwidth(run), .004);
          float end = vAt.x / 3.4 + hash(id) * 3.; float eid = floor(end);
          diffuseColor.rgb = grain(diffuseColor.rgb, vAt.x, vAt.z, id + eid * 5.) * (.86 + .24 * hash(id + eid * 3.));
          float seam = 1. - smoothstep(.03, .03 + px * 1.3, min(f, 1. - f));
          float butt = 1. - smoothstep(.001, .001 + fwidth(end) * 1.2, min(fract(end), 1. - fract(end)));
          sShade = 1. - .5 * max(seam, butt) * (1. - smoothstep(.12, .6, px));
          sRough = .5;
        }
        // Corners hold less light.
        vec3 lo = vec3(vAt.x + uRoom.x, vAt.y, vAt.z + uRoom.z);
        vec3 hi = vec3(uRoom.x - vAt.x, uRoom.y - vAt.y, uRoom.z - vAt.z);
        vec3 dark = exp(-max(lo, 0.) / .42) * (1. - clamp(fn, 0., 1.)) + exp(-max(hi, 0.) / .42) * (1. - clamp(-fn, 0., 1.));
        float held = (1. - .42 * min(dark.x, 1.)) * (1. - .42 * min(dark.y, 1.)) * (1. - .42 * min(dark.z, 1.));
        if (fn.y > .5 && vAt.y < .03) {
          for (int i = 0; i < ${String(solids.length)}; i++) {
            vec2 d = max(abs(vAt.xz - uSolids[i].xy) - uSolids[i].zw, 0.);
            held *= 1. - .5 * exp(-length(d) / .22);
          }
        }
        // Down between the shelves there's less of it, and none right under one.
        if (fn.y < .5) held *= mix(.62, 1., smoothstep(0., 1.5, vAt.y));
        diffuseColor.rgb *= sShade;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = clamp(sRough, .08, 1.);',
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace(
        '#include <normal_fragment_maps>',
        'normal = normalize(normal + mat3(viewMatrix) * sLean);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sShine * held;',
      )
      .replace(
        '#include <aomap_fragment>',
        `reflectedLight.indirectDiffuse *= held; reflectedLight.indirectSpecular *= held * held;
        reflectedLight.directDiffuse *= mix(1., held, .75);`,
      );
  };
  mat.customProgramCacheKey = () => 'store';
  return mat;
}
