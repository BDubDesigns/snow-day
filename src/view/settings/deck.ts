import type { GameData } from '../../data';

/** One page in Settings. A new one is one of these, in the list in settings.ts. */
export interface Page {
  id: string;
  /** What's written down its edge. */
  name: string;
  /** A small drawing for the top of that, as SVG. */
  icon: string;
  /** What's on it. */
  el: HTMLElement;
  /** They've left it, or put Settings away, so anything it was in the middle of is off. */
  left?: () => void;
}

type Feel = GameData['look']['pages'];

/** Further than this one way and it's a swipe, or a scroll (px). */
const SLOP_PX = 10;
/** How much of a swipe's speed is its last moment (ms). */
const RECENT_MS = 90;

/** How far across a page is, with the deck turned to `at`: 0 on the left with the ones they've been past, 1 on the right. */
export const across = (page: number, at: number): number => Math.min(1, Math.max(0, page - at));

/** Which page a swipe ends on. `at` is where it's got to, from `from`, and `speed` is in pages' worth of px a ms. */
export function landOn(from: number, at: number, speed: number, feel: Feel): number {
  const way = Math.sign(at - from);
  if (way === 0) return from;
  // Flicked back again, they've thought better of it.
  if (speed * way < -feel.flickPxPerMs) return from;
  return Math.abs(at - from) >= feel.turnAt || speed * way > feel.flickPxPerMs ? from + way : from;
}

/**
 * Pages that slide over each other like banks of snow. The edge of every page is always showing, the ones before
 * this one down the left and the ones after it down the right, and going to one sweeps it across.
 */
export class Deck {
  readonly el = document.createElement('div');
  readonly #pages: readonly Page[];
  readonly #boxes: HTMLElement[];
  readonly #feel: Feel;
  readonly #turned: (page: Page) => void;
  #at = 0;
  /** A finger that's down on it. `swipes`: it's going sideways, so the pages go with it. */
  #finger: {
    id: number;
    x: number;
    y: number;
    swipes: boolean;
    at: number;
    trail: { x: number; t: number }[];
  } | null = null;

  constructor(pages: readonly Page[], feel: Feel, turned: (page: Page) => void) {
    this.#pages = pages;
    this.#feel = feel;
    this.#turned = turned;
    this.el.className = 'deck';
    this.el.style.setProperty('--pages', String(pages.length));
    this.el.style.setProperty('--slide', `${String(feel.slideS)}s`);
    this.#boxes = pages.map((page, i) => {
      const box = document.createElement('section');
      box.className = 'page';
      box.dataset['page'] = page.id;
      box.style.setProperty('--i', String(i));
      box.innerHTML = `<button class="edge" type="button">${page.icon}<span>${page.name}</span><i class="stake"></i><kbd aria-hidden="true" hidden></kbd></button>`;
      page.el.classList.add('in');
      page.el.setAttribute('role', 'region');
      page.el.setAttribute('aria-label', page.name);
      box.append(page.el);
      box.querySelector('.edge')?.addEventListener('click', () => {
        this.go(i);
      });
      return box;
    });
    this.el.append(...this.#boxes);
    this.#lay(0);
    this.#mark();
    this.#swipes();
  }

  get page(): Page {
    return this.#pages[this.#at] as Page;
  }

  /** The next one along, or the one before. Returns whether there was one. */
  turn(by: 1 | -1): boolean {
    return this.go(this.#at + by);
  }

  open(id: string): void {
    this.go(this.#pages.findIndex((p) => p.id === id));
  }

  go(to: number): boolean {
    if (to === this.#at || !this.#pages[to]) return false;
    const from = this.#at;
    this.page.left?.();
    // Several at once set off one after another: the first one in the way goes first.
    this.#boxes.forEach((box, i) => {
      const nth = to > from ? i - from - 1 : from - i;
      const moves = to > from ? i > from && i <= to : i > to && i <= from;
      box.style.setProperty('--after', `${String(moves ? nth * this.#feel.fanS : 0)}s`);
    });
    this.#at = to;
    this.#lay(to);
    this.#mark();
    this.#turned(this.page);
    return true;
  }

  /** What turns the page each way on whatever they're using, written on the edges next to this one. */
  keys(back: string, on: string): void {
    this.#caps = [back, on];
    this.#mark();
  }
  #caps: [string, string] = ['', ''];

  #lay(at: number): void {
    this.#boxes.forEach((box, i) => {
      box.style.setProperty('--t', String(across(i, at)));
    });
  }

  #mark(): void {
    this.#boxes.forEach((box, i) => {
      const now = i === this.#at;
      box.classList.toggle('now', now);
      box.style.setProperty('--far', String(Math.abs(i - this.#at)));
      (this.#pages[i] as Page).el.inert = !now;
      const edge = box.querySelector('.edge') as HTMLElement;
      if (now) edge.setAttribute('aria-current', 'true');
      else edge.removeAttribute('aria-current');
      const cap = edge.querySelector('kbd') as HTMLElement;
      const press = this.#caps[i < this.#at ? 0 : 1];
      cap.textContent = press;
      cap.hidden = !press || Math.abs(i - this.#at) !== 1;
    });
  }

  /** A finger going sideways takes the pages with it. A slider keeps its own, and up and down still scrolls. */
  #swipes(): void {
    const { el } = this;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || !e.isPrimary) return;
      if ((e.target as HTMLElement).matches('input[type="range"]')) return;
      const { pointerId: id, clientX: x, clientY: y } = e;
      this.#finger = { id, x, y, swipes: false, at: this.#at, trail: [{ x, t: e.timeStamp }] };
    });
    el.addEventListener('pointermove', (e) => {
      const f = this.#finger;
      if (f?.id !== e.pointerId) return;
      const dx = e.clientX - f.x;
      if (!f.swipes) {
        const dy = Math.abs(e.clientY - f.y);
        if (dy > SLOP_PX && dy > Math.abs(dx)) this.#finger = null;
        if (Math.abs(dx) < SLOP_PX || Math.abs(dx) < dy * 1.3) return;
        f.swipes = true;
        // From here, so the page doesn't jump to catch up.
        f.x = e.clientX;
        el.setPointerCapture(e.pointerId);
        el.classList.add('held');
        return;
      }
      f.trail.push({ x: e.clientX, t: e.timeStamp });
      f.at = Math.min(
        this.#pages.length - 1,
        this.#at + 1,
        Math.max(0, this.#at - 1, this.#at - dx / this.#run),
      );
      this.#lay(f.at);
    });
    const done = (e: PointerEvent): void => {
      const f = this.#finger;
      if (f?.id !== e.pointerId) return;
      this.#finger = null;
      if (!f.swipes) return;
      el.classList.remove('held');
      const last = f.trail.at(-1);
      const was = f.trail.find((p) => last && last.t - p.t <= RECENT_MS);
      const ms = last && was ? last.t - was.t : 0;
      // A finger going left brings on the next page.
      const speed = last && was && ms > 0 ? (was.x - last.x) / ms : 0;
      const to = e.type === 'pointerup' ? landOn(this.#at, f.at, speed, this.#feel) : this.#at;
      if (!this.go(to)) this.#lay(this.#at);
      // Letting go isn't a press on whatever's under it.
      const swallow = (click: Event): void => {
        click.stopPropagation();
        click.preventDefault();
      };
      el.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => {
        el.removeEventListener('click', swallow, { capture: true });
      }, 60);
    };
    el.addEventListener('pointerup', done);
    el.addEventListener('pointercancel', done);
  }

  /** How far a page goes from one side to the other (px). */
  get #run(): number {
    const [box] = this.#boxes;
    const edge = box?.querySelector('.edge')?.clientWidth ?? 0;
    return Math.max(1, (box?.clientWidth ?? 0) - edge);
  }
}
