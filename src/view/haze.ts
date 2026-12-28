import * as THREE from 'three';

// three.js measures its fog straight ahead, so things at the sides of a wide view come out clearer than they
// should, and change as the head turns. Out here it goes by how far off they really are.
THREE.ShaderChunk.fog_vertex = /* glsl */ `#ifdef USE_FOG
  vFogDepth = length(mvPosition.xyz);
#endif`;

/** Where the haze begins and where nothing can be seen through it (m), for what isn't fogged by three.js. */
export const HAZE = { value: new THREE.Vector2(40, 200) };

/** Things grow out of the haze over this much of the way to its far side, so none of them pops up. */
const RISES = 0.2;

/** How much of its height something this far off has. It's 1 but for the very edge of what can be seen. */
export function risen(offM: number, seenM: number): number {
  return 1 - THREE.MathUtils.smoothstep(offM, seenM * (1 - RISES), seenM);
}

/** The same on the graphics chip. */
export const RISEN = /* glsl */ `
float risen(float offM, float seenM) { return 1. - smoothstep(seenM * ${(1 - RISES).toFixed(2)}, seenM, offM); }`;
