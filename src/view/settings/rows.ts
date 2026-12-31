/** The things a page in Settings is made of. */

/** Some page, out of its HTML. */
export function sheet(name: string, html: string): HTMLElement {
  const el = document.createElement('div');
  el.classList.add(name);
  el.innerHTML = html;
  return el;
}

/** One thing in it, which has to be there. */
export function find(root: HTMLElement, sel: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(`Missing ${sel}`);
  return el;
}

/** Something to switch on or off: its name, a few words about it, and `set` for whenever they do. */
export class Switch {
  readonly el = document.createElement('label');
  readonly #box = document.createElement('input');

  constructor(name: string, says: string, on: boolean, set: (on: boolean) => void) {
    this.el.className = 'opt';
    this.el.innerHTML = `<span><b>${name}</b><small>${says}</small></span>`;
    this.#box.type = 'checkbox';
    this.#box.setAttribute('aria-label', name);
    this.el.append(this.#box);
    this.#box.checked = on;
    this.#box.addEventListener('change', () => {
      set(this.#box.checked);
    });
  }

  /** It's been switched from somewhere else. */
  show(on: boolean): void {
    this.#box.checked = on;
  }
}

/** A plain button, that does the one thing. */
export function button(name: string, does: () => void, className = ''): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.textContent = name;
  el.addEventListener('click', does);
  return el;
}

/** Changes what's written somewhere, only if it's any different. */
export function write(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
