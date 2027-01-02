import * as THREE from 'three';
import { CarShape } from '../../core/carShape';
import { atHouse } from '../../core/house';
import { type Leaving, leaversOn } from '../../core/leaving';
import { placeOf, type Spot, toYard } from '../../core/town';
import type { GameState } from '../../core/state';
import type { GameData, Look } from '../../data';
import type { Burst } from '../particles';
import { Pieces } from '../propKit';
import { RideView, seen } from '../rideView';
import { softShade } from '../softShade';
import { townFrame } from '../townView';
import { barnDoor, WAY } from './barn';
import { camper, wheelOf, WHEELS } from './camper';
import { aerial, blanket, hulk, mound } from './stuckCar';

/** From this near, one's drawn as finely as their own car (m). */
const NEAR_M = 55;
/** How far its barn's doors swing (radians). */
const WIDE = 1.85;

/** One of them: what it's like from down the street, and close up once that's been wanted. */
interface Shown {
  far: THREE.Mesh | null;
  mound: THREE.Mesh | null;
  near: RideView | Camper | null;
  lights: THREE.Mesh | null;
  puffS: number;
}

/** Somebody's motor home, on wheels that turn. */
class Camper {
  readonly group = new THREE.Group();
  readonly #body = new THREE.Group();
  readonly #wheels: THREE.Mesh[] = [];

  constructor(material: THREE.Material) {
    const body = new Pieces();
    camper(body);
    this.#body.add(new THREE.Mesh(body.geometry(), material));
    const one = new Pieces();
    wheelOf(one);
    const geo = one.geometry();
    for (const z of WHEELS.z)
      for (const s of [-1, 1]) {
        const wheel = new THREE.Mesh(geo, material);
        wheel.position.set(s * WHEELS.x, WHEELS.r, z);
        wheel.rotation.order = 'YXZ';
        this.#wheels.push(wheel);
        this.#body.add(wheel);
      }
    const under = softShade(2.5, 5.6, 0.5, 0.6);
    under.position.y = 0.03;
    this.#body.add(under);
    this.group.add(this.#body);
  }

  set casts(on: boolean) {
    this.#body.traverse((o) => (o.castShadow = on));
  }

  add(part: THREE.Object3D): void {
    this.#body.add(part);
  }

  update(m: Leaving['m'], ahead: number): void {
    const { x, z, yaw } = seen(m, ahead);
    this.group.position.set(x, m.y, z);
    this.group.rotation.y = Math.PI - yaw;
    const rolled = (m.rolled + Math.hypot(m.vx, m.vz) * ahead) / WHEELS.r;
    this.#wheels.forEach((w, i) => w.rotation.set(rolled, i < 2 ? -m.steer : 0, 0));
  }
}

/** Everybody who's snowed in round town, wherever they've got to, and the barn doors one of them comes out of. */
export class LeavingView {
  /** All in the town's own metres. */
  readonly group = new THREE.Group();
  readonly #data: GameData;
  readonly #prop: THREE.Material;
  readonly #noise: THREE.Texture;
  readonly #all = new Map<string, Shown>();
  readonly #doors: { who: string; left: THREE.Mesh; right: THREE.Mesh }[] = [];
  /** The yards that are drawn close up. */
  readonly #close = new Set<string>();
  /** Who's about, of those that only ever are for a morning (`only` in leavers.ts). The rest of the time nothing's built for them. */
  readonly #about = new Set<string>();
  #look: { look: Look; around: THREE.Texture } | null = null;
  #turned = 0;
  #casts = false;

  constructor(data: GameData, noise: THREE.Texture, prop: THREE.Material) {
    this.#data = data;
    this.#prop = prop;
    this.#noise = noise;
    const stood = leaversOn(data);
    for (const { id, look, house } of data.leavers.who) {
      const shown: Shown = { far: null, mound: null, near: null, lights: null, puffS: 0 };
      this.#all.set(id, shown);
      if (look.is === 'car') {
        const [car, snow] = [new Pieces(true), new Pieces(true)];
        hulk(car, look.paint, look.tag);
        mound(snow, id);
        shown.far = new THREE.Mesh(car.geometry(), prop);
        shown.mound = new THREE.Mesh(snow.geometry(), prop);
        shown.far.add(shown.mound);
        const m = stood.find((l) => l.who.id === id)?.m;
        if (m) shown.far.position.set(m.x, 0, m.z);
        if (m) shown.far.rotation.y = Math.PI - m.yaw;
        this.group.add(shown.far);
      }
      const barn = atHouse(data, house).yard.blocks.find((b) => b.is === 'barn');
      if (!barn) continue;
      const frame = new THREE.Group();
      frame.applyMatrix4(townFrame(placeOf(data, house)));
      const [left, right] = ([1, -1] as const).map((s) => {
        const p = new Pieces();
        barnDoor(p, s);
        const door = new THREE.Mesh(p.geometry(), prop);
        door.position.set(barn.x - s * (WAY.w / 2), 0, barn.z + barn.d / 2 + 0.07);
        door.castShadow = door.receiveShadow = true;
        frame.add(door);
        return door;
      }) as [THREE.Mesh, THREE.Mesh];
      this.#doors.push({ who: id, left, right });
      this.group.add(frame);
    }
  }

  /** Takes on a new light, with what's in the paint. */
  setLook(look: Look, around: THREE.Texture): void {
    this.#look = { look, around };
    for (const { near } of this.#all.values())
      if (near instanceof RideView) near.setLook(look, around);
  }

  turn(by: number): void {
    this.#turned = by;
    for (const { near } of this.#all.values()) if (near instanceof RideView) near.turn(by);
  }

  set casts(on: boolean) {
    this.#casts = on;
    for (const { near } of this.#all.values()) if (near) near.casts = on;
  }

  /** Whether that yard's being drawn close up, so there's real snow round whatever's in it. */
  closeUp(house: string, on: boolean): void {
    if (on) this.#close.add(house);
    else this.#close.delete(house);
  }

  /**
   * Puts them all where they are. Anything further off than `seenM` isn't drawn. Returns whether something moved that throws
   * the sun's own shadow.
   */
  update(
    state: GameState,
    eye: Spot,
    seenM: number,
    dt: number,
    puff: (b: Burst) => void,
  ): boolean {
    const { town } = state;
    let moved = false;
    let built = false;
    for (const l of town?.leavers ?? []) {
      const shown = this.#all.get(l.who.id);
      if (!town || !shown) continue;
      const { m, who } = l;
      const offM = Math.hypot(m.x - eye.x, m.z - eye.z);
      const on = l.is !== 'gone' && offM < seenM;
      if (who.only !== undefined) this.#about[l.is === 'gone' ? 'delete' : 'add'](who.id);
      const rolls = l.is === 'running' || l.is === 'off';
      const still = l.is === 'stuck' || l.is === 'running';
      let close = on && offM < NEAR_M && (!still || this.#close.has(who.house));
      if (close && !shown.near) {
        // One at a time, so nobody waits for three of them at once.
        if (built || (who.look.is === 'car' && !this.#look)) close = false;
        else {
          this.#build(l, shown);
          built = true;
        }
      }
      const { near, far, lights } = shown;
      if (near) near.group.visible = close && !(who.look.is === 'camper' && l.is === 'stuck');
      if (near?.group.visible) {
        near.update(m, l.is === 'off' ? state.spareS : 0, dt, 0);
        if (lights) lights.visible = rolls;
      }
      if (far && shown.mound) {
        far.visible = on && !close;
        shown.mound.visible = still;
        far.position.set(m.x, 0, m.z);
        far.rotation.y = Math.PI - m.yaw;
      }
      if (l.is === 'off' && close) moved = true;
      if (rolls && offM < 40 && dt > 0) this.#smoke(l, shown, state, dt, puff);
    }
    for (const { who, left, right } of this.#doors) {
      const l = town?.leavers.find((o) => o.who.id === who);
      const t = l ? Math.min(1, l.waitS / this.#data.leavers.doorsS) : 0;
      const to = t * t * (3 - 2 * t) * WIDE;
      if (left.rotation.y !== -to) moved = true;
      left.rotation.y = -to;
      right.rotation.y = to;
    }
    return moved;
  }

  /** Has whoever's snowed in at a yard ready, out of sight, one at a time, for when somebody drives up to it. */
  *raising(house: string): Generator<void> {
    for (const who of this.#data.leavers.who) {
      const shown = this.#all.get(who.id);
      if (who.house !== house || !shown || shown.near || (who.look.is === 'car' && !this.#look))
        continue;
      if (who.only !== undefined && !this.#about.has(who.id)) continue;
      this.#build({ who }, shown).group.visible = false;
      yield;
    }
  }

  #build({ who }: Pick<Leaving, 'who'>, shown: Shown): RideView | Camper {
    const { look, id, size } = who;
    const lit = new Pieces();
    if (look.is === 'camper') shown.near = new Camper(this.#prop);
    else {
      const ride = new RideView(this.#data, 'car', this.#noise, look.paint);
      const top = new Pieces();
      const shape = new CarShape(this.#data);
      // Nobody has parked up at the bar itself, as far as that yard knows.
      shape.parked(() => {
        blanket(top, shape, id);
      });
      aerial(top, look.tag);
      ride.add(new THREE.Mesh(top.geometry(), this.#prop));
      if (this.#look) ride.setLook(this.#look.look, this.#look.around);
      ride.turn(this.#turned);
      shown.near = ride;
    }
    const [y, x] = look.is === 'camper' ? [0.8, 0.72] : [0.64, 0.56];
    for (const s of [-1, 1]) {
      lit.ball(0.085, {
        ...{ colour: 0xfff1cf, at: [s * x, y, size.d / 2 - 0.06], scale: [1, 1, 0.55] },
      });
      lit.box(0.13, 0.07, 0.03, { colour: 0xff3b2b, at: [s * (x + 0.06), y + 0.1, -size.d / 2] });
    }
    shown.lights = new THREE.Mesh(lit.geometry(), SHINE);
    shown.near.add(shown.lights);
    shown.near.casts = this.#casts;
    shown.lights.castShadow = false;
    this.group.add(shown.near.group);
    return shown.near;
  }

  /** What comes out of its pipe on a cold morning, which is a good deal. */
  #smoke(
    { m, who, ranS }: Leaving,
    shown: Shown,
    { town }: GameState,
    dt: number,
    puff: (b: Burst) => void,
  ): void {
    shown.puffS -= dt;
    if (shown.puffS > 0 || !town) return;
    shown.puffS = 0.13;
    const [fx, fz] = [Math.sin(m.yaw), -Math.cos(m.yaw)];
    const tail = who.size.d / 2 + 0.05;
    const spot = { x: m.x - fx * tail + fz * 0.5, z: m.z - fz * tail - fx * 0.5 };
    // It coughs when it first starts.
    const first = Math.max(0, 1 - ranS / 2.5);
    puff({
      at: { ...toYard(town.place, spot), y: m.y + 0.26 },
      n: first > 0 ? 3 : 1,
      dir: { x: 0, y: 0.4, z: 0 },
      spread: 0.2 + first * 0.5,
      size: 0.24 + first * 0.14,
      life: 1.5,
      mist: 1,
      alpha: 0.26 + first * 0.2,
    });
  }
}

const SHINE = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
