export interface PanelHooks {
  send: (note: string) => void;
  /** Back to wherever they were, with nothing sent. */
  close: () => void;
}

/** Report a problem: the picture that's going, room for a few words, and one press to send it. */
export class ReportPanel {
  readonly #root: HTMLElement;

  constructor(
    root: HTMLElement,
    rules: { noteChars: number; keepDays: number },
    hooks: PanelHooks,
  ) {
    this.#root = root;
    root.innerHTML = `
      <div class="shot"></div>
      <form>
        <h2>Report a problem</h2>
        <input type="text" name="note" aria-label="What happened" placeholder="What happened? You can leave this empty" autocomplete="off" enterkeyhint="send" maxlength="${rules.noteChars}" />
        <div class="acts"><button type="button" class="never">Cancel</button><button class="send">Send</button></div>
      </form>
      <p class="fine">Sends this picture, your play log and what kind of device this is. Leave out names and anything private. Deleted after ${rules.keepDays} days.</p>`;
    root.querySelector('form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const { input } = this;
      // Puts a phone's keyboard away.
      input.blur();
      hooks.send(input.value.trim());
    });
    root.querySelector('.never')?.addEventListener('click', hooks.close);
    // Keys in here are letters, not things to do in the yard.
    for (const type of ['keydown', 'keyup'] as const)
      this.input.addEventListener(type, (e) => {
        if (e.code !== 'Escape') e.stopPropagation();
      });
  }

  get input(): HTMLInputElement {
    return this.#root.querySelector('input') as HTMLInputElement;
  }

  /** It's going up, with this picture. Returns the button to have ready. */
  open(picture: HTMLCanvasElement | null): HTMLElement {
    this.input.value = '';
    const shot = this.#root.querySelector('.shot') as HTMLElement;
    shot.replaceChildren(...(picture ? [picture] : []));
    shot.hidden = !picture;
    return this.#root.querySelector('.send') as HTMLElement;
  }
}
