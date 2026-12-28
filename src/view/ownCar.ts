import * as THREE from 'three';
import { CarShape } from '../core/carShape';
import type { Motor } from '../core/drive';
import type { GameData, Look } from '../data';
import { Shell } from './car/body';
import { modelled } from './car/carView';
import { carMaterial, glassMaterial, surroundings } from './car/paint';
import { hubs, wheel } from './car/parts';
import { makeSky } from './sky';
import type { Kit } from './yardView';

/** How much snow still clings to it, of 255. They've brushed it off, but not well. */
const CLINGS = 46;

/**
 * Their own car, in the town's own metres. The same bodywork as the ones parked in the yards, on wheels
 * that steer and roll, with a soft shadow of its own, so nothing else's has to be drawn again as it goes.
 */
export class OwnCar {
  readonly group = new THREE.Group();
  readonly #body = new THREE.Group();
  readonly #wheels: { mesh: THREE.Mesh; hub: THREE.Vector3; steers: boolean }[];
  readonly #shiny: readonly THREE.MeshStandardMaterial[];
  readonly #brake = { value: 0 };
  readonly #r: number;
  readonly #kit: Kit;
  #env: THREE.WebGLRenderTarget | null = null;

  constructor(data: GameData, kit: Kit) {
    this.#kit = kit;
    const shape = new CarShape(data);
    this.#r = shape.data.tyre.r;
    const cling = new THREE.DataTexture(new Uint8Array([CLINGS]), 1, 1, THREE.RedFormat);
    cling.needsUpdate = true;
    const uniforms = {
      uNoise: { value: kit.noise },
      uCling: { value: cling },
      uClingCell: { value: 1 },
      uClingSize: { value: new THREE.Vector2(1, 1) },
      uGlow: { value: 0 },
      uGlowCol: { value: new THREE.Color() },
      uBrake: this.#brake,
    };
    const { paint } = data.drive;
    const { geo, pane } = modelled(shape, paint, false);
    const skin = carMaterial(shape, uniforms, paint);
    const panes = glassMaterial(shape, uniforms);
    const glass = new THREE.Mesh(pane, panes);
    glass.renderOrder = 1;
    this.#shiny = [skin, panes];
    this.#body.add(new THREE.Mesh(geo, skin), glass);
    this.#wheels = hubs(shape).map(({ at, side }, i) => {
      const shell = new Shell();
      wheel(shell, shape.data.tyre.r, shape.data.tyre.w, at, side);
      const mesh = new THREE.Mesh(shell.geometry(), skin);
      mesh.matrixAutoUpdate = false;
      this.#body.add(mesh);
      return { mesh, hub: new THREE.Vector3(...at), steers: i < 2 };
    });
    this.#body.rotation.order = 'YXZ';
    this.group.add(this.#body, this.#shadow(shape));
  }

  /** What it throws on the snow: dark close in under it, and softer off to the side away from the sun. */
  readonly #under = new THREE.Group();
  #shadow({ halfW, halfD }: CarShape): THREE.Group {
    const mat = (soft: number, dark: number): THREE.MeshBasicMaterial => {
      const m = new THREE.MeshBasicMaterial({
        color: 0x1c2a48,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      });
      m.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vOn;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = uv * 2. - 1.;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vOn;')
          .replace(
            '#include <color_fragment>',
            `vec2 q = abs(vOn);
            diffuseColor.a = ${dark.toFixed(2)} * smoothstep(1., ${soft.toFixed(2)}, q.x) * smoothstep(1., ${(1 - (1 - soft) * 0.45).toFixed(2)}, q.y);`,
          );
      };
      m.customProgramCacheKey = () => `under${String(soft)}${String(dark)}`;
      return m;
    };
    const sheet = (w: number, d: number, m: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m);
      mesh.renderOrder = 1;
      return mesh;
    };
    this.#under.add(
      sheet(halfW * 2 + 0.5, halfD * 2 + 0.45, mat(0.55, 0.62)),
      sheet(halfW * 2 + 1.3, halfD * 2 + 1.1, mat(0.45, 0.42)),
    );
    return this.#under;
  }

  /** Takes on a new light. `look` has the sun where it is over the town. */
  setLook(look: Look): void {
    const sky = makeSky(look, this.#kit.noise);
    this.#env?.dispose();
    this.#env = this.#kit.taker.fromScene(surroundings(sky), 0.004, 0.1, 500);
    sky.geometry.dispose();
    (sky.material as THREE.Material).dispose();
    for (const m of this.#shiny) m.envMap = this.#env.texture;
    // The long side of the shadow falls away from the sun, about as far as the roof is high.
    const { x, y, z } = look.sun;
    const far = Math.min(1.1, 0.8 * (Math.hypot(x, z) / Math.max(0.2, y)));
    const off = Math.hypot(x, z) || 1;
    this.#off.set((-x / off) * far, 0, (-z / off) * far);
  }
  readonly #off = new THREE.Vector3();

  /** How far the town is turned from the way things are drawn (radians), so what's in the paint turns with it. */
  turn(by: number): void {
    for (const m of this.#shiny) m.envMapRotation.y = by;
  }

  /** Puts it where it is `ahead` seconds after the last tick. */
  update(m: Motor, ahead: number, dt: number): void {
    const { x, z, yaw } = seen(m, ahead);
    this.group.position.set(x, m.y, z);
    this.#body.rotation.set(-m.pitch, Math.PI - yaw, -m.roll);
    const rolled = m.rolled + (m.vx * Math.sin(m.yaw) - m.vz * Math.cos(m.yaw)) * ahead;
    const spin = new THREE.Matrix4().makeRotationX(rolled / this.#r);
    const steer = new THREE.Matrix4().makeRotationY(-m.steer);
    for (const { mesh, hub, steers } of this.#wheels) {
      mesh.matrix.makeTranslation(hub);
      if (steers) mesh.matrix.multiply(steer);
      mesh.matrix
        .multiply(spin)
        .multiply(new THREE.Matrix4().makeTranslation(hub.clone().negate()));
    }
    const forward = m.vx * Math.sin(m.yaw) - m.vz * Math.cos(m.yaw) > 0.4;
    const braking = m.on && ((m.gas < -0.1 && forward) || m.slide);
    this.#brake.value += ((braking ? 1 : 0) - this.#brake.value) * (1 - Math.exp(-22 * dt));
    const [close, long] = this.#under.children as [THREE.Object3D, THREE.Object3D];
    this.#under.position.y = 0.03;
    close.rotation.y = long.rotation.y = Math.PI - yaw;
    long.position.copy(this.#off).multiplyScalar(0.55);
  }
}

/** Where it is a moment after the last tick, so it moves as smoothly as the screen does. */
export function seen(m: Motor, ahead: number): { x: number; z: number; yaw: number } {
  return { x: m.x + m.vx * ahead, z: m.z + m.vz * ahead, yaw: m.yaw + m.spin * ahead };
}
