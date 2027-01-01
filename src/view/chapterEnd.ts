import type { Career, Chapter } from '../core/career';
import { FAREWELL_S } from './farewell';

/**
 * The end of a chapter, over the road they're driving off down. It's only something to see: they keep hold of the wheel the
 * whole time, and it goes again by itself.
 */
export class ChapterEnd {
  readonly #el: HTMLElement;
  #leftS = 0;

  constructor(el: HTMLElement) {
    this.#el = el;
    el.innerHTML = '<div><h2></h2></div><div><p></p><small></small></div>';
  }

  /** Whether it's up. */
  get on(): boolean {
    return this.#leftS > 0;
  }

  show({ title, says, next }: Chapter, { day, done }: Career): void {
    const set = (part: string, text: string): void => {
      (this.#el.querySelector(part) as HTMLElement).textContent = text;
    };
    set('h2', `End of ${title.toLowerCase()}`);
    set('p', says);
    set('small', `Day ${String(day)}, and ${String(done.length)} people dug out. ${next}`);
    this.#el.hidden = false;
    // So it slides in from where it starts.
    this.#el.getBoundingClientRect();
    this.#el.classList.add('on');
    this.#leftS = FAREWELL_S;
  }

  /** One frame on. Once its time's up it slides off, and then it's gone. */
  update(dt: number): void {
    if (this.#leftS <= 0) return;
    this.#leftS -= dt;
    if (this.#leftS < 1.2) this.#el.classList.remove('on');
    if (this.#leftS <= 0) this.#el.hidden = true;
  }

  hide(): void {
    this.#leftS = 0;
    this.#el.classList.remove('on');
    this.#el.hidden = true;
  }
}
