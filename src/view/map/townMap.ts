import type { Goal } from '../../core/places';
import { pastDrift } from '../../core/town';
import type { GameData } from '../../data';
import picture from './town.webp';

/** Where they are when they open it, in the town's own metres, and where they've driven to so far. */
export interface Here {
  x: number;
  z: number;
  /** Which way they're facing (radians, 0 is north). */
  yaw: number;
  been: readonly string[];
  /** The drift's still there, so there's no getting to anywhere past it. */
  shut: boolean;
}

/** The town from above, and everywhere in it. A place can be picked once they've driven there. */
export class TownMap {
  readonly #data: GameData;
  readonly #you: HTMLElement;
  readonly #places: { goal: Goal; dot: HTMLElement; go: HTMLButtonElement }[];

  constructor(root: HTMLElement, data: GameData, goals: readonly Goal[], go: (id: string) => void) {
    this.#data = data;
    root.innerHTML = `<div class="above"><img src="${picture}" alt="The town from above" decoding="async" /></div>
      <div class="goals"><h2>${data.town.name}</h2><p>Drive somewhere once, and then you can pick it here.</p><ul></ul>
      <div class="acts"><button class="shut">Close</button></div></div>`;
    const above = root.querySelector('.above') as HTMLElement;
    const list = root.querySelector('ul') as HTMLElement;
    this.#places = goals.map((goal, i) => {
      const dot = document.createElement('i');
      dot.textContent = String(i + 1);
      this.#put(dot, goal);
      above.append(dot);
      const button = document.createElement('button');
      const n = document.createElement('i');
      n.textContent = String(i + 1);
      const name = document.createElement('span');
      name.textContent = goal.name;
      button.append(n, name);
      button.addEventListener('click', () => {
        go(goal.id);
      });
      const li = document.createElement('li');
      li.append(button);
      list.append(li);
      return { goal, dot, go: button };
    });
    // What the road's called, for the one with its name over a gate.
    for (const { name, x, z, d } of data.town.grounds) {
      const label = document.createElement('em');
      label.textContent = name;
      this.#put(label, { x, z: z + d * 0.2 });
      above.append(label);
    }
    this.#you = document.createElement('b');
    this.#you.setAttribute('aria-label', 'You');
    above.append(this.#you);
  }

  /** Brings it up to date, and returns the first place they can go. */
  draw({ x, z, yaw, been, shut }: Here): HTMLButtonElement | null {
    this.#put(this.#you, { x, z });
    this.#you.style.rotate = `${String(yaw)}rad`;
    for (const { goal, dot, go } of this.#places) {
      const known = been.includes(goal.id) && !(shut && pastDrift(this.#data.town, goal.id));
      dot.classList.toggle('known', known);
      go.disabled = !known;
    }
    return this.#places.find((p) => !p.go.disabled)?.go ?? null;
  }

  #put(el: HTMLElement, { x, z }: { x: number; z: number }): void {
    const { minX, minZ, sideM } = this.#data.town.map;
    el.style.left = `${(((x - minX) / sideM) * 100).toFixed(2)}%`;
    el.style.top = `${(((z - minZ) / sideM) * 100).toFixed(2)}%`;
  }
}
