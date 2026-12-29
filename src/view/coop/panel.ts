import type { How, Status, Trouble } from '../../coop/session';

/** What went wrong, or who's gone, in words. The host's yard is still there, so a few read differently to them. */
const TROUBLE: Record<Trouble, string> = {
  none: "There's no yard with that code. Check it with your friend, or ask them for a new one.",
  full: 'Too many yards are open right now. Try again in a minute.',
  unset: "Playing together isn't set up on this copy of the game.",
  offline: 'No connection. Check your signal, and try again.',
  nobody: 'Nobody answered. Your friend needs to have the game up on their screen.',
  cant: "Your two phones couldn't reach each other. Some networks block it. Try with both on the same Wi-Fi.",
  taken: 'There are two people in that yard already.',
  left: 'You left the yard.',
  ended: 'Your friend closed their yard, so this one ends here.',
  old: 'You two have different versions of the game. Both of you reload the page, and try again.',
  lost: "Lost the connection to your friend, and couldn't get it back.",
};
const TO_HOST: Partial<Record<Trouble, string>> = {
  left: 'Your friend went in. The same code lets them back.',
  lost: 'Lost the connection to your friend. The same code lets them back in.',
};
const HOW: Record<How, string> = {
  off: '',
  opening: 'Getting you a code\u2026',
  waiting: 'Nobody else here yet.',
  knocking: "Knocking on your friend's yard\u2026",
  linking: 'Your two phones are finding each other\u2026',
  coming: 'Carrying the snow over\u2026',
  together: "You're both in the yard.",
  back: 'Lost the connection. Trying to get back in\u2026',
};

export interface PanelHooks {
  /** They want a yard of their own that a friend can come to. */
  start: () => void;
  join: (code: string) => void;
  /** They've had enough: a host closes the yard, and a friend goes. */
  leave: () => void;
}
/** What it needs of the rest of the screen: to be shown, and to be put away. */
export interface PanelPlace {
  open: () => void;
  /** Back to wherever it was opened from. */
  close: () => void;
  yard: () => void;
}

/** A code as it's easiest to read out: in two halves. */
const spaced = (code: string): string => `${code.slice(0, 3)} ${code.slice(3)}`;

/** Two players: a yard for a friend to join or a friend's to go to, and the little sign for it over the yard. */
export class CoopPanel {
  /** Over the yard, up beside the settings: who's there. A tap opens the panel. */
  readonly sign = document.createElement('button');
  readonly #letters: RegExp;
  readonly #length: number;
  readonly #hooks: PanelHooks;
  #root: HTMLElement | null = null;
  #place: PanelPlace | null = null;
  #status: Status = { role: null, how: 'off', code: '', trouble: null };
  /** A code that came with a link. */
  #asked = '';
  #said = '';

  constructor(rooms: { codeLength: number }, letters: string, hooks: PanelHooks) {
    this.#letters = new RegExp(`[^${letters}]`, 'g');
    this.#length = rooms.codeLength;
    this.#hooks = hooks;
    this.sign.className = 'pill coop-sign';
    this.sign.hidden = true;
    this.sign.addEventListener('click', () => this.#place?.open());
  }

  mount(root: HTMLElement, place: PanelPlace): void {
    this.#root = root;
    this.#place = place;
    root.innerHTML = `
      <h2>Two players</h2>
      <p class="trouble" role="alert"></p>
      <div class="two">
        <div>
          <h3>Start a yard</h3>
          <p>Pick the snow, then send your friend a link.</p>
          <div class="acts"><button class="start">Start a yard</button></div>
        </div>
        <form>
          <h3>Join a friend</h3>
          <label>Their code<input type="text" name="code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength="${this.#length + 3}" /></label>
          <div class="acts"><button class="join">Join</button></div>
        </form>
      </div>
      <p class="fine">Your phones connect straight to each other, so each can see the other's internet address. Play with people you know.</p>
      <div class="acts"><button type="button" class="quit">Back</button></div>
      <div class="there">
        <p class="code"><small>Code</small><b></b></p>
        <p class="how" role="status"></p>
        <p class="next">Only you can pick the next yard. Whatever you both clear counts.</p>
        <div class="acts"><button class="leave"></button><button class="send">Send the link</button><button class="go"></button></div>
      </div>`;
    this.#on('.start', this.#hooks.start);
    this.#on('.leave', this.#hooks.leave);
    this.#on('.go', place.yard);
    this.#on('.quit', place.close);
    this.#on('.send', () => void this.#send());
    root.querySelector('form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.#join();
    });
    const { input } = this;
    // Keys in here are letters, not things to do in the yard.
    for (const type of ['keydown', 'keyup'] as const)
      input.addEventListener(type, (e) => {
        if (e.code !== 'Escape') e.stopPropagation();
      });
    input.addEventListener('input', () => {
      const code = this.read(input.value);
      if (code.length === this.#length) input.value = spaced(code);
    });
    this.update(this.#status);
  }

  get input(): HTMLInputElement {
    return this.#get('input') as HTMLInputElement;
  }
  #get(sel: string): HTMLElement {
    return this.#root?.querySelector(sel) as HTMLElement;
  }
  #on(sel: string, f: () => void): void {
    this.#get(sel).addEventListener('click', f);
  }

  /** The letters of a code, out of whatever was typed or came in a link. */
  read(text: string): string {
    return text.toUpperCase().replace(this.#letters, '').slice(0, this.#length);
  }

  /** They've followed a link to a friend's yard. Nothing's asked for until they press Join. */
  ask(code: string): void {
    this.#asked = this.read(code);
    this.input.value = spaced(this.#asked);
    this.#place?.open();
  }

  /** It's just been put up. Returns the button to have ready. */
  opened(): HTMLElement {
    this.update(this.#status);
    if (this.#status.role) return this.#get('.go');
    return this.#get(this.#asked ? '.join' : '.start');
  }

  #join(): void {
    const code = this.read(this.input.value);
    this.input.blur();
    if (code.length === this.#length) this.#hooks.join(code);
    else this.#trouble(`A code has ${String(this.#length)} letters and numbers.`);
  }

  #trouble(text: string): void {
    this.#get('.trouble').textContent = text;
  }

  async #send(): Promise<void> {
    const { code } = this.#status;
    const url = `${location.origin}${location.pathname}#join=${code}`;
    const send = this.#get('.send');
    const text = `Come shovel my yard! The code is ${spaced(code)}.`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'Snow Day', text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      send.textContent = 'Link copied';
    } catch (error) {
      // They changed their mind about sharing it, which is fine.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      this.#get('.how').textContent = url;
    }
  }

  /** How it's going, on the panel and on the sign. */
  update(status: Status, quiet: 'away' | 'quiet' | null = null): void {
    const { role, how, code, trouble } = status;
    const was = this.#status;
    this.#status = status;
    const said = JSON.stringify([status, quiet]);
    if (!this.#root || said === this.#said) return;
    this.#said = said;
    const host = role === 'host';
    if (role) this.#asked = '';
    this.#root.classList.toggle('on', role !== null);
    this.#trouble(trouble ? (host && TO_HOST[trouble]) || TROUBLE[trouble] : '');
    const [small, big] = this.#get('.code').children as unknown as [HTMLElement, HTMLElement];
    this.#get('.code').hidden = !code;
    small.textContent = host ? 'Your code' : "Your friend's code";
    big.textContent = spaced(code);
    const state =
      quiet === 'away'
        ? "Your friend's looking at something else."
        : quiet
          ? "Haven't heard from your friend for a moment."
          : HOW[how];
    this.#get('.how').textContent = trouble === 'unset' ? '' : state;
    this.#get('.next').hidden = !host || how !== 'together';
    const send = this.#get('.send');
    send.hidden = !host || !code || how === 'together';
    if (code !== was.code) send.textContent = 'Send the link';
    const inYard = host || how === 'together' || how === 'back';
    this.#get('.leave').textContent = host
      ? 'Close the yard'
      : inYard
        ? 'Leave the yard'
        : 'Never mind';
    const go = this.#get('.go');
    go.hidden = !inYard;
    go.textContent = how === 'waiting' ? 'Start shoveling' : 'Back to the yard';

    this.sign.hidden = !inYard;
    this.sign.textContent =
      how === 'together'
        ? quiet === 'away'
          ? "Your friend's away"
          : quiet
            ? 'Slow connection'
            : 'Two players'
        : how === 'back'
          ? 'Getting back in\u2026'
          : how === 'linking' || how === 'coming'
            ? 'Somebody\u2019s coming\u2026'
            : code
              ? `Code ${spaced(code)}`
              : trouble
                ? 'No code yet'
                : 'Getting a code\u2026';
    this.sign.classList.toggle('worry', how === 'back' || (how === 'together' && quiet !== null));
    // Test hook, like the ones for the view.
    document.body.dataset['coop'] = how;
  }
}
