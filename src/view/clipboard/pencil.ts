import { Rng } from '../../core/rng';

/** A line somebody drew without lifting the pencil, as points on the paper. */
export type Stroke = readonly (readonly [number, number])[];

/** The part of a canvas this needs, so a pretend one is easy to make. */
export type Pen = Pick<
  CanvasRenderingContext2D,
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'stroke'
  | 'lineWidth'
  | 'lineCap'
  | 'strokeStyle'
  | 'globalAlpha'
>;

export const GRAPHITE = '#34363d';

const lengthOf = (s: Stroke): number =>
  s.reduce((sum, [x, y], i) => {
    const [px, py] = s[i - 1] ?? [x, y];
    return sum + Math.hypot(x - px, y - py);
  }, 0);

/** A smooth line through a few points, and evenly spaced ones along it. */
export function curve(through: Stroke, gap = 3): Stroke {
  const out: [number, number][] = [];
  const at = (i: number): readonly [number, number] =>
    through[Math.max(0, Math.min(through.length - 1, i))] as readonly [number, number];
  for (let i = 0; i < through.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / gap));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const on = (u: 0 | 1): number =>
        0.5 *
        (2 * b[u] +
          (c[u] - a[u]) * t +
          (2 * a[u] - 5 * b[u] + 4 * c[u] - d[u]) * t * t +
          (3 * b[u] - a[u] - 3 * c[u] + d[u]) * t * t * t);
      out.push([on(0), on(1)]);
    }
  }
  out.push([...at(through.length - 1)]);
  return out;
}

/** Where the pencil has got to, with this much of some strokes drawn (0 to 1). */
export function reached(strokes: readonly Stroke[], share: number): [number, number] {
  let left = strokes.reduce((sum, s) => sum + lengthOf(s), 0) * share;
  let last: readonly [number, number] = strokes[0]?.[0] ?? [0, 0];
  for (const s of strokes) {
    for (let i = 0; i < s.length; i++) {
      const p = s[i] as readonly [number, number];
      const from = s[i - 1] ?? p;
      const far = Math.hypot(p[0] - from[0], p[1] - from[1]);
      if (far > left && far > 0)
        return [
          from[0] + ((p[0] - from[0]) * left) / far,
          from[1] + ((p[1] - from[1]) * left) / far,
        ];
      left -= far;
      last = p;
    }
  }
  return [last[0], last[1]];
}

/**
 * Draws some strokes the way a soft pencil does: darker where the hand bears down, broken up by the tooth
 * of the paper, and never quite the same width. The same strokes always come out the same.
 */
export function pencil(
  pen: Pen,
  strokes: readonly Stroke[],
  share: number,
  width: number,
  dark = 1,
): void {
  if (share <= 0) return;
  let left = strokes.reduce((sum, s) => sum + lengthOf(s), 0) * share;
  const rng = new Rng('pencil');
  pen.lineCap = 'round';
  pen.strokeStyle = GRAPHITE;
  let far = 0;
  for (const s of strokes) {
    for (let i = 1; i < s.length && left > 0; i++) {
      const [x0, y0] = s[i - 1] as readonly [number, number];
      const [x1, y1] = s[i] as readonly [number, number];
      const long = Math.hypot(x1 - x0, y1 - y0);
      const t = Math.min(1, left / Math.max(long, 1e-6));
      left -= long;
      far += long;
      // The hand leans in and eases off as it goes, over about the width of a letter.
      const press = 0.78 + 0.22 * Math.sin(far * 0.045 + 1.2);
      const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      for (const [off, wide, alpha] of [
        [0, 1, 0.5],
        [0.24, 0.55, 0.42],
        [-0.28, 0.5, 0.38],
      ] as const) {
        const d = off * width + (rng.next() - 0.5) * width * 0.25;
        pen.globalAlpha = Math.min(1, alpha * press * dark * (0.55 + 0.6 * rng.next()));
        pen.lineWidth = width * wide * press;
        pen.beginPath();
        pen.moveTo(x0 + d * 0.7, y0 + d);
        pen.lineTo(x + d * 0.7, y + d);
        pen.stroke();
      }
    }
  }
  pen.globalAlpha = 1;
}
