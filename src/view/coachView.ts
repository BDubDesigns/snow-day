import { type Box, beside, type Insets } from './beside';

/** Everything it keeps clear of: whatever can be pressed, and what they need to read. */
const LEAVE =
  'button, .clip, .nav, .nav p, .tips li, .purse, .news, .ware, .finish, .day, .stick, .ring, .toast.on';

/** The share of the screen in the middle that's for seeing what they're doing: from the left, the top, across and down. */
const VIEW = { x: 0.34, y: 0.3, w: 0.32, h: 0.55 };

/** The ring that shows where a thumb goes is this far across, round a spot that has no size of its own (px). */
const STICK = 126;

/** How often it looks again at where everything is (s). */
const AGAIN_S = 0.3;

/** Somewhere out in the world on the screen (px): how far across, and its top and bottom. `off` is which side it's off past. */
export interface Out {
  x: number;
  top: number;
  bottom: number;
  off: -1 | 0 | 1;
}

/** Something in the world sits this far from its words, and they stay this far down from the top of the screen (px). */
const ROOM = 12;
const TOP = 58;

/** Some words, and a button here and there between them. */
export type Words = readonly (string | { cap: string } | { name: string })[];

/**
 * The how-to step that's up: a line on a small strip of packed snow beside the thing it's about, which lights up. It takes no
 * presses itself but the one that makes it small, so it's never in the way of anything. Small, it's a question mark that
 * glows, with what it's about still lit, and a press on that brings the words back.
 */
export class CoachView {
  readonly el = document.createElement('div');
  readonly #root: HTMLElement;
  readonly #says: HTMLElement;
  readonly #shrink: HTMLButtonElement;
  #lit: HTMLElement | null = null;
  #drawn = '';
  #againS = 0;

  constructor(root: HTMLElement, shrink: () => void) {
    this.#root = root;
    this.el.className = 'coach';
    this.el.hidden = true;
    this.el.setAttribute('role', 'status');
    this.el.innerHTML = `<p></p><button class="not-now"><b aria-hidden="true">?</b><span></span></button>`;
    this.#says = this.el.querySelector('p') as HTMLElement;
    this.#shrink = this.el.querySelector('button') as HTMLButtonElement;
    this.#shrink.tabIndex = -1;
    this.#shrink.addEventListener('click', shrink);
  }

  /** What it's about right now, so a label that's been learned comes back for it. */
  get lit(): HTMLElement | null {
    return this.#lit;
  }

  /** There's one up. */
  get up(): boolean {
    return this.#drawn !== '';
  }

  /**
   * One frame. `key` changes whenever the words do, `by` is what it's beside, if that's on the screen, `press` is what makes
   * it small and brings it back, or nothing where there's no button for that, and so no getting it back either, and `inYard` keeps the middle of the picture clear.
   */
  show(
    up: {
      key: string;
      words: () => Words;
      by: HTMLElement | null;
      /** Where that is, for something out in the world. The words go along with it as they look round. */
      out: Out | null;
      well: boolean;
      small: boolean;
    } | null,
    press: string,
    inYard: boolean,
    dt: number,
  ): void {
    const by = up?.by ?? null;
    if (by !== this.#lit) {
      this.#lit?.classList.remove('look-here');
      by?.classList.add('look-here');
      this.#lit = by;
      this.#againS = 0;
    }
    this.el.hidden = up === null;
    // Test hook: which step it is.
    this.el.dataset['step'] = up?.key.split(' ')[0] ?? '';
    if (!up) {
      this.#drawn = '';
      return;
    }
    const small = up.small && press !== '';
    const drawn = `${up.key} ${press} ${String(small)}`;
    if (drawn !== this.#drawn) {
      this.#drawn = drawn;
      this.#says.replaceChildren(
        ...up.words().map((part) => {
          if (typeof part === 'string') return part;
          const cap = document.createElement('cap' in part ? 'kbd' : 'b');
          cap.textContent = 'cap' in part ? part.cap : part.name;
          return cap;
        }),
      );
      // On glass the question mark's what they tap, so there's nothing more to say.
      const tap = press === '\u00d7';
      (this.#shrink.querySelector('span') as HTMLElement).textContent = small && tap ? '' : press;
      this.#shrink.hidden = !press;
      this.#shrink.setAttribute('aria-label', small ? 'Show this tip' : 'Hide this tip');
      this.el.classList.toggle('small', small);
      this.#againS = 0;
    }
    this.el.classList.toggle('well', up.well);
    this.#againS -= dt;
    if (up.out && !by && !small) {
      this.#follow(up.out);
      this.#againS = 0;
      return;
    }
    // The stick goes wherever their thumb does. The words stay where they were.
    if (this.#againS > 0 || by?.matches('.stick.on')) return;
    this.#againS = AGAIN_S;
    this.#put(inYard);
  }

  /** What the camera's cutout and the like take off each edge, which only the styles can say (index.html). */
  #cut(): Insets {
    const s = getComputedStyle(this.el);
    const px = (v: string): number => parseFloat(v) || 0;
    return {
      top: px(s.scrollMarginTop),
      right: px(s.scrollMarginRight),
      bottom: px(s.scrollMarginBottom),
      left: px(s.scrollMarginLeft),
    };
  }

  /** Over something in the world, or under it where it's too high up for that, or at the edge of the screen it's off past. */
  #follow({ x, top, bottom, off }: Out): void {
    const { clientWidth: wide, clientHeight: high } = this.#root;
    const { offsetWidth: w, offsetHeight: h } = this.el;
    const cut = this.#cut();
    const [left, right] = [cut.left + ROOM, wide - cut.right - ROOM - w];
    const clamp = (v: number, lo: number, hi: number): number =>
      Math.round(Math.max(lo, Math.min(Math.max(lo, hi), v)));
    const low = cut.top + TOP;
    const floor = high - cut.bottom - ROOM - h;
    const over = top - ROOM - h >= low;
    const at = off
      ? { x: off < 0 ? left : right, y: clamp(high * 0.42 - h / 2, low, floor) }
      : {
          x: clamp(x - w / 2, left, right),
          y: clamp(over ? top - ROOM - h : bottom + ROOM, low, floor),
        };
    this.el.style.transform = `translate(${String(at.x)}px, ${String(at.y)}px)`;
    // `side` is where the words are from it, so the arrow goes the other way.
    this.el.dataset['side'] = off ? (off < 0 ? 'right' : 'left') : over ? 'above' : 'below';
    // It's still over that when the words can't go any further across.
    const mid = off ? 50 : Math.max(8, Math.min(92, ((x - at.x) / Math.max(1, w)) * 100));
    this.el.style.setProperty('--to', `${mid.toFixed(1)}%`);
  }

  #put(inYard: boolean): void {
    const all = this.#root.getBoundingClientRect();
    const boxOf = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      const more = el.classList.contains('stick') ? STICK : 0;
      return {
        x: r.left - all.left - more / 2,
        y: r.top - all.top - more / 2,
        w: r.width + more,
        h: r.height + more,
      };
    };
    const size = boxOf(this.el);
    const at = this.#lit ? boxOf(this.#lit) : { x: 0, y: all.height, w: 0, h: 0 };
    const leave = [...this.#root.querySelectorAll<HTMLElement>(LEAVE)]
      .filter((el) => el !== this.#lit && !this.el.contains(el) && !el.contains(this.#lit))
      .filter((el) => getComputedStyle(el).visibility !== 'hidden')
      .map(boxOf)
      .filter((b) => b.w > 0 && b.h > 0);
    const view = {
      x: VIEW.x * all.width,
      y: VIEW.y * all.height,
      w: inYard ? VIEW.w * all.width : 0,
      h: inYard ? VIEW.h * all.height : 0,
    };
    const { x, y, side } = beside(
      at,
      size,
      { wide: all.width, high: all.height },
      leave,
      view,
      this.#cut(),
    );
    this.el.style.transform = `translate(${String(Math.round(x))}px, ${String(Math.round(y))}px)`;
    // With nothing to sit beside there's nothing to point at.
    this.el.dataset['side'] = this.#lit ? (side ?? '') : '';
    this.el.style.removeProperty('--to');
  }
}
