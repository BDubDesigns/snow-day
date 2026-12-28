import * as THREE from 'three';
import type { GameData } from '../../data';

// What everything in the store but the tools is made of. Each has its own grain and shine, worked out in
// the shader, so the room needs no picture files.
export const PAINT = 0;
/** Floorboards, running from the door to the tools. */
export const FLOOR = 1;
/** Upright boards on a wall. */
export const BOARDS = 2;
/** Bare wood, with the grain running along x, y or z. */
export const WOOD_X = 3;
export const WOOD_Y = 4;
export const WOOD_Z = 5;
export const IRON = 6;
export const CLOTH = 7;
/** The rug by the door: `aKind.x` is unused, and its stripes come from where it lies. */
export const RUG = 8;
/** Printed card and tin: a band round it, like a label. */
export const LABEL = 9;

/**
 * One material for the whole room. Corners, and the floor round whatever stands on it, get darker the way
 * they do in a real room, worked out from the room's own sizes.
 */
export function storeMaterial(
  noise: THREE.Texture,
  { store }: GameData,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.9 });
  const { room } = store;
  const solids = Object.values(store.solids).map(
    (b) => new THREE.Vector4(b.x, b.z, b.w / 2, b.d / 2),
  );
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uNoise'] = { value: noise };
    shader.uniforms['uRoom'] = { value: new THREE.Vector3(room.w / 2, room.h, room.d / 2) };
    shader.uniforms['uSolids'] = { value: solids };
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
        uniform sampler2D uNoise; uniform vec3 uRoom; uniform vec4 uSolids[${String(solids.length)}];
        float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
        float sRough; float sMetal; float sShade; vec3 sLean;
        /** Wood: long streaks, finer lines in them, and a knot here and there. */
        vec3 grain(vec3 c, float along, float across, float id) {
          vec4 slow = texture2D(uNoise, vec2(across * 1.7 + id * .37, along * .11 + id * .71));
          vec4 lines = texture2D(uNoise, vec2(across * 9. + id, along * .35 + slow.a * .2));
          vec4 fine = texture2D(uNoise, vec2(across * 31. + id, along * 1.3));
          c *= .68 + .36 * slow.a + .3 * lines.a;
          c *= .93 + .14 * fine.b;
          c = mix(c, c * vec3(.55, .45, .38), smoothstep(.68, .86, lines.b) * .5);
          return c;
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
        sRough = .82; sMetal = 0.; sShade = 1.; sLean = vec3(0.);
        if (kind < .5) {
          diffuseColor.rgb *= .93 + .1 * soft.a + .05 * fine.a;
          sRough = .62 + .2 * fine.a;
        } else if (kind < 1.5) {
          float run = vAt.x / .135; float id = floor(run); float f = fract(run);
          float end = vAt.z / 2.3 + hash(id) * 3.; float eid = floor(end);
          float px = max(fwidth(run), .004);
          float seam = 1. - smoothstep(.011, .011 + px * 1.2, min(f, 1. - f));
          float butt = 1. - smoothstep(.0012, .0012 + fwidth(end) * 1.2, min(fract(end), 1. - fract(end)));
          float tone = hash(id * 3.1 + eid * 7.7);
          diffuseColor.rgb = grain(diffuseColor.rgb, vAt.z, vAt.x, id + eid * 5.) * (.84 + .3 * tone);
          // Boots have worn a paler path up the middle, and snow has greyed it by the door.
          float path = smoothstep(1.25, .2, abs(vAt.x)) * (.6 + .5 * soft.a);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.28 + vec3(.02), path * .5);
          sShade = 1. - .6 * max(seam, butt) * (1. - smoothstep(.08, .5, px));
          sRough = mix(.4, .62, path) + .18 * fine.a;
          sLean = vec3((tone - .5) * .02, 0., (soft.r - .5) * .05);
        } else if (kind < 2.5) {
          float side = fa.x > fa.z ? vAt.z : vAt.x;
          float run = side / .16; float id = floor(run); float f = fract(run);
          float px = max(fwidth(run), .004);
          float seam = 1. - smoothstep(.016, .016 + px * 1.2, min(f, 1. - f));
          diffuseColor.rgb = grain(diffuseColor.rgb, vAt.y, side, id) * (.9 + .18 * hash(id));
          sShade = 1. - .5 * seam * (1. - smoothstep(.1, .6, px));
          float lip = (smoothstep(.07, .03, f) - smoothstep(.93, .97, f)) * (1. - smoothstep(.1, .4, px));
          sLean = (fa.x > fa.z ? vec3(0., 0., -lip) : vec3(-lip, 0., 0.)) * .5;
          sRough = .7;
        } else if (kind < 5.5) {
          float along = kind < 3.5 ? vAt.x : kind < 4.5 ? vAt.y : vAt.z;
          float across = kind < 3.5 ? vAt.y + vAt.z : kind < 4.5 ? vAt.x + vAt.z : vAt.x + vAt.y;
          diffuseColor.rgb = grain(diffuseColor.rgb, along, across, floor(across * 2.));
          sRough = .5 + .25 * fine.a;
        } else if (kind < 6.5) {
          diffuseColor.rgb *= .75 + .4 * soft.a;
          sMetal = .75; sRough = .42 + .3 * fine.a;
        } else if (kind < 7.5) {
          float weave = sin(flat2.x * 900.) * sin(flat2.y * 900.) * (1. - smoothstep(.4, 1.4, fwidth(flat2.x * 900.)));
          diffuseColor.rgb *= .8 + .34 * soft.a + .12 * weave;
          sLean = vec3(soft.r - .5, soft.g - .5, soft.g - .5) * .5;
          sRough = .95;
        } else if (kind < 8.5) {
          // Woven stripes across it, and a plain border.
          float z = vAt.z * 9.; float band = floor(z);
          vec3 other = hash(band) > .72 ? vec3(.62, .52, .36) : hash(band + 9.) > .6 ? vec3(.05, .1, .17) : diffuseColor.rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, other, smoothstep(0., .08, fract(z)) * .9);
          float weave = sin(vAt.x * 700.) * (1. - smoothstep(.4, 1.4, fwidth(vAt.x * 700.)));
          diffuseColor.rgb *= .75 + .35 * fine.a + .1 * weave;
          sRough = .97;
        } else {
          diffuseColor.rgb *= .92 + .12 * soft.a;
          sRough = .45 + .2 * fine.a;
        }
        // Corners hold less light.
        vec3 lo = vec3(vAt.x + uRoom.x, vAt.y, vAt.z + uRoom.z);
        vec3 hi = vec3(uRoom.x - vAt.x, uRoom.y - vAt.y, uRoom.z - vAt.z);
        vec3 dark = exp(-max(lo, 0.) / .3) * (1. - clamp(fn, 0., 1.)) + exp(-max(hi, 0.) / .3) * (1. - clamp(-fn, 0., 1.));
        float held = (1. - .42 * min(dark.x, 1.)) * (1. - .42 * min(dark.y, 1.)) * (1. - .42 * min(dark.z, 1.));
        if (fn.y > .5 && vAt.y < .03) {
          for (int i = 0; i < ${String(solids.length)}; i++) {
            vec2 d = max(abs(vAt.xz - uSolids[i].xy) - uSolids[i].zw, 0.);
            held *= 1. - .55 * exp(-length(d) / .13);
          }
        }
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
        '#include <aomap_fragment>',
        `reflectedLight.indirectDiffuse *= held; reflectedLight.indirectSpecular *= held * held;
        reflectedLight.directDiffuse *= mix(1., held, .55);`,
      );
  };
  mat.customProgramCacheKey = () => 'store';
  return mat;
}
