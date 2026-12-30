import type { House, Route, Storm, StormId } from '../data';

/** A ruler stood in the snow: how deep it is, and what sort, at a glance. */
function ruler(storm: Storm, usualM: number): string {
  const depth = storm.snow.depthM ?? usualM;
  const ground = 70;
  // Drawn to one scale, so the deep one towers over the rest.
  const top = ground - depth * 150;
  const n = (v: number): string => v.toFixed(1);
  const { fresh = 0xf4f7ff, deep = 0x7fa3dc } = storm.look.snow ?? {};
  const sky = storm.look.sky?.middle ?? 0x9cc6ea;
  const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
  const lumps = {
    fresh: `M0 ${n(top + 3)}C16 ${n(top - 2)} 28 ${n(top + 4)} 44 ${n(top)}S74 ${n(top + 3)} 96 ${n(top - 1)}`,
    powder: `M0 ${n(top + 4)}C10 ${n(top - 4)} 22 ${n(top - 3)} 34 ${n(top + 2)}S54 ${n(top + 5)} 66 ${n(top - 1)}S86 ${n(top - 3)} 96 ${n(top + 3)}`,
    deep: `M0 ${n(top + 2)}C22 ${n(top - 5)} 38 ${n(top - 1)} 52 ${n(top + 1)}S80 ${n(top - 5)} 96 ${n(top + 1)}`,
    wet: `M0 ${n(top + 2)}L14 ${n(top + 1)}L20 ${n(top - 5)}L31 ${n(top - 3)}L36 ${n(top + 2)}L62 ${n(top)}L69 ${n(top - 6)}L83 ${n(top - 4)}L88 ${n(top + 1)}L96 ${n(top + 2)}`,
  }[storm.id];
  const bits = {
    fresh: [
      [18, 14, 1.8],
      [70, 9, 1.8],
      [84, 26, 1.8],
      [30, 32, 1.8],
    ],
    powder: [
      [12, 20, 1],
      [26, 9, 1.2],
      [33, 30, 1],
      [66, 24, 1.1],
      [76, 8, 1],
      [88, 31, 1.2],
      [60, 38, 0.9],
      [18, 38, 1],
    ],
    deep: [
      [12, 7, 2.6],
      [32, 10, 2.2],
      [68, 6, 2.6],
      [87, 11, 2.3],
    ],
    wet: [
      [22, 16, 3],
      [78, 22, 3.2],
    ],
  }[storm.id]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`)
    .join('');
  const marks = Array.from({ length: 11 }, (_, i) => {
    const y = ground - 5 - i * 5.6;
    return `<path d="M43 ${n(y)}h${i % 3 ? 4 : 7}"/>`;
  }).join('');
  return `<svg viewBox="0 0 96 76" aria-hidden="true">
    <rect width="96" height="76" fill="${hex(sky)}"/>${bits}
    <rect x="43" y="4" width="10" height="70" rx="1.5" fill="#f26a1b"/><g stroke="#fff" stroke-width="1.6">${marks}</g>
    <path d="${lumps}V72H0Z" fill="${hex(fresh)}" fill-opacity=".93"/><path d="${lumps}" fill="none" stroke="${hex(deep)}" stroke-width="1.6" stroke-opacity=".7"/>
    <rect y="${ground}" width="96" height="6" fill="#8d8b86"/></svg>`;
}

/** What they chose this morning. */
export interface Morning {
  storm: StormId;
  icy: boolean;
  /** Nobody's plowed the roads, and the truck's out front with a blade on it. */
  plow: boolean;
  house: string;
  /** The road they're to plow, in place of a yard to clear. */
  route?: string;
}

/** The cards for what fell overnight. One tap on a card and you're in it. */
export class StormPicker {
  readonly #cards: { id: StormId; el: HTMLButtonElement }[];
  /** The rows a controller steps up and down through: what fell, which house, each switch, and the way back. */
  readonly #rows: () => HTMLElement[][];
  readonly #show: () => void;
  #together = false;
  /** The card they were last on, to come back to from the row below. */
  #lastCard: HTMLElement | null = null;
  /** Whether there's to be ice under the snow. */
  icy: boolean;
  plow: boolean;
  house: string;
  /** The road to plow, if that's what they're off to do. */
  route: string | undefined;

  constructor(
    root: HTMLElement,
    storms: readonly Storm[],
    houses: readonly House[],
    routes: readonly Route[],
    usualM: number,
    last: Pick<Morning, 'icy' | 'plow' | 'house' | 'route'>,
    pick: (morning: Morning) => void,
  ) {
    this.icy = last.icy;
    this.plow = last.plow;
    this.house = (houses.find((h) => h.id === last.house) ?? houses[0])?.id ?? '';
    this.route = routes.find((r) => r.id === last.route)?.id;
    root.innerHTML = `<h2>It snowed all night. What fell?</h2><div class="cards">${storms
      .map(
        (s) =>
          `<button class="card">${ruler(s, usualM)}<b>${s.name}</b><small>${s.says}</small></button>`,
      )
      .join(
        '',
      )}</div><div class="extras"><div class="which" role="group" aria-label="Which house">${houses
      .map((h) => `<button>${h.name}</button>`)
      .join(
        '',
      )}</div><button class="switch ice" role="switch">Icy patch<i></i></button><button class="switch plow" role="switch">Plow the roads<i></i></button><div class="which roads" role="group" aria-label="Or a road job"><span>Road job</span><button>None</button>${routes
      .map((r) => `<button>${r.pick}</button>`)
      .join('')}</div></div>`;
    const cards = [...root.querySelectorAll<HTMLButtonElement>('.card')];
    this.#cards = storms.map((s, i) => ({ id: s.id, el: cards[i] as HTMLButtonElement }));
    for (const { id, el } of this.#cards)
      el.addEventListener('click', () => {
        const { icy, plow, house, route } = this;
        // On the road there's no walk to be icy, and the town has plowed all the others.
        if (route === undefined || this.#together) pick({ storm: id, icy, plow, house });
        else pick({ storm: id, icy: false, plow: false, house, route });
      });
    const ice = root.querySelector('.switch.ice') as HTMLButtonElement;
    const plow = root.querySelector('.switch.plow') as HTMLButtonElement;
    const places = root.querySelector('.which') as HTMLElement;
    const jobs = root.querySelector('.roads') as HTMLElement;
    // The first of them is none at all.
    const roads = [...jobs.querySelectorAll('button')];
    const roadOf = (i: number): string | undefined => routes[i - 1]?.id;
    const show = (): void => {
      ice.setAttribute('aria-checked', String(this.icy));
      plow.setAttribute('aria-checked', String(this.plow));
      // With a road to plow, there's no yard to pick, nor anything about one.
      const route = this.#together ? undefined : this.route;
      roads.forEach((el, i) => {
        el.setAttribute('aria-pressed', String(roadOf(i) === route));
      });
      jobs.hidden = this.#together;
      ice.hidden = places.hidden = route !== undefined;
      plow.hidden = this.#together || route !== undefined;
      which.forEach((el, i) => {
        el.setAttribute('aria-pressed', String(houses[i]?.id === this.house));
      });
    };
    const which = [...places.querySelectorAll('button')];
    which.forEach((el, i) => {
      el.addEventListener('click', () => {
        this.house = houses[i]?.id ?? this.house;
        show();
      });
    });
    this.#rows = () => {
      const rest = [...root.querySelectorAll<HTMLElement>('button')].filter(
        (el) =>
          !el.hidden &&
          !cards.includes(el as HTMLButtonElement) &&
          !which.includes(el as HTMLButtonElement) &&
          !roads.includes(el as HTMLButtonElement),
      );
      const [switches, others] = [true, false].map((on) =>
        rest.filter((el) => el.classList.contains('switch') === on).map((el) => [el]),
      );
      return [
        cards,
        ...(places.hidden ? [] : [which]),
        ...(switches ?? []),
        ...(jobs.hidden ? [] : [roads]),
        ...(others ?? []),
      ];
    };
    roads.forEach((el, i) => {
      el.addEventListener('click', () => {
        this.route = roadOf(i);
        show();
      });
    });
    ice.addEventListener('click', () => {
      this.icy = !this.icy;
      show();
    });
    plow.addEventListener('click', () => {
      this.plow = !this.plow;
      show();
    });
    this.#show = show;
    show();
  }

  /** Two are to share the yard. The town's shut then, so there are no roads to plow. */
  set together(v: boolean) {
    this.#together = v;
    this.#show();
  }

  /** The card for the storm they had last, or the first one. */
  ready(id: string): HTMLButtonElement {
    const card = this.#cards.find((c) => c.id === id) ?? this.#cards[0];
    return (card as { el: HTMLButtonElement }).el;
  }

  /**
   * A step with a controller or the arrow keys, and what that lands on. Up and down go from one row to the
   * next, whatever they're on in it, and left and right only ever move along the row they're in.
   */
  step(from: HTMLElement | null, way: 'up' | 'down' | 'left' | 'right'): HTMLElement | null {
    const rows = this.#rows();
    const row = Math.max(
      0,
      rows.findIndex((r) => from !== null && r.includes(from)),
    );
    const here = rows[row] ?? [];
    if (row === 0) this.#lastCard = from;
    if (way === 'left' || way === 'right') {
      // The switch goes the way it slides.
      if (from?.role === 'switch' && (from.ariaChecked === 'true') !== (way === 'right'))
        from.click();
      const next = here[here.indexOf(from as HTMLElement) + (way === 'right' ? 1 : -1)];
      // Only one house can be chosen, so moving onto it chooses it. A card starts the job, so that waits for a press.
      if (next?.ariaPressed) next.click();
      return next ?? from;
    }
    const to = rows[row + (way === 'down' ? 1 : -1)];
    if (!to) return from;
    // Into the row where they left off: the card they were on, or the house that's chosen.
    const chosen = to.find((el) => el === this.#lastCard || el.ariaPressed === 'true');
    return chosen ?? to[0] ?? from;
  }

  /** 1 to 4 choose a card straight off. */
  key(e: KeyboardEvent): void {
    if (/^Digit\d$/.test(e.code)) this.#cards[Number(e.code.slice(5)) - 1]?.el.click();
  }
}
