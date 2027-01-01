import type { Career } from '../core/career';
import type { GameData, Lesson } from '../data';

interface Hooks {
  read: (card: Lesson) => void;
  again: () => void;
  skip: () => void;
  close: () => void;
}

/** The lessons they've had, to read again, and what to do about the rest: be shown how once more, or skip the lot. */
export class LessonList {
  readonly #data: GameData;
  readonly #root: HTMLElement;
  readonly #hooks: Hooks;

  constructor(root: HTMLElement, data: GameData, hooks: Hooks) {
    this.#data = data;
    this.#root = root;
    this.#hooks = hooks;
    root.innerHTML = `<h2>Lessons</h2><p></p><ul></ul>
      <div class="acts"><button class="steps-again">Show me how again</button><button class="skip-all">Skip the rest</button><button class="back read">Done</button></div>`;
    const on = (sel: string, does: () => void): void => {
      root.querySelector(sel)?.addEventListener('click', does);
    };
    on('.steps-again', hooks.again);
    on('.skip-all', hooks.skip);
    on('.read', hooks.close);
  }

  draw({ taught }: Career): void {
    const { cards, steps } = this.#data.lessons;
    const had = cards.filter((c) => taught.includes(c.id));
    const left = cards.length + steps.length - taught.length;
    (this.#root.querySelector('p') as HTMLElement).textContent = had.length
      ? `Career's lessons so far. Pick one to read it again.${left ? ' The rest come up as you get to them.' : ''}`
      : 'Career teaches you as you go, and every lesson you get is kept here to read again.';
    this.#root.querySelector('ul')?.replaceChildren(
      ...had.map((card) => {
        const li = document.createElement('li');
        const button = document.createElement('button');
        button.textContent = card.name;
        button.addEventListener('click', () => {
          this.#hooks.read(card);
        });
        li.append(button);
        return li;
      }),
    );
    const only = (sel: string, on: boolean): void => {
      (this.#root.querySelector(sel) as HTMLElement).hidden = !on;
    };
    only('.skip-all', left > 0);
    only(
      '.steps-again',
      steps.some((s) => taught.includes(s.id)),
    );
  }
}
