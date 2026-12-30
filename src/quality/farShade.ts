import * as THREE from 'three';

/**
 * Shadows all the way down the street. three.js gives the sun one shadow map, which has to be small to be sharp, and
 * past the edge of it nothing throws a shadow at all. This is a second one over much more ground, drawn again only
 * now and then. It belongs to a light with no light in it, and anywhere the sun's own map doesn't reach goes by it.
 */
export class FarShade {
  readonly light = new THREE.DirectionalLight(0xffffff, 0);
  #reachM = 0;
  #everyS = 1;
  #s = Infinity;
  #due = true;
  readonly #at = new THREE.Vector3(Infinity, 0, 0);

  constructor() {
    this.light.name = 'far-shade';
    this.light.visible = false;
    const { shadow } = this.light;
    shadow.autoUpdate = false;
    shadow.bias = -0.0008;
    shadow.normalBias = 0.16;
    shadow.radius = 1.6;
    Object.assign(shadow.camera, { near: 1, far: 260 });
  }

  /** How big a map, over how far each way from them (m), drawn again how often while things move (s), or none. */
  set look(look: { px: number; reachM: number; everyS: number } | null) {
    const { light } = this;
    light.visible = light.castShadow = look !== null;
    light.shadow.map?.dispose();
    light.shadow.map = null;
    if (!look) return;
    light.shadow.mapSize.setScalar(look.px);
    const { reachM: r } = look;
    Object.assign(light.shadow.camera, { left: -r, right: r, top: r, bottom: -r });
    light.shadow.camera.updateProjectionMatrix();
    this.#reachM = r;
    this.#everyS = look.everyS;
    this.#due = true;
    this.#at.setX(Infinity);
  }

  /** How dark they are, 0 to 1. */
  set strength(v: number) {
    this.light.shadow.intensity = v;
  }

  /** Everything has moved at once: another yard, or another hour. */
  afresh(): void {
    this.#at.setX(Infinity);
  }

  /**
   * Keeps it round them, under the same sun. `moved` is whether anything in it has. Returns true if it's to be drawn
   * this frame.
   */
  follow(eye: THREE.Vector3Like, sun: THREE.DirectionalLight, moved: boolean, dt: number): boolean {
    if (!this.light.visible) return false;
    this.#s += dt;
    this.#due ||= moved;
    // It goes along in long steps, and they're never near the edge of it.
    const step = this.#reachM / 6;
    const off = Math.max(Math.abs(eye.x - this.#at.x), Math.abs(eye.z - this.#at.z));
    const gone = !(off < step);
    if (!gone && !(this.#due && this.#s >= this.#everyS)) return false;
    if (gone) this.#at.set(eye.x, 0, eye.z);
    const { target, position, shadow } = this.light;
    target.position.copy(this.#at);
    target.updateMatrixWorld();
    position.copy(sun.position).sub(sun.target.position).setLength(130).add(this.#at);
    shadow.needsUpdate = true;
    this.#due = false;
    this.#s = 0;
    return true;
  }
}

const MARK = '// Far shade.';
const WAS = 'directionalLightShadow = directionalLightShadows[ i ];';

/**
 * Teaches everything that's lit about it. A shader with only the sun's own map in it comes out just as it was. With
 * two, the sun goes by the far one wherever its own runs out, a little at a time, and the far one lights nothing.
 */
function teach(): void {
  const chunk = THREE.ShaderChunk as Record<string, string>;
  const lights = chunk['lights_fragment_begin'] ?? '';
  if (lights.includes(MARK)) return;
  const from = lights.indexOf(WAS);
  const end = lights.indexOf('#endif', from);
  const lit = 'RE_Direct( directLight, geometryPosition';
  const draws = lights.indexOf(lit, end);
  const line = lights.indexOf(';', draws) + 1;
  if (from < 0 || end < 0 || draws < 0) throw new Error('three.js lights things another way now');
  chunk['lights_fragment_begin'] = `${lights.slice(0, from)}${MARK}
    #if NUM_DIR_LIGHT_SHADOWS > 1
      #if UNROLLED_LOOP_INDEX == 0
        if (directLight.visible && receiveShadow) {
          DirectionalLightShadow own = directionalLightShadows[0], far = directionalLightShadows[1];
          vec3 ownAt = abs(vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w - .5) * 2.;
          vec3 farAt = abs(vDirectionalShadowCoord[1].xyz / vDirectionalShadowCoord[1].w - .5) * 2.;
          float past = smoothstep(.93, .995, max(ownAt.x, max(ownAt.y, ownAt.z)));
          float over = smoothstep(.85, .99, max(farAt.x, farAt.y));
          float shade = 1.;
          if (past < 1.) shade = getShadow(directionalShadowMap[0], own.shadowMapSize, own.shadowIntensity, own.shadowBias, own.shadowRadius, vDirectionalShadowCoord[0]);
          if (past > 0. && over < 1.) shade = mix(shade, mix(getShadow(directionalShadowMap[1], far.shadowMapSize, far.shadowIntensity, far.shadowBias, far.shadowRadius, vDirectionalShadowCoord[1]), 1., over), past);
          directLight.color *= shade;
        }
      #endif
    #else
      ${lights.slice(from, end)}
    #endif
    ${lights.slice(end, lights.lastIndexOf('\n', draws))}
    #if !(defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 1)
      ${lights.slice(draws, line)}
    #endif${lights.slice(line)}`;
}
teach();
