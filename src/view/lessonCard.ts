import type { lessonDue } from '../core/lessons';
import { lastNight, hourOf, type Career } from '../core/career';
import type { GameData, WareId } from '../data';
import { cardPicture } from './cardPictures';
import { dollars, toolName, toStore } from './jobBoard';
import { toolPicture } from './toolPictures';

type Due = NonNullable<ReturnType<typeof lessonDue>>;

/**
 * The card that says there's something new. It stays right where it is till it's been up long enough to read, however
 * hard anybody presses, and its button fills up to show how long that is.
 */
export class LessonCard {
  readonly #data: GameData;
  readonly #root: HTMLElement;
  readonly #ok: HTMLButtonElement;
  #then: (() => void) | null = null;
  #ticks: ReturnType<typeof setTimeout>[] = [];
  #press = '';

  constructor(root: HTMLElement, data: GameData) {
    this.#data = data;
    this.#root = root;
    root.innerHTML = `<article tabindex="-1" role="alertdialog" aria-modal="true" aria-labelledby="lesson-title" aria-describedby="lesson-says">
        <div class="shows"></div>
        <div class="words"><h2 id="lesson-title"></h2><p id="lesson-says"></p><button class="ok"><span></span><b aria-hidden="true"></b><kbd></kbd></button></div>
      </article>`;
    root.style.setProperty('--wait', `${String(data.lessons.waitS)}s`);
    this.#ok = root.querySelector('.ok') as HTMLButtonElement;
    (this.#ok.querySelector('span') as HTMLElement).textContent = data.lessons.ok;
    this.#ok.addEventListener('click', () => {
      this.press();
    });
    // A key that's been held down all along is no answer.
    root.addEventListener('keydown', (e) => {
      if (e.repeat) e.preventDefault();
    });
  }

  /** Whether it can be put away yet. */
  get ready(): boolean {
    return !this.#ok.disabled;
  }

  /** Writes the card, and starts its wait. `then` is where they were, once they've put it away. */
  put({ card, words }: Due, career: Career, then: () => void): void {
    const { career: rules, lessons } = this.#data;
    const { who = '', by, tool } = words;
    const ware = rules.shop.find((w) => w.tool === tool);
    const filled = (text: string): string =>
      text
        .replace('{who}', who)
        .replace('{by}', by === 'morning' || by === 'midday' ? rules.dueBy[by] : '')
        .replace('{tool}', tool ? toolName(this.#data, tool as WareId) : '')
        .replace('{store}', toStore(career))
        .replace('{price}', ware ? dollars(ware.price) : '');
    (this.#root.querySelector('h2') as HTMLElement).textContent = filled(card.title);
    (this.#root.querySelector('p') as HTMLElement).textContent = filled(card.says);
    const { storm } = lastNight(this.#data, career);
    const now = hourOf(this.#data, career);
    const hour = now === 'evening' ? 'afternoon' : now;
    const shows = this.#root.querySelector('.shows') as HTMLElement;
    shows.replaceChildren(
      ...card.shows.map((s) => {
        const img = document.createElement('img');
        img.alt = '';
        img.className = 'tool' in s ? 'tool' : 'yard';
        img.src =
          ('tool' in s ? toolPicture(s.tool) : cardPicture(s.yard, s.storm ?? storm.id, hour)) ??
          '';
        return img;
      }),
    );
    this.#root.dataset['card'] = card.id;
    this.#then = then;
    this.#wait(lessons.waitS);
  }

  #wait(forS: number): void {
    this.#ticks.forEach(clearTimeout);
    this.#ok.disabled = true;
    // Starts the button filling again, even when it only just has.
    this.#root.classList.remove('waits');
    this.#root.getBoundingClientRect();
    this.#root.classList.add('waits');
    const left = this.#ok.querySelector('b') as HTMLElement;
    left.textContent = String(Math.ceil(forS));
    this.#ticks = Array.from({ length: Math.ceil(forS) }, (_, i) =>
      setTimeout(
        () => {
          left.textContent = i ? String(i) : '';
          if (i) return;
          this.#ok.disabled = false;
          this.#root.classList.remove('waits');
          this.#ok.focus({ preventScroll: true, focusVisible: false });
        },
        (forS - i) * 1000,
      ),
    );
  }

  /** They've read it, or they're only pressing things. Before it's ready that does nothing at all. */
  press(): void {
    if (!this.ready || !this.#then) return;
    const then = this.#then;
    this.#then = null;
    then();
  }

  /** Takes what's pressed away from whatever's behind it. */
  hold(): void {
    (this.#root.querySelector('article') as HTMLElement).focus({ preventScroll: true });
  }

  /** What says yes, on whatever they're using. Nothing on glass. */
  name(press: string): void {
    if (press === this.#press) return;
    this.#press = press;
    (this.#ok.querySelector('kbd') as HTMLElement).textContent = press;
  }
}
