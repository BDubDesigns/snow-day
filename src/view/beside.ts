// Where a line of words goes when it's about one thing on the screen: next to it, all of it on the screen, and off
// everything else that matters. No drawing in here.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Side = 'left' | 'right' | 'above' | 'below';

/** How far off the thing it sits, and off the edge of the screen (px). */
const GAP = 12;
const EDGE = 8;
/** Looking for room anywhere at all, it tries this many spots across and down. */
const TRIES = 24;
/** Covering some of what can be pressed is this many times as bad as covering as much of the view. */
const PRESSES = 1000;

const over = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

const within = (v: number, size: number, all: number): number =>
  Math.min(Math.max(EDGE, v), Math.max(EDGE, all - size - EDGE));

/**
 * The spot for something `w` by `h` beside `at`, on a screen `wide` by `high`, that covers as little as it can of what's to
 * be left alone. Where there's no room at all it's the `view` that gives way first. `side` is where that is from the thing itself, or null if it had to go somewhere else altogether.
 */
export function beside(
  at: Box,
  { w, h }: { w: number; h: number },
  { wide, high }: { wide: number; high: number },
  leave: readonly Box[],
  view: Box = { x: 0, y: 0, w: 0, h: 0 },
): { x: number; y: number; side: Side | null } {
  const mid = { x: at.x + at.w / 2, y: at.y + at.h / 2 };
  const covers = (x: number, y: number): number =>
    [...leave, at].reduce((sum, b) => sum + over({ x, y, w, h }, b), 0) * PRESSES +
    over({ x, y, w, h }, view);
  const sides: { x: number; y: number; side: Side }[] = [
    { side: 'left', x: at.x - GAP - w, y: within(mid.y - h / 2, h, high) },
    { side: 'right', x: at.x + at.w + GAP, y: within(mid.y - h / 2, h, high) },
    { side: 'above', x: within(mid.x - w / 2, w, wide), y: at.y - GAP - h },
    { side: 'below', x: within(mid.x - w / 2, w, wide), y: at.y + at.h + GAP },
  ];
  const fits = sides.filter(
    ({ x, y }) => x >= EDGE && y >= EDGE && x + w <= wide - EDGE && y + h <= high - EDGE,
  );
  // Toward the middle of the screen first, since that's where there's room.
  const inward = (side: Side): number =>
    side === 'left'
      ? mid.x - wide / 2
      : side === 'right'
        ? wide / 2 - mid.x
        : side === 'above'
          ? mid.y - high / 2
          : high / 2 - mid.y;
  const clear = fits
    .filter(({ x, y }) => covers(x, y) === 0)
    .sort((a, b) => inward(b.side) - inward(a.side))[0];
  if (clear) return clear;
  // Nowhere right next to it, so the nearest there's room for it, or the least of a cover-up.
  let best = { x: EDGE, y: EDGE, bad: Infinity };
  for (let i = 0; i <= TRIES; i++)
    for (let j = 0; j <= TRIES; j++) {
      const x = within((i / TRIES) * wide, w, wide);
      const y = within((j / TRIES) * high, h, high);
      const far = Math.hypot(x + w / 2 - mid.x, y + h / 2 - mid.y);
      const bad = covers(x, y) + far / PRESSES;
      if (bad < best.bad) best = { x, y, bad };
    }
  return { x: best.x, y: best.y, side: null };
}
