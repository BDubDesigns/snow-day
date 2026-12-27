import { affordable, hourOf, lastNight, madeToday, type Offer, wares } from '../core/career';
import { walkLegs } from '../core/ground';
import { houseOf } from '../core/house';
import type { Box, GameData, Hour, ShovelId, Yard } from '../data';
import type { Desk } from './desk';
import { wallOf } from './yardProps';

const HOURS: Record<Hour, { name: string; icon: string }> = {
  morning: {
    name: 'Morning',
    icon: '<path d="M3 18h18M7.5 18a4.5 4.5 0 0 1 9 0"/><path d="M12 10V7M5.8 12.2L4 10.4M18.2 12.2l1.8-1.8"/>',
  },
  midday: {
    name: 'Midday',
    icon: '<circle cx="12" cy="12" r="4.3"/><path d="M12 4.6V2.4M12 21.6v-2.2M4.6 12H2.4M21.6 12h-2.2M6.8 6.8L5.2 5.2M18.8 18.8l-1.6-1.6M6.8 17.2l-1.6 1.6M18.8 5.2l-1.6 1.6"/>',
  },
  afternoon: {
    name: 'Afternoon',
    icon: '<circle cx="12" cy="11" r="4.3"/><path d="M3 19.5h18M12 3.6V2M4.8 11H3.2M20.8 11h-1.6M6.9 5.9L5.8 4.8M17.1 5.9l1.1-1.1"/>',
  },
  evening: {
    name: 'Evening',
    icon: '<path d="M19.5 14.6A8.2 8.2 0 1 1 9.6 4.4a6.6 6.6 0 0 0 9.9 10.2z"/>',
  },
};

const icon = (d: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

/** What to call a shovel in a sentence. */
export const toolName = (data: GameData, id: ShovelId): string =>
  data.tools.shovels[id].name.toLowerCase();

export const dollars = (n: number): string => `$${n.toLocaleString('en-US')}`;

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
/** Any text that goes into markup. The data is ours, and this keeps an ampersand in a name harmless. */
const plain = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${String(c.charCodeAt(0))};`);

/**
 * The yard from above with the walk to clear marked out, drawn from the same floor plan the rules use.
 * They're all to one scale, so a long walk looks long.
 */
function plan(yard: Yard, paved: { path: number }): string {
  const rect = ({ x, z, w, d }: Omit<Box, 'h'>, rest: string, out = 0): string =>
    `<rect x="${(x - w / 2 - out).toFixed(2)}" y="${(z - d / 2 - out).toFixed(2)}" width="${(w + out * 2).toFixed(2)}" height="${(d + out * 2).toFixed(2)}" ${rest}/>`;
  const { boxes, driveway, sidewalk, posts } = yard;
  const wall = hex(wallOf(yard.style));
  const walk = walkLegs(yard);
  // Snow lies on every roof, so a house is a white one with its walls showing round the edge.
  const roof = (b: Box): string =>
    rect(b, `rx=".5" fill="${wall}"`, 0.25) +
    rect(b, 'rx=".35" fill="#fbfdff"', -0.3) +
    `<path d="M${(b.x - b.w / 2 + 0.3).toFixed(2)} ${b.z.toFixed(2)}h${(b.w - 0.6).toFixed(2)}" stroke="#c3cfef" stroke-width=".3"/>`;
  return `<svg viewBox="-12 -7.4 24 17" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <rect x="-40" y="-30" width="80" height="60" fill="#e9f0fb"/>
    <rect x="-40" y="9.3" width="80" height="30" fill="#aab4c4"/>
    ${sidewalk ? rect(sidewalk, 'fill="#cfd3d6"') : ''}
    ${rect(driveway, 'fill="#dbe4f2"')}
    ${roof(boxes.house)}${boxes.garage ? roof(boxes.garage) : ''}
    ${rect(boxes.car, 'rx=".5" fill="#fbfdff" stroke="#9fb1cf" stroke-width=".25"')}
    ${walk.map((l) => rect(l, 'fill="#f26a1b"', 0.22)).join('')}
    ${walk.map((l) => rect(l, `fill="${hex(paved.path)}"`)).join('')}
    ${posts
      .filter((p) => p.kind === 'pine')
      .map(
        ({ x, z, h }) =>
          `<circle cx="${x}" cy="${z}" r="${(h * 0.2).toFixed(2)}" fill="#3d6a53"/><circle cx="${x - 0.15}" cy="${z - 0.2}" r="${(h * 0.12).toFixed(2)}" fill="#fbfdff"/>`,
      )
      .join('')}</svg>`;
}

/** Between jobs in Career: how the day's going, who's waiting, and bed. */
export class JobBoard {
  readonly #data: GameData;
  readonly #root: HTMLElement;
  readonly #hooks: { take: (offer: Offer) => void; bed: () => void; over: () => void };
  #calls: HTMLButtonElement[] = [];

  constructor(
    root: HTMLElement,
    data: GameData,
    hooks: {
      take: (offer: Offer) => void;
      shop: () => void;
      bed: () => void;
      over: () => void;
      back: () => void;
    },
  ) {
    this.#data = data;
    this.#root = root;
    this.#hooks = hooks;
    root.innerHTML = `<header><h2></h2><ol class="day"></ol><p class="purse"><b></b><small>saved</small></p></header>
      <p class="news"></p>
      <div class="calls"></div>
      <footer><button class="out">Main screen</button><button class="over">Start over</button><button class="door"></button><button class="bed">Go to sleep</button></footer>`;
    const on = (sel: string, does: () => void): void => {
      root.querySelector(sel)?.addEventListener('click', does);
    };
    on('.out', hooks.back);
    on('.over', hooks.over);
    on('.door', hooks.shop);
    on('.bed', hooks.bed);
  }

  /** Brings it up to date. Returns the button to have ready: a neighbor, or bed once there are none. */
  draw(desk: Desk): HTMLButtonElement {
    const { career } = desk;
    const { parts, neighbors } = this.#data.career;
    const set = (sel: string, text: string): void => {
      (this.#root.querySelector(sel) as HTMLElement).textContent = text;
    };
    set('h2', `Day ${String(career.day)}`);
    set('.purse b', dollars(career.money));
    (this.#root.querySelector('.day') as HTMLElement).innerHTML = [...parts, 'evening' as const]
      .map((part, i) => {
        const did = career.worked[i];
        const now = i === career.worked.length;
        const { name, icon: drawn } = HOURS[part];
        const who = did && neighbors.find((n) => n.id === did.neighbor)?.name;
        const said = did ? `<b>${dollars(did.paid)}</b>` : name;
        const title = did
          ? `${name}: ${plain(who ?? '')}, ${String(did.percent)}% done, ${dollars(did.paid)}`
          : name;
        return `<li class="${did ? 'did' : now ? 'now' : 'later'}"${now ? ' aria-current="step"' : ''} aria-label="${title}">${icon(drawn)}<span>${said}</span></li>`;
      })
      .join('');
    const waiting = desk.offers();
    const { storm } = lastNight(this.#data, career);
    set(
      '.news',
      waiting.length
        ? `${storm.name} last night. ${waiting.length > 1 ? 'Who gets their walk cleared next?' : 'One neighbor called.'}`
        : `That's ${String(parts.length)} jobs and ${dollars(madeToday(career))} today. Get some rest, there's more snow coming.`,
    );
    const calls = this.#root.querySelector('.calls') as HTMLElement;
    calls.innerHTML = '';
    this.#calls = waiting.map((offer) => {
      const { neighbor, pays } = offer;
      const { yard = this.#data.yard } = houseOf(this.#data, neighbor.house);
      const el = document.createElement('button');
      el.className = 'call';
      el.innerHTML = `${plan(yard, this.#data.look.ground)}<b>${plain(neighbor.name)}</b><i>${dollars(pays)}</i><small>${plain(neighbor.says)}</small>`;
      el.addEventListener('click', () => {
        this.#hooks.take(offer);
      });
      calls.append(el);
      return el;
    });
    // The shop is there from the first morning, to save up for, and says so once they can buy something.
    const can = affordable(this.#data, career);
    const door = this.#root.querySelector('.door') as HTMLElement;
    door.hidden = wares(this.#data, career).length === 0;
    door.textContent = can
      ? `Shop: ${toolName(this.#data, can.tool)}, ${dollars(can.price)}`
      : 'Shop';
    door.classList.toggle('can', can !== undefined);
    const bed = this.#root.querySelector('.bed') as HTMLButtonElement;
    bed.classList.toggle('due', hourOf(this.#data, career) === 'evening');
    (this.#root.querySelector('.over') as HTMLElement).hidden = desk.fresh && career.money === 0;
    return this.#calls[0] ?? bed;
  }

  /** Puts some news up instead of the weather, until it's next drawn. */
  tell(news: string): void {
    (this.#root.querySelector('.news') as HTMLElement).textContent = news;
  }

  /** 1 and up choose a neighbor straight off. */
  key(e: KeyboardEvent): void {
    if (/^Digit\d$/.test(e.code)) this.#calls[Number(e.code.slice(5)) - 1]?.click();
  }
}

/** The night between two days: what this one came to, and what's on the way. */
export class NightScreen {
  readonly #data: GameData;
  readonly #root: HTMLElement;
  readonly #wake: HTMLButtonElement;

  constructor(root: HTMLElement, data: GameData, wake: () => void) {
    this.#data = data;
    this.#root = root;
    root.innerHTML = `<div><h2></h2><ul></ul><p></p><button class="wake">Wake up</button></div>`;
    this.#wake = root.querySelector('.wake') as HTMLButtonElement;
    this.#wake.addEventListener('click', wake);
  }

  /** Puts them to bed, and says how the day went. */
  draw(desk: Desk): HTMLButtonElement {
    const { day, worked, money } = desk.career;
    const made = madeToday(desk.career);
    desk.sleep();
    const { storm } = lastNight(this.#data, desk.career);
    (this.#root.querySelector('h2') as HTMLElement).textContent = `Day ${String(day)} is done`;
    const line = (what: string, how: string, sum: string): string =>
      `<li><span>${what}</span><small>${how}</small><b>${sum}</b></li>`;
    (this.#root.querySelector('ul') as HTMLElement).innerHTML = [
      ...worked.map(({ neighbor, percent, paid }) => {
        const name = this.#data.career.neighbors.find((n) => n.id === neighbor)?.name ?? '';
        return line(
          plain(name),
          percent >= 100 ? 'All clear' : `${String(percent)}% done`,
          dollars(paid),
        );
      }),
      line(worked.length ? 'Today' : 'A day off', '', dollars(made)),
    ].join('');
    (this.#root.querySelector('p') as HTMLElement).textContent =
      `${dollars(money)} saved. It's snowing again: ${storm.snowName}, by the look of it.`;
    return this.#wake;
  }
}
