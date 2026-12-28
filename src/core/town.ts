import type { GameData, Home, Town } from '../data';

/** Where a yard is in the town: its middle, and which way its street is from there (a step of 1 m). */
export interface Place {
  x: number;
  z: number;
  /** The way the house faces. A yard's own z runs this way, and its x to the right as you look at the house. */
  faces: { x: number; z: number };
}

/** A spot, or a way to go. */
interface Spot {
  x: number;
  z: number;
}

/** A straight street: its middle line, on x or on z, from one end to the other. */
export interface Lane {
  /** It runs along x, at this z. Otherwise the other way about. */
  alongX: boolean;
  at: number;
  from: number;
  to: number;
}

interface Patch {
  x: number;
  z: number;
  w: number;
  d: number;
}

const FACES = {
  north: { x: 0, z: 1 },
  south: { x: 0, z: -1 },
  east: { x: -1, z: 0 },
  west: { x: 1, z: 0 },
} as const;

/** The yard's own middle and facing, for a town with nothing in it. */
export const NOWHERE: Place = { x: 0, z: 0, faces: FACES.north };

/** Where a lot is: `frontM` back from the middle of its street, and facing it. */
export function lotAt(town: Town, lot: Omit<Home, 'house'>): Place {
  const street = town.streets.find((s) => s.id === lot.street);
  if (!street) throw new Error(`There is no street called ${lot.street}`);
  const faces = FACES[lot.side];
  const on = street.runs === 'east' ? { x: lot.at, z: street.at } : { x: street.at, z: lot.at };
  return { x: on.x - faces.x * lot.frontM, z: on.z - faces.z * lot.frontM, faces };
}

/** Where a house is in the town. */
export function placeOf({ town }: GameData, house: string): Place {
  const home = town.homes.find((h) => h.house === house);
  return home ? lotAt(town, home) : NOWHERE;
}

/** Turns a way in the town into the same way as a yard has it: how far to its right, and how far to its street. */
export function turned({ faces: f }: Place, way: Spot): Spot {
  return { x: way.x * f.z - way.z * f.x, z: way.x * f.x + way.z * f.z };
}

/** A spot in the town, in a yard's own metres. */
export function toYard(place: Place, at: Spot): Spot {
  return turned(place, { x: at.x - place.x, z: at.z - place.z });
}

/** A spot in a yard, in the town's metres. */
export function toTown({ x, z, faces: f }: Place, at: Spot): Spot {
  return { x: x + at.x * f.z + at.z * f.x, z: z - at.x * f.x + at.z * f.z };
}

/** A box on the ground of the town, in a yard's own metres. */
function patchFrom(place: Place, p: Patch): Patch {
  const sideways = place.faces.x !== 0;
  return { ...toYard(place, p), w: sideways ? p.d : p.w, d: sideways ? p.w : p.d };
}

/** Every street, as they lie round a yard. */
export function lanesRound(town: Town, place: Place): Lane[] {
  return town.streets.map(({ runs, at, from, to }) => {
    const [a, b] = [from, to].map((t) =>
      toYard(place, runs === 'east' ? { x: t, z: at } : { x: at, z: t }),
    ) as [Spot, Spot];
    const alongX = Math.abs(a.x - b.x) > Math.abs(a.z - b.z);
    const [p, q] = alongX ? [a.x, b.x] : [a.z, b.z];
    return { alongX, at: alongX ? a.z : a.x, from: Math.min(p, q), to: Math.max(p, q) };
  });
}

/** Every stretch of sidewalk, broken wherever a road crosses it, as they lie round a yard. */
export function sidewalksRound({ town, street }: GameData, place: Place): Patch[] {
  const { outM, wideM } = town.sidewalk;
  // Whoever cleared it dug through the snowbank at the corner, right out to the road.
  const off = street.halfM + 0.1;
  return town.streets.flatMap((s) =>
    s.walks.flatMap((side) => {
      const line = s.at + (side === 'north' || side === 'west' ? -outM : outM);
      const gaps = town.streets
        .filter((c) => c.runs !== s.runs && c.from - off < line && c.to + off > line)
        .map((c) => c.at)
        .filter((c) => c > s.from - off && c < s.to + off)
        .sort((a, b) => a - b);
      const ends = [s.from, ...gaps.flatMap((g) => [g - off, g + off]), s.to];
      return Array.from({ length: ends.length / 2 }, (_, i): Patch[] => {
        const [a, b] = [ends[i * 2], ends[i * 2 + 1]] as [number, number];
        if (b - a < 1) return [];
        const mid = (a + b) / 2;
        const p =
          s.runs === 'east'
            ? { x: mid, z: line, w: b - a, d: wideM }
            : { x: line, z: mid, w: wideM, d: b - a };
        return [patchFrom(place, p)];
      }).flat();
    }),
  );
}
