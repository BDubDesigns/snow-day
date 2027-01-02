export interface Question {
  title: string;
  says: string;
  /** Null when there's nothing to say yes to yet. */
  yes: string | null;
  no: string;
  onYes: () => void;
  onNo: () => void;
  /** Something to look at, over the top of it. */
  picture?: string | undefined;
  /** One more thing they could do instead. */
  also?: { says: string; does: () => void };
}

/** One question with two answers, for the few things that can't be taken back. */
export class AskPanel {
  readonly #root: HTMLElement;
  readonly #no: HTMLButtonElement;
  #q: Question | null = null;

  constructor(root: HTMLElement) {
    this.#root = root;
    root.innerHTML = `<img alt="" hidden><h2></h2><p></p><div class="acts"><button class="no"></button><button class="also"></button><button class="yes"></button></div>`;
    this.#no = root.querySelector('.no') as HTMLButtonElement;
    this.#no.addEventListener('click', () => {
      this.no();
    });
    root.querySelector('.also')?.addEventListener('click', () => {
      this.#q?.also?.does();
    });
    root.querySelector('.yes')?.addEventListener('click', () => {
      this.#q?.onYes();
    });
  }

  /** Puts the question up, and returns the button that changes nothing, to have ready. */
  put(q: Question): HTMLButtonElement {
    this.#q = q;
    const picture = this.#root.querySelector('img') as HTMLImageElement;
    picture.hidden = !q.picture;
    if (q.picture) picture.src = q.picture;
    (this.#root.querySelector('h2') as HTMLElement).textContent = q.title;
    (this.#root.querySelector('p') as HTMLElement).textContent = q.says;
    const yes = this.#root.querySelector('.yes') as HTMLElement;
    yes.hidden = q.yes === null;
    yes.textContent = q.yes ?? '';
    const also = this.#root.querySelector('.also') as HTMLElement;
    also.hidden = !q.also;
    also.textContent = q.also?.says ?? '';
    this.#no.textContent = q.no;
    return this.#no;
  }

  no(): void {
    this.#q?.onNo();
  }
}
