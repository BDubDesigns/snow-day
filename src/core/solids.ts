import type { GameData } from '../data';
import { atHouse } from './house';
import { type Edge, lawnBy } from './lawns';
import { shapeOf } from './snowman';
import { buildingsOf, farmland } from './farms';
import { hedgesOf, lotAt, type Place, rowOf, type Spot, toTown } from './town';
import { plant } from './woods';
import { outOn, railings, solidBoxes } from './world';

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
/**
 * Something that stops a person, or only `wheels`, and whose yard it's in if it's one of the ones with a yard. What's `soft`
 * takes the speed off whatever runs into it, and doesn't throw it back or send it round.
 */
type Solid = (Box | Round) & { of?: string; snow?: boolean; wheels?: boolean; soft?: boolean };

/** The town is looked up in squares this big (m). */
const SQUARE_M = 16;
/** A pine's trunk, as a share of its height. */
const TRUNK = 0.045;
/** How far round the car a body keeps, on top of its own size (m). */
const CAR_M = 0.12;
/** Snow higher than this is too steep and too soft to get up on (m). */
const CLIMBS_M = 0.95;

/**
 * Everything in the town that stops a person: the houses, their fences and trees, and what stands along the
 * street. It's all in the town's own metres.
 */
export class Solids {
  readonly #squares = new Map<string, Solid[]>();

  readonly #data: GameData;

  constructor(data: GameData) {
    this.#data = data;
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
      const { yard } = at;
      const place = lotAt(town, home);
      for (const b of [...solidBoxes(at), ...railings(at)]) put(place, b, home.house);
      const { car } = yard.boxes;
      if (!yard.noCar)
        put(place, { ...car, w: car.w + CAR_M * 2, d: car.d + CAR_M * 2 }, home.house);
      const shape = shapeOf(at);
      const man = yard.snowman && shape ? [{ ...yard.snowman, r: shape.base.r * 0.85 }] : [];
      for (const { x, z, r } of [...yard.posts, ...man, ...outOn(at)])
        this.#add({ ...toTown(place, { x, z }), r, of: home.house });
      if (yard.trampoline) {
        const { x, z, r } = yard.trampoline;
        this.#add({ ...toTown(place, { x, z }), r, of: home.house, wheels: true });
      }
    }
    for (const plain of [...town.others, ...town.landmarks])
      put(lotAt(town, plain), { x: 0, z: 0, w: plain.w, d: plain.d });
    // The big door at home is as solid as the wall to anything they drive, whether it's up or down.
    const home = town.landmarks.find((m) => m.id === 'home');
    if (home) {
      const { room, bumperM } = data.garage;
      const at = toTown(lotAt(town, home), { x: room.x, z: (home.d + bumperM) / 2 });
      const turned = lotAt(town, home).faces.x !== 0;
      const [w, d] = turned ? [bumperM, room.w] : [room.w, bumperM];
      this.#add({ ...at, w, d, wheels: true, soft: true });
    }
    for (const mark of town.landmarks)
      for (const { x, z, r } of mark.posts)
        this.#add({ ...toTown(lotAt(town, mark), { x, z }), r });
    for (const { gives, ...pile } of town.closed) this.#add({ ...pile, snow: gives });
    for (const g of town.grounds) {
      const { runs, posts } = hedgesOf(town, g);
      // The fence is on the far side of the hedge from the houses, and there's no room to stand in between.
      for (const { out, ...run } of runs) {
        const more = g.fence.outM - run[out.x ? 'w' : 'd'] / 2;
        this.#add({
          x: run.x + (out.x * more) / 2,
          z: run.z + (out.z * more) / 2,
          w: run.w + Math.abs(out.x) * more,
          d: run.d + Math.abs(out.z) * more,
        });
      }
      for (const post of posts) this.#add(post);
    }
    for (const row of [town.poles, town.lamps, ...town.lines])
      for (const { x, z } of rowOf(town, row)) this.#add({ x, z, r: 0.17 });
    for (const { x, z, h } of plant(town)) this.#add({ x, z, r: h * TRUNK });
    for (const { place, is, w, d } of buildingsOf(town)) {
      if (is === 'silo') this.#add({ ...place, r: w / 2 });
      else put(place, { x: 0, z: 0, w, d });
    }
    // A bale gives a bit, and weighs half a ton.
    const { bale } = town.farms ?? {};
    for (const { x, y, z } of bale ? farmland(town).bales : [])
      if (!y && bale) this.#add({ x, z, r: (bale.r + bale.wideM / 2) / 2, soft: true });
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

  /**
   * How high the snow is anywhere, if there's somebody about who can clear it. The piles that `give` are only snow
   * then, and stand in the way for as long as they're too tall to go over. Null, and they're as solid as a wall.
   */
  gives: ((x: number, z: number) => number) | null = null;

  /** Every lawn a round part of something they drive is on, or nearly (`withinM`), with this house's driveway `shut` too. */
  lawnBy(at: Spot, r: number, withinM: number, shut: string | null): Edge[] {
    return lawnBy(this.#data, at, r, withinM, shut);
  }

  /** The nearest spot out of a pile that's taller than anything can climb. */
  #offPile(x: number, z: number): { x: number; z: number } {
    const high = this.gives;
    if (!high || high(x, z) < CLIMBS_M) return { x, z };
    for (let r = 0.1; r < 3; r += 0.1)
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const at = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
        if (high(at.x, at.z) < CLIMBS_M) return at;
      }
    return { x, z };
  }

  /**
   * Pushes a round body out of whatever it's in. What's in the yard called `but` has been seen to already. A blower
   * that `digs` goes into the piles that give, and `onFoot` they can get up on a trampoline.
   */
  keepOut(
    x: number,
    z: number,
    r: number,
    but?: string,
    digs = false,
    onFoot = false,
  ): { x: number; z: number; soft?: boolean } {
    let [px, pz] = [x, z];
    let soft = false;
    const key = `${Math.floor(x / SQUARE_M)},${Math.floor(z / SQUARE_M)}`;
    for (const s of this.#squares.get(key) ?? []) {
      if ((s.of !== undefined && s.of === but) || (s.wheels && onFoot)) continue;
      if (s.snow && this.gives) {
        if (!digs) ({ x: px, z: pz } = this.#offPile(px, pz));
        continue;
      }
      const [hw, hd, round] = 'r' in s ? [0, 0, s.r] : [s.w / 2, s.d / 2, 0];
      const [dx, dz] = [px - s.x, pz - s.z];
      const nx = Math.max(-hw, Math.min(hw, dx));
      const nz = Math.max(-hd, Math.min(hd, dz));
      const [ox, oz] = [dx - nx, dz - nz];
      const d = Math.hypot(ox, oz);
      const gap = r + round;
      if (d >= gap) continue;
      if (s.soft) soft = true;
      if (d > 1e-6) {
        px = s.x + nx + (ox / d) * gap;
        pz = s.z + nz + (oz / d) * gap;
      } else if (hw - Math.abs(dx) < hd - Math.abs(dz)) px = s.x + Math.sign(dx || 1) * (hw + gap);
      else pz = s.z + Math.sign(dz || 1) * (hd + gap);
    }
    return { x: px, z: pz, ...(soft && { soft }) };
  }
}
