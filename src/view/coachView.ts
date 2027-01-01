import { type Box, beside } from './beside';

/** Everything it keeps clear of: whatever can be pressed, and what they need to read. */
const LEAVE =
  'button, .clip, .nav, .nav p, .tips li, .purse, .news, .ware, .finish, .day, .stick, .ring, .toast.on';

/** The share of the screen in the middle that's for seeing what they're doing: from the left, the top, across and down. */
const VIEW = { x: 0.34, y: 0.3, w: 0.32, h: 0.55 };

/** The ring that shows where a thumb goes is this far across, round a spot that has no size of its own (px). */
const STICK = 126;

/** How often it looks again at where everything is (s). */
const AGAIN_S = 0.3;

/** Some words, and a button here and there between them. */
export type Words = readonly (string | { cap: string } | { name: string })[];

/**
 * The how-to step that's up: a line on a small strip of packed snow beside the thing it's about, which lights up. It takes no
 * presses itself but the one that hides it, so it's never in the way of anything.
 */
export class CoachView {
  readonly el = document.createElement('div');
  readonly #root: HTMLElement;
  readonly #says: HTMLElement;
  readonly #hide: HTMLButtonElement;
  #lit: HTMLElement | null = null;
  #drawn = '';
  #againS = 0;

  constructor(root: HTMLElement, hide: () => void) {
    this.#root = root;
    this.el.className = 'coach';
    this.el.hidden = true;
    this.el.setAttribute('role', 'status');
    this.el.innerHTML = `<p></p><button class="not-now" aria-label="Hide this tip"><span></span></button>`;
    this.#says = this.el.querySelector('p') as HTMLElement;
    this.#hide = this.el.querySelector('button') as HTMLButtonElement;
    this.#hide.tabIndex = -1;
    this.#hide.addEventListener('click', hide);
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
   * One frame. `key` changes whenever the words do, `by` is what it's beside, if that's on the screen, `hide` is what sends it
   * away, or nothing where there's no button for that, and `inYard` keeps the middle of the picture clear.
   */
  show(
    up: { key: string; words: () => Words; by: HTMLElement | null; well: boolean } | null,
    hide: string,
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
    const drawn = `${up.key} ${hide}`;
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
      (this.#hide.querySelector('span') as HTMLElement).textContent = hide;
      this.#hide.hidden = !hide;
      this.#againS = 0;
    }
    this.el.classList.toggle('well', up.well);
    this.#againS -= dt;
    // The stick goes wherever their thumb does. The words stay where they were.
    if (this.#againS > 0 || by?.matches('.stick.on')) return;
    this.#againS = AGAIN_S;
    this.#put(inYard);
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
    const { x, y, side } = beside(at, size, { wide: all.width, high: all.height }, leave, view);
    this.el.style.transform = `translate(${String(Math.round(x))}px, ${String(Math.round(y))}px)`;
    this.el.dataset['side'] = side ?? '';
  }
}
