import type { GameData, Home, Town } from '../data';

/** Where a yard is in the town: its middle, and which way its street is from there (a step of 1 m). */
export interface Place {
  x: number;
  z: number;
  /** The way the house faces. A yard's own z runs this way, and its x to the right as you look at the house. */
  faces: { x: number; z: number };
}

/** A spot, or a way to go. */
export interface Spot {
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
  /** How far to each side of its middle it's ploughed (m). */
  halfM: number;
  /** Where the plough had to go round something: on which side, from where to where, how far in, and what it left. */
  round: { side: number; from: number; to: number; roundM: number; heapM: number }[];
}

/** Half of a car, and a bit to spare at its bumper (m). */
const CAR_LONG_M = 2.9;

interface Patch {
  x: number;
  z: number;
  w: number;
  d: number;
}

/** The way a house on this side of its street faces. */
export const FACES = {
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

/** Every street that's been ploughed, as they lie round a yard. */
export function lanesRound(town: Town, place: Place, snowed = false): Lane[] {
  return town.streets
    .filter((s) => s.snowed === snowed)
    .map(({ id, runs, at, from, to, halfM }) => {
      const [a, b] = [from, to].map((t) =>
        toYard(place, runs === 'east' ? { x: t, z: at } : { x: at, z: t }),
      ) as [Spot, Spot];
      const alongX = Math.abs(a.x - b.x) > Math.abs(a.z - b.z);
      const [p, q] = alongX ? [a.x, b.x] : [a.z, b.z];
      const mid = alongX ? a.z : a.x;
      const round = town.parked
        .filter((c) => c.street === id)
        .map(({ street, side, at: cars, roundM, heapM }) => {
          const ends = [Math.min(...cars) - CAR_LONG_M, Math.max(...cars) + CAR_LONG_M].map((t) =>
            toYard(place, lotAt(town, { street, side, at: t, frontM: 1 })),
          ) as [Spot, Spot];
          const [m, n] = ends.map((e) => (alongX ? e.x : e.z)) as [number, number];
          const over = Math.sign((alongX ? ends[0].z : ends[0].x) - mid);
          return { side: over, from: Math.min(m, n), to: Math.max(m, n), roundM, heapM };
        });
      return { alongX, at: mid, from: Math.min(p, q), to: Math.max(p, q), halfM, round };
    });
}

/** Where each of the cars left along the streets is, in the town's metres, and which way the road is from there. */
export function parkedIn(town: Town): Place[] {
  return town.parked.flatMap(({ inM, at, ...row }) => {
    const { halfM = 0 } = town.streets.find((s) => s.id === row.street) ?? {};
    return at.map((a) => lotAt(town, { ...row, at: a, frontM: halfM - inM }));
  });
}

/** Every pad that's kept clear, as they lie round a yard, with the tarred ones first. */
export function padsRound({ pads }: Town, place: Place): Patch[] {
  return [...pads.filter((p) => p.tar), ...pads.filter((p) => !p.tar)].map((p) =>
    patchFrom(place, p),
  );
}

/** How high the ground itself is at a spot in the town (m). It's flat but for the hills. */
export function hillAt({ hills }: Town, x: number, z: number): number {
  let high = 0;
  for (const p of hills) {
    // Straight up the front of it, and easing down to the ends.
    const out = Math.min(1, Math.max(0, 1 - Math.abs(z - p.z) / (p.d / 2)) * 1.25);
    const end = Math.min(1, Math.max(0, 1 - Math.abs(x - p.x) / (p.w / 2)) * 2.4);
    high = Math.max(high, p.h * Math.sin((out * Math.PI) / 2) ** 1.3 * end * end * (3 - 2 * end));
  }
  return high;
}

/** Where things stand in a row along a street, in the town's metres, and which way the road is from there. */
export function rowOf(town: Town, { street, side, offM, at }: Town['poles']): Place[] {
  const { halfM = 0 } = town.streets.find((s) => s.id === street) ?? {};
  return at.map((a) => lotAt(town, { street, side, at: a, frontM: halfM + offM }));
}

/** Every stretch of sidewalk, broken wherever a road crosses it, as they lie round a yard. */
export function sidewalksRound(town: Town, place: Place): Patch[] {
  const { offM, wideM } = town.sidewalk;
  // Whoever cleared it dug through the snowbank at the corner, right out to the road.
  const SPARE_M = 0.1;
  return town.streets.flatMap((s) =>
    s.walks.flatMap((side) => {
      const out = s.halfM + offM;
      const line = s.at + (side === 'north' || side === 'west' ? -out : out);
      const gaps = town.streets
        .map((c) => ({ ...c, off: c.halfM + SPARE_M }))
        .filter((c) => c.runs !== s.runs && c.from - c.off < line && c.to + c.off > line)
        .filter((c) => c.at > s.from - c.off && c.at < s.to + c.off)
        .sort((a, b) => a.at - b.at);
      const ends = [s.from, ...gaps.flatMap((g) => [g.at - g.off, g.at + g.off]), s.to];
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
