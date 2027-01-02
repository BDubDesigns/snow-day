import {
  affordable,
  type Career,
  gearWanted,
  goldSpot,
  hourOf,
  icyToday,
  lastNight,
  madeOn,
  madeToday,
  missed,
  missionsOn,
  type Offer,
  rideFor,
  rideInReach,
  soldBy,
  type Spent,
  urgentOn,
} from '../core/career';
import { faceOf } from '../core/buttons';
import { drives, extrasFor, leavesAny, leftHome, needsFor, toStow } from '../core/garage';
import { isToy, toyIds } from '../core/belt';
import type { GameData, Hour, ToyId, WareId } from '../data';
import { cardPicture, pictureOf } from './cardPictures';
import { type GoldCard, goldCard } from './goldCard';
import type { Desk } from './desk';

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

/** What something from the shop is called. */
export const wareName = (data: GameData, id: WareId): string =>
  isToy(id)
    ? data.toys[id].name
    : id === 'brush'
      ? data.tools.brush.name
      : id === 'salt'
        ? data.ice.salt.name
        : id === 'snowshoes'
          ? 'Snowshoes'
          : data.tools.shovels[id].name;

/** The same in the middle of a sentence. */
/** What the board's button for the store says. */
export const toStore = ({ been }: Pick<Career, 'been'>): string =>
  been.includes('store') ? 'Visit the store' : 'Drive to the store';

export const toolName = (data: GameData, id: WareId): string => wareName(data, id).toLowerCase();

export const dollars = (n: number): string =>
  `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US')}`;

/** What a job used up, as "$3 of ice melt, $5 of gas and 22 firecrackers". Nothing for nothing. */
export function usedUp(data: GameData, spent: Spent = {}): string {
  const { melt, gas } = spent;
  const all = [
    ...(melt ? [`${dollars(melt)} of ice melt`] : []),
    ...(gas ? [`${dollars(gas)} of gas`] : []),
    ...toyIds.flatMap((t) => (spent[t] ? [some(data, t, spent[t])] : [])),
  ];
  const last = all.pop() ?? '';
  return all.length ? `${all.join(', ')} and ${last}` : last;
}

/** So many of a toy: "1 firecracker", "22 firecrackers". */
export function some(data: GameData, toy: ToyId, n: number): string {
  const name = toolName(data, toy);
  return `${n.toLocaleString('en-US')} ${n === 1 ? name.replace(/s$/, '') : name}`;
}

/** Any text that goes into markup. The data is ours, and this keeps an ampersand in a name harmless. */
const plain = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${String(c.charCodeAt(0))};`);

/** A neighbor's name in the middle of a sentence. */
export const inWords = (name: string): string =>
  name.startsWith('Town hall') ? `the t${name.slice(1)}` : name.replace(/^The /, 'the ');

/** The same at the start of one. On a card or a map it goes by its name alone. */
export const atStart = (name: string): string =>
  name.startsWith('Town hall') ? `The t${name.slice(1)}` : name;

/** "Mrs. Alder's", "The Hallorans\u2019" and "The town hall's". */
export const ofName = (name: string): string =>
  `${atStart(name)}${name.endsWith('s') ? '\u2019' : "'s"}`;

/** "Mrs. Alder's mission". */
export const missionOf = (name: string): string => `${ofName(name)} mission`;

/** Till when a job can wait, as somebody would say it, or nothing if that's all day. */
export const dueBy = (data: GameData, { by }: Pick<Offer, 'by'>): string =>
  by === 'morning' || by === 'midday' ? data.career.dueBy[by] : '';

/** How a job's marked, on the board, the clipboard and the map: green for a mission, and gold for one that pays double. */
export interface Marks {
  mission: boolean;
  double: boolean;
}
export const marksOf = ({ story, double }: Pick<Offer, 'story' | 'double'>): Marks => ({
  mission: story,
  double: double !== null,
});

/** Why a job pays double, to go after how much that is: "double for your first time". Nothing if it doesn't. */
export function whyDouble(data: GameData, offer: Pick<Offer, 'double' | 'by'>): string {
  if (!offer.double) return '';
  return offer.double === 'rush'
    ? `double for doing it by ${dueBy(data, offer)}`
    : 'double for your first time';
}

/** What an offer comes to, for where there's little room: "$50", "$300 off" or "$300 back". */
export const payShort = ({ pays, off, back }: Pick<Offer, 'pays' | 'off' | 'back'>): string =>
  `${dollars(pays)}${off ? ' off' : back ? ' back' : ''}`;

/** The same in words: "$50", "$300 off the old pickup" from whoever's selling that, or "$300 back on" it once it's theirs. */
export function payWords(data: GameData, offer: Pick<Offer, 'pays' | 'off' | 'back'>): string {
  const ride = offer.off ?? offer.back;
  const what = ride && data.vehicles[ride].name.toLowerCase();
  return `${payShort(offer)}${what ? ` ${offer.off ? 'the' : 'on the'} ${what}` : ''}`;
}

/** Between jobs in Career: how the day's going, who's waiting, and bed. */
export class JobBoard {
  readonly #data: GameData;
  readonly #root: HTMLElement;
  readonly #hooks: { take: (offer: Offer) => void; bed: () => void; over: () => void };
  /**
   * The gold place, over the neighbors, for when there's no mission to go in with them: what to go and buy or load,
   * or what's coming. One of these or the other: it's only a button while there's something to press it for.
   */
  readonly #quest: HTMLButtonElement;
  readonly #ahead: HTMLElement;
  #goes: GoldCard['go'];
  #calls: HTMLButtonElement[] = [];

  constructor(
    root: HTMLElement,
    data: GameData,
    hooks: {
      take: (offer: Offer) => void;
      store: () => void;
      /** Off to somewhere on the map, to buy what stands there. */
      drive: (to: string) => void;
      home: () => void;
      bed: () => void;
      over: () => void;
      back: () => void;
    },
  ) {
    this.#data = data;
    this.#root = root;
    this.#hooks = hooks;
    root.innerHTML = `<header><h2></h2><ol class="day"></ol><p class="purse"><b></b><small>saved</small></p></header>
      <div class="lead"><p class="news"></p><button class="quest" hidden></button><div class="quest ahead" hidden></div></div>
      <div class="calls"></div>
      <footer><button class="out">Main screen</button><button class="over">Start over</button><button class="shed">Garage</button><button class="door">Visit the store</button><button class="bed">Go to sleep</button></footer>`;
    const on = (sel: string, does: () => void): void => {
      root.querySelector(sel)?.addEventListener('click', does);
    };
    on('.out', hooks.back);
    on('.over', hooks.over);
    on('.shed', hooks.home);
    on('.door', hooks.store);
    this.#quest = root.querySelector('button.quest') as HTMLButtonElement;
    this.#ahead = root.querySelector('.ahead') as HTMLElement;
    this.#quest.addEventListener('click', () => {
      if (this.#goes && 'to' in this.#goes) hooks.drive(this.#goes.to);
      else if (this.#goes?.in === 'garage') hooks.home();
      else hooks.store();
    });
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
        const said = did ? `<b>${dollars(madeOn(did))}</b>` : name;
        const title = did
          ? `${name}: ${plain(who ?? '')}, ${String(did.percent)}% done, ${dollars(madeOn(did))}`
          : name;
        return `<li class="${did ? 'did' : now ? 'now' : 'later'}"${now ? ' aria-current="step"' : ''} aria-label="${title}">${icon(drawn)}<span>${said}</span></li>`;
      })
      .join('');
    const waiting = desk.offers();
    const { storm } = lastNight(this.#data, career);
    const hour = hourOf(this.#data, career);
    // Once it's dark, there's somebody they can go and see.
    const open = hour === 'evening' && toyIds.some((t) => soldBy(this.#data, career, t));
    const froze = icyToday(this.#data, career) ? ', and it froze hard underneath' : '';
    set(
      '.news',
      waiting.length
        ? `${storm.name} last night${froze}. ${this.#says(desk, waiting)}`
        : `That's ${String(parts.length)} jobs and ${dollars(madeToday(career))} today. ${open ? "There's a guy at the Plowed Inn selling firecrackers out of his trunk." : "Get some rest, there's more snow coming."}`,
    );
    const calls = this.#root.querySelector('.calls') as HTMLElement;
    calls.innerHTML = '';
    const quest = this.#drawGold(goldCard(this.#data, career, goldSpot(this.#data, career)));
    const jobs = waiting.map((offer, i) => {
      const { neighbor, says, car, story, double, mission, off, back } = offer;
      // The one that's all about the ice has said so.
      const icy = offer.icy && !mission?.freeze;
      const bring = this.#bring(desk, offer);
      const el = document.createElement('button');
      el.className = `call${story ? ' story' : ''}${double ? ' double' : ''}`;
      const due = dueBy(this.#data, offer);
      const tags = [
        ...(story ? [['mission', 'Mission']] : []),
        ...(off || back ? [['gold', payWords(this.#data, offer)]] : []),
        ...(double ? [['gold', 'Double pay', double === 'rush' ? 'rush job' : 'first time']] : []),
      ] as [string, string, string?][];
      // Why it's double goes when there's no room for it.
      const tag = tags.length
        ? `<em>${tags.map(([is, t, why]) => `<span class="${is}">${plain(t)}${why ? `<s>: ${why}</s>` : ''}</span>`).join('')}</em>`
        : '';
      const caps = this.#caps(i + (quest ? 2 : 1));
      el.innerHTML = `<img src="${cardPicture(pictureOf(neighbor), storm.id, hour) ?? ''}" alt="">${tag}${caps}<b>${plain(neighbor.name)}</b><i>${payShort(offer)}</i><small>${plain(due ? `Due by ${due}. ${says}` : says)}${car && !bring ? '. Clear the car too' : ''}${icy ? '. Icy' : ''}</small>${bring}`;
      el.addEventListener('click', () => {
        this.#hooks.take(offer);
      });
      calls.append(el);
      return el;
    });
    this.#calls = quest ? [this.#quest, ...jobs] : jobs;
    // The store is open from the first morning, to look round and save up for, and its door lights up once
    // they can buy something.
    const can = affordable(this.#data, career) ?? rideInReach(this.#data, career);
    const door = this.#root.querySelector('.door') as HTMLElement;
    door.classList.toggle('can', can !== undefined);
    // They've got to find it before they can skip the drive to it.
    door.textContent = toStore(career);
    const bed = this.#root.querySelector('.bed') as HTMLButtonElement;
    bed.classList.toggle('due', hour === 'evening');
    (this.#root.querySelector('.over') as HTMLElement).hidden = desk.fresh;
    return this.#calls[0] ?? bed;
  }

  /** Puts that up in the gold place, or takes down what's there. Returns whether it's something to press. */
  #drawGold(card: GoldCard | null): boolean {
    const press = card?.go !== undefined;
    this.#goes = card?.go;
    this.#quest.hidden = !press;
    this.#ahead.hidden = !card || press;
    if (!card) return false;
    const { title, says, picture, of, saved } = card;
    const img = picture ? `<img class="of-${of}" src="${picture}" alt="">` : '';
    const bar =
      saved === undefined
        ? ''
        : `<span class="saved"><i style="width:${String(Math.round(saved * 100))}%"></i></span>`;
    (press ? this.#quest : this.#ahead).innerHTML =
      `${img}<b>${press ? '' : 'Next: '}${plain(title)}</b><small>${plain(says)}</small>${bar}${press ? this.#caps(1) : ''}`;
    return press;
  }

  /** The one thing worth a word on top of the weather: what's gone, what can't wait, or something new. */
  #says({ career }: Desk, waiting: readonly Offer[]): string {
    // Said the once, as soon as it's too late.
    const last = { ...career, worked: career.worked.slice(0, -1) };
    const before = missed(this.#data, last);
    const gone = career.worked.length
      ? missed(this.#data, career).find((n) => !before.includes(n))
      : undefined;
    if (gone) {
      const story = missionsOn(this.#data, career).includes(gone.id);
      return urgentOn(career)?.id === gone.id
        ? `${atStart(gone.name)} couldn't wait. Somebody else dug that one out.`
        : `Too late for ${inWords(gone.name)}${story ? ". That one's back tomorrow" : ' today'}.`;
    }
    // What's for sale for the front of the truck, once there's a truck. With the money for it, that's the news.
    const gear = gearWanted(this.#data, career);
    const price = gear ? this.#data[gear].sale.price : 0;
    const forSale = !gear
      ? ''
      : gear === 'plow'
        ? `Mr. Larch is selling his old plow at the Plowed Inn for ${dollars(price)}.`
        : `Mr. Larch has a big blower for your truck at the Plowed Inn, for ${dollars(price)}.`;
    const story = waiting.find((o) => o.story);
    // One that's due first thing goes ahead of even that.
    if (gear && career.money >= price && !story?.by) return forSale;
    const rush = waiting.find((o) => o.urgent);
    const hurry =
      rush &&
      `${atStart(rush.neighbor.name)} is in a rush: do it by ${dueBy(this.#data, rush)}, and it pays double.`;
    if (story) {
      const by = dueBy(this.#data, story);
      const rest = by
        ? `Do it by ${by}, and it pays double. Any later, and it waits till tomorrow.`
        : story.off || story.back
          ? `It's ${payWords(this.#data, story)}.`
          : '';
      const due = toStow(this.#data, career);
      const first = due ? `Load the ${toolName(this.#data, due as WareId)}, and then` : 'Next:';
      return `${first} ${inWords(missionOf(story.neighbor.name))}. ${hurry ?? rest}`.trim();
    }
    if (hurry) return hurry;
    if (gear) return forSale;
    return waiting.length > 1 ? 'Who gets cleared next?' : 'One neighbor called.';
  }

  /** What picks one, on whatever they're using: its number, or the button that says yes to the one that's lit. */
  #caps(n: number): string {
    return `<kbd class="number">${String(n)}</kbd><kbd class="yes">${this.#yes}</kbd>`;
  }

  /** What says yes to the one that's lit, on a controller. */
  press(yes: string): void {
    this.#yes = yes;
    for (const el of this.#root.querySelectorAll('.yes')) el.textContent = yes;
  }
  #yes = '';

  /** What to bring to it, for somebody who can't just bring the lot: what it needs, and then what's only worth having. */
  #bring({ career }: Desk, offer: Offer): string {
    const only = rideFor(this.#data, offer.neighbor);
    if (only && only !== drives(this.#data, career)) {
      const truck = this.#data.garage.holds[only].of.toLowerCase();
      const big = this.#data.garage.holds[this.#data.garage.starts].tooBig.some(
        (t) => t === offer.neighbor.needs,
      );
      return `<small class="bring">${big ? `It only fits in the ${truck}` : `Only the ${truck} can do it`}</small>`;
    }
    if (!leavesAny(this.#data, career)) return '';
    const left = leftHome(this.#data, career, offer);
    // The one they've still to load says so over the board, and only matters here to who it's for.
    const due = toStow(this.#data, career);
    if (due && !left.includes(due)) return '';
    const needs = needsFor(this.#data, career, offer).map(
      (t) => plain(faceOf(t, this.#data).label) + (left.includes(t) ? ' (at home)' : ''),
    );
    if (!needs.length) return '';
    const extras = extrasFor(career, offer).map((t) =>
      t === 'brush'
        ? `brush for the car (worth ${dollars(this.#data.career.carPays)})`
        : 'ice melt',
    );
    const more = extras.length ? `<br>Extra: ${extras.join(', ')}` : '';
    return `<small class="bring">Bring: ${needs.join(', ')}${more}</small>`;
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
      ...worked.map((job) => {
        const { neighbor, percent, spent } = job;
        const name = this.#data.career.neighbors.find((n) => n.id === neighbor)?.name ?? '';
        const less = usedUp(this.#data, spent);
        return line(
          plain(name),
          `${percent >= 100 ? 'All clear' : `${String(percent)}% done`}${less && `, with ${less}`}`,
          dollars(madeOn(job)),
        );
      }),
      line(worked.length ? 'Today' : 'A day off', '', dollars(made)),
    ].join('');
    (this.#root.querySelector('p') as HTMLElement).textContent =
      `${dollars(money)} saved. It's snowing again: ${storm.snowName}, by the look of it.`;
    return this.#wake;
  }
}
