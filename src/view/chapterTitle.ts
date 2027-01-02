import type { Career, Ending, Starting } from '../core/career';
import { FAREWELL_S } from './farewell';

/** How long the name of a chapter's up as it starts (s). */
const OPENS_S = 6;

/**
 * The end of a chapter, over the road they're driving off down, and the start of the next, over the garage as its door goes
 * up. It's only something to see: they can go on with whatever they're doing the whole time, and it goes again by itself.
 */
export class ChapterTitle {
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

  ends({ title, says, next }: Ending, { day, done }: Career): void {
    const so = `Day ${String(day)}, and ${String(done.length)} people dug out. ${next}`;
    this.#show(`End of ${title.toLowerCase()}`, says, so, FAREWELL_S);
  }

  opens({ title, says, next }: Starting): void {
    this.#show(title, says, next, OPENS_S);
  }

  #show(title: string, says: string, small: string, forS: number): void {
    const set = (part: string, text: string): void => {
      (this.#el.querySelector(part) as HTMLElement).textContent = text;
    };
    set('h2', title);
    set('p', says);
    set('small', small);
    this.#el.hidden = false;
    // So it slides in from where it starts.
    this.#el.getBoundingClientRect();
    this.#el.classList.add('on');
    this.#leftS = forS;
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
