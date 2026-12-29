import * as THREE from 'three';
import { lookDir } from '../core/aim';
import type { Motor } from '../core/drive';
import type { GameState } from '../core/state';
import { toTown, toYard } from '../core/town';
import type { GameData, Look } from '../data';
import { OwnCar, seen } from './ownCar';
import type { Burst } from './particles';
import { Ruts } from './ruts';
import type { Kit } from './yardView';

/** How long it takes the view to swing out of their eyes and round behind the car (s). */
const SWING_S = 0.55;
/** The view's never nearer the car than this, whatever's behind it (m). */
const NEAREST_M = 2.4;
/** How far apart the spots behind the car are looked at for something in the way (m), and how much room each wants. */
const FEEL = { everyM: 0.6, roomM: 0.3 };

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** The car they drive, everything it throws up, and the view from behind it. */
export class Driving {
  /** All in the town's own metres. */
  readonly group = new THREE.Group();
  readonly car: OwnCar;
  readonly #ruts: Ruts;
  readonly #data: GameData;
  /** 0 is their own eyes, and 1 is all the way out behind the car. */
  #out = 0;
  #backM: number;
  /** Snow still owed to the air, less than one bit of it: crumbs, then powder. */
  readonly #owed = { crumbs: 0, mist: 0 };
  #exhaustS = 0;

  constructor(data: GameData, kit: Kit) {
    this.#data = data;
    this.car = new OwnCar(data, kit);
    this.#ruts = new Ruts(kit.noise);
    this.#backM = data.drive.camera.backM;
    this.group.add(this.car.group, this.#ruts.mesh);
  }

  setLook(look: Look): void {
    this.car.setLook(look);
  }

  /** A new morning, with nobody's tracks in it. */
  dawn(): void {
    this.#ruts.clear();
    this.#out = 0;
  }

  /** How far the view has swung out behind it (0 to 1). */
  get out(): number {
    return smooth(this.#out);
  }

  /** Moves it on by one frame, with whatever it throws up handed to `puff`. */
  update(state: GameState, m: Motor, dt: number, puff: (b: Burst) => void): void {
    this.#out = Math.min(1, Math.max(0, this.#out + ((m.on ? 1 : -1) * dt) / SWING_S));
    this.car.update(m, state.spareS, dt);
    if (!m.on || !state.town) return;
    const { place } = state.town;
    const speed = Math.hypot(m.vx, m.vz);
    const { frontM, rearM } = this.#data.drive;
    const half = this.#data.yard.boxes.car.w / 2 - 0.12;
    const [fx, fz] = [Math.sin(m.yaw), -Math.cos(m.yaw)];
    const at = (along: number, across: number): { x: number; z: number } => ({
      x: m.x + fx * along - fz * across,
      z: m.z + fz * along + fx * across,
    });
    const dark = Math.min(0.72, 0.3 + m.deep * 3);
    [
      [frontM, -half],
      [frontM, half],
      [-rearM, -half],
      [-rearM, half],
    ].forEach(([along, across], i) => {
      const spot = at(along as number, across as number);
      const there = toYard(place, spot);
      // A yard's own snow is really pressed down, so it needs no picture of it.
      const high = state.snow.heightAt(there.x, there.z);
      // Nor does a road that's been scraped down to the asphalt.
      const lies = state.snow.holds(there.x, there.z) || (state.plow && high < 0.03) ? null : high;
      this.#ruts.roll(i, spot.x, spot.z, lies, dark);
    });

    // Sliding tyres, spinning ones and deep snow all throw it about.
    const spins = Math.max(0, Math.abs(m.gas) - speed / 6) * 1.5;
    const throws = Math.min(
      9,
      Math.abs(m.aside) * 0.9 + (m.slide ? speed * 0.25 : 0) + spins + m.deep * speed * 2.2,
    );
    if (speed < 0.5 && spins < 0.2) return;
    this.#owed.crumbs += (throws * 14 + speed * 0.5) * dt;
    this.#owed.mist += (throws * 5 + Math.max(0, speed - 5) * 0.8) * dt;
    const way = (dir: { x: number; y: number; z: number }): { x: number; y: number; z: number } => {
      const [o, to] = [toYard(place, { x: 0, z: 0 }), toYard(place, dir)];
      return { x: to.x - o.x, y: dir.y, z: to.z - o.z };
    };
    for (const kind of ['crumbs', 'mist'] as const) {
      while (this.#owed[kind] >= 1) {
        this.#owed[kind]--;
        const side = Math.random() < 0.5 ? -1 : 1;
        // In deep snow the nose throws it too.
        const front = m.deep > 0.05 && Math.random() < 0.5;
        const from = at(front ? frontM + 0.3 : -rearM - 0.25, side * half);
        const spot = toYard(place, from);
        const drift = 0.32;
        const dir = way({
          x: m.vx * drift - fx * spins * 2.5 - fz * side * throws * 0.12,
          y: 0.6 + throws * (kind === 'mist' ? 0.17 : 0.3),
          z: m.vz * drift - fz * spins * 2.5 + fx * side * throws * 0.12,
        });
        const y = m.y + 0.12;
        if (kind === 'crumbs')
          puff({
            at: { ...spot, y },
            n: 1,
            dir,
            spread: 0.5 + throws * 0.1,
            size: 0.05,
            life: 0.6,
          });
        else
          puff({
            at: { ...spot, y: y + 0.1 },
            n: 1,
            dir,
            spread: 0.5,
            size: 0.55 + throws * 0.09,
            life: 1.1,
            mist: 1,
            alpha: Math.min(0.62, 0.2 + throws * 0.06),
          });
      }
    }
  }

  /** A breath of exhaust in the cold while it idles along. */
  idle(state: GameState, m: Motor, dt: number, puff: (b: Burst) => void): void {
    this.#exhaustS -= dt;
    if (!m.on || !state.town || this.#exhaustS > 0 || Math.hypot(m.vx, m.vz) > 7) return;
    this.#exhaustS = 0.16;
    const [fx, fz] = [Math.sin(m.yaw), -Math.cos(m.yaw)];
    const tail = this.#data.yard.boxes.car.d / 2 + 0.05;
    const spot = { x: m.x - fx * tail - fz * -0.5, z: m.z - fz * tail + fx * -0.5 };
    puff({
      at: { ...toYard(state.town.place, spot), y: m.y + 0.24 },
      n: 1,
      dir: { x: 0, y: 0.35, z: 0 },
      spread: 0.16,
      size: 0.2,
      life: 1.2,
      mist: 1,
      alpha: 0.2 + 0.12 * Math.abs(m.gas),
    });
  }

  /**
   * Swings the camera out behind the car, turned the way they're looking. `fov` is how wide it is on foot.
   * Everything here is in the metres of the yard they're in.
   */
  aim(state: GameState, m: Motor, cam: THREE.PerspectiveCamera, fov: number, dt: number): void {
    const { town, player: p } = state;
    if (this.out <= 0 || !town) {
      if (cam.fov !== fov) {
        cam.fov = fov;
        cam.updateProjectionMatrix();
      }
      return;
    }
    const c = this.#data.drive.camera;
    const speed = Math.hypot(m.vx, m.vz);
    const now = seen(m, state.spareS);
    const mid = toYard(town.place, now);
    const look = lookDir(p.yaw, p.pitch);
    const from = new THREE.Vector3(mid.x, m.y + c.lookUpM, mid.z);
    const flat = Math.hypot(look.x, look.z);
    // Something in the way brings it in at once, and it eases back out.
    const most = c.backM + speed * 0.045;
    let room = most;
    for (let far = NEAREST_M; far <= most + 0.4; far += FEEL.everyM) {
      const spot = { x: from.x - look.x * far, z: from.z - look.z * far };
      const { x, z } = toTown(town.place, spot);
      const kept = town.solids.keepOut(x, z, FEEL.roomM);
      if (Math.hypot(kept.x - x, kept.z - z) < 0.02 || flat < 0.3) continue;
      room = Math.max(NEAREST_M, far - FEEL.everyM);
      break;
    }
    const ease = 1 - Math.exp(-(room < this.#backM ? 9 : 2.5) * dt);
    this.#backM += (room - this.#backM) * ease;
    const at = from
      .clone()
      .addScaledVector(new THREE.Vector3(look.x, look.y, look.z), -this.#backM);
    at.y = Math.max(at.y, state.snow.heightAt(at.x, at.z) + 0.55);
    cam.position.lerp(at, this.out);
    const wide = fov + c.fovMore * this.out * Math.min(1, speed / this.#data.drive.topMps) ** 1.4;
    if (Math.abs(cam.fov - wide) > 0.01) {
      cam.fov = wide;
      cam.updateProjectionMatrix();
    }
  }
}
