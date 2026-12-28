import type { GameData } from '../data';
import { atHouse } from './house';
import { lotAt, parkedIn, type Place, rowOf, toTown } from './town';
import { plant } from './woods';
import { rails, solidBoxes } from './world';

interface Box {
  x: number;
  z: number;
  w: number;
  d: number;
}
interface Round {
  x: number;
  z: number;
  r: number;
}
/** Something that stops a person, and whose yard it's in if it's one of the ones with a yard. */
type Solid = (Box | Round) & { of?: string };

/** The town is looked up in squares this big (m). */
const SQUARE_M = 16;
/** A pine's trunk, as a share of its height. */
const TRUNK = 0.045;
/** How far round the car a body keeps, on top of its own size (m). */
const CAR_M = 0.12;
/** Half as wide as a buried car and the snow packed round it (m). */
const STUCK_M = 1.2;

/**
 * Everything in the town that stops a person: the houses, their fences and trees, and what stands along the
 * street. It's all in the town's own metres.
 */
export class Solids {
  readonly #squares = new Map<string, Solid[]>();

  constructor(data: GameData) {
    const { town } = data;
    const put = (place: Place, { x, z, w, d }: Box, of?: string): void => {
      const turned = place.faces.x !== 0;
      this.#add({
        ...toTown(place, { x, z }),
        w: turned ? d : w,
        d: turned ? w : d,
        ...(of !== undefined && { of }),
      });
    };
    for (const home of town.homes) {
      const at = atHouse(data, home.house);
      const { yard, snowman } = at;
      const place = lotAt(town, home);
      for (const b of [...solidBoxes(at), ...rails(at)]) put(place, b, home.house);
      const { car } = yard.boxes;
      if (!yard.noCar)
        put(place, { ...car, w: car.w + CAR_M * 2, d: car.d + CAR_M * 2 }, home.house);
      for (const { x, z, r } of [...yard.posts, { ...yard.snowman, r: snowman.base.r * 0.85 }])
        this.#add({ ...toTown(place, { x, z }), r, of: home.house });
    }
    for (const plain of [...town.others, ...town.landmarks])
      put(lotAt(town, plain), { x: 0, z: 0, w: plain.w, d: plain.d });
    for (const mark of town.landmarks)
      for (const { x, z, r } of mark.posts)
        this.#add({ ...toTown(lotAt(town, mark), { x, z }), r });
    for (const at of parkedIn(town))
      for (const x of [-1.25, 1.25]) this.#add({ ...toTown(at, { x, z: 0 }), r: STUCK_M });
    for (const pile of town.closed) this.#add(pile);
    for (const row of [town.poles, town.lamps, ...town.lines])
      for (const { x, z } of rowOf(town, row)) this.#add({ x, z, r: 0.17 });
    for (const { x, z, h } of plant(town)) this.#add({ x, z, r: h * TRUNK });
  }

  #add(solid: Solid): void {
    const [w, d] = 'r' in solid ? [solid.r * 2, solid.r * 2] : [solid.w, solid.d];
    const at = (v: number): number => Math.floor(v / SQUARE_M);
    for (let i = at(solid.x - w / 2 - 1); i <= at(solid.x + w / 2 + 1); i++)
      for (let j = at(solid.z - d / 2 - 1); j <= at(solid.z + d / 2 + 1); j++) {
        const key = `${i},${j}`;
        const there = this.#squares.get(key);
        if (there) there.push(solid);
        else this.#squares.set(key, [solid]);
      }
  }

  /** Pushes a round body out of whatever it's in. What's in the yard called `but` has been seen to already. */
  keepOut(x: number, z: number, r: number, but?: string): { x: number; z: number } {
    let [px, pz] = [x, z];
    const key = `${Math.floor(x / SQUARE_M)},${Math.floor(z / SQUARE_M)}`;
    for (const s of this.#squares.get(key) ?? []) {
      if (s.of !== undefined && s.of === but) continue;
      const [hw, hd, round] = 'r' in s ? [0, 0, s.r] : [s.w / 2, s.d / 2, 0];
      const [dx, dz] = [px - s.x, pz - s.z];
      const nx = Math.max(-hw, Math.min(hw, dx));
      const nz = Math.max(-hd, Math.min(hd, dz));
      const [ox, oz] = [dx - nx, dz - nz];
      const d = Math.hypot(ox, oz);
      const gap = r + round;
      if (d >= gap) continue;
      if (d > 1e-6) {
        px = s.x + nx + (ox / d) * gap;
        pz = s.z + nz + (oz / d) * gap;
      } else if (hw - Math.abs(dx) < hd - Math.abs(dz)) px = s.x + Math.sign(dx || 1) * (hw + gap);
      else pz = s.z + Math.sign(dz || 1) * (hd + gap);
    }
    return { x: px, z: pz };
  }
}
