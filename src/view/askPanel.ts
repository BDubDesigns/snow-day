export interface Question {
  title: string;
  says: string;
  /** Null when there's nothing to say yes to yet. */
  yes: string | null;
  no: string;
  onYes: () => void;
  onNo: () => void;
}

/** One question with two answers, for the few things that can't be taken back. */
export class AskPanel {
  readonly #root: HTMLElement;
  readonly #no: HTMLButtonElement;
  #q: Question | null = null;

  constructor(root: HTMLElement) {
    this.#root = root;
    root.innerHTML = `<h2></h2><p></p><div class="acts"><button class="no"></button><button class="yes"></button></div>`;
    this.#no = root.querySelector('.no') as HTMLButtonElement;
    this.#no.addEventListener('click', () => {
      this.no();
    });
    root.querySelector('.yes')?.addEventListener('click', () => {
      this.#q?.onYes();
    });
  }

  /** Puts the question up, and returns the button that changes nothing, to have ready. */
  put(q: Question): HTMLButtonElement {
    this.#q = q;
    (this.#root.querySelector('h2') as HTMLElement).textContent = q.title;
    (this.#root.querySelector('p') as HTMLElement).textContent = q.says;
    const yes = this.#root.querySelector('.yes') as HTMLElement;
    yes.hidden = q.yes === null;
    yes.textContent = q.yes ?? '';
    this.#no.textContent = q.no;
    return this.#no;
  }

  no(): void {
    this.#q?.onNo();
  }
}
