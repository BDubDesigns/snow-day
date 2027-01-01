import type { Face } from '../core/carSnow';
import type { ActKind, Player } from '../core/state';
import { toyIds } from '../core/belt';
import type { ShovelId, ToyId } from '../data';

// How the other player stands and what their hands are doing, as a row of numbers a dozen times a second.
// It's only ever for drawing them: nothing they send here moves any snow.

const ACTS: readonly ActKind[] = [
  'none',
  'dig',
  'lift',
  'toss',
  'dump',
  'gather',
  'draw',
  'wind',
  'throw',
  'pack',
  'sweep',
  'shove',
  'heave',
  'chop',
  'salt',
  'blow',
  'light',
];
const FACES: readonly Face[] = ['top', 'left', 'right', 'nose', 'tail'];
const HELD: readonly (ShovelId | null)[] = [null, 'red', 'steel', 'pusher', 'blower'];

const TOYS: readonly (ToyId | null)[] = [null, ...toyIds];

type Way = 'glide' | 'turn' | 'jump';
interface Move {
  /** Drawn part way between two rows, the short way round if it's an angle, or as it was in the earlier one. */
  way: Way;
  get: (p: Player) => number;
  set: (p: Player, v: number) => void;
}

const list: Move[] = [];
const add = (way: Way, get: Move['get'], set: Move['set']): void => {
  list.push({ way, get, set });
};
type Key = keyof Player;
const plain = (way: Way, ...keys: Key[]): void => {
  for (const key of keys)
    add(
      way,
      (p) => p[key] as number,
      (p, v) => {
        (p as unknown as Record<Key, number>)[key] = v;
      },
    );
};
const inside = <K extends 'digAt' | 'scoop' | 'shove' | 'blow' | 'sweep' | 'act' | 'tossTo'>(
  way: Way,
  part: K,
  ...keys: (keyof Player[K])[]
): void => {
  for (const key of keys)
    add(
      way,
      (p) => p[part][key] as number,
      (p, v) => {
        (p[part] as Record<keyof Player[K], unknown>)[key] = v;
      },
    );
};
const flag = (get: (p: Player) => boolean, set: (p: Player, on: boolean) => void): void => {
  add(
    'jump',
    (p) => (get(p) ? 1 : 0),
    (p, v) => {
      set(p, v > 0.5);
    },
  );
};
const oneOf = <T>(
  all: readonly T[],
  get: (p: Player) => T,
  set: (p: Player, v: T) => void,
): void => {
  add(
    'jump',
    (p) => Math.max(0, all.indexOf(get(p))),
    (p, v) => {
      set(p, all[Math.min(all.length - 1, Math.max(0, Math.round(v)))] as T);
    },
  );
};

// These come first, since what's between two rows depends on them.
oneOf(
  ACTS,
  (p) => p.act.kind,
  (p, v) => {
    p.act.kind = v;
  },
);
add(
  'jump',
  // It goes on counting while they stand about, and past this it's all the same.
  (p) => Math.min(99, p.act.s),
  (p, v) => {
    p.act.s = v;
  },
);
plain('glide', 'x', 'y', 'z', 'up', 'vx', 'vz', 'pitch', 'sunkM', 'power');
plain('turn', 'yaw');
oneOf(
  HELD,
  (p) => p.shovel,
  (p, v) => {
    p.shovel = v;
  },
);
flag(
  (p) => p.brush,
  (p, on) => {
    p.brush = on;
  },
);
flag(
  (p) => p.salting,
  (p, on) => {
    p.salting = on;
  },
);
oneOf(
  TOYS,
  (p) => p.toy,
  (p, v) => {
    p.toy = v;
  },
);
// What's left of its fuse, or below nought for one that isn't lit.
add(
  'jump',
  (p) => p.lit ?? -1,
  (p, v) => {
    p.lit = v < 0 ? null : v;
  },
);
flag(
  (p) => p.ball,
  (p, on) => {
    p.ball = on;
  },
);
flag(
  (p) => p.board,
  (p, on) => {
    p.board = on;
  },
);
flag(
  (p) => p.act.done,
  (p, on) => {
    p.act.done = on;
  },
);
plain('jump', 'load', 'lean', 'wet', 'broken', 'packed', 'dumpTo');
inside('glide', 'digAt', 'x', 'y', 'z');
inside('glide', 'scoop', 'pushed');
flag(
  (p) => p.scoop.work.on,
  (p, on) => {
    p.scoop.work.on = on;
  },
);
for (const key of ['wiggle', 'loose'] as const)
  add(
    'glide',
    (p) => p.scoop.work[key],
    (p, v) => {
      p.scoop.work[key] = v;
    },
  );
add(
  'glide',
  (p) => Math.min(99, p.scoop.work.sinceS),
  (p, v) => {
    p.scoop.work.sinceS = v;
  },
);
inside('glide', 'shove', 'reach', 'strain', 'angle');
inside('turn', 'blow', 'yaw');
inside('glide', 'blow', 'reach', 'chute', 'strain', 'flow', 'farM');
inside('glide', 'sweep', 'x', 'y', 'z', 'nx', 'ny', 'nz', 'speed');
inside('jump', 'sweep', 'hopS');
flag(
  (p) => p.sweep.on,
  (p, on) => {
    p.sweep.on = on;
  },
);
oneOf(
  FACES,
  (p) => p.sweep.face,
  (p, v) => {
    p.sweep.face = v;
  },
);
for (const part of ['go', 'head'] as const)
  for (const axis of ['x', 'y', 'z'] as const)
    add(
      'jump',
      (p) => p.sweep[part][axis],
      (p, v) => {
        p.sweep[part][axis] = v;
      },
    );
inside('jump', 'tossTo', 'gentle');

const MOVES: readonly Move[] = list;
const [ACT, ACT_S, X, , Z] = [0, 1, 2, 3, 4];
/** Nobody's further off than this (m). */
const FAR = 60;

export type Row = Float32Array<ArrayBuffer>;

export function rowOf(p: Player): Row {
  return Float32Array.from(MOVES, (m) => m.get(p));
}

/** A row that's come from the other game, or null if it can't be one. */
export function readRow(bytes: Uint8Array): Row | null {
  if (bytes.length !== MOVES.length * 4) return null;
  const row = new Float32Array(bytes.slice().buffer);
  const fine =
    row.every((v) => Number.isFinite(v) && Math.abs(v) < 1000) &&
    Math.abs(row[X] as number) < FAR &&
    Math.abs(row[Z] as number) < FAR;
  return fine ? row : null;
}

const turnTo = (from: number, to: number): number => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

/** Puts somebody part of the way (0 to 1) between two rows that were sent `apartS` from each other. */
export function between(p: Player, a: Row, b: Row, share: number, apartS: number): void {
  const same = a[ACT] === b[ACT];
  MOVES.forEach((m, i) => {
    const [from, to] = [a[i] as number, b[i] as number];
    // Halfway through a swing, it's the swing under way that counts.
    if (i === ACT_S)
      m.set(p, same && to >= from ? from + (to - from) * share : from + apartS * share);
    else if (m.way === 'jump') m.set(p, from);
    else m.set(p, from + (m.way === 'turn' ? turnTo(from, to) : to - from) * share);
  });
}
