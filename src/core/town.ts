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

/** Every street that's been ploughed, as they lie round a yard, or the ones that haven't. */
export function lanesRound(
  town: Town,
  place: Place,
  snowed = false,
  /** Whether nobody's been along this one. */
  under: (s: Town['streets'][number]) => boolean = (s) => s.snowed,
): Lane[] {
  return town.streets
    .filter((s) => under(s) === snowed)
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
export function padsRound({ pads }: Town, place: Place, snowed = true): Patch[] {
  const there = pads.filter((p) => snowed || !p.snowed);
  return [...there.filter((p) => p.tar), ...there.filter((p) => !p.tar)].map((p) =>
    patchFrom(place, p),
  );
}

/** Whether a house is out past the drift, where nobody gets to till that's gone. */
export function pastDrift({ homes, streets }: Town, house: string): boolean {
  const { street } = homes.find((h) => h.house === house) ?? {};
  return streets.some((s) => s.id === street && s.snowed);
}

/** One straight run of the hedge round some grounds, and which way is out from there. */
export interface Run extends Patch {
  out: { x: number; z: number };
}

/** The hedge round some grounds, a side at a time, broken for the gate, and the two posts of that. */
export function hedgesOf(
  town: Town,
  { x, z, w, d, street, gapM, hedge, posts }: Town['grounds'][number],
): { runs: Run[]; posts: Patch[] } {
  const [hw, hd] = [w / 2, d / 2];
  const way = town.streets.find((s) => s.id === street);
  const thick = hedge.wideM;
  const sides: Run[] = [
    { x, z: z - hd, w: w + thick, d: thick, out: { x: 0, z: -1 } },
    { x, z: z + hd, w: w + thick, d: thick, out: { x: 0, z: 1 } },
    { x: x - hw, z, w: thick, d: d - thick, out: { x: -1, z: 0 } },
    { x: x + hw, z, w: thick, d: d - thick, out: { x: 1, z: 0 } },
  ];
  const stands: Patch[] = [];
  const runs = sides.flatMap((s) => {
    const along = s.out.x === 0;
    if (!way || along !== (way.runs === 'south')) return [s];
    // Only the side that street goes in through.
    const at = along ? s.z : s.x;
    if (at < way.from || at > way.to) return [s];
    const [mid, long] = along ? [s.x, s.w] : [s.z, s.d];
    const { sideM } = posts;
    return [-1, 1].map((n) => {
      const post = way.at + n * (gapM / 2 + sideM / 2);
      stands.push({ x: along ? post : at, z: along ? at : post, w: sideM, d: sideM });
      const [from, to] = [way.at + n * (gapM / 2 + sideM), mid + (n * long) / 2];
      const bit = { mid: (from + to) / 2, long: Math.abs(to - from) };
      return along ? { ...s, x: bit.mid, w: bit.long } : { ...s, z: bit.mid, d: bit.long };
    });
  });
  return { runs, posts: stands };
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

/** A power pole, and how high it is (m). */
export interface Pole extends Place {
  highM: number;
}

/**
 * Every power pole in the town, a row at a time, and each two with wires strung between them. Along a row that's one to the
 * next. Where a row stops short of another one, its last pole is tied in to the nearest of those, so the power gets
 * all the way in from the highway and nothing's left hanging.
 */
export function powerLines(town: Town): { rows: Pole[][]; spans: [Pole, Pole][] } {
  const { tieM } = town;
  const rows = [town.poles, ...town.lines].map((row) =>
    rowOf(town, row).map((place): Pole => ({ ...place, highM: row.highM })),
  );
  const spans = rows.flatMap((row) =>
    row.slice(1).map((b, i): [Pole, Pole] => [row[i] as Pole, b]),
  );
  const tied = new Set<Pole>();
  for (const row of rows)
    for (const end of new Set([row[0], row.at(-1)])) {
      if (!end || tied.has(end)) continue;
      const off = (p: Pole): number => Math.hypot(p.x - end.x, p.z - end.z);
      const [near] = rows
        .filter((r) => r !== row)
        .flat()
        .sort((a, b) => off(a) - off(b));
      if (!near || off(near) > tieM) continue;
      spans.push([end, near]);
      tied.add(end).add(near);
    }
  return { rows, spans };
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
