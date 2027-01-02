import { type Goal, whoseIs } from '../../core/places';
import { pastDrift } from '../../core/town';
import type { GameData } from '../../data';
import type { Marks } from '../jobBoard';
import { wayColours } from './navMap';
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
  /** Where the work is, and the way there. */
  to: string | null;
  way: readonly Spot[];
  /** The same for somewhere they've picked themselves, or are only asking about. */
  own: string | null;
  ownWay: readonly Spot[];
  /** In Career, so houses go by whose they are. */
  who: boolean;
  /** The job they've taken, for as long as it's to do: where that is, and who's waiting. */
  job: ({ at: string; name: string } & Marks) | null;
}

interface Spot {
  x: number;
  z: number;
}

/** What they can say about a trip they've made before. */
interface Choice {
  /** Where to. */
  id: string;
  drive: () => void;
  skip: () => void;
  /** Which of those is ready to press. */
  first: 'drive' | 'skip';
  /** They were only looking, so they can close the map on it. */
  closes?: boolean;
}

interface Hooks {
  /** They've picked somewhere. */
  pick: (id: string) => void;
}

/** The town from above, and everywhere in it. The GPS will take them to any of it, and once they've been they can skip the drive. */
export class TownMap {
  readonly #data: GameData;
  readonly #you: HTMLElement;
  readonly #root: HTMLElement;
  readonly #places: {
    goal: Goal;
    dot: HTMLElement;
    go: HTMLButtonElement;
    name: HTMLElement;
    /** Whose it is, and what kind of a place. */
    whose: string | null;
  }[];
  /** Who's waiting, by where the job is. */
  readonly #waits: HTMLElement;
  #choice: Choice | null = null;

  constructor(root: HTMLElement, data: GameData, goals: readonly Goal[], hooks: Hooks) {
    this.#data = data;
    this.#root = root;
    const { sideM } = data.town.map;
    this.#paint(true);
    root.innerHTML = `<div class="above"><div class="town"><img src="${picture}" alt="The town from above" decoding="async" /><svg viewBox="0 0 ${String(sideM)} ${String(sideM)}" aria-hidden="true"><polyline class="own edge"/><polyline class="edge"/><polyline class="own"/><polyline/></svg></div></div>
      <div class="goals"><h2></h2><p></p><ul></ul>
      <div class="acts pick"><button class="skip">Fast travel</button><button class="drive">Drive there</button></div>
      <div class="acts"><button class="shut">Close</button></div></div>`;
    const on = (sel: string, does: () => void): void => {
      root.querySelector(sel)?.addEventListener('click', does);
    };
    on('.skip', () => this.#choice?.skip());
    on('.drive', () => this.#choice?.drive());
    const above = root.querySelector('.town') as HTMLElement;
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
        hooks.pick(goal.id);
      });
      const li = document.createElement('li');
      li.append(button);
      list.append(li);
      return { goal, dot, go: button, name, whose: whoseIs(data, goal.id) };
    });
    // What the road's called, for the one with its name over a gate.
    for (const { name, x, z, d } of data.town.grounds) {
      const label = document.createElement('em');
      label.textContent = name;
      this.#put(label, { x, z: z + d * 0.2 });
      above.append(label);
    }
    this.#waits = document.createElement('em');
    this.#waits.className = 'waits';
    above.append(this.#waits);
    this.#you = document.createElement('b');
    this.#you.setAttribute('aria-label', 'You');
    above.append(this.#you);
  }

  /**
   * Brings it up to date, and returns the first place they can go. With a `choice` it's about one place, the one they're off
   * to, and whether they'll drive or skip the trip.
   */
  draw(
    { x, z, yaw, been, shut, to, way, own, ownWay, who, job }: Here,
    name = '',
    choice: Choice | null = null,
  ): HTMLButtonElement | null {
    this.#choice = choice;
    this.#paint(job?.mission ?? true);
    this.#root.classList.toggle('choosing', choice !== null);
    this.#root.classList.toggle('closes', choice?.closes === true);
    const set = (sel: string, text: string): void => {
      (this.#root.querySelector(sel) as HTMLElement).textContent = text;
    };
    set('h2', choice ? name : this.#data.town.name);
    set(
      'p',
      choice
        ? "You've been there before, so you can skip the drive."
        : "Pick a place. You can skip the drive once you've been.",
    );
    const { minX, minZ } = this.#data.town.map;
    // Every other metre or so is plenty from up here.
    const points = (along: readonly Spot[]): string =>
      along
        .filter((_, i) => i % 4 === 0 || i === along.length - 1)
        .map((p) => `${(p.x - minX).toFixed(1)},${(p.z - minZ).toFixed(1)}`)
        .join(' ');
    for (const el of this.#root.querySelectorAll('polyline'))
      el.setAttribute('points', points(el.classList.contains('own') ? ownWay : way));
    this.#put(this.#you, { x, z });
    this.#near(choice ? [{ x, z }, ...(choice.id === to ? way : ownWay)] : []);
    this.#you.style.rotate = `${String(yaw)}rad`;
    const theirs = this.#places.find((p) => p.goal.id === job?.at);
    for (const { goal, dot, go, name: label, whose } of this.#places) {
      const closed = shut && pastDrift(this.#data.town, goal.id);
      const known = been.includes(goal.id) && !closed;
      const works = goal.id === to || goal.id === job?.at;
      for (const el of [dot, go]) {
        el.classList.toggle('job', works);
        el.classList.toggle('own', !works && goal.id === own);
        el.classList.toggle('known', known);
      }
      go.disabled = closed;
      const called = (who && whose) || goal.name;
      const kind = called === goal.name ? '' : goal.name;
      label.replaceChildren(called);
      if (kind) label.append(Object.assign(document.createElement('small'), { textContent: kind }));
    }
    // A road to clear has no number, so that's by where the work starts.
    const at = theirs?.goal ?? (job ? way.at(-1) : undefined);
    this.#waits.hidden = !at;
    if (at && job) {
      const tag = (is: string, textContent: string): HTMLElement =>
        Object.assign(document.createElement('small'), { className: is, textContent });
      this.#waits.replaceChildren(
        job.name,
        ...(job.mission ? [tag('mission', 'Mission')] : []),
        ...(job.double ? [tag('gold', '\u2605 Double pay')] : []),
      );
      this.#put(this.#waits, at);
      this.#waits.classList.toggle('over', parseFloat(this.#waits.style.top) > 82);
      this.#waits.style.left = `clamp(46px, ${this.#waits.style.left}, calc(100% - 46px))`;
    }
    if (choice) return this.#root.querySelector(`.${choice.first}`);
    return (theirs ?? this.#places.find((p) => !p.go.disabled))?.go ?? null;
  }

  /** The ways on it are the colours they are on the road. */
  #paint(mission: boolean): void {
    const { job, own } = wayColours(this.#data, mission);
    this.#root.style.setProperty('--job', job);
    this.#root.style.setProperty('--own', own);
    this.#root.classList.toggle('regular', job !== wayColours(this.#data, true).job);
  }

  /** One step from the button a controller has picked: down the places, and on to what's under them. */
  step(from: HTMLElement | null, way: 'up' | 'down' | 'left' | 'right'): HTMLElement | null {
    const rows: HTMLElement[][] = [];
    if (this.#choice) rows.push(this.#acts('.pick'));
    else for (const { go } of this.#places) rows.push([go]);
    rows.push(this.#acts('.acts:not(.pick)'));
    const can = rows
      .map((row) => row.filter((el) => !(el as HTMLButtonElement).disabled))
      .filter((row) => row.length);
    const at = can.findIndex((row) => from !== null && row.includes(from));
    if (at < 0 || !from) return can[0]?.[0] ?? null;
    const row = can[at] as HTMLElement[];
    const n = row.indexOf(from);
    if (way === 'left' || way === 'right') return row[n + (way === 'right' ? 1 : -1)] ?? from;
    return can[at + (way === 'down' ? 1 : -1)]?.[0] ?? from;
  }

  #acts(sel: string): HTMLElement[] {
    return [...this.#root.querySelectorAll<HTMLElement>(`${sel} button`)];
  }

  /** Goes in close on all of these, so a short trip's more than a speck on it. With none of them it's the whole town. */
  #near(spots: readonly { x: number; z: number }[]): void {
    const { minX, minZ, sideM } = this.#data.town.map;
    const town = this.#root.querySelector('.town') as HTMLElement;
    const across = spots.map((p) => (p.x - minX) / sideM);
    const down = spots.map((p) => (p.z - minZ) / sideM);
    const [from, to] = [Math.min, Math.max].map((of) => [of(...across), of(...down)]) as [
      [number, number],
      [number, number],
    ];
    const wide = Math.max(to[0] - from[0], to[1] - from[1]);
    // Any closer and the picture's only a blur.
    const times = spots.length ? Math.min(4, Math.max(1, 0.62 / wide)) : 1;
    const start = (n: 0 | 1): string => {
      const middle = spots.length ? ((from[n] + to[n]) / 2) * times - 0.5 : 0;
      return `${(-100 * Math.min(times - 1, Math.max(0, middle))).toFixed(1)}%`;
    };
    town.style.width = town.style.height = `${(times * 100).toFixed(1)}%`;
    [town.style.left, town.style.top] = [start(0), start(1)];
  }

  #put(el: HTMLElement, { x, z }: { x: number; z: number }): void {
    const { minX, minZ, sideM } = this.#data.town.map;
    el.style.left = `${(((x - minX) / sideM) * 100).toFixed(2)}%`;
    el.style.top = `${(((z - minZ) / sideM) * 100).toFixed(2)}%`;
  }
}
