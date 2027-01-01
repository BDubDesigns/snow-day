/**
 * A button that has to be held. It fills up while it is, and let go of too soon it empties again. A finger, a mouse, a key and
 * a controller all do it the same way, and somebody who can't hold anything down has whatever presses it for them.
 */
export class Press {
  readonly #el: HTMLButtonElement;
  /** How long it has to be held (s). With none at all, it does it as soon as it's pressed. */
  holdS: number;
  readonly #does: () => void;
  #due: ReturnType<typeof setTimeout> | null = null;

  constructor(el: HTMLButtonElement, holdS: number, does: () => void) {
    this.#el = el;
    this.holdS = holdS;
    this.#does = does;
    el.classList.add('hold');
    el.addEventListener('pointerdown', (e) => {
      if (e.button === 0) this.down();
    });
    // Off the side of it is letting go too.
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'blur'] as const)
      el.addEventListener(type, () => {
        this.up();
      });
    // A long press on a phone asks for a menu.
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
    // A screen reader's press has no finger behind it, and no length. A key's never gets this far (view/hud.ts).
    el.addEventListener('click', (e) => {
      if (e.detail === 0) this.#done();
    });
  }

  down(): void {
    if (this.#due !== null || this.#el.disabled) return;
    if (!this.holdS) {
      this.#done();
      return;
    }
    this.#el.classList.add('held');
    this.#due = setTimeout(() => {
      this.#done();
    }, this.holdS * 1000);
  }

  up(): void {
    if (this.#due === null) return;
    clearTimeout(this.#due);
    this.#due = null;
    this.#el.classList.remove('held');
  }

  #done(): void {
    const held = this.#due !== null;
    this.up();
    if (this.#el.disabled) return;
    if (held) this.#letGoOf();
    this.#does();
  }

  /**
   * They're still holding it, and by the time they let go it's gone. A browser can take that for a tap on whatever was behind
   * it, so that's stopped. The next time a finger goes down it means it.
   */
  #letGoOf(): void {
    const over = new AbortController();
    const { signal } = over;
    window.addEventListener(
      'click',
      (e) => {
        // A key's, or a controller's.
        if (e.detail === 0) return;
        e.stopPropagation();
        e.preventDefault();
      },
      { capture: true, signal },
    );
    window.addEventListener(
      'pointerdown',
      () => {
        over.abort();
      },
      { capture: true, signal },
    );
  }
}
