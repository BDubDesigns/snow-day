import type { lessonDue } from '../core/lessons';
import { Press } from './press';
import { lastNight, hourOf, type Career } from '../core/career';
import type { GameData, WareId } from '../data';
import { cardPicture } from './cardPictures';
import { dollars, toolName, toStore } from './jobBoard';
import { toolPicture } from './toolPictures';

type Due = NonNullable<ReturnType<typeof lessonDue>>;

/** What becomes of it: they've put it away, or they'd rather have no more of them. */
export type Answer = 'read' | 'skip';

/**
 * The card that says there's something new. It stays right where it is till they put it away: no clock ever does. That takes
 * a hold of its button, and only one that's begun once it's been up long enough to read, so somebody who's just tapping
 * away at the screen never loses one.
 */
export class LessonCard {
  readonly #data: GameData;
  readonly #root: HTMLElement;
  readonly #ok: HTMLButtonElement;
  readonly #skip: HTMLButtonElement;
  readonly #presses: Record<Answer, Press>;
  #then: ((answer: Answer) => void) | null = null;
  #ticks: ReturnType<typeof setTimeout>[] = [];
  #press = '';

  constructor(root: HTMLElement, data: GameData) {
    this.#data = data;
    this.#root = root;
    root.innerHTML = `<article tabindex="-1" role="alertdialog" aria-modal="true" aria-labelledby="lesson-title" aria-describedby="lesson-says">
        <div class="shows"></div>
        <div class="words"><h2 id="lesson-title"></h2><p id="lesson-says"></p><button class="ok"><i></i><span></span><b aria-hidden="true"></b><kbd></kbd></button><button class="skip"><i></i><span></span><kbd></kbd></button></div>
      </article>`;
    const { waitS, holdS, ok, skip } = data.lessons;
    root.style.setProperty('--wait', `${String(waitS)}s`);
    root.style.setProperty('--hold', `${String(holdS)}s`);
    this.#ok = root.querySelector('.ok') as HTMLButtonElement;
    this.#skip = root.querySelector('.skip') as HTMLButtonElement;
    (this.#ok.querySelector('span') as HTMLElement).textContent = ok;
    (this.#skip.querySelector('span') as HTMLElement).textContent = skip;
    this.#presses = {
      read: new Press(this.#ok, holdS, () => {
        this.#answer('read');
      }),
      skip: new Press(this.#skip, holdS, () => {
        this.#answer('skip');
      }),
    };
  }

  /** Whether it can be put away yet. */
  get ready(): boolean {
    return !this.#ok.disabled;
  }

  /**
   * Writes the card, and starts its wait. `then` is where they were, once they've put it away. One they've had already and are
   * reading `again` has no wait.
   */
  put({ card, words }: Due, career: Career, then: (answer: Answer) => void, again = false): void {
    const { career: rules, lessons } = this.#data;
    const { who = '', by, tool, pay = 0 } = words;
    const ware = rules.shop.find((w) => w.tool === tool);
    const filled = (text: string): string =>
      text
        .replace('{who}', who)
        .replace('{pay}', dollars(pay))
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
    this.#skip.hidden = !card.skips || again;
    this.#then = then;
    this.#wait(again ? 0 : lessons.waitS);
  }

  #wait(forS: number): void {
    this.#ticks.forEach(clearTimeout);
    this.letGo();
    this.#ok.disabled = this.#skip.disabled = forS > 0;
    this.#ok.querySelector('b')?.replaceChildren();
    this.#root.classList.remove('waits');
    if (!forS) return;
    // Starts the button filling again, even when it only just has.
    this.#root.getBoundingClientRect();
    this.#root.classList.add('waits');
    const left = this.#ok.querySelector('b') as HTMLElement;
    left.textContent = String(Math.ceil(forS));
    this.#ticks = Array.from({ length: Math.ceil(forS) }, (_, i) =>
      setTimeout(
        () => {
          left.textContent = i ? String(i) : '';
          if (i) return;
          this.#ok.disabled = this.#skip.disabled = false;
          this.#root.classList.remove('waits');
          this.#ok.focus({ preventScroll: true, focusVisible: false });
        },
        (forS - i) * 1000,
      ),
    );
  }

  /** A key or a controller's button has gone down. Before it can be put away that does nothing at all. */
  press(answer: Answer = 'read'): void {
    if (this.ready && !(answer === 'skip' && this.#skip.hidden)) this.#presses[answer].down();
  }

  /** And up again. Let go of too soon, it's still there. */
  letGo(): void {
    for (const press of Object.values(this.#presses)) press.up();
  }

  #answer(answer: Answer): void {
    if (!this.ready || !this.#then) return;
    const then = this.#then;
    this.#then = null;
    then(answer);
  }

  /** Takes what's pressed away from whatever's behind it. */
  front(): void {
    (this.#root.querySelector('article') as HTMLElement).focus({ preventScroll: true });
  }

  /** What puts it away, and what skips them all, on whatever they're using. Nothing on glass. */
  name(press: string, skip: string): void {
    if (press === this.#press) return;
    this.#press = press;
    (this.#ok.querySelector('kbd') as HTMLElement).textContent = press;
    (this.#skip.querySelector('kbd') as HTMLElement).textContent = skip;
  }
}
