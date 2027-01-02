import { type Box, beside, type Insets, under } from './beside';

/** Everything it keeps clear of: whatever can be pressed, and what they need to read. */
const LEAVE =
  'button, .clip, .nav .small, .tips li, .purse, .news, .ahead, .next-up, .ware, .finish, .day, .stick, .ring.on, .cost.on, .toast.on';

/** What a line with nothing to point at goes under: what's next, and the button for what the GPS shows. */
const ABOVE = '.next-up, .to-gps';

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
/** How far down the edge of the screen they go for something that's off past it, the best first. */
const EDGES = [0.5, 0.4, 0.62, 0.3, 0.75];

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
  /** What the words keep clear of while they're going along with something. */
  #leaves: Box[] = [];
  #edges: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** What it's about isn't a thing to press or to look at, so much as somewhere to get to. */
  #afar = false;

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
      /** That's only lit, and the words have a line of their own: they're about getting somewhere. */
      afar: boolean;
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
    if (by !== this.#lit || (up?.afar ?? false) !== this.#afar) {
      this.#lit?.classList.remove('look-here');
      by?.classList.add('look-here');
      this.#lit = by;
      this.#afar = up?.afar ?? false;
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
    // Where everything else is only changes now and then.
    if (this.#againS <= 0) {
      this.#againS = AGAIN_S;
      this.#edges = this.#cut();
      this.#leaves = this.#toLeave(this.#root.getBoundingClientRect());
    }
    const cut = this.#edges;
    const [left, right] = [cut.left + ROOM, wide - cut.right - ROOM - w];
    const clamp = (v: number, lo: number, hi: number): number =>
      Math.round(Math.max(lo, Math.min(Math.max(lo, hi), v)));
    const low = cut.top + TOP;
    const floor = high - cut.bottom - ROOM - h;
    const clear = (at: { x: number; y: number }): boolean =>
      this.#leaves.every(
        (b) => at.x >= b.x + b.w || b.x >= at.x + w || at.y >= b.y + b.h || b.y >= at.y + h,
      );
    const spots = off
      ? EDGES.map((y) => ({
          x: off < 0 ? left : right,
          y: clamp(high * y - h / 2, low, floor),
          over: false,
        }))
      : [true, false]
          .map((over) => ({
            x: clamp(x - w / 2, left, right),
            y: over ? top - ROOM - h : bottom + ROOM,
            over,
          }))
          .filter(({ y }) => y >= low && y <= floor);
    // Something's in the way there, like the clipboard: along beside whatever that is, and still pointing at it.
    const along = spots.flatMap((spot) =>
      this.#leaves
        .flatMap((b) => [b.x + b.w + ROOM, b.x - ROOM - w])
        .filter((to) => to >= left && to <= right)
        .map((to) => ({ ...spot, x: Math.round(to) }))
        .sort((one, two) => Math.abs(one.x - spot.x) - Math.abs(two.x - spot.x)),
    );
    const at = spots.find(clear) ??
      along.find(clear) ??
      spots[0] ?? { x: clamp(x - w / 2, left, right), y: low, over: false };
    const { over } = at;
    this.el.style.transform = `translate(${String(at.x)}px, ${String(at.y)}px)`;
    // `side` is where the words are from it, so the arrow goes the other way.
    this.el.dataset['side'] = off ? (off < 0 ? 'right' : 'left') : over ? 'above' : 'below';
    // It's still over that when the words can't go any further across.
    const mid = off ? 50 : Math.max(8, Math.min(92, ((x - at.x) / Math.max(1, w)) * 100));
    this.el.style.setProperty('--to', `${mid.toFixed(1)}%`);
  }

  #boxOf(el: Element, all: DOMRect): Box {
    const r = el.getBoundingClientRect();
    const more = el.classList.contains('stick') ? STICK : 0;
    return {
      x: r.left - all.left - more / 2,
      y: r.top - all.top - more / 2,
      w: r.width + more,
      h: r.height + more,
    };
  }

  /** Everything there is right now for it to keep clear of. */
  #toLeave(all: DOMRect, me: HTMLElement = this.el, about = this.#lit): Box[] {
    return [...this.#root.querySelectorAll<HTMLElement>(LEAVE)]
      .filter((el) => el !== about && !me.contains(el) && !el.contains(about))
      .filter((el) => getComputedStyle(el).visibility !== 'hidden')
      .map((el) => this.#boxOf(el, all))
      .filter((b) => b.w > 0 && b.h > 0);
  }

  /** Puts a line with nothing to point at under what's next: this, or one of the HUD's own hints. */
  dock(el: HTMLElement): void {
    const all = this.#root.getBoundingClientRect();
    const above = [...this.#root.querySelectorAll<HTMLElement>(ABOVE)]
      .filter((a) => getComputedStyle(a).visibility !== 'hidden')
      .map((a) => this.#boxOf(a, all))
      .filter((b) => b.w > 0 && b.h > 0);
    const { offsetWidth: w, offsetHeight: h } = el;
    const screen = { wide: all.width, high: all.height };
    const { x, y } = under(above, { w, h }, screen, this.#toLeave(all, el, null), this.#cut());
    el.style.transform = `translate(${String(Math.round(x))}px, ${String(Math.round(y))}px)`;
  }

  #put(inYard: boolean): void {
    if (this.#afar || !this.#lit) {
      this.dock(this.el);
      this.el.dataset['side'] = '';
      this.el.style.removeProperty('--to');
      return;
    }
    const all = this.#root.getBoundingClientRect();
    const size = this.#boxOf(this.el, all);
    // A button on a panel has words of its own round it, so these go beside the whole panel.
    const at = this.#boxOf(this.#lit.closest('.ware') ?? this.#lit, all);
    const leave = this.#toLeave(all);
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
    this.el.dataset['side'] = side ?? '';
    this.el.style.removeProperty('--to');
  }
}
