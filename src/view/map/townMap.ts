import type { Goal } from '../../core/places';
import { pastDrift } from '../../core/town';
import type { GameData } from '../../data';
import { wayColour } from './navMap';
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
  /** Where the GPS is taking them, and the way there. */
  to: string | null;
  way: readonly { x: number; z: number }[];
}

/** What they can say about a trip they've made before. */
interface Choice {
  drive: () => void;
  skip: () => void;
}

interface Hooks {
  /** They've picked somewhere they've been, to be there at once. */
  go: (id: string) => void;
  /** They'd sooner be shown the way there. */
  guide: (id: string) => void;
  /** On to the next of what the GPS shows. */
  shows: () => void;
}

/** The town from above, and everywhere in it. A place can be picked once they've driven there, and the GPS will take them to any. */
export class TownMap {
  readonly #data: GameData;
  readonly #you: HTMLElement;
  readonly #root: HTMLElement;
  readonly #places: {
    goal: Goal;
    dot: HTMLElement;
    go: HTMLButtonElement;
    guide: HTMLButtonElement;
  }[];
  #choice: Choice | null = null;

  constructor(root: HTMLElement, data: GameData, goals: readonly Goal[], hooks: Hooks) {
    this.#data = data;
    this.#root = root;
    const { sideM } = data.town.map;
    root.innerHTML = `<div class="above"><img src="${picture}" alt="The town from above" decoding="async" /><svg viewBox="0 0 ${String(sideM)} ${String(sideM)}" aria-hidden="true"><polyline class="edge"/><polyline stroke="${wayColour(data)}"/></svg></div>
      <div class="goals"><h2></h2><p></p><ul></ul>
      <div class="acts pick"><button class="skip">Fast travel</button><button class="drive">Drive there</button></div>
      <div class="acts"><button class="shows"></button><button class="shut">Close</button></div></div>`;
    const on = (sel: string, does: () => void): void => {
      root.querySelector(sel)?.addEventListener('click', does);
    };
    on('.skip', () => this.#choice?.skip());
    on('.drive', () => this.#choice?.drive());
    on('.shows', hooks.shows);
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
        hooks.go(goal.id);
      });
      const guide = document.createElement('button');
      guide.className = 'guide-to';
      guide.textContent = 'GPS';
      guide.setAttribute('aria-label', `GPS to ${goal.name}`);
      guide.addEventListener('click', () => {
        hooks.guide(goal.id);
      });
      const li = document.createElement('li');
      li.append(button, guide);
      list.append(li);
      return { goal, dot, go: button, guide };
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

  /** Says on its button what the GPS shows. */
  says(text: string): void {
    (this.#root.querySelector('.shows') as HTMLElement).textContent = text;
  }

  /**
   * Brings it up to date, and returns the first place they can go. With a `choice` it's about one place, the one they're off
   * to, and whether they'll drive or skip the trip.
   */
  draw(
    { x, z, yaw, been, shut, to, way }: Here,
    name = '',
    choice: Choice | null = null,
  ): HTMLButtonElement | null {
    this.#choice = choice;
    this.#root.classList.toggle('choosing', choice !== null);
    const set = (sel: string, text: string): void => {
      (this.#root.querySelector(sel) as HTMLElement).textContent = text;
    };
    set('h2', choice ? name : this.#data.town.name);
    set(
      'p',
      choice
        ? "You've been there before, so you can skip the drive."
        : 'Drive somewhere once, and then you can jump to it from here. The GPS shows the way to any of them.',
    );
    const { minX, minZ } = this.#data.town.map;
    // Every other metre or so is plenty from up here.
    const line = way
      .filter((_, i) => i % 4 === 0 || i === way.length - 1)
      .map((p) => `${(p.x - minX).toFixed(1)},${(p.z - minZ).toFixed(1)}`)
      .join(' ');
    for (const el of this.#root.querySelectorAll('polyline')) el.setAttribute('points', line);
    this.#put(this.#you, { x, z });
    this.#you.style.rotate = `${String(yaw)}rad`;
    for (const { goal, dot, go, guide } of this.#places) {
      const closed = shut && pastDrift(this.#data.town, goal.id);
      const known = been.includes(goal.id) && !closed;
      dot.classList.toggle('to', goal.id === to);
      guide.disabled = closed;
      guide.setAttribute('aria-pressed', String(goal.id === to));
      dot.classList.toggle('known', known);
      go.disabled = !known;
    }
    if (choice) return this.#root.querySelector('.drive');
    return this.#places.find((p) => !p.go.disabled)?.go ?? null;
  }

  /** One step from the button a controller has picked: down the places or across to the GPS for one, and on to what's under them. */
  step(from: HTMLElement | null, way: 'up' | 'down' | 'left' | 'right'): HTMLElement | null {
    const rows: HTMLElement[][] = [];
    if (this.#choice) rows.push(this.#acts('.pick'));
    else for (const { go, guide } of this.#places) rows.push([go, guide]);
    rows.push(this.#acts('.acts:not(.pick)'));
    const can = rows
      .map((row) => row.filter((el) => !(el as HTMLButtonElement).disabled))
      .filter((row) => row.length);
    const at = can.findIndex((row) => from !== null && row.includes(from));
    if (at < 0 || !from) return can[0]?.[0] ?? null;
    const row = can[at] as HTMLElement[];
    const n = row.indexOf(from);
    if (way === 'left' || way === 'right') return row[n + (way === 'right' ? 1 : -1)] ?? from;
    const next = can[at + (way === 'down' ? 1 : -1)];
    // On down the same side of the list.
    const right = from.classList.contains('guide-to');
    return next ? ((right ? next.at(-1) : next[0]) ?? from) : from;
  }

  #acts(sel: string): HTMLElement[] {
    return [...this.#root.querySelectorAll<HTMLElement>(`${sel} button`)];
  }

  #put(el: HTMLElement, { x, z }: { x: number; z: number }): void {
    const { minX, minZ, sideM } = this.#data.town.map;
    el.style.left = `${(((x - minX) / sideM) * 100).toFixed(2)}%`;
    el.style.top = `${(((z - minZ) / sideM) * 100).toFixed(2)}%`;
  }
}
