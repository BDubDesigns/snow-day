import * as THREE from 'three';
import { CarShape } from '../core/carShape';
import type { Motor } from '../core/drive';
import type { GameData, Look, RideId, ToolId } from '../data';
import { openBoot } from './car/boot';
import { Shell } from './car/body';
import { modelled } from './car/carView';
import { carMaterial, glassMaterial } from './car/paint';
import { hubs, wheel } from './car/parts';
import { cargoAt, packable, type Packed } from './cargo';
import { hanging } from './gear/hanging';
import { gearMaterial } from './gear/material';
import { pickupModel } from './pickup/model';
import { saleSigns } from './pickup/sign';
import { softShade } from './softShade';

/** What something to drive looks like: its body, its windows, and wheels that turn. It faces +z. */
export interface Model {
  solid: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  skin: THREE.MeshStandardMaterial;
  panes: THREE.MeshStandardMaterial;
  /** The front two come first, and they're the ones that steer. */
  wheels: { geo: THREE.BufferGeometry; at: readonly [number, number, number] }[];
  tyreM: number;
  halfW: number;
  halfD: number;
  /** What says it's for sale, for something that ever is. */
  sign: THREE.BufferGeometry | null;
}

/** The sun's own shadow of it takes over between these, nearer than any of those run out (m). */
const FAR_M = { from: 6, to: 11 };

/** How much snow still clings to the little car, of 255. They've brushed it off, but not well. */
const CLINGS = 46;

/** The little car, in the same bodywork as the ones parked in the yards. */
function carModel(
  data: GameData,
  noise: THREE.Texture,
  brake: THREE.IUniform<number>,
  paint: number = data.drive.paint,
): Model {
  const shape = new CarShape(data);
  const cling = new THREE.DataTexture(new Uint8Array([CLINGS]), 1, 1, THREE.RedFormat);
  cling.needsUpdate = true;
  const uniforms = {
    uNoise: { value: noise },
    uCling: { value: cling },
    uClingCell: { value: 1 },
    uClingSize: { value: new THREE.Vector2(1, 1) },
    uGlow: { value: 0 },
    uGlowCol: { value: new THREE.Color() },
    uBrake: brake,
  };
  const { geo, pane } = modelled(shape, paint, false);
  const { r, w } = shape.data.tyre;
  return {
    solid: geo,
    glass: pane,
    skin: carMaterial(shape, uniforms, paint),
    panes: glassMaterial(shape, uniforms),
    wheels: hubs(shape).map(({ at, side }) => {
      const shell = new Shell();
      wheel(shell, r, w, at, side);
      return { geo: shell.geometry(), at };
    }),
    tyreM: r,
    halfW: shape.halfW,
    halfD: shape.halfD,
    sign: null,
  };
}

function modelOf(
  data: GameData,
  is: RideId,
  noise: THREE.Texture,
  brake: THREE.IUniform<number>,
  paint?: number,
): Model {
  return is === 'car'
    ? carModel(data, noise, brake, paint)
    : pickupModel(data.vehicles[is], noise, brake);
}

/**
 * Something of theirs to drive, in the town's own metres, on wheels that steer and roll. It has a soft shadow
 * of its own, so nothing else's has to be drawn again as it goes. Where the level can afford the sun's (`casts`), that
 * takes over from the long side of it.
 */
export class RideView {
  readonly group = new THREE.Group();
  readonly #body = new THREE.Group();
  readonly #wheels: { mesh: THREE.Mesh; hub: THREE.Vector3; steers: boolean }[];
  readonly #shiny: readonly THREE.MeshStandardMaterial[];
  readonly #brake = { value: 0 };
  readonly #r: number;
  readonly #sign: THREE.Mesh | null;
  readonly #glass: THREE.Mesh;
  readonly #data: GameData;
  readonly #is: RideId;
  readonly #noise: THREE.Texture;
  /** Their tools, made as each first goes in the back. */
  readonly #cargo = new Map<Packed, THREE.Mesh>();
  #gear: THREE.MeshStandardMaterial | null = null;
  #boot: THREE.Group | null = null;
  #loaded = '';
  #around: THREE.Texture | null = null;
  #turned = 0;

  /** Somebody else's little car is another colour (`paint`). */
  constructor(data: GameData, is: RideId, noise: THREE.Texture, paint?: number) {
    this.#data = data;
    this.#is = is;
    if (is !== 'car') this.#asks = data.vehicles[is].price;
    this.#noise = noise;
    const model = modelOf(data, is, noise, this.#brake, paint);
    const { skin, panes } = model;
    this.#r = model.tyreM;
    const glass = (this.#glass = new THREE.Mesh(model.glass, panes));
    glass.renderOrder = 1;
    this.#shiny = [skin, panes];
    this.#body.add(new THREE.Mesh(model.solid, skin), glass);
    this.#wheels = model.wheels.map(({ geo, at }, i) => {
      const mesh = new THREE.Mesh(geo, skin);
      mesh.matrixAutoUpdate = false;
      this.#body.add(mesh);
      return { mesh, hub: new THREE.Vector3(...at), steers: i < 2 };
    });
    this.#sign = model.sign && new THREE.Mesh(model.sign, skin);
    if (this.#sign) this.#body.add(this.#sign);
    this.#body.rotation.order = 'YXZ';
    this.group.add(this.#body, this.#shadow(model));
    this.forSale(false);
  }

  /** Something else that goes along with its body. */
  add(part: THREE.Object3D): void {
    this.#body.add(part);
  }

  /** Whether it has its sign up, and what that says, once it's come down in price. */
  forSale(on: boolean, now?: number): void {
    if (!this.#sign) return;
    this.#sign.visible = on;
    if (!on || this.#is === 'car' || now === undefined || now === this.#asks) return;
    this.#asks = now;
    this.#sign.geometry.dispose();
    this.#sign.geometry = saleSigns(this.#data.vehicles[this.#is], now);
  }
  #asks: number | undefined;

  /** Whether it throws the sun's own shadow. */
  set casts(on: boolean) {
    this.#casts = on;
    // Glass lets it through.
    this.#body.traverse((o) => (o.castShadow = on && o !== this.#glass));
  }
  #casts = false;

  /** Puts these in the back of it. The car's only show with its boot up, and the truck's do all the time. */
  load(load: readonly ToolId[], open: boolean): void {
    const all = load.filter(packable);
    const key = `${all.join()}${String(open)}`;
    if (key === this.#loaded) return;
    this.#loaded = key;
    const car = this.#is === 'car';
    if (car && open && !this.#boot) {
      this.#boot = openBoot(this.#data);
      this.#body.add(this.#boot);
    }
    if (this.#boot) this.#boot.visible = open;
    this.casts = this.#casts;
    for (const mesh of this.#cargo.values()) mesh.visible = false;
    if (car && !open) return;
    for (const id of all) {
      const mesh = this.#cargo.get(id) ?? this.#pack(id);
      mesh.visible = true;
      mesh.matrix.copy(cargoAt(this.#is, id, all, mesh.geometry, this.#data));
    }
  }

  #pack(id: Packed): THREE.Mesh {
    if (!this.#gear) {
      this.#gear = gearMaterial(this.#noise);
      this.#gear.envMap = this.#around;
      this.#gear.envMapRotation.y = this.#turned;
    }
    const mesh = new THREE.Mesh(hanging(id, this.#data), this.#gear);
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = this.#casts;
    this.#cargo.set(id, mesh);
    this.#body.add(mesh);
    return mesh;
  }

  /** What it throws on the snow: dark close in under it, and softer off to the side away from the sun. */
  readonly #under = new THREE.Group();
  #long!: ReturnType<typeof softShade>;
  #shadow({ halfW, halfD }: Model): THREE.Group {
    this.#under.add(
      softShade(halfW * 2 + 0.5, halfD * 2 + 0.45, 0.55, 0.62),
      (this.#long = softShade(halfW * 2 + 1.3, halfD * 2 + 1.1, 0.45, 0.42)),
    );
    return this.#under;
  }

  /** Takes on a new light: what's in the paint, and where the sun is over the town. */
  setLook(look: Look, around: THREE.Texture): void {
    this.#around = around;
    for (const m of this.#shiny) m.envMap = around;
    if (this.#gear) this.#gear.envMap = around;
    // The long side of the shadow falls away from the sun, about as far as the roof is high.
    const { x, y, z } = look.sun;
    const far = Math.min(1.1, 0.8 * (Math.hypot(x, z) / Math.max(0.2, y)));
    const off = Math.hypot(x, z) || 1;
    this.#off.set((-x / off) * far, 0, (-z / off) * far);
  }
  readonly #off = new THREE.Vector3();

  /** How far the town is turned from the way things are drawn (radians), so what's in the paint turns with it. */
  turn(by: number): void {
    this.#turned = by;
    for (const m of this.#shiny) m.envMapRotation.y = by;
    if (this.#gear) this.#gear.envMapRotation.y = by;
  }

  /** Puts it where it is `ahead` seconds after the last tick. `farM` is how far off they are. */
  update(m: Motor, ahead: number, dt: number, farM = 0): void {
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
    const [close, long] = [this.#under.children[0] as THREE.Object3D, this.#long];
    // The sun's shadows only go so far, and past there this one's back.
    long.material.opacity = this.#casts
      ? THREE.MathUtils.smoothstep(farM, FAR_M.from, FAR_M.to)
      : 1;
    long.visible = long.material.opacity > 0;
    this.#under.position.y = 0.03;
    close.rotation.y = long.rotation.y = Math.PI - yaw;
    long.position.copy(this.#off).multiplyScalar(0.55);
  }
}

/** Where it is a moment after the last tick, so it moves as smoothly as the screen does. */
export function seen(m: Motor, ahead: number): { x: number; z: number; yaw: number } {
  return { x: m.x + m.vx * ahead, z: m.z + m.vz * ahead, yaw: m.yaw + m.spin * ahead };
}
