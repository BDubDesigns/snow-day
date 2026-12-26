import type { Pad } from './input/pad';
import { buttonName, type PadAction } from './input/padLayout';

/**
 * The button test in the menu: what the controller is telling the page, live, and a way to give a job
 * to another button. For when something's mapped wrong, which is common on phones.
 */
export class PadTest {
  readonly #pad: Pad;
  readonly #root: HTMLElement;
  readonly #save: () => void;
  #learning: PadAction | null = null;
  #shape = '';

  constructor(root: HTMLElement, pad: Pad, save: () => void) {
    this.#root = root;
    this.#pad = pad;
    this.#save = save;
    root.innerHTML = `
      <p class="who"></p>
      <div class="live" hidden>
        <div class="sticks"><span class="dish"><i></i></span><span class="dish"><i></i></span></div>
        <div class="lamps"></div>
      </div>
      <ul class="jobs" hidden>${pad
        .jobs()
        .map(
          (a) => `<li><span>${a.name}</span><b></b><button data-job="${a.id}">Change</button></li>`,
        )
        .join('')}</ul>
      <p class="raw"></p>`;
    for (const button of root.querySelectorAll<HTMLElement>('[data-job]')) {
      button.addEventListener('click', () => {
        const job = button.dataset['job'] as PadAction;
        this.#learning = this.#learning === job ? null : job;
        pad.learn = this.#learning
          ? (pressed) => {
              pad.bind(job, pressed);
              this.#learning = null;
              this.#save();
            }
          : null;
      });
    }
  }

  close(): void {
    this.#learning = null;
    this.#pad.learn = null;
  }

  update(): void {
    const r = this.#pad.report();
    const get = (sel: string): HTMLElement => this.#root.querySelector(sel) as HTMLElement;
    const on = r.status === 'on';
    const jobs = this.#pad.jobs();
    const job = jobs.find((a) => a.id === this.#learning);
    const who = {
      blocked: "This page isn't allowed to read controllers here. Open the game in Chrome itself.",
      none: 'Nothing yet. Press any button on your controller.',
      on: job
        ? `Press the button you want for "${job.name}".`
        : 'Press things and watch them light up.',
    }[r.status];
    if (get('.who').textContent !== who) get('.who').textContent = who;
    get('.live').hidden = get('.jobs').hidden = !on;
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
    this.#root.querySelectorAll<HTMLElement>('.jobs li').forEach((row, i) => {
      const { id, buttons } = jobs[i] as (typeof jobs)[number];
      const names = buttons.map((b) => buttonName(r.brand, b)).join(' or ') || 'None';
      const [, name, button] = row.children;
      if (name && name.textContent !== names) name.textContent = names;
      const label = this.#learning === id ? 'Cancel' : 'Change';
      if (button && button.textContent !== label) button.textContent = label;
    });
  }
}
