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

const within = (v: number, size: number, from: number, to: number): number =>
  Math.min(Math.max(from, v), Math.max(from, to - size));

/** How much of each edge of the screen there's something in the way of, like the camera's cutout on a phone (px). */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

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
  cut: Insets = { top: 0, right: 0, bottom: 0, left: 0 },
): { x: number; y: number; side: Side | null } {
  // Where it can be read: off the edges, and off whatever's cut out of them.
  const from = { x: cut.left + EDGE, y: cut.top + EDGE };
  const to = { x: wide - cut.right - EDGE, y: high - cut.bottom - EDGE };
  const downBy = within(at.y + at.h / 2 - h / 2, h, from.y, to.y);
  const acrossBy = within(at.x + at.w / 2 - w / 2, w, from.x, to.x);
  const mid = { x: at.x + at.w / 2, y: at.y + at.h / 2 };
  const covers = (x: number, y: number): number =>
    [...leave, at].reduce((sum, b) => sum + over({ x, y, w, h }, b), 0) * PRESSES +
    over({ x, y, w, h }, view);
  const sides: { x: number; y: number; side: Side }[] = [
    { side: 'left', x: at.x - GAP - w, y: downBy },
    { side: 'right', x: at.x + at.w + GAP, y: downBy },
    { side: 'above', x: acrossBy, y: at.y - GAP - h },
    { side: 'below', x: acrossBy, y: at.y + at.h + GAP },
  ];
  const fits = sides.filter(
    ({ x, y }) => x >= from.x && y >= from.y && x + w <= to.x && y + h <= to.y,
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
  let best = { ...from, bad: Infinity };
  for (let i = 0; i <= TRIES; i++)
    for (let j = 0; j <= TRIES; j++) {
      const x = within((i / TRIES) * wide, w, from.x, to.x);
      const y = within((j / TRIES) * high, h, from.y, to.y);
      const far = Math.hypot(x + w / 2 - mid.x, y + h / 2 - mid.y);
      const bad = covers(x, y) + far / PRESSES;
      if (bad < best.bad) best = { x, y, bad };
    }
  return { x: best.x, y: best.y, side: null };
}

/** How far under something, or under whatever else is in the way, something with a line of its own goes (px). */
const UNDER = 8;

/**
 * The spot for something with nothing on the screen to point at: on a line of its own up in the corner, right under `above` and
 * lined up with its right-hand end. Anything that's in the way there is gone under as well.
 */
export function under(
  above: readonly Box[],
  { w, h }: { w: number; h: number },
  { wide, high }: { wide: number; high: number },
  leave: readonly Box[],
  cut: Insets = { top: 0, right: 0, bottom: 0, left: 0 },
): { x: number; y: number } {
  const from = { x: cut.left + EDGE, y: cut.top + EDGE };
  const to = { x: wide - cut.right - EDGE, y: high - cut.bottom - EDGE };
  const ends = above.length ? Math.max(...above.map((b) => b.x + b.w)) : to.x - EDGE;
  const x = within(ends - w, w, from.x, to.x);
  const top = above.length ? Math.max(...above.map((b) => b.y + b.h)) + UNDER : from.y;
  let y = Math.max(from.y, top);
  for (;;) {
    const hit = leave.find((b) => over({ x, y, w, h }, b) > 0);
    if (!hit) break;
    y = hit.y + hit.h + UNDER;
  }
  if (y + h <= to.y) return { x, y };
  // There's no room all the way down, so the nearest there is any.
  return beside({ x: ends, y: top, w: 0, h: 0 }, { w, h }, { wide, high }, leave, undefined, cut);
}
