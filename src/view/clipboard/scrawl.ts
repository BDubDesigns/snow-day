import type { Stroke } from './pencil';
import { SIGN } from './sheet';

/** Where the room for a name is on the screen (px). */
export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Less of a squiggle than this was a slip, in the paper's own units, and how long a pause ends one (s). */
const LEAST = 150;
const PAUSE_S = 0.7;

/**
 * Signing with a finger: a clear patch of glass over the line on the paper, there only while there's
 * something to sign. What they draw goes on the page, and once they've stopped, that's it signed.
 */
export class Scrawl {
  readonly el = document.createElement('div');
  readonly #onDraw: (strokes: readonly Stroke[] | null) => void;
  readonly #onSigned: () => void;
  #strokes: [number, number][][] = [];
  #finger: number | null = null;
  #restS = 0;

  constructor(hooks: { draw: (strokes: readonly Stroke[] | null) => void; signed: () => void }) {
    this.#onDraw = hooks.draw;
    this.#onSigned = hooks.signed;
    this.el.className = 'scrawl';
    this.el.hidden = true;
    this.el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || this.#finger !== null) return;
      e.preventDefault();
      this.el.setPointerCapture(e.pointerId);
      this.#finger = e.pointerId;
      this.#strokes.push([]);
      this.#point(e);
    });
    this.el.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.#finger) this.#point(e);
    });
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== this.#finger) return;
      this.#finger = null;
      this.#restS = 0;
    };
    this.el.addEventListener('pointerup', up);
    this.el.addEventListener('pointercancel', up);
  }

  #point(e: PointerEvent): void {
    const box = this.el.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const x = SIGN.x + ((e.clientX - box.left) / box.width) * SIGN.w;
    const y = SIGN.y - SIGN.h + ((e.clientY - box.top) / box.height) * (SIGN.h + SIGN.under);
    const stroke = this.#strokes.at(-1);
    const [lx, ly] = stroke?.at(-1) ?? [-99, -99];
    if (Math.hypot(x - lx, y - ly) < 3) return;
    stroke?.push([x, y]);
    this.#onDraw(this.#strokes.map((s) => [...s]));
  }

  /** Every frame, with where the line is on the screen, or null when there's nothing to sign. */
  update(spot: Spot | null, dt: number): void {
    this.el.hidden = !spot;
    if (!spot) {
      this.#strokes = [];
      this.#finger = null;
      return;
    }
    const { style } = this.el;
    style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`;
    style.width = `${spot.w.toFixed(1)}px`;
    style.height = `${spot.h.toFixed(1)}px`;
    if (!this.#strokes.length || this.#finger !== null) return;
    this.#restS += dt;
    if (this.#restS < PAUSE_S) return;
    const long = this.#strokes.reduce(
      (sum, s) =>
        sum +
        s.reduce((n, [x, y], i) => {
          const [px, py] = s[i - 1] ?? [x, y];
          return n + Math.hypot(x - px, y - py);
        }, 0),
      0,
    );
    this.#strokes = [];
    if (long >= LEAST) this.#onSigned();
    else this.#onDraw(null);
  }
}
