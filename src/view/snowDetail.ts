import type * as THREE from 'three';
import type { Tier } from '../data';

type Closely = Tier['snow'];

/** Everything snow is drawn with, so it can all be changed over at once. */
const all = new Set<THREE.Material>();
let now: Closely = 'usual';

/** How much of the finest detail shows, 0 to 1. Every shader with it in shares this one. */
export const FINELY = { value: 1 };

/** How closely snow's drawn at the moment. It goes into the shader, so a level that does without pays nothing for it. */
export const snowDetail = {
  get now(): Closely {
    return now;
  },
  set(to: Closely): void {
    if (to === now) return;
    now = to;
    for (const m of all) m.needsUpdate = true;
  },
  add(material: THREE.Material): void {
    all.add(material);
    material.addEventListener('dispose', () => all.delete(material));
  },
};

/** The glitter's the dearest thing in it, and the grit's only for up close. */
export const PLAIN = '#define SNOW_PLAIN';

/**
 * Up close, snow isn't smooth and it isn't lumpy, it's grains: clumps the size of a pea, and then crystals, each
 * catching the sun or not. `lumps` is how far the surface tips, and there's a shade in the dips between. The same
 * noise is laid over itself turned another way, so nothing in it lines up into rows.
 */
export const GRAINS = /* glsl */ `
float upClose = (1. - smoothstep(2., 9., away)) * uFinely;
float dips = 0.;
if (upClose > .003) {
  // On the side of a bank it's laid against that, or it'd be drawn out into streaks.
  float side = smoothstep(.86, .6, upW.y);
  vec2 wall = vec2(dot(vAt.xz, normalize(vec2(-upW.z, upW.x) + 1e-4)), vAt.y);
  vec2 lie = side > .5 ? wall : vAt.xz;
  float edge = 1. - .7 * smoothstep(.5, 0., abs(side - .5));
  vec2 one = vec2(lie.x * .8 + lie.y * .6, lie.y * .8 - lie.x * .6);
  vec2 two = vec2(lie.x * .28 - lie.y * .96, lie.y * .28 + lie.x * .96);
  vec4 peas = mix(texture2D(uNoise, one * 4.3), texture2D(uNoise, two * 7.1), .5);
  vec4 crumbs = mix(texture2D(uNoise, one * 15.7), texture2D(uNoise, two * 23.), .5);
  float finest = (1. - smoothstep(1.2, 4.5, away)) * uFinely * edge;
  float clumpy = upClose * edge * mix(.6, 1.15, near.a);
  lumps += (peas.rg - .5) * mix(.55, 1.3, loose) * clumpy + (crumbs.rg - .5) * mix(.8, 1.3, loose) * finest;
  dips = (smoothstep(.54, .36, peas.a) * .5 * clumpy + smoothstep(.5, .34, crumbs.b) * .5 * finest) * mix(.5, 1., loose);
}`;
