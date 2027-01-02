import type { GameData, Porch } from '../data';
import type { Career } from './career';
import { eyeOf, lookDir } from './aim';
import { rideOf } from './drive';
import { atHouse, houseIn } from './house';
import { Rng } from './rng';
import type { GameState } from './state';
import { placeOf, type Spot, toTown, toYard } from './town';

// Whoever's out on their porch, or out in the cold with something to sell. They look over and wave once when somebody turns
// up, say thank you for a job that's done, and otherwise leave people to it.

/** What a wave is for. */
export type Why = 'hello' | 'passing' | 'thanks';

export interface Neighbor {
  /** Whose porch it is, and where they stand on it, in that yard's own metres. */
  readonly house: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly says: string;
  /** They're out today. Some only ever are for a reason (people.ts), and nobody sees or bumps into them till then. */
  here: boolean;
  /** They're out to sell something, so it's for buying that they say thank you, and not for digging. */
  readonly sells: boolean;
  /** What they're up to, for how long so far, and how long it takes (s). */
  doing: 'stand' | 'wave' | 'flinch';
  why: Why;
  s: number;
  forS: number;
  /** They're looking at the player, and how long until that changes (s). */
  watching: boolean;
  glanceS: number;
  /** Somebody's here, and hasn't been gone since. */
  near: boolean;
  /** A wave they've yet to give, and how long they've been looking over first (s). */
  due: Why | null;
  dueS: number;
  /** How long before anybody else gets a wave (s). */
  restS: number;
  thanked: boolean;
  /** Their own dice, so nothing else in the yard rolls any differently for having them there. */
  readonly rng: Rng;
}

export function newNeighbors(data: GameData): Neighbor[] {
  return data.people.onPorch.map(({ house, x, z, says, since, sells = false }) => ({
    ...{ house, x, z, says, sells, here: always({ since, sells }) },
    y: atHouse(data, house).yard.boxes.porch?.h ?? 0,
    ...{ doing: 'stand', why: 'hello', s: 0, forS: 0 },
    ...{ watching: false, glanceS: 0 },
    ...{ near: false, due: null, dueS: 0, restS: 0, thanked: false },
    rng: new Rng(`neighbor-${house}`),
  }));
}

/** Whether somebody's out every day, whatever anybody's done. */
export const always = ({ since, sells }: Pick<Porch, 'since' | 'sells'>): boolean =>
  since === undefined && !sells;

/**
 * Who's out this morning, by how far somebody's career has got. Without one it's only whoever always is. Whoever they helped
 * today isn't back yet.
 */
export function whoIsOut(
  { neighbors, sale }: Pick<GameState, 'neighbors' | 'sale'>,
  data: GameData,
  career: Pick<Career, 'done' | 'worked'> | null,
): void {
  neighbors.forEach((n, i) => {
    const { since, sells } = data.people.onPorch[i] as Porch;
    n.here =
      always({ since, sells }) ||
      (career !== null &&
        (sells
          ? sale !== null
          : since !== undefined &&
            career.done.includes(since) &&
            !career.worked.some((w) => w.neighbor === since)));
  });
}

/** How long after it's theirs he says so, so there's time to read that it is (s). */
const SOLD_S = 2.6;

/** Whoever was selling what they've just bought says goodbye to it. */
export function partWith({ neighbors }: Pick<GameState, 'neighbors'>): void {
  for (const n of neighbors)
    if (n.here && n.sells) Object.assign(n, { due: 'thanks', dueS: -SOLD_S });
}

/** Everybody who's out today and isn't always, and so isn't built into the yard they're in. In that yard's own metres. */
export const outToday = (state: GameState, data: GameData): (Spot & { r: number })[] =>
  state.neighbors.flatMap((n, i) => {
    const at = n.here && !always(data.people.onPorch[i] as Porch) && standsAt(state, data, n);
    return at ? [{ ...at, r: data.people.manners.bodyM }] : [];
  });

/** Keeps something round that's being driven off them. All in the town's metres. */
export function besideFolk(state: GameState, data: GameData, at: Spot, r: number): Spot {
  let { x, z } = at;
  for (const who of outToday(state, data)) {
    if (!state.town) break;
    const c = toTown(state.town.place, who);
    const [dx, dz] = [x - c.x, z - c.z];
    const d = Math.hypot(dx, dz);
    if (d >= who.r + r || d < 1e-6) continue;
    x = c.x + (dx / d) * (who.r + r);
    z = c.z + (dz / d) * (who.r + r);
  }
  return { x, z };
}

/** Where they are, in the metres of the yard the player's in. Null when that yard's all there is, and it isn't theirs. */
export function standsAt(
  { town }: Pick<GameState, 'town'>,
  data: GameData,
  n: Neighbor,
): Spot | null {
  if ((town?.house ?? houseIn(data).id) === n.house) return { x: n.x, z: n.z };
  return town && toYard(town.place, toTown(placeOf(data, n.house), n));
}

/** How far out a pine's branches go, as a share of how high it is, about where a face would be behind it. */
const PINE_OUT = 0.2;

/** Whether the player would see them wave: near enough the middle of the view, and with no pine in the way. */
function seen(state: GameState, data: GameData, n: Neighbor, at: Spot): boolean {
  const { player: p, town, motor } = state;
  const { tallM, seenDeg } = data.people.manners;
  const eye = eyeOf(state, data);
  // At the wheel they're looking from a few steps behind the car.
  if (motor?.on) {
    const { backM } = rideOf(data, motor.is).goes.camera;
    eye.x -= Math.sin(p.yaw) * backM;
    eye.z += Math.cos(p.yaw) * backM;
  }
  const [x, y, z] = [at.x - eye.x, n.y + tallM * 0.75 - eye.y, at.z - eye.z];
  const way = lookDir(p.yaw, p.pitch);
  const much = (x * way.x + y * way.y + z * way.z) / Math.max(1e-6, Math.hypot(x, y, z));
  const wide = n.due === 'passing' ? seenDeg.passing : seenDeg.hello;
  if (much < Math.cos((wide * Math.PI) / 180)) return false;
  // Their own yard's trees, in its own metres, against the line from them to the player.
  const from = town ? toYard(placeOf(data, n.house), toTown(town.place, eye)) : eye;
  const [dx, dz] = [from.x - n.x, from.z - n.z];
  const far = Math.max(1e-6, Math.hypot(dx, dz));
  return !atHouse(data, n.house).yard.posts.some((t) => {
    if (t.kind !== 'pine') return false;
    const along = ((t.x - n.x) * dx + (t.z - n.z) * dz) / far;
    const off = Math.abs((t.x - n.x) * dz - (t.z - n.z) * dx) / far;
    return along > 0 && along < far && off < t.h * PINE_OUT;
  });
}

/** A throw that hits them makes them flinch, where throwing snow at people is part of the game: in Arcade. */
export function pelted(state: GameState, data: GameData, n: Neighbor, volume: number): void {
  const { hitM3 } = data.people.manners;
  if (!state.tools.includes('hands') || volume < hitM3) return;
  duck(state, data, n);
}

/** They flinch, and keep an eye on whoever that was. */
export function duck(state: GameState, data: GameData, n: Neighbor): void {
  const { flinchS } = data.people.manners;
  // One load of snow is a lot of clumps, and they only duck the once.
  if (n.doing === 'flinch' && n.s < flinchS / 2) return;
  Object.assign(n, { doing: 'flinch', s: 0, forS: flinchS, watching: true });
  n.glanceS = flinchS + data.people.manners.glance.forS[1];
  state.events.push({ type: 'flinched', house: n.house });
}

export function stepNeighbors(state: GameState, data: GameData, dt: number): void {
  const m = data.people.manners;
  const { player: p, motor, job } = state;
  for (const n of state.neighbors) {
    const at = n.here && standsAt(state, data, n);
    if (!at) continue;
    const away = Math.hypot(at.x - p.x, at.z - p.z);
    n.restS = Math.max(0, n.restS - dt);
    n.s += dt;
    if (n.doing !== 'stand' && n.s >= n.forS) n.doing = 'stand';

    const passing = motor?.on === true && Math.hypot(motor.vx, motor.vz) > m.passMps;
    if (away > m.goneM) {
      n.near = false;
      n.due = null;
    } else if (!n.near && away < (motor?.on ? (passing ? m.passM : 0) : m.nearM)) {
      n.near = true;
      n.watching = true;
      n.glanceS = m.greetS;
      if (n.restS === 0) Object.assign(n, { due: passing ? 'passing' : 'hello', dueS: 0 });
    }
    const theirs = (state.town?.house ?? houseIn(data).id) === n.house;
    if (theirs && !n.sells && job.done && !n.thanked && job.sinceS >= m.thanksAfterS) {
      n.thanked = true;
      n.due = 'thanks';
    }

    // They've parked and got out, so there's time for a proper one.
    if (n.due === 'passing' && !motor?.on) n.due = 'hello';

    n.glanceS -= dt;
    if (away < m.closeM) Object.assign(n, { watching: true, glanceS: m.glance.forS[0] });
    if (n.glanceS <= 0) {
      n.watching = n.near && !n.watching;
      n.glanceS = n.rng.range(...(n.watching ? m.glance.forS : m.glance.everyS));
    }
    if (n.due === null || n.doing !== 'stand') continue;
    n.dueS += dt;
    if (n.dueS < 0) continue;
    if (n.due !== 'thanks' && (n.dueS < m.beforeS[n.due] || !seen(state, data, n, at))) continue;
    const why = n.due;
    n.watching = true;
    n.glanceS = Math.max(n.glanceS, m.waveS[why] + 1);
    Object.assign(n, { doing: 'wave', why, s: 0, forS: m.waveS[why], due: null, restS: m.restS });
    state.events.push({ type: 'waved', house: n.house, why });
    if (why === 'thanks') state.events.push({ type: 'thanked', house: n.house, says: n.says });
  }
}
