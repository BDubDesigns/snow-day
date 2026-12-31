import type { Pad } from './input/pad';
import { buttonName } from './input/padLayout';

/**
 * The button test in the menu: what the controller is telling the page, live. For when something's mapped wrong, which is
 * common on phones. Giving a job to another button is on the Controls page (settings/padButtons.ts).
 */
export class PadTest {
  readonly #pad: Pad;
  readonly #root: HTMLElement;
  #shape = '';

  constructor(root: HTMLElement, pad: Pad) {
    this.#root = root;
    this.#pad = pad;
    root.innerHTML = `
      <p class="who"></p>
      <div class="live" hidden>
        <div class="sticks"><span class="dish"><i></i></span><span class="dish"><i></i></span></div>
        <div class="lamps"></div>
      </div>
      <p class="raw"></p>`;
  }

  update(): void {
    const r = this.#pad.report();
    const get = (sel: string): HTMLElement => this.#root.querySelector(sel) as HTMLElement;
    const on = r.status === 'on';
    const who = {
      blocked: "This page isn't allowed to read controllers here. Open the game in Chrome itself.",
      none: 'Nothing yet. Press any button on your controller.',
      on: 'Press things and watch them light up.',
    }[r.status];
    if (get('.who').textContent !== who) get('.who').textContent = who;
    get('.live').hidden = !on;
    const raw = on
      ? `${r.id.slice(0, 90)} · ${r.mapping === 'standard' ? 'standard' : 'no standard'} layout, ${r.buttons.length} buttons, ${r.axes.length} axes`
      : '';
    if (get('.raw').textContent !== raw) get('.raw').textContent = raw;
    if (!on) return;
    const lamps = get('.lamps');
    const shape = `${r.brand} ${r.buttons.length}`;
    if (shape !== this.#shape) {
      this.#shape = shape;
      lamps.replaceChildren(
        ...r.buttons.map((_, i) => {
          const lamp = document.createElement('span');
          lamp.textContent = buttonName(r.brand, i);
          return lamp;
        }),
      );
    }
    r.buttons.forEach((v, i) => lamps.children[i]?.classList.toggle('lit', v > 0.3));
    this.#root.querySelectorAll<HTMLElement>('.dish i').forEach((dot, i) => {
      const at = (k: number): string => `${((r.axes[i * 2 + k] ?? 0) * 26).toFixed(1)}px`;
      dot.style.transform = `translate(${at(0)}, ${at(1)})`;
    });
  }
}
