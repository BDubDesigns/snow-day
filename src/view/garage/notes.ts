import type { Offer } from '../../core/career';
import { houseOf } from '../../core/house';
import type { GameData } from '../../data';
import { dueBy, payShort } from '../jobBoard';

/** What's jotted down about one call: who it was, where they live, and what it's worth. */
export interface Note {
  id: string;
  name: string;
  /** What kind of a house it is, or what road. Nothing for somewhere that goes by its own name. */
  kind: string;
  pays: string;
  /** It pays double, so it's on gold paper, and it's a mission, so it says so in green. */
  double: boolean;
  story: boolean;
  /** What time it has to be done by, for one that can't wait. */
  by: string;
}

/** A note for everybody who's called today and hasn't been seen to yet. */
export function notesFor(data: GameData, offers: readonly Offer[]): Note[] {
  return offers.map((offer) => {
    const { neighbor, double, story } = offer;
    const { id, name, house, route } = neighbor;
    const kind = route ? '' : houseOf(data, house).name;
    return {
      ...{ id, name, double: double !== null, story, pays: payShort(offer) },
      // Somewhere in town keeps its own name.
      kind:
        kind === name
          ? ''
          : data.town.landmarks.some((l) => l.name === kind)
            ? kind
            : kind.toLowerCase(),
      by: dueBy(data, offer),
    };
  });
}

/** Where a note goes on the board: its middle, off the middle of that, how big it is, and how far round it's turned. */
export interface Pinned {
  x: number;
  y: number;
  w: number;
  h: number;
  turn: number;
}

/** The most there's room for. */
export const MOST = 8;

/** So many notes on a board this big (m): as big as they'll go in rows, and never quite straight. */
export function pinned(ids: readonly string[], w: number, h: number): Pinned[] {
  const all = ids.slice(0, MOST);
  const rows = all.length > 3 ? 2 : 1;
  const across = Math.ceil(all.length / rows);
  const wide = Math.min(0.37, (w - 0.05) / Math.max(1, across) - 0.025);
  const high = Math.min(wide * 1.12, (h - 0.05) / rows - 0.025);
  return all.map((id, i) => {
    const row = Math.floor(i / across);
    const inRow = row ? all.length - across : across;
    // The same note hangs the same way all day, whoever else has been seen to.
    const r = scatter(id);
    return {
      x: (i - row * across - (inRow - 1) / 2) * (wide + 0.03) + (r(1) - 0.5) * 0.016,
      y: (rows === 1 ? 0 : row ? -1 : 1) * ((high + 0.022) / 2) + (r(2) - 0.5) * 0.014,
      ...{ w: wide, h: high, turn: (r(3) - 0.5) * 0.13 },
    };
  });
}

/** Numbers from 0 to 1 that are always the same for the same name. */
export function scatter(id: string): (n: number) => number {
  let seed = 7;
  for (const c of id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  return (n) => {
    const v = Math.sin((seed % 9973) * 12.9898 + n * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
}
