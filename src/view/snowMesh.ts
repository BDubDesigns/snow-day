import * as THREE from 'three';
import { deepOf, walkLegs } from '../core/ground';
import { houseIn } from '../core/house';
import { type Lane, padsRound, placeOf, sidewalksRound } from '../core/town';
import { Blocks } from '../core/blocks';
import { REDRAW, type Patch, type SnowField } from '../core/snowField';
import type { Box, GameData, Look } from '../data';
import { BRICKWORK } from './propKit';
import { ORDER } from './order';
import { CARRY_M } from './ride';

import { LEFT_PARTS, type LeftUniforms, leftUniforms, setLeft, throughSheet } from './leftover';
import type { Left } from '../core/job';
import { FINELY, GRAINS, PLAIN, snowDetail } from './snowDetail';
import { TILE, Tiles } from './tiles';

export type Uniforms = Record<string, THREE.IUniform>;

export const SPARKLE = /* glsl */ `
float hash13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
/**
 * Tiny crystals. Each square of a fine grid is one, with facets that take turns: as you move, the angle
 * between the sun, the crystal and your eye changes, and it flashes each time that angle suits one of
 * them. Stand still and the lit ones stay lit. The flashes are quick, but never less than a few frames.
 */
float sparkle(vec3 at, vec3 view, float away) {
  float fine = exp2(floor(log2(max(away, .8)) + .5));
  vec3 cell = floor(at * 170. / fine);
  float a = hash13(cell);
  float b = hash13(cell + 7.7);
  float c = hash13(cell + 3.1);
  vec3 way = normalize(vec3(a, b, c) - .5 + 1e-4);
  vec3 halfway = normalize(uSun + view);
  float turn = abs(fract(dot(halfway, way) * 4.2 + a * 9.) - .5);
  float flash = smoothstep(.062, .02, turn) * (.45 + .55 * b);
  // More of them suit you looking toward the sun, but some do whichever way you look.
  return flash * step(mix(.88, .74, smoothstep(.45, .95, halfway.y)), c);
}`;

/**
 * Two sheets share one shader. The wide one covers the yard in bigger squares. The fine one is a small
 * patch at the full 5 cm that follows the player, and the wide one drops out of sight beneath it.
 * `uFine` is the patch's middle and half its size; a vertex with y = 1 belongs to the patch. Steps get a
 * little sheet of their own at 5 cm, which stays put (y = 2, `uSteps`), so their edges are always crisp.
 * Piles further off get tiles at 5 cm too (y = 3, view/tiles.ts), and `uTiles` says where those are.
 * `uAtRest` is 1 with only the wide sheet and the steps to be seen, and 2 for one plain sheet and no more.
 */
const PLACE = /* glsl */ `
uniform vec4 uSteps; uniform float uMidZ, uEndZ, uAtRest; uniform sampler2D uTiles; uniform vec2 uTileUv;
// None of it goes over the middle of a wide road, where the yard across from it starts.
#ifdef TILED
attribute vec2 aTile;
vec2 placed(vec3 p) {
  vec2 at = p.xz + aTile;
  return vec2(at.x, min(at.y, uEndZ));
}
#else
vec2 placed(vec3 p) {
  vec2 at = p.xz + step(.5, p.y) * step(p.y, 1.5) * uFine.xy;
  return vec2(at.x, min(at.y, uEndZ));
}
#endif
float tiled(vec2 at) { return texture2D(uTiles, (at - vec2(0., uMidZ) + uHalf) * uTileUv).r; }
vec2 fieldUv(vec2 at) { return (at - vec2(0., uMidZ) + uHalf) / (2. * uHalf + uCell) + uTexel * .5; }
float sunk(vec3 p) {
  vec2 d = abs(p.xz - uFine.xy);
  vec2 e = abs(p.xz - uSteps.xy) - uSteps.zw;
  if (p.y > .5 || uAtRest > 1.5) return 0.;
  float steps = step(max(e.x, e.y), -uCell * 1.5);
  if (uAtRest > .5) return steps * .5;
  float under = max(step(max(d.x, d.y), uFine.z - uCell * 1.5), steps);
  vec2 o = vec2(uCell * 1.5, -uCell * 1.5);
  float four = min(min(tiled(p.xz + o.xx), tiled(p.xz + o.xy)), min(tiled(p.xz + o.yx), tiled(p.xz + o.yy)));
  return max(under, step(.5, four)) * .5;
}`;

/**
 * Ice, broken ice, slush and salt. `uCold` holds how much of each is in every square, and `uPlates` the
 * lines the ice breaks along: how far the nearest one is, a shade for each plate, and how it tips.
 */
const ICE_PARTS = /* glsl */ `
uniform sampler2D uCracks, uPlates; uniform vec4 uPlateAt; uniform float uIcy; uniform vec3 uSkyTop, uSkyLow;
float gloss = 0.; float wetGlint = 0.; vec3 iceN = vec3(0., 1., 0.);`;

const ICE_LOOK = /* glsl */ `
vec4 cold = uIcy > .5 ? texture2D(uCold, fuv) : vec4(0.);
if (cold.r + cold.g + cold.b > .012) {
  // Not up the side of the snow next to it.
  cold.gb *= smoothstep(.3, .75, upW.y);
  vec2 pu = (vAt.xz - uPlateAt.xy) / uPlateAt.zw * .5 + .5;
  vec4 plate = texture2D(uPlates, clamp(pu, 0., 1.));
  vec4 fleck = texture2D(uNoise, vAt.xz * 7.3);
  vec4 grit = texture2D(uNoise, vAt.xz * 21.);
  float thin = 1. - smoothstep(.03, .075, field.g);
  // Solid ice: the walk shows through dark and blue, with milky streaks and trapped bubbles.
  float iceOn = smoothstep(.05, .3, cold.r + (near.b - .5) * .22);
  float milk = smoothstep(.42, .78, wide.b * .35 + near.g * .65);
  float bubbles = smoothstep(.7, .8, grain.a) * .5;
  vec3 iceCol = mix(floorCol * vec3(.4, .52, .64), vec3(.66, .8, .9), .12 + milk * .5 + bubbles * .4 + cold.r * .12);
  // Chipped or salted, it goes white and pitted.
  iceCol = mix(iceCol, vec3(.88, .93, .97), smoothstep(.35, .75, cold.a * .5 + cold.b * .55 + fleck.b * .4) * .55);
  // Cracks run along the lines it'll break on, wider and whiter the looser it gets, with fine ones
  // across each plate.
  float cracked = texture2D(uCracks, fuv).r;
  float line = plate.r + (fleck.g - .5) * .05;
  float split = smoothstep(.02, .06, cracked) * (1. - smoothstep(.03 + cracked * .1, .08 + cracked * .16, line));
  float hair = abs(fract((vAt.x * (plate.b - .5) + vAt.z * (plate.a - .5)) * 13. + near.r * 2.6 + plate.g) - .5);
  split = max(split, smoothstep(.3, .75, cracked) * (1. - smoothstep(.02, .07, hair)) * .7);
  iceCol = mix(iceCol, vec3(.74, .85, .93), cracked * .3);
  iceCol = mix(iceCol, vec3(.95, .98, 1.), split * .9);
  iceCol = mix(iceCol, vec3(.1, .16, .22), smoothstep(.5, 1., cracked) * (1. - smoothstep(.0, .05, line)) * .85);
  floorCol = mix(floorCol, iceCol, iceOn);
  // Broken loose: each plate its own shade, with dark gaps between them.
  float brokenOn = smoothstep(.25, .6, cold.b) * smoothstep(.003, .009, field.g) * thin;
  float gap = 1. - smoothstep(.05, .16, plate.r);
  vec3 plateCol = mix(vec3(.5, .66, .78), vec3(.93, .97, 1.), plate.g * .75 + milk * .2);
  plateCol = mix(plateCol, vec3(1.), smoothstep(.34, .16, plate.r) * .5);
  plateCol = mix(plateCol, floorCol * .4, gap);
  floorCol = mix(floorCol, plateCol, brokenOn);
  // Slush: grey and soaked through, lumps of old snow standing in water.
  float lumpy = smoothstep(.4, .63, grain.g * .7 + fleck.r * .3 + (near.a - .5) * .25);
  vec3 slushCol = mix(vec3(.13, .165, .2), vec3(.5, .55, .6), lumpy);
  slushCol *= .8 + .35 * fleck.b;
  float slushOn = smoothstep(.2, .6, cold.g) * smoothstep(.0015, .006, field.g);
  floorCol = mix(floorCol, slushCol, slushOn * .94);
  floorCol = mix(floorCol, floorCol * .62, smoothstep(.15, .5, cold.g) * (1. - slushOn));
  snowCol = mix(snowCol, slushCol * 1.15, smoothstep(.15, .75, cold.g) * .85);
  bare = mix(bare, 1., max(brokenOn, slushOn * thin));
  // Grains of salt lying on top.
  float grains = smoothstep(.74 - cold.a * .2, .8 - cold.a * .2, grit.b * .6 + grit.r * .4) * smoothstep(.02, .15, cold.a);
  floorCol = mix(floorCol, vec3(.98), grains * bare * .85);
  gloss = max(iceOn * (1. - .55 * cold.a) * (1. - .6 * cold.b), max(brokenOn * (1. - gap) * .7, slushOn * (1. - lumpy) * .8 + smoothstep(.2, .7, cold.g) * .25)) * mix(.35, 1., bare);
  wetGlint = slushOn;
  vec2 tip = (plate.ba - .5) * .5 * brokenOn;
  vec2 wave = (near.rg - .5) * .09 + (grain.rg - .5) * .05;
  iceN = normalize(vec3(-upW.x * -.35, 1., -upW.z * -.35) + vec3(tip.x + wave.x, 0., tip.y + wave.y));
  nW = normalize(mix(nW, iceN, clamp(max(iceOn, brokenOn) * bare + slushOn * (1. - lumpy) * .7, 0., 1.)));
}`;

/** The sky and the sun in it. */
const ICE_SHINE = /* glsl */ `
if (gloss > .001) {
  vec3 look = normalize(uEye - vAt);
  float edgeOn = pow(1. - max(dot(iceN, look), 0.), 4.);
  vec3 back = reflect(-look, iceN);
  vec3 sky = mix(uSkyLow, uSkyTop, smoothstep(0., .75, back.y));
  float shade = .45 + .55 * sunlit;
  totalEmissiveRadiance += sky * gloss * (.07 + .75 * edgeOn) * shade;
  float hot = pow(max(dot(back, uSun), 0.), mix(260., 90., wetGlint));
  totalEmissiveRadiance += vec3(1., .93, .8) * hot * gloss * 2.4 * sunlit;
}`;

/**
 * A driveway somebody's clearing: old asphalt, stony up close, darker where the melt has soaked in, with a
 * few hairline cracks. A frosty film shows what's left on it and goes as that does, so bare looks bare.
 */
const TARMAC = /* glsl */ `
vec4 stones = texture2D(uNoise, vAt.xz * 17.);
hard = uDrive * (.8 + .5 * (stones.b - .5) * close + .3 * (pebble.a - .5) + .16 * (wide.b - .5));
hard *= mix(vec3(1.), vec3(.6, .63, .7), smoothstep(.47, .66, wide.a * .5 + near.a * .5));
float split = abs(texture2D(uNoise, vAt.xz * .17 + (near.ba - .5) * .05).a - .5);
hard *= 1. - .5 * smoothstep(.007, .002, split) * smoothstep(.45, .6, near.b);
hard = mix(hard, vec3(.82, .88, .95), smoothstep(.002, .03, field.g) * .6);`;

/**
 * Snow a blade has packed: how dense it is shows in how much lower it stands than its own amount.
 * `uClods` is a block of clods, solid all the way through. Each square keeps how far what's in it has been
 * pushed (`uCarried`, view/ride.ts), so a clod stays where it is in the snow: it goes along with a pile, stays put when
 * the pile does, and comes to light when a shovel cuts down to it. Everything in here repeats every
 * `CARRY_M`, so that's all that has to be kept.
 */
const PACKED_PARTS = /* glsl */ `
uniform highp sampler3D uClods; uniform sampler2D uCarried; uniform float uSquash, uChunky;`;

const PACKED_LOOK = /* glsl */ `
float dense = clamp((1. - field.r / max(field.g, .001)) / uSquash, 0., 1.) * smoothstep(.03, .1, field.g);
float pushed = smoothstep(.12, .55, dense) * smoothstep(.4, .56, loose);
vec3 chunk = vec3(0.);
if (pushed > .01) {
  // Where snow that has moved lies up against snow that hasn't, the clods fade out on both sides.
  vec2 sq = fuv / uTexel - .5;
  ivec2 at0 = ivec2(floor(sq));
  vec2 f = fract(sq);
  vec4 w = vec4((1. - f.x) * (1. - f.y), f.x * (1. - f.y), (1. - f.x) * f.y, f.x * f.y);
  mat4 four = mat4(texelFetch(uCarried, at0, 0), texelFetch(uCarried, at0 + ivec2(1, 0), 0),
    texelFetch(uCarried, at0 + ivec2(0, 1), 0), texelFetch(uCarried, at0 + ivec2(1, 1), 0));
  vec4 way = f.x < .5 ? (f.y < .5 ? four[0] : four[2]) : (f.y < .5 ? four[1] : four[3]);
  vec4 same = vec4(distance(four[0], way), distance(four[1], way), distance(four[2], way), distance(four[3], way));
  pushed *= smoothstep(.45, 1., dot(w, step(same, vec4(.001))));
  // Snow the blade has gone by and left behind has none.
  pushed *= 1. - smoothstep(0., .5, dot(w, step(vec4(3.999), vec4(
    dot(four[0], vec4(1.)), dot(four[1], vec4(1.)), dot(four[2], vec4(1.)), dot(four[3], vec4(1.))))));
  way *= 255.;
  vec3 on = vec3(vAt.x, vAt.y, vAt.z) / ${CARRY_M.toFixed(4)};
  on.xz -= (way.xz * 256. + way.yw) / 65536.;
  // Turned, so the rows of them never line up with the way it's pushed. Whole numbers, so they still repeat.
  vec2 bend = (texture2D(uNoise, on.xz + vec2(on.y, .3)).rg - .5) * .1;
  vec3 lie = vec3(2. * on.x + on.z, 2.236 * on.y, 2. * on.z - on.x);
  lie.xz += bend;
  vec4 big = texture(uClods, lie);
  vec4 bits = texture(uClods, vec3(5. * on.x - 4. * on.z, 6.403 * on.y, 4. * on.x + 5. * on.z) + bend.xyx * 1.7);
  // Some of it is pressed smooth, and some has broken up again.
  float rough = texture2D(uNoise, on.zx + on.y * .7 + .21).a;
  float broken = smoothstep(.38, .62, rough) * uChunky;
  float gaps = max(big.r * big.r * mix(.25, 1., broken), bits.r * bits.r * .6 * broken) * pushed * mix(.45, 1., close);
  lumps *= mix(1., .35, pushed);
  vec3 a = big.gba - .5, b = bits.gba - .5;
  chunk = vec3(2. * a.x - a.z, 2.236 * a.y, a.x + 2. * a.z) / 2.236 * mix(.9, 2.9, broken);
  chunk += vec3(5. * b.x + 4. * b.z, 6.403 * b.y, 5. * b.z - 4. * b.x) / 6.403 * mix(.2, 1.7, broken);
  // Only what tips it along the face of the pile.
  chunk = (chunk - upW * dot(chunk, upW)) * pushed;
  // Pressed hard, light goes in less far and comes back bluer.
  packedCol = mix(vec3(1.), vec3(.9, .945, 1.), pushed * (.6 + .4 * rough));
  packedCol *= mix(vec3(1.), vec3(.6, .73, .93), gaps);
}`;

/**
 * Snow a plow has rolled up: broken lumps, big and small, with crumbs in between and shade in the gaps. They're cut from
 * the same block of clods, a fixed spot in the town for each (`vLie`), or in the pile on the blade, one that rolls along.
 */
const ROLLED_PARTS = /* glsl */ `
uniform highp sampler3D uClods; uniform float uChunky; varying vec3 vLie;`;

const ROLLED_LOOK = /* glsl */ `
float rolled = smoothstep(.35, .8, loose) * smoothstep(.05, .22, field.g);
vec3 chunk = vec3(0.);
if (rolled > .01) {
  vec3 on = vLie / ${CARRY_M.toFixed(4)};
  // Turned different ways, so no rows of them line up with the road or with each other.
  vec2 bend = (texture2D(uNoise, on.xz * .37 + vec2(on.y, .3)).rg - .5) * .22;
  vec3 lie = vec3(.83 * on.x + .37 * on.z, on.y, .83 * on.z - .37 * on.x);
  lie.xz += bend;
  vec4 big = texture(uClods, lie);
  vec4 bits = texture(uClods, vec3(2. * on.x - 1.1 * on.z, 2.3 * on.y, 1.1 * on.x + 2. * on.z) + bend.xyx * 1.7);
  // Some of it has stayed in lumps, and some has gone to crumbs.
  float rough = texture2D(uNoise, on.zx * .31 + on.y * .2 + .21).a;
  float lumpy = smoothstep(.34, .62, rough) * mix(.55, 1., uChunky);
  float seen = rolled * mix(.55, 1., close);
  float gaps = max(big.r * big.r * lumpy, bits.r * bits.r * mix(.65, .4, lumpy)) * seen;
  vec3 a = big.gba - .5, b = bits.gba - .5;
  chunk = vec3(.83 * a.x - .37 * a.z, a.y, .37 * a.x + .83 * a.z) * mix(.7, 2.5, lumpy);
  chunk += vec3(2. * b.x + 1.1 * b.z, 2.3 * b.y, 2. * b.z - 1.1 * b.x) / 2.3 * mix(1.3, .9, lumpy);
  // Only what tips it along the face of the bank.
  chunk = (chunk - upW * dot(chunk, upW)) * seen;
  lumps *= mix(1., .45, rolled);
  packedCol = mix(vec3(1.), vec3(.66, .77, .94), gaps * .85);
}`;

/** The pile on the blade stands in for the snow right in front of that, or it'd slope back down through the steel. */
const BY_BLADE = /* glsl */ `
vec2 toBlade = position.xz - uBlade.xy;
float inFront = toBlade.x * uBlade.z - toBlade.y * uBlade.w;
float overBlade = abs(toBlade.x * uBlade.w + toBlade.y * uBlade.z);
if (overBlade < uBladeTo.x && inFront > -.3) transformed.y = mix(min(transformed.y, .01), transformed.y, smoothstep(uBladeTo.y * .5, uBladeTo.y, inFront));`;

/**
 * A walk laid in brick: rows across it, and a course on end down each side to hold them in. The joints
 * keep a line of snow after the faces of the bricks are clean, and the brick goes dark where it's wet.
 */
const BRICK_WALK = /* glsl */ `
if (laid > .5) {
  bool edging = edgeIn < .205;
  vec2 lie = edging ? edgeAt.yx : edgeAt;
  float px = fwidth(vAt.x) + fwidth(vAt.z);
  vec4 b = brickAt(lie, vec2(.2, .1), px * .7);
  float seen = 1. - smoothstep(.03, .1, px);
  slabCol = brickRed(uBrick, mix(.5, b.x, seen), texture2D(uNoise, vAt.xz * 6.1));
  slabCol = mix(slabCol, slabCol * vec3(.56, .52, .56), smoothstep(.46, .7, wide.a * .5 + near.a * .5) * .8);
  slabCol = mix(slabCol, vec3(.15, .13, .12), b.y * (.3 + .5 * seen));
  slabCol = mix(slabCol, vec3(.15, .13, .12), smoothstep(.012, .004, abs(edgeIn - .205)) * .75 * seen);
  slabCol = mix(slabCol, vec3(.82, .88, .95), smoothstep(.002, .03, field.g) * .55);
  // The last of it sits in the joints, but not up the side of the snow next to it.
  slabCol = mix(slabCol, vec3(.86, .91, .97), b.y * seen * smoothstep(.0004, .006, field.g) * smoothstep(.75, .97, upW.y) * .8);
  vec2 tip = (edging ? b.wz : b.zw) * .45 * seen * bare;
  nW = normalize(nW + (legAcross ? vec3(tip.y, 0., tip.x) : vec3(tip.x, 0., tip.y)));
}`;

/** A road ploughed further than this to each side is wide enough for cars to pass, so there are wheel tracks each way (m). */
const TWO_WAY_M = 3.2;

/**
 * Which road a spot is on, if any: how far onto it, how far over from its middle, and which way it goes. Each
 * of `uLanes` is where a street's middle is, its two ends, and how far it's ploughed to each side, less than
 * nothing if it runs along z. Where two cross, the nearer one's wheel tracks win. A wide one has a lane each way.
 * From the one that `uSnowedIn` counts to on, nobody has plowed them (0 is none, and 1 is every one).
 */
const LANES = /* glsl */ `
float onRoad = 0.; float roadIs = 0.; float overM = 1e4; float laneM = 0.; float crossed = 0.; vec2 roadWay = vAt.xz;
for (int i = 0; i < LANE_COUNT; i++) {
  vec4 lane = uLanes[i];
  float halfM = abs(lane.w);
  vec2 at = lane.w > 0. ? vAt.xz : vAt.zx;
  float past = max(0., max(lane.y - at.x, at.x - lane.z));
  float off = length(vec2(past, at.y - lane.x));
  // One nobody has plowed starts where the one it turns off ends.
  if (uSnowedIn > 1.5 && float(i) > uSnowedIn - 1.5 && onRoad > .5) continue;
  float mine = 1. - smoothstep(.1, 1., (off - halfM) / uShoulder + (grain.a - .5) * .5);
  crossed = max(crossed, min(onRoad, mine));
  onRoad = max(onRoad, mine);
  if (off < abs(overM)) { overM = off; roadIs = float(i); roadWay = at; laneM = halfM > ${TWO_WAY_M.toFixed(1)} ? halfM * .42 : 0.; }
}`;

/** Snow on the road this thin is just what's driven flat there (m). It hides a scrape or two. */
const ROAD_FILM_M = 0.02;

/** How wide the border down each side of a worn walk is (m). */
const BORDER_M = 0.17;

/**
 * Old concrete that has weathered down to the stones in it: dark, rough and cracked, with moss in the
 * joints. A narrow buff border runs down both sides, so it's plain where the walk ends. It's warm and
 * well short of white, since a pale one looks just like snow they missed.
 */
const WORN_WALK = /* glsl */ `
if (worn.y > .5 && laid < .5) {
  float px = fwidth(vAt.x) + fwidth(vAt.z);
  float seen = 1. - smoothstep(.012, .05, px);
  // Two sizes of the same noise, turned different ways, so no pattern repeats where they can see it.
  vec2 a = vec2(vAt.x * .81 + vAt.z * .59, vAt.z * .81 - vAt.x * .59);
  vec2 b = vec2(vAt.x * .34 - vAt.z * .94, vAt.z * .34 + vAt.x * .94);
  vec4 grit = texture2D(uNoise, a * 2.7);
  vec4 speck = mix(texture2D(uNoise, a * 6.1 + .37), texture2D(uNoise, b * 9.7), .5);
  vec3 old = uPath * vec3(.6, .6, .585) * (.8 + .34 * (grit.b - .5) + .3 * wide.b);
  old *= 1. + seen * 1.4 * (speck.b - .5);
  old = mix(old, vec3(.5, .48, .44), smoothstep(.54, .66, speck.g) * .5 * seen);
  old = mix(old, old * .5, smoothstep(.45, .34, speck.a) * .6 * seen);
  vec3 buff = vec3(.37, .285, .185) * (.92 + .3 * (grit.a - .5) + .5 * (speck.b - .5) * seen);
  float edge = min(abs(fract(worn.x / 1.9 + .5) - .5) * 1.9, abs(rimmed - ${BORDER_M.toFixed(3)}));
  edge += (grit.r - .5) * .006;
  slabCol = mix(buff, old, smoothstep(-.5, .5, (rimmed - ${BORDER_M.toFixed(3)}) / max(px, .002)));
  // A crack or two, wandering off across a slab.
  float vein = abs(texture2D(uNoise, a * .17 + .13, 3.5).r - .5) + (grit.g - .5) * .004;
  slabCol *= 1. - .6 * smoothstep(.0045, .001, vein) * smoothstep(.5, .54, wide.g) * seen;
  slabCol = mix(slabCol, slabCol * vec3(.6, .64, .7), smoothstep(.46, .7, wide.a * .5 + near.a * .5) * .75);
  slabCol = mix(slabCol, vec3(.1, .12, .06), smoothstep(.011 + px, .004, edge) * .8);
  slabCol = mix(slabCol, vec3(.17, .21, .09), smoothstep(.06, .01, min(edge, rimmed)) * smoothstep(.45, .68, grit.b * .5 + near.g * .5) * .7);
  slabCol = mix(slabCol, vec3(.82, .88, .95), smoothstep(.002, .03, field.g) * .55);
}`;

/**
 * The road: snow the plough left driven flat and grey, worn through to wet asphalt where the wheels go.
 * It's part of the ground, so whatever gets pushed out onto it stands out, and so does clearing it off.
 */
const ROAD = /* glsl */ `
if (onRoad > 0.) {
  vec4 dirt = texture2D(uNoise, roadWay * vec2(.21, 1.3));
  float over = overM + (wide.r - .5) * .35;
  float wheels = smoothstep(.42, .1, abs(abs(abs(over) - laneM) - .8) + (dirt.b - .5) * .3);
  vec3 driven = mix(vec3(.66, .71, .78), vec3(.8, .85, .91), smoothstep(.35, .7, dirt.a * .6 + near.b * .4));
  driven *= .93 + .14 * grain.b;
  vec3 wetRoad = uDrive * (.5 + .22 * grain.a + .2 * (pebble.b - .5) * close);
  // Where two roads cross, everybody has turned a different way.
  wheels = mix(wheels, .42, crossed);
  float worn = smoothstep(.5, .85, wheels * .8 + (near.a - .5) * .7 + (grain.g - .5) * .3);
  // Scraped by a blade: wet asphalt, with the last of the snow smeared along it where the road dips.
  if (uSnowedIn > .5 && roadIs > uSnowedIn - 1.5) {
    vec4 smear = texture2D(uNoise, roadWay * vec2(.055, 1.9));
    float film = smoothstep(.46, .7, smear.b * .62 + near.a * .28 + (grain.g - .5) * .3);
    driven = mix(vec3(.62, .67, .74), vec3(.84, .88, .94), smear.a);
    wetRoad = uDrive * (.62 + .3 * (grain.a - .5) + .25 * (pebble.b - .5) * close);
    worn = 1. - film * .62;
  }
  hard = mix(hard, mix(driven, wetRoad, worn * .8), onRoad);
}`;

/**
 * A hill stands up in front of the sky, which the haze is never quite the same colour as. So the far side of
 * one thins out to nothing, a dot at a time, and there's no hard edge along the top of it.
 */
const LOST_IN_HAZE = /* glsl */ `
#ifdef USE_FOG
  float lost = smoothstep(mix(fogNear, fogFar, .42), fogFar * .97, vFogDepth) * smoothstep(1., 4., vAt.y);
  if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) < lost) discard;
#endif`;

/**
 * An old parking lot: gray asphalt with the stones showing in it, cracks somebody has run tar along, darker
 * where it's been patched or cars have dripped on it, and a dusting of snow blown into the low spots.
 */
const PARKING_LOT = /* glsl */ `
if (tarred > .5) {
  float px = fwidth(vAt.x) + fwidth(vAt.z);
  float seen = 1. - smoothstep(.02, .09, px);
  vec2 a = vec2(vAt.x * .81 + vAt.z * .59, vAt.z * .81 - vAt.x * .59);
  vec2 b = vec2(vAt.x * .34 - vAt.z * .94, vAt.z * .34 + vAt.x * .94);
  vec4 broad = texture2D(uNoise, a * .023 + .4);
  vec4 stones = texture2D(uNoise, a * 7.3);
  // Blotches in three sizes, turned different ways so they never line up, and each pulled gently out of true.
  vec2 bend = texture2D(uNoise, b * .011 + .7, 3.5).rg - .5;
  vec4 blot = texture2D(uNoise, a * .53 + bend * 2.6);
  vec4 patchy = texture2D(uNoise, b * .137 + bend.yx * .9);
  vec4 scrap = texture2D(uNoise, b * 1.31 + bend * 3.1);
  slabCol = uDrive * (.98 + .34 * (broad.a - .5) + .3 * (patchy.b - .5)) * (.93 + .14 * scrap.g);
  slabCol *= 1. + seen * (.7 * (stones.b - .5) + .5 * (pebble.g - .5));
  // The cracks wander, and the tar on them is as wide as a hand.
  float vein = abs(texture2D(uNoise, a * .041 + .13, 1.5).r - .5) + (grain.g - .5) * .006;
  slabCol *= 1. - .38 * smoothstep(.007, .002, vein) * smoothstep(.49, .56, broad.b * .5 + patchy.g * .5);
  slabCol *= 1. - .22 * smoothstep(.6, .68, patchy.a);
  // What the plow left has blown into drifts here and there, thin and ragged at the edges, and most of it is bare.
  float lies = patchy.r * .38 + broad.g * .5 + blot.a * .24 + scrap.a * .13;
  float dust = smoothstep(.64, .78, lies) + smoothstep(.55, .1, rimmed + blot.r * .5);
  slabCol = mix(slabCol, vec3(.8, .86, .93), min(.55, dust * .55));
}`;

/**
 * A field with cut corn in it, which goes by the town's own metres. The snow lies in low ridges over the rows, and what's left of
 * the stalks shows through along the top of each, more or less of it from one patch to the next. Under deep snow there's none to
 * be seen. Far off, where a row's finer than the screen can show, it's only the colour of them that's left.
 */
const CORN = /* glsl */ `
float sown = 0.;
for (int i = 0; i < CORN_COUNT; i++) {
  vec2 in2 = uCorn[i].zw - abs(vAt.xz - uCorn[i].xy);
  sown = max(sown, smoothstep(.6, 2.2, min(in2.x, in2.y) + (near.a - .5) * 1.5));
}
float stalks = 0.;
if (sown > .01) {
  float run = vAt.z / uCornRowM + (near.r - .5) * .1;
  float px = fwidth(run);
  float seen = 1. - smoothstep(.22, .8, px);
  float at = fract(run + .5) - .5;
  lumps.y -= sin(at * 6.2832) * .34 * seen * sown;
  float bits = texture2D(uNoise, vAt.xz * vec2(1.9, 3.1)).a * .6 + grain.a * .4;
  float patchy = smoothstep(.3, .7, wide.b * .55 + near.b * .45);
  float shows = smoothstep(.34, .15, vAt.y + uLift) * sown * (.35 + .65 * patchy);
  float line = smoothstep(.17, .05, abs(at) + (grain.r - .5) * .12) * smoothstep(.5 - .1 * patchy, .62, bits);
  stalks = mix(.2, line, seen) * shows;
}`;

/** What the snow everywhere is drawn from: its colours, the light on it, and what the ground under it is like. */
export function snowUniforms({ look, street, snow }: GameData, noise: THREE.Texture): Uniforms {
  const c = (hex: number): THREE.IUniform => ({ value: new THREE.Color(hex) });
  return {
    uLift: { value: 0 },
    uShoulder: { value: street.shoulderM },
    uSteps: { value: new THREE.Vector4(0, 0, -1, -1) },
    uNoise: { value: noise },
    uSun: { value: new THREE.Vector3(look.sun.x, look.sun.y, look.sun.z).normalize() },
    uEye: { value: new THREE.Vector3() },
    uFresh: c(look.snow.fresh),
    uChurned: c(look.snow.churned),
    uDeep: c(look.snow.deep),
    uGrass: c(look.ground.grass),
    uGrassDark: c(look.ground.grassDark),
    uDrive: c(look.ground.drive),
    uPath: c(look.ground.path),
    uBrick: c(look.ground.brick),
    uSparkle: { value: look.snow.sparkle },
    uSquash: { value: snow.packSquash },
    uChunky: { value: look.snow.chunky },
    uSkyTop: c(look.sky.middle),
    uSkyLow: c(look.sky.low),
    uSpot: { value: new THREE.Vector4() },
    uSpotOn: { value: 0 },
    uSnowedIn: { value: 0 },
  };
}

/** Takes on the colours of a new storm, or a new hour. */
export function dressSnow(uniforms: Uniforms, { snow, sky, sun }: Look, packSquash: number): void {
  const set = (name: string, hex: number): void => {
    (uniforms[name] as THREE.IUniform<THREE.Color>).value.set(hex);
  };
  set('uFresh', snow.fresh);
  set('uChurned', snow.churned);
  set('uDeep', snow.deep);
  set('uSkyTop', sky.middle);
  set('uSkyLow', sky.low);
  (uniforms['uSparkle'] as THREE.IUniform<number>).value = snow.sparkle;
  (uniforms['uChunky'] as THREE.IUniform<number>).value = snow.chunky;
  (uniforms['uSquash'] as THREE.IUniform<number>).value = packSquash;
  (uniforms['uSun'] as THREE.IUniform<THREE.Vector3>).value.set(sun.x, sun.y, sun.z).normalize();
}

/** What the yard's snow and the snow beyond the fence share: colour, soft bumps, and sparkle. */
export function snowMaterial(
  uniforms: Uniforms,
  yard: boolean,
  legs: number,
  lanes: number,
  tarmac: boolean,
  bricks: number,
  worn: number,
  tarred: readonly [number, number] = [0, 0],
  hilly = false,
  /** For snow a blade has been through out on the roads: what lies at each corner comes with it (`aSnow`). */
  plowed: false | 'road' | 'pile' = false,
  /** How many fields of cut corn there are about. */
  corn = 0,
): THREE.MeshLambertMaterial {
  const lot = tarred[1] > tarred[0];
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  snowDetail.add(mat);
  mat.onBeforeCompile = (shader) => {
    const closely = snowDetail.now;
    Object.assign(shader.uniforms, uniforms);
    if (closely === 'fine') shader.uniforms['uFinely'] = FINELY;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vAt;
        varying vec4 vSnow;
        ${yard ? '' : 'varying vec3 vUp;'}
        ${plowed ? 'varying vec3 vLie;' : ''}
        ${plowed === 'pile' ? 'attribute vec3 aLie;' : ''}
        ${plowed === 'road' ? 'uniform vec4 uBlade; uniform vec2 uBladeTo;' : ''}
        ${yard ? '' : plowed ? 'attribute vec2 aSnow;' : 'attribute float aDug; uniform float uLift;'}
                ${yard ? `uniform sampler2D uField; uniform vec2 uTexel; uniform float uCell; uniform vec2 uHalf; uniform vec4 uFine; ${PLACE}` : ''}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        yard
          ? `vec2 fieldAt = placed(position); vec2 fuv0 = fieldUv(fieldAt);
             float hL = texture2D(uField, fuv0 - vec2(uTexel.x, 0.)).r;
             float hR = texture2D(uField, fuv0 + vec2(uTexel.x, 0.)).r;
             float hN = texture2D(uField, fuv0 - vec2(0., uTexel.y)).r;
             float hS = texture2D(uField, fuv0 + vec2(0., uTexel.y)).r;
             vec3 objectNormal = normalize(vec3(hL - hR, 2. * uCell, hN - hS));`
          : '#include <beginnormal_vertex>',
      )
      .replace(
        '#include <begin_vertex>',
        yard
          ? `vSnow = texture2D(uField, fuv0);
             vec3 transformed = vec3(fieldAt.x, vSnow.r - sunk(position), fieldAt.y);
             vAt = vec3(fieldAt.x, vSnow.r, fieldAt.y);`
          : plowed
            ? `vec3 transformed = position; vAt = position; vUp = normal;
             vSnow = vec4(position.y, aSnow.x, aSnow.y * .9, 0.);
             vLie = ${plowed === 'pile' ? 'aLie' : 'position'};
             ${plowed === 'road' ? BY_BLADE : ''}`
            : `vec3 transformed = position; vSnow = vec4(position.y, .4, 0., 0.); vAt = position; vUp = normal;
             transformed.y -= uLift * aDug;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${closely === 'plain' ? PLAIN : ''}
        ${closely === 'fine' ? 'uniform float uFinely;' : ''}
        varying vec3 vAt;
        varying vec4 vSnow;
        ${yard ? '' : 'varying vec3 vUp;'}
        uniform mat3 normalMatrix;
        uniform vec4 uDriveAt, uPathAt[${legs}];
        uniform sampler2D uNoise; uniform float uShoulder; uniform vec4 uLanes[${lanes}];
        uniform vec3 uSun, uFresh, uChurned, uDeep, uGrass, uGrassDark, uDrive, uPath, uEye;
        uniform float uSparkle, uSnowedIn;
        uniform vec4 uSpot;
        uniform float uSpotOn;
        ${yard ? LEFT_PARTS : 'uniform vec4 uCarAt;'}
        ${yard ? 'uniform sampler2D uField; uniform vec2 uTexel; uniform float uCell, uMidZ; uniform vec2 uHalf;' : ''}
        ${yard ? ICE_PARTS + PACKED_PARTS : ''}
        ${plowed ? ROLLED_PARTS : ''}
        ${bricks ? `uniform vec3 uBrick; ${BRICKWORK}` : ''}
        ${corn ? `uniform vec4 uCorn[${corn}]; uniform float uCornRowM, uLift;` : ''}
        ${SPARKLE}`,
      )
      .replace(
        '#include <color_fragment>',
        `vec4 near = texture2D(uNoise, vAt.xz * .62);
        vec4 wide = texture2D(uNoise, vAt.xz * .071);
        vec4 grain = texture2D(uNoise, vAt.xz * 2.9);
        ${
          yard
            ? `vec2 fuv = (vAt.xz - vec2(0., uMidZ) + uHalf) / (2. * uHalf + uCell) + uTexel * .5;
               vec4 field = texture2D(uField, fuv);
               float fL = texture2D(uField, fuv - vec2(uTexel.x, 0.)).r;
               float fR = texture2D(uField, fuv + vec2(uTexel.x, 0.)).r;
               float fN = texture2D(uField, fuv - vec2(0., uTexel.y)).r;
               float fS = texture2D(uField, fuv + vec2(0., uTexel.y)).r;
               vec3 upW = normalize(vec3(fL - fR, 2. * uCell, fN - fS));`
            : `vec4 field = vSnow; vec3 upW = normalize(vUp);`
        }
        // What lies on a road that hasn't just been driven flat.
        ${LANES.replace('LANE_COUNT', String(lanes))}
        ${yard || plowed ? '' : '// Nobody has driven up the piles that shut a road off.\n        onRoad *= smoothstep(.34, .16, vAt.y);'}
        ${yard || plowed ? `field.g -= onRoad * ${ROAD_FILM_M.toFixed(3)};` : 'field.g *= 1. - onRoad;'}
        float away = distance(uEye, vAt);
        float close = 1. - smoothstep(3., 16., away);
        float loose = field.b;
        // Each leg of the walk: whether this is on it, how far in from its edge, and how far along it.
        float onPath = 0., rimmed = -9., slab = 0.;
        vec2 grainWay = vAt.xz;
        float laid = 0.;
        ${bricks ? 'float edgeIn = 9.; vec2 edgeAt = vec2(0.); bool legAcross = false;' : ''}
        ${lot ? 'float tarred = 0.;' : ''}
        // How far along a worn walk this is, and whether it's on one.
        ${worn ? 'vec2 worn = vec2(0.);' : ''}
        for (int i = 0; i < ${legs}; i++) {
          vec4 leg = uPathAt[i];
          vec2 in2 = leg.zw - abs(vAt.xz - leg.xy);
          rimmed = max(rimmed, min(in2.x, in2.y));
          if (min(in2.x, in2.y) < 0.) continue;
          onPath = 1.;
          ${yard || plowed ? '' : '// Swept already, but for a few scraps.\n          field.g = .06 * max(0., near.a - .5);'}
          bool across = leg.z > leg.w;
          slab = (across ? vAt.x - leg.x + leg.z : vAt.z - leg.y + leg.w) / 1.28;
          grainWay = across ? vAt.zx : vAt.xz;
          ${lot ? `tarred = i >= ${tarred[0]} && i < ${tarred[1]} ? 1. : 0.;` : ''}
          ${
            bricks
              ? `if (i < ${bricks}) {
            // Across the walk, from its edge, and along it.
            legAcross = across;
            vec2 at = vAt.xz - leg.xy + leg.zw;
            edgeAt = across ? at.yx : at;
            edgeIn = across ? in2.y : in2.x;
            laid = 1.;
          }`
              : ''
          }
          ${
            worn
              ? `if (i >= ${bricks} && i < ${bricks + worn} && worn.y < .5)
            worn = vec2(slab * 1.28, 1.);`
              : ''
          }
        }
        // Grass pokes through ragged. Concrete shows clean, right up to where a spot counts as clear.
        float ragged = mix(1., .3, onPath);
        float bare = 1. - smoothstep(.012, .05, field.g + ((grain.b - .5) * .035 + (near.a - .5) * .03) * ragged);
        // Wind-smoothed where it's fresh, crumbly where it's been dug.
        vec2 lumps = (near.rg - .5) * mix(.42, 1.7, loose) + (wide.rg - .5) * .5 + (grain.rg - .5) * mix(.22, 1.35, loose) * close;
        ${closely === 'fine' ? GRAINS : ''}
        ${corn ? CORN.replace('CORN_COUNT', String(corn)) : ''}
        vec3 packedCol = vec3(1.);
        ${yard ? PACKED_LOOK : plowed ? ROLLED_LOOK : ''}
        vec3 nW = normalize(upW + vec3(-lumps.x, 0., -lumps.y) * (1. - bare * .4)${yard || plowed ? ' + chunk' : ''});
        vec3 snowCol = mix(uFresh, uChurned, loose * .75);
        snowCol *= .97 + (wide.a - .5) * .06 + (grain.b - .5) * .07 * loose;
        snowCol *= packedCol;
        ${closely === 'fine' ? '// The light in a dip has come through snow, so it is blue.\n        snowCol *= mix(vec3(1.), vec3(.68, .79, .95), dips);' : ''}
        ${corn ? 'snowCol = mix(snowCol, mix(vec3(.3, .215, .12), vec3(.5, .39, .23), grain.b), stalks);' : ''}
        // Light goes blue as it sinks into a hole.
        snowCol = mix(snowCol, uDeep, clamp(field.a, 0., 1.) * .62);
        vec3 turf = mix(uGrassDark, uGrass, smoothstep(.3, .75, grain.b * .6 + near.a * .5));
        turf = mix(turf, vec3(.86, .9, .95), smoothstep(.56, .8, grain.a) * .55);
        float onDrive = step(abs(vAt.x - uDriveAt.x), uDriveAt.z) * step(abs(vAt.z - uDriveAt.y), uDriveAt.w);
        vec3 hard = uDrive * (.82 + grain.b * .34);
        hard = mix(hard, vec3(.8, .86, .93), smoothstep(.6, .85, near.a) * .35);
        // The walk: brushed concrete slabs, damp where the snow just came off, with a frosty film
        // that fades as the last of it goes.
        ${
          closely === 'plain'
            ? 'vec4 pebble = grain; vec4 brush = near;'
            : `vec4 pebble = texture2D(uNoise, vAt.xz * 11.);
        vec4 brush = texture2D(uNoise, grainWay * vec2(1.3, 19.));`
        }
        ${tarmac ? TARMAC : ''}
        float seam = abs(fract(slab + .5) - .5) * 1.28;
        vec3 slabCol = uPath * (.8 + .22 * grain.a + .24 * (pebble.b - .5) + .1 * (brush.a - .5) + .07 * sin(floor(slab) * 4.7));
        slabCol = mix(slabCol, slabCol * vec3(.62, .66, .74), smoothstep(.5, .72, wide.a * .5 + near.a * .5) * .75);
        slabCol = mix(slabCol, slabCol * .38, max(smoothstep(.014, .005, seam), smoothstep(.012, .004, abs(rimmed - .045)) * .7));
        slabCol = mix(slabCol, vec3(.82, .88, .95), smoothstep(.002, .03, field.g) * .6);
        ${lot ? PARKING_LOT : ''}
        ${worn ? WORN_WALK : ''}
        ${bricks ? BRICK_WALK : ''}
        hard = mix(hard, slabCol, onPath);
        ${ROAD}
        vec3 floorCol = mix(turf, hard, max(max(onDrive, onPath), onRoad));
        ${yard ? ICE_LOOK : ''}
        diffuseColor.rgb = mix(snowCol, floorCol * (1. - clamp(field.a, 0., 1.) * .12), bare);
        ${
          yard
            ? `float left = uLeftOn > .001 ? uLeftOn * leftAt(vAt.xz, field.g, fuv, uIcy) : 0.;
               diffuseColor.rgb = mix(diffuseColor.rgb, uLeftCol * .55, left * .92);`
            : ''
        }
        // Where the next scoop or toss will land.
        float ring = distance(vAt.xz, uSpot.xy) / max(uSpot.z, .01);
        float glow = (smoothstep(1.22, 1.02, ring) - smoothstep(.98, .78, ring) * .82) * uSpotOn;`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `vec3 normal = normalize(normalMatrix * nW);
         vec3 nonPerturbedNormal = normal;`,
      )
      .replace(
        '#include <fog_fragment>',
        hilly ? `#include <fog_fragment>\n${LOST_IN_HAZE}` : '#include <fog_fragment>',
      )
      .replace(
        '#include <aomap_fragment>',
        `// Less sky gets in under the car and close beside it.
        vec2 byCar = abs(vAt.xz - uCarAt.xy) - uCarAt.zw;
        float beside = length(max(byCar, 0.)) + min(max(byCar.x, byCar.y), 0.);
        reflectedLight.indirectDiffuse *= mix(.32, 1., smoothstep(-.3, .3, beside));
        vec3 lit = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(.05));
        float sunlit = clamp(dot(lit, vec3(.333)) * .5, 0., 1.);
        #ifndef SNOW_PLAIN
        float glint = sparkle(vAt, normalize(uEye - vAt), away) * (1. - bare) * (1. - smoothstep(10., 26., away));
        totalEmissiveRadiance += vec3(1., .96, .88) * glint * uSparkle * sunlit * mix(1., .5, loose);
        #endif
        ${yard ? ICE_SHINE : ''}
        ${yard ? 'totalEmissiveRadiance += uLeftCol * left * .5;' : ''}
        totalEmissiveRadiance += vec3(.25, .75, 1.) * max(glow, 0.) * .55;`,
      );
  };
  mat.customProgramCacheKey = () =>
    `${yard ? 'snow-yard' : 'snow-far'}-${legs}-${lanes}${tarmac ? '-tarmac' : ''}${bricks ? `-brick${bricks}` : ''}${worn ? `-worn${worn}` : ''}${lot ? `-lot${tarred.join()}` : ''}${hilly ? '-hilly' : ''}${corn ? `-corn${corn}` : ''}${plowed ? `-${plowed}` : ''}-${snowDetail.now}`;
  return mat;
}

/** How finely a yard's snow is drawn: all of it, without the fine bits, or as one plain sheet. */
export type Detail = 'full' | 'near' | 'rest';
const HOW = { full: 0, near: 1, rest: 2 } as const;

/** How many snow squares go to one of the sheet's in a yard they're not in. */
const REST_STEP = 6;
/** How many rows of it are drawn at a go, when there's no hurry. */
const ROWS = 3;
/** Half the fine patch, in snow squares. It divides by 2 and by 3, so its corners land on the wide sheet's. */
const FINE = 72;
/** It's in this many pieces each way, so only the ones in sight are drawn. Each is an even number of squares. */
const PIECES = 4;
const PIECE = (FINE * 2) / PIECES;
/** How many blocks the wide sheet is cut into, each way. */
const BLOCKS = 3;

/** A street as the snow's shader wants it. */
export const asLane = ({ alongX, at, from, to, halfM }: Omit<Lane, 'round'>): THREE.Vector4 =>
  new THREE.Vector4(at, from, to, alongX ? halfM : -halfM);

interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}

/** A leg of a walk, run on a little way into whatever it meets at each end, so no border crosses there. */
function runInto(leg: Rect, others: readonly Rect[]): Rect {
  const along = leg.w > leg.d;
  const on = BORDER_M * 2.3;
  const meets = (end: number): boolean => {
    const x = leg.x + (along ? end * (leg.w / 2 + 0.01) : 0);
    const z = leg.z + (along ? 0 : end * (leg.d / 2 + 0.01));
    return others.some(
      (o) => o !== leg && Math.abs(x - o.x) < o.w / 2 && Math.abs(z - o.z) < o.d / 2,
    );
  };
  const [back, ahead] = [meets(-1) ? on : 0, meets(1) ? on : 0];
  const [longer, shift] = [back + ahead, (ahead - back) / 2];
  return along
    ? { ...leg, w: leg.w + longer, x: leg.x + shift }
    : { ...leg, d: leg.d + longer, z: leg.z + shift };
}

interface IcePictures {
  coldPx: Uint8Array;
  cold: THREE.DataTexture;
  /** The first one again, for sending bits of it. */
  from: THREE.DataTexture;
  cracksPx: Uint8Array;
  cracks: THREE.DataTexture;
}

/** The flat sheets snow's drawn on. They're the same in every yard, so they're made once and kept. */
const sheets = new Map<string, readonly THREE.BufferGeometry[]>();

/** Lets go of one, unless other yards are drawn on it too. */
function letGo(geo: THREE.BufferGeometry): void {
  if (![...sheets.values()].some((all) => all.includes(geo))) geo.dispose();
}

/** Turns the snow rules' grid into something to look at. Reads the field, never changes it. */
export class SnowMesh {
  readonly group = new THREE.Group();
  #step: number;
  readonly #field: SnowField;
  readonly #data: GameData;
  readonly #tex: THREE.DataTexture;
  readonly #px: Uint16Array;
  /** The ice and what becomes of it, and the cracks in it. Most yards never have any, so they're made with the first. */
  #ice: IcePictures | null = null;
  /** The ice was there last time, so its picture may need clearing. */
  #wasIcy = false;
  /** The whole picture still has to go to the graphics chip, so a part won't do. */
  #allDue = true;
  /** The same picture again, only for sending bits of it: this one never goes to the chip itself. */
  readonly #from: THREE.DataTexture;
  readonly #renderer: THREE.WebGLRenderer | null;
  /** Which bits have to be worked out again, and how high the snow lies in every square (m). */
  readonly #due: Blocks;
  readonly #tops: Float32Array;
  readonly #uniforms: Uniforms;
  /** What all of it but the piles is drawn with, and its shadows. */
  readonly #plainly: [THREE.Material, THREE.Material];
  /** The light on what's left to clear, and the part of it that shows through things. */
  readonly #lit: LeftUniforms;
  #through: THREE.Mesh | null = null;
  /** All of it in big squares, for when they're off in another yard. */
  readonly #plain: THREE.Mesh;
  /** The wide sheet, in blocks, so the ones behind them aren't drawn. The steps' own goes with them. */
  #blocks: THREE.Mesh[];
  /** The fine patch, in quarters, for the same reason. */
  readonly #fine: THREE.Mesh[];
  #detail: Detail = 'full';
  /** Piles away from the player, at full detail: which tiles those are, and one square of them drawn many times. */
  readonly #tiles: Tiles;
  readonly #tilesTex: THREE.DataTexture;
  readonly #piles: THREE.Mesh<THREE.InstancedBufferGeometry>;
  /** How many legs the walk has. */
  readonly #legs: number;
  /** Whether the driveway is the job, and so worth a proper look once it's bare. */
  readonly #tarmac: boolean;
  /** How many of those, from the first, are laid in brick, and how many after that are worn concrete. */
  readonly #bricks: number;
  readonly #worn: number;

  constructor(
    field: SnowField,
    data: GameData,
    noise: THREE.Texture,
    clods: THREE.Data3DTexture,
    carried: THREE.Texture,
    wideStep: number,
    renderer: THREE.WebGLRenderer | null = null,
  ) {
    this.#renderer = renderer;
    this.#step = wideStep;
    this.#field = field;
    this.#data = data;
    const { cols, rows, cell } = field;
    this.#px = new Uint16Array(cols * rows * 4);
    this.#tex = new THREE.DataTexture(this.#px, cols, rows, THREE.RGBAFormat, THREE.HalfFloatType);
    this.#from = new THREE.DataTexture(this.#px, cols, rows, THREE.RGBAFormat, THREE.HalfFloatType);
    this.#due = new Blocks(cols, rows);
    this.#tops = new Float32Array(cols * rows);
    this.#tiles = new Tiles(field, wideStep);
    const { on, cols: across, rows: down } = this.#tiles;
    this.#tilesTex = new THREE.DataTexture(on, across, down, THREE.RedFormat);
    this.#tilesTex.unpackAlignment = 1;
    this.#tilesTex.needsUpdate = true;
    this.#tex.onUpdate = () => {
      this.#allDue = false;
    };
    this.#tex.magFilter = this.#tex.minFilter = THREE.LinearFilter;
    const { look } = data;
    const { driveway, sidewalk, apron } = data.yard;
    // Everything paved in concrete: the walk, and any sidewalk it comes in from.
    const { decks, steps, paving } = data.yard;
    const walks = walkLegs(data.yard);
    // Raised floors and the step up to them are brick, and so is the last bit of ground beside them, so
    // there's no grass in the crack.
    const flight = decks.length && steps ? walks.splice(-1) : [];
    const edging = 0.16;
    const laid = [...flight, ...decks.map((d) => ({ ...d, w: d.w + edging, d: d.d + edging }))];
    // The drive up to a court is laid the same as that is.
    const drive = data.jobs[0].area === 'path' ? apron : undefined;
    const beside = [sidewalk, drive].filter((l) => l !== undefined);
    const others = [...laid, ...beside];
    const worn = paving === 'worn' ? walks.map((l) => runInto(l, [...walks, ...others])) : [];
    // Out in the road there's nothing to pave, and what's beside it is the town's.
    const own = worn.length ? worn : paving === 'road' ? [] : walks;
    const legs = [
      ...laid,
      ...own,
      ...beside,
      ...(data.yard.asTown ? townConcrete(data, field) : []),
    ];
    this.#legs = legs.length;
    this.#lit = leftUniforms(look.left.colour);
    this.#tarmac = data.jobs[0].area === 'driveway';
    this.#bricks = laid.length;
    this.#worn = worn.length;
    const { car } = data.yard.boxes;
    // The driveway, and the end of it past the sidewalk if that's been opened up.
    const north = driveway.z - driveway.d / 2;
    const { z: road, halfM } = data.street;
    const south = apron && !drive ? road - halfM : driveway.z + driveway.d / 2;
    this.#uniforms = {
      ...snowUniforms(data, noise),
      uField: { value: this.#tex },
      uTexel: { value: new THREE.Vector2(1 / cols, 1 / rows) },
      uCell: { value: cell },
      uHalf: { value: new THREE.Vector2(((cols - 1) * cell) / 2, ((rows - 1) * cell) / 2) },
      uFine: { value: new THREE.Vector4(0, 0, FINE * cell, 0) },
      uDriveAt: {
        value: new THREE.Vector4(
          driveway.x,
          (north + south) / 2,
          driveway.w / 2,
          (south - north) / 2,
        ),
      },
      uPathAt: { value: legs.map((l) => new THREE.Vector4(l.x, l.z, l.w / 2, l.d / 2)) },
      // Only its own goes through a yard. The rest of the town has them all.
      uLanes: { value: [asLane({ alongX: true, at: road, from: -1e3, to: 1e3, halfM })] },
      uMidZ: { value: field.midZ },
      uEndZ: { value: field.endZ },
      uAtRest: { value: 0 },
      uTiles: { value: this.#tilesTex },
      uTileUv: {
        value: new THREE.Vector2(1 / (across * TILE * cell), 1 / (down * TILE * cell)),
      },
      // Off past everything when there's no car, so nothing is in its shade.
      uCarAt: {
        value: new THREE.Vector4(data.yard.noCar ? 1e4 : car.x, car.z, car.w / 2, car.d / 2),
      },
      uCold: { value: null },
      uCracks: { value: null },
      uPlates: { value: null },
      uPlateAt: { value: new THREE.Vector4(0, 0, 1, 1) },
      uIcy: { value: 0 },
      uClods: { value: clods },
      uCarried: { value: carried },
      ...this.#lit,
    };
    this.#plainly = this.#materials(false);
    this.#piles = this.#tile();
    this.#blocks = this.#yard(wideStep);
    this.#fine = this.#patch();
    const [rest] = this.#shared('rest', () => [this.#wide(REST_STEP)]);
    this.#plain = this.#sheet(rest as THREE.BufferGeometry);
    this.#plain.visible = this.#plain.castShadow = false;
    this.group.add(...this.#fine, this.#piles, ...this.#blocks, this.#plain);
    this.update();
  }

  /** Draws the wide sheet in bigger or smaller squares from now on. */
  set step(step: number) {
    if (step === this.#step) return;
    this.#step = step;
    for (const mesh of this.#blocks) {
      mesh.removeFromParent();
      letGo(mesh.geometry);
    }
    this.#blocks = this.#yard(step);
    this.group.add(...this.#blocks);
    this.#tiles.step = step;
    this.#show(this.#detail);
  }

  /** The sheet every yard shares that's cut like this, made the first time one's wanted. */
  #shared(cut: string, make: () => THREE.BufferGeometry[]): readonly THREE.BufferGeometry[] {
    const { cols, rows, cell, midZ } = this.#field;
    const key = [cut, cols, rows, cell, midZ].join(' ');
    const all = sheets.get(key) ?? make();
    sheets.set(key, all);
    return all;
  }

  /** The wide sheet, a corner to every `step` squares. Its blocks all share the same corners. */
  #blocksOf(step: number): THREE.BufferGeometry[] {
    const f = this.#field;
    const [xs, zs] = [every(f.cols, step), every(f.rows, step)];
    const corners = new Float32Array(xs.length * zs.length * 3);
    zs.forEach((j, b) => {
      xs.forEach((i, a) => {
        corners.set([f.xOf(i), 0, f.zOf(j)], (b * xs.length + a) * 3);
      });
    });
    const position = new THREE.BufferAttribute(corners, 3);
    const normal = new THREE.BufferAttribute(new Float32Array(corners.length).fill(1), 3);
    const blocks: THREE.BufferGeometry[] = [];
    for (const [a0, a1] of cuts(xs.length))
      for (const [b0, b1] of cuts(zs.length)) {
        const index: number[] = [];
        for (let b = b0; b < b1; b++)
          for (let a = a0; a < a1; a++) index.push(...square(b * xs.length + a, xs.length, a + b));
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', position);
        geo.setAttribute('normal', normal);
        geo.setIndex(index);
        const at = (all: number[], n: number): number => all[n] as number;
        around(geo, f.xOf(at(xs, a0)), f.xOf(at(xs, a1)), f.zOf(at(zs, b0)), f.zOf(at(zs, b1)));
        blocks.push(geo);
      }
    return blocks;
  }

  /** That, and the finer bit over any steps. */
  #yard(step: number): THREE.Mesh[] {
    const f = this.#field;
    const blocks = this.#shared(`wide ${String(step)}`, () => this.#blocksOf(step)).map((geo) =>
      this.#sheet(geo),
    );
    const { steps } = this.#data.yard;
    if (steps) {
      // Its corners land on the wide sheet's, whichever of the two sizes that is.
      const run = (from: number, to: number, n: number, mid = 0): number[] => {
        const i0 = Math.floor(((from - mid) / f.cell + (n - 1) / 2) / 6) * 6;
        const i1 = Math.ceil(((to - mid) / f.cell + (n - 1) / 2) / 6) * 6;
        return Array.from({ length: i1 - i0 + 1 }, (_, i) => mid + (i0 + i - (n - 1) / 2) * f.cell);
      };
      const along = run(steps.x - steps.w / 2 - 0.1, steps.x + steps.w / 2 + 0.1, f.cols);
      const down = run(steps.z - deepOf(steps) - 0.1, steps.z + 0.1, f.rows, f.midZ);
      const [x0, x1] = [along[0] as number, along.at(-1) as number];
      const [z0, z1] = [down[0] as number, down.at(-1) as number];
      const geo = grid(along, down, 2);
      around(geo, x0, x1, z0, z1);
      blocks.push(this.#sheet(geo));
      (this.#uniforms['uSteps'] as THREE.IUniform<THREE.Vector4>).value.set(
        (x0 + x1) / 2,
        (z0 + z1) / 2,
        (x1 - x0) / 2,
        (z1 - z0) / 2,
      );
    }
    for (const mesh of blocks) mesh.renderOrder = ORDER.snow;
    return blocks;
  }

  /** The fine patch that goes along with them. */
  #patch(): THREE.Mesh[] {
    const { cell } = this.#field;
    const run = (n: number): number[] =>
      Array.from({ length: PIECE + 1 }, (_, i) => (n * PIECE - FINE + i) * cell);
    return Array.from({ length: PIECES * PIECES }, (_, q) => {
      const geo = grid(run(q % PIECES), run(Math.floor(q / PIECES)), 1);
      this.#piece(geo, q, 0, 0);
      const mesh = this.#sheet(geo);
      mesh.renderOrder = ORDER.closeSnow;
      return mesh;
    });
  }

  /** Where one piece of it is, with the middle of it all here. */
  #piece(geo: THREE.BufferGeometry, q: number, x: number, z: number): void {
    const { cell } = this.#field;
    const m = PIECE * cell;
    const x0 = x - FINE * cell + (q % PIECES) * m;
    const z0 = z - FINE * cell + Math.floor(q / PIECES) * m;
    around(geo, x0, x0 + m, z0, z0 + m);
  }

  /** One flat sheet over the whole yard, a corner to every `step` squares. */
  #wide(step: number): THREE.BufferGeometry {
    const f = this.#field;
    const pos: number[] = [];
    const index: number[] = [];
    const [across, down] = [every(f.cols, step), every(f.rows, step)];
    down.forEach((j, b) => {
      across.forEach((i, a) => {
        pos.push(f.xOf(i), 0, f.zOf(j));
        if (a === across.length - 1 || b === down.length - 1) return;
        const k = b * across.length + a;
        const n = k + across.length;
        index.push(k, n, k + 1, k + 1, n, n + 1);
      });
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).fill(1), 3));
    geo.setIndex(index);
    return geo;
  }

  /** One tile's worth of fine squares, to be drawn wherever there's a pile. */
  #tile(): THREE.Mesh<THREE.InstancedBufferGeometry> {
    const { cell } = this.#field;
    const geo = new THREE.InstancedBufferGeometry();
    const pos: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= TILE; j++)
      for (let i = 0; i <= TILE; i++) {
        pos.push(i * cell, 3, j * cell);
        if (i === TILE || j === TILE) continue;
        index.push(...square(j * (TILE + 1) + i, TILE + 1, i + j));
      }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).fill(1), 3));
    geo.setIndex(index);
    const spots = new Float32Array(this.#tiles.on.length * 2);
    geo.setAttribute('aTile', new THREE.InstancedBufferAttribute(spots, 2));
    geo.instanceCount = 0;
    const mesh = this.#sheet(geo, this.#materials(true));
    mesh.renderOrder = ORDER.piles;
    mesh.visible = false;
    return mesh;
  }

  /** A sheet of the yard's own snow, that takes its height from the field and throws a shadow to match. */
  #sheet<G extends THREE.BufferGeometry>(geo: G, [mat, depth] = this.#plainly): THREE.Mesh<G> {
    const mesh = new THREE.Mesh(geo, mat);
    // three.js would go by the geometry's own flat shape for whether it's in view, so tell it the real one.
    if (!geo.boundingSphere) {
      const f = this.#field;
      const [w, d] = [f.xOf(f.cols - 1), (f.rows * f.cell) / 2];
      around(geo, -w, w, f.midZ - d, f.midZ + d);
    }
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.customDepthMaterial = depth;
    return mesh;
  }

  /** What a sheet's drawn with, and its shadow. */
  #materials(tiled: boolean): [THREE.Material, THREE.Material] {
    const mat = snowMaterial(
      this.#uniforms,
      true,
      this.#legs,
      1,
      this.#tarmac,
      this.#bricks,
      this.#worn,
    );
    const depth = new THREE.MeshDepthMaterial();
    if (tiled) mat.defines = depth.defines = { TILED: '' };
    depth.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.#uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uField; uniform vec2 uTexel; uniform float uCell; uniform vec2 uHalf; uniform vec4 uFine;
          ${PLACE}`,
        )
        .replace(
          '#include <begin_vertex>',
          `vec2 fieldAt = placed(position);
          vec3 transformed = vec3(fieldAt.x, texture2D(uField, fieldUv(fieldAt)).r - sunk(position), fieldAt.y);`,
        );
    };
    return [mat, depth];
  }

  /** Lets go of everything it had on the graphics chip. */
  dispose(): void {
    this.group.removeFromParent();
    const all = [...this.#fine, this.#piles, ...this.#blocks, this.#plain];
    for (const mesh of [...all, ...(this.#through ? [this.#through] : [])]) {
      letGo(mesh.geometry);
      (mesh.material as THREE.Material).dispose();
      mesh.customDepthMaterial?.dispose();
    }
    this.#tex.dispose();
    this.#tilesTex.dispose();
    this.#ice?.cold.dispose();
    this.#ice?.cracks.dispose();
    (this.#uniforms['uPlates'] as THREE.IUniform<THREE.Texture | null>).value?.dispose();
  }

  /** All of it, or simpler the further off they are. */
  detail(to: Detail): void {
    if (to === this.#detail) return;
    this.#show(to);
  }

  #show(to: Detail): void {
    this.#detail = to;
    this.#plain.visible = to === 'rest';
    for (const mesh of this.#blocks) {
      mesh.visible = to !== 'rest';
      // Nobody's close enough to miss the shadows in it.
      mesh.castShadow = to === 'full';
    }
    for (const mesh of this.#fine) mesh.visible = to === 'full';
    this.#piles.visible = to === 'full' && this.#piles.geometry.instanceCount > 0;
    if (this.#through) this.#through.visible = false;
    (this.#uniforms['uAtRest'] as THREE.IUniform<number>).value = HOW[to];
  }

  /** Takes on the colours of a new storm. */
  setLook(look: Look, packSquash: number): void {
    dressSnow(this.#uniforms, look, packSquash);
    (this.#uniforms['uSnowedIn'] as THREE.IUniform<number>).value = this.#field.snowedIn ? 1 : 0;
  }

  /** The soft ring on the snow where the next scoop or toss goes, or null for none. */
  setSpot(spot: { x: number; z: number; r: number } | null, strength: number): void {
    if (spot)
      (this.#uniforms['uSpot'] as THREE.IUniform<THREE.Vector4>).value.set(
        spot.x,
        spot.z,
        spot.r,
        0,
      );
    (this.#uniforms['uSpotOn'] as THREE.IUniform<number>).value = strength;
  }

  /** Lights up whatever still wants clearing in these places, this brightly (0 to 1). */
  light(left: readonly Left[], on: number): void {
    this.#lit.uLeftOn.value = on;
    if (on > 0) {
      setLeft(this.#lit, left);
      if (!this.#through) {
        this.#through = throughSheet(left, this.#uniforms, this.#data.look.left.through);
        this.group.add(this.#through);
      }
    }
    if (this.#through) this.#through.visible = on > 0 && this.#detail === 'full';
  }

  /**
   * Follows the player. Returns true if the fine patch moved, or a pile it's not on wants drawing finely,
   * since the shadows go with them.
   */
  setEye(eye: THREE.Vector3): boolean {
    const f = this.#field;
    const { value } = this.#uniforms['uFine'] as THREE.IUniform<THREE.Vector4>;
    // It hops in steps, on the wide sheet's own corners, and stays inside the yard.
    const snap = (v: number, n: number, mid = 0): number => {
      const hop = 12;
      const i = Math.round(((v - mid) / f.cell + (n - 1) / 2) / hop) * hop;
      const last = Math.floor((n - 2 - FINE) / 6) * 6;
      return (Math.min(last, Math.max(FINE, i)) - (n - 1) / 2) * f.cell + mid;
    };
    const x = snap(eye.x, f.cols);
    const z = snap(eye.z, f.rows, f.midZ);
    const moved = x !== value.x || z !== value.y;
    value.x = x;
    value.y = z;
    if (moved)
      this.#fine.forEach((mesh, q) => {
        this.#piece(mesh.geometry, q, x, z);
      });
    (this.#uniforms['uEye'] as THREE.IUniform<THREE.Vector3>).value.copy(eye);
    return this.#putTiles(x, z, moved) || moved;
  }

  /** Puts a tile on every pile the fine patch, with its middle here, doesn't cover. */
  #putTiles(x: number, z: number, moved: boolean): boolean {
    const f = this.#field;
    const { cols, rows, on } = this.#tiles;
    const i0 = Math.round((x - f.xOf(0)) / f.cell) - FINE;
    const j0 = Math.round((z - f.zOf(0)) / f.cell) - FINE;
    const under = (v: number, from: number): boolean =>
      v * TILE >= from && (v + 1) * TILE <= from + FINE * 2;
    const covered = (a: number, b: number): boolean => under(a, i0) && under(b, j0);
    const any = this.#tiles.look(covered);
    if (any) this.#tilesTex.needsUpdate = true;
    if (!any && !moved) return false;
    const { geometry } = this.#piles;
    const spots = geometry.getAttribute('aTile') as THREE.InstancedBufferAttribute;
    let n = 0;
    for (let b = 0; b < rows; b++)
      for (let a = 0; a < cols; a++)
        if (on[b * cols + a] && !covered(a, b)) spots.setXY(n++, f.xOf(a * TILE), f.zOf(b * TILE));
    spots.needsUpdate = true;
    geometry.instanceCount = n;
    this.#piles.visible = n > 0 && this.#detail === 'full';
    return any;
  }

  /** Does what `update` does for snow that's all new, a little at a time, for a yard they're not in. */
  *drawing(): Generator<void> {
    const f = this.#field;
    f.takeChanged();
    const cold = f.icy || this.#wasIcy;
    if (f.icy && !this.#wasIcy) {
      yield* this.#drawPlates();
    }
    (this.#uniforms['uIcy'] as THREE.IUniform<number>).value = f.icy ? 1 : 0;
    this.#wasIcy = f.icy;
    this.#allDue = true;
    const some = (j: number, n: number): Patch => ({
      i0: 0,
      i1: f.cols - 1,
      j0: j,
      j1: Math.min(f.rows, j + n) - 1,
    });
    for (let j = 0; j < f.rows; j += ROWS * 8) {
      this.#measure(some(j, ROWS * 8));
      yield;
    }
    for (let j = 0; j < f.rows; j += ROWS) {
      this.#writeRows(some(j, ROWS), cold);
      yield;
    }
    this.#tiles.changed([{ i0: 0, i1: f.cols - 1, j0: 0, j1: f.rows - 1 }]);
    this.#tex.needsUpdate = true;
    if (cold) this.#icePictures().cold.needsUpdate = true;
  }

  /** The pictures it's drawn from, to be sent to the graphics chip one by one. */
  get pictures(): THREE.Texture[] {
    return [this.#tex, ...(this.#ice ? [this.#ice.cold, this.#ice.cracks] : [])];
  }

  /** Copies whatever part of the snow changed. Returns true if anything did. */
  update(): boolean {
    const changed = this.#field.takeChanged();
    if (!changed.length) return false;
    if (this.#field.icy && !this.#wasIcy) {
      const steps = this.#drawPlates();
      while (!steps.next().done);
    }
    (this.#uniforms['uIcy'] as THREE.IUniform<number>).value = this.#field.icy ? 1 : 0;
    const cold = this.#field.icy || this.#wasIcy;
    this.#wasIcy = this.#field.icy;
    this.#write(changed, cold);
    this.#tiles.changed(changed);
    return true;
  }

  /** Works out the lines the ice breaks along, once, at about a centimetre. */
  *#drawPlates(): Generator<void> {
    const { plates } = this.#field;
    const xs = plates.map((p) => p.x);
    const zs = plates.map((p) => p.z);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const w = 176;
    const h = Math.round((w * (z1 - z0)) / (x1 - x0));
    const px = new Uint8Array(w * h * 4);
    const near = (0.6 * (x1 - x0)) / 2;
    for (let j = 0; j < h; j++) {
      if (j % 8 === 7) yield;
      const z = z0 + ((j + 0.5) / h) * (z1 - z0);
      const row = plates.map((p, i) => ({ ...p, i })).filter((p) => Math.abs(p.z - z) < near);
      for (let i = 0; i < w; i++) {
        const x = x0 + ((i + 0.5) / w) * (x1 - x0);
        let first = Infinity;
        let second = Infinity;
        let mine = 0;
        for (const p of row) {
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < first) {
            second = first;
            first = d;
            mine = p.i;
          } else if (d < second) second = d;
        }
        const shade = (n: number): number => {
          const v = Math.sin((mine + 1) * n) * 43758.5453;
          return (v - Math.floor(v)) * 255;
        };
        px.set(
          [Math.min(255, ((second - first) / 0.12) * 255), shade(12.99), shade(78.2), shade(39.3)],
          (j * w + i) * 4,
        );
      }
    }
    const tex = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    const slot = this.#uniforms['uPlates'] as THREE.IUniform<THREE.Texture | null>;
    slot.value?.dispose();
    slot.value = tex;
    (this.#uniforms['uPlateAt'] as THREE.IUniform<THREE.Vector4>).value.set(
      (x0 + x1) / 2,
      (z0 + z1) / 2,
      (x1 - x0) / 2,
      (z1 - z0) / 2,
    );
  }

  #icePictures(): IcePictures {
    if (this.#ice) return this.#ice;
    const { cols, rows } = this.#field;
    const [coldPx, cracksPx] = [new Uint8Array(cols * rows * 4), new Uint8Array(cols * rows)];
    const [cold, from] = [coldPx, coldPx].map(
      (px) => new THREE.DataTexture(px, cols, rows, THREE.RGBAFormat),
    ) as [THREE.DataTexture, THREE.DataTexture];
    const cracks = new THREE.DataTexture(cracksPx, cols, rows, THREE.RedFormat);
    for (const tex of [cold, cracks]) tex.magFilter = tex.minFilter = THREE.LinearFilter;
    (this.#uniforms['uCold'] as THREE.IUniform).value = cold;
    (this.#uniforms['uCracks'] as THREE.IUniform).value = cracks;
    return (this.#ice = { coldPx, cold, from, cracksPx, cracks });
  }

  /** Where it was different the last time anything was, from the lowest it's been there to the highest. */
  changed: readonly THREE.Box3[] = [];

  #write(changed: readonly Patch[], cold: boolean): void {
    const f = this.#field;
    const { cols, rows } = f;
    for (const p of changed) this.#due.mark(p, REDRAW);
    const due = this.#due.patches();
    this.#due.clear();
    this.changed = due.map((p) => {
      const [low, high] = this.#measure(p);
      return new THREE.Box3(
        new THREE.Vector3(f.xOf(p.i0), low, f.zOf(p.j0)),
        new THREE.Vector3(f.xOf(p.i1), high, f.zOf(p.j1)),
      ).expandByScalar(f.cell * 2);
    });
    for (const p of due) this.#writeRows(p, cold);
    // Only what's new goes to the graphics chip, unless that's most of it.
    const cells = due.reduce((n, p) => n + (p.i1 - p.i0 + 1) * (p.j1 - p.j0 + 1), 0);
    if (!this.#renderer || cells > (rows * cols) / 2) this.#allDue = true;
    if (this.#allDue) {
      this.#tex.needsUpdate = true;
      if (cold) this.#icePictures().cold.needsUpdate = true;
      return;
    }
    for (const p of due) {
      this.#box.min.set(p.i0, p.j0);
      this.#box.max.set(p.i1 + 1, p.j1 + 1);
      this.#renderer?.copyTextureToTexture(this.#from, this.#tex, this.#box, this.#box.min);
      if (!cold) continue;
      const ice = this.#icePictures();
      this.#renderer?.copyTextureToTexture(ice.from, ice.cold, this.#box, this.#box.min);
    }
  }
  readonly #box = new THREE.Box2();

  /**
   * How high the snow lies in each square, for working out how far down in a hole the ones round it are. Returns the
   * lowest and the highest of it, before and after.
   */
  #measure({ i0, i1, j0, j1 }: Patch): [number, number] {
    const f = this.#field;
    let [low, high] = [Infinity, -Infinity];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * f.cols + i;
        const was = this.#tops[k] as number;
        const now = f.surface(k);
        low = Math.min(low, was, now);
        high = Math.max(high, was, now);
        this.#tops[k] = now;
      }
    return [low, high];
  }

  #writeRows({ i0, i1, j0, j1 }: Patch, cold: boolean): void {
    const f = this.#field;
    const { cols, rows, solid, stepped, ground, amount, churn, ice, lift, mat } = f;
    const [px, tops] = [this.#px, this.#tops];
    const icy = cold ? this.#icePictures() : null;
    const half = (v: number): number => THREE.DataUtils.toHalfFloat(v);
    const beside = AROUND.map(([di, dj]) => dj * cols + di);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * cols + i;
        const h = tops[k] as number;
        // How far this spot sits below the snow around it: the shade at the bottom of a hole.
        const within = i >= OUT && j >= OUT && i < cols - OUT && j < rows - OUT;
        let above = 0;
        for (let a = 0; a < beside.length; a++) {
          const n = within ? k + (beside[a] as number) : nearest(f, i, j, AROUND[a] as Off);
          const top = tops[n] as number;
          if (top > h && !solid[n]) above += top - h;
        }
        const sunk = (above / beside.length) * 3.4;
        if (icy) {
          icy.coldPx[k * 4] = Math.min(255, (f.ice[k] as number) * 255 * 30);
          icy.coldPx[k * 4 + 1] = (f.wet[k] as number) * 255;
          icy.coldPx[k * 4 + 2] = (f.broken[k] as number) * 255;
          icy.coldPx[k * 4 + 3] = Math.min(1, f.salt[k] as number) * 255;
          // This one goes across whole, so it only goes when a crack has grown enough to see.
          const cracked = Math.round(f.cracked(k) * 15) * 17;
          if (icy.cracksPx[k] !== cracked) {
            icy.cracksPx[k] = cracked;
            icy.cracks.needsUpdate = true;
          }
        }
        // On a step, the last of the snow sinks into the stone, and the stone itself shows.
        const stone = stepped && (ground[k] as number) > 0;
        const under = mat ? f.underMat(k) : null;
        const dip = under ?? (stone ? 0.035 * (1 - Math.min(1, (amount[k] as number) / 0.02)) : 0);
        px[k * 4] = half(h + (ice[k] as number) + (lift[k] as number) - dip);
        // Walls count as snowy, so no bare ground shows at their feet.
        const open = !solid[k];
        // Nor does any grass show through what's up on a mat.
        const lies = Math.max(amount[k] as number, under !== null && stone ? 0.08 : 0);
        px[k * 4 + 1] = half(open ? lies : f.walled(k) ? 0.4 : f.shown(amount, k));
        px[k * 4 + 2] = half(open ? (churn[k] as number) : f.shown(churn, k));
        px[k * 4 + 3] = half(Math.min(1, sunk));
      }
    }
  }
}

/** Every so many squares of a row, and the last of them. */
function every(n: number, step: number): number[] {
  const out = Array.from({ length: Math.ceil(n / step) }, (_, i) => i * step);
  return (n - 1) % step ? [...out, n - 1] : out;
}

/** What the town has in concrete round a yard: its sidewalks, and anywhere to park. */
function townConcrete(data: GameData, field: SnowField): Omit<Box, 'h'>[] {
  const place = placeOf(data, houseIn(data).id);
  const [halfX, halfZ] = [(field.cols * field.cell) / 2, (field.rows * field.cell) / 2];
  return [...sidewalksRound(data.town, place), ...padsRound(data.town, place)].filter(
    (p) => Math.abs(p.x) - p.w / 2 < halfX && Math.abs(p.z - field.midZ) - p.d / 2 < halfZ,
  );
}

/** Cuts a row of this many corners into blocks: the first and last of each. */
function cuts(corners: number): [number, number][] {
  const at = Array.from({ length: BLOCKS + 1 }, (_, i) => Math.round((i * (corners - 1)) / BLOCKS));
  return at.slice(1).map((to, i) => [at[i] as number, to]);
}

/** One square's two triangles, from its first corner. The way they're cut takes turns, so ridges don't all lean the same way. */
const square = (k: number, w: number, turn: number): number[] =>
  turn % 2
    ? [k, k + w, k + 1, k + 1, k + w, k + w + 1]
    : [k, k + w, k + w + 1, k, k + w + 1, k + 1];

/** A flat sheet with its corners along these lines. `y` says which kind it is (see `PLACE`). */
function grid(xs: readonly number[], zs: readonly number[], y: 1 | 2): THREE.BufferGeometry {
  const w = xs.length;
  const pos = zs.flatMap((z) => xs.flatMap((x) => [x, y, z]));
  const index: number[] = [];
  for (let j = 0; j < zs.length - 1; j++)
    for (let i = 0; i < w - 1; i++) {
      index.push(...square(j * w + i, w, i + j));
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).fill(1), 3));
  geo.setIndex(index);
  return geo;
}

/** Tells three.js where the snow on part of the yard really is, for whether any of it's in view. */
function around(geo: THREE.BufferGeometry, x0: number, x1: number, z0: number, z1: number): void {
  geo.boundingSphere ??= new THREE.Sphere();
  geo.boundingSphere.center.set((x0 + x1) / 2, 0.8, (z0 + z1) / 2);
  geo.boundingSphere.radius = Math.hypot((x1 - x0) / 2, (z1 - z0) / 2, 1.8);
}

type Off = readonly [number, number];

/** The square that far off, or the last one that way. */
const nearest = ({ cols, rows }: SnowField, i: number, j: number, [di, dj]: Off): number =>
  Math.min(rows - 1, Math.max(0, j + dj)) * cols + Math.min(cols - 1, Math.max(0, i + di));

/** The furthest any of these goes. */
const OUT = 7;
const AROUND: readonly Off[] = [
  [3, 0],
  [-3, 0],
  [0, 3],
  [0, -3],
  [7, 6],
  [-7, 6],
  [6, -7],
  [-6, -7],
];
