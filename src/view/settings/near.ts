/** Which way a controller or the arrow keys are going. */
export type Way = 'up' | 'down' | 'left' | 'right';

/** Where something is on the screen (px). */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const gap = (a0: number, a1: number, b0: number, b1: number): number =>
  Math.max(0, b0 - a1, a0 - b1);

/**
 * The nearest of them going that way, or null with nothing there. Along a row that's only what's on the same row,
 * so running off the end of one is running off the page.
 */
export function near(from: Box, all: readonly Box[], way: Way): number | null {
  const level = way === 'left' || way === 'right';
  const ahead = way === 'right' || way === 'down' ? 1 : -1;
  const mid = (b: Box): { x: number; y: number } => ({
    x: (b.left + b.right) / 2,
    y: (b.top + b.bottom) / 2,
  });
  const me = mid(from);
  let best: number | null = null;
  let least = Infinity;
  all.forEach((b, i) => {
    const at = mid(b);
    const on = (level ? at.x - me.x : at.y - me.y) * ahead;
    const dx = gap(from.left, from.right, b.left, b.right);
    const dy = gap(from.top, from.bottom, b.top, b.bottom);
    // Beside it, or a whole row on.
    if (on <= 1 || (level ? dy > 0 || dx === 0 : dy === 0 && dx > 0)) return;
    const far = level
      ? dx + Math.abs(at.y - me.y) * 0.1
      : dy + dx * 2 + Math.abs(at.x - me.x) * 0.05;
    if (far < least) [best, least] = [i, far];
  });
  return best;
}
