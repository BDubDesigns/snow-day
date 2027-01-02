import type { Mode } from '../core/recipe';
import type { Edition } from '../data';
import type { Shut } from '../core/saves';
import { app } from './app';

/** The two ways in, in the order they're listed. */
const MODES: readonly { id: Mode; name: string; says: string }[] = [
  { id: 'arcade', name: 'Arcade', says: 'Pick your snow and your house' },
  { id: 'career', name: 'Career', says: 'Start small, with one little red shovel' },
];

const NEWER = `A newer version saved this. ${app ? 'Update' : 'Reload'} to play on. Till then nothing's saved`;
const KEPT = "Your last save wouldn't open. It's kept, and this is a new one";

/** The first thing they see: which way to play, over the yard as it lies. */
export class MainScreen {
  readonly #modes: { id: Mode; el: HTMLButtonElement }[];
  readonly #stay: HTMLButtonElement;

  constructor(
    root: HTMLElement,
    { title, under, arcade, friends }: Edition,
    hooks: { pick: (mode: Mode) => void; friend: () => void; stay: () => void; quit: () => void },
  ) {
    const says = (m: (typeof MODES)[number]): string =>
      m.id === 'arcade' && !arcade ? 'In the full game' : m.says;
    root.innerHTML = `<h1>${title}${under === undefined ? '' : `<small>${under}</small>`}</h1>${MODES.map(
      (m) => `<button class="mode"><b>${m.name}</b><small>${says(m)}</small></button>`,
    ).join(
      '',
    )}<div class="more"><button class="friend"${friends ? '' : ' hidden'}>Two players</button><button class="stay" hidden>Keep shoveling</button><button class="quit"${app ? '' : ' hidden'}>Quit</button></div>`;
    const all = [...root.querySelectorAll<HTMLButtonElement>('.mode')];
    this.#modes = MODES.map(({ id }, i) => ({ id, el: all[i] as HTMLButtonElement }));
    for (const { id, el } of this.#modes)
      el.addEventListener('click', () => {
        hooks.pick(id);
      });
    root.querySelector('.friend')?.addEventListener('click', hooks.friend);
    root.querySelector('.quit')?.addEventListener('click', hooks.quit);
    this.#stay = root.querySelector('.stay') as HTMLButtonElement;
    this.#stay.addEventListener('click', hooks.stay);
  }

  /**
   * The button to have ready for a keyboard or a controller: the way back with a job under way, so it
   * isn't lost by a stray press, and otherwise how they played last.
   */
  ready(last: Mode, yard: 'none' | 'working' | 'done'): HTMLButtonElement {
    this.#stay.hidden = yard === 'none';
    if (yard === 'working') return this.#stay;
    return this.#modes.find((m) => m.id === last)?.el ?? this.#stay;
  }

  /**
   * What's under Career's name: how it's going, once it is. Null puts back the usual. If what they had wouldn't open, it's
   * that instead: for as long as nothing's being saved, or till they've made a start on the new one.
   */
  career(says: string | null, shut: Shut | null): void {
    const small = this.#modes.find((m) => m.id === 'career')?.el.querySelector('small');
    if (small)
      small.textContent =
        (shut === 'newer' ? NEWER : shut && says === null ? KEPT : says) ??
        MODES.find((m) => m.id === 'career')?.says ??
        '';
  }

  /** 1 and 2 choose straight off. */
  key(e: KeyboardEvent): void {
    if (/^Digit\d$/.test(e.code)) this.#modes[Number(e.code.slice(5)) - 1]?.el.click();
  }
}
