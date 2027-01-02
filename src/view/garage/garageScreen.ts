import { alongOn, icyToday, type Offer, rideFor } from '../../core/career';
import {
  backOf,
  drives,
  extrasFor,
  leftHome,
  loadFor,
  needsFor,
  ridesOf,
  type No,
  type Sight,
  stow,
  toStow,
} from '../../core/garage';
import type { GameData, RideId, ToolId } from '../../data';
import type { Desk } from '../desk';
import type { DeviceKind } from '../input/moves';
import { atStart, dollars, inWords, payWords, toolName, wareName, whyDouble } from '../jobBoard';
import { toolPicture } from '../toolPictures';
import { greet } from './greet';

/** How they came to be in here: they've just got up, a job's waiting, they popped back from one, or they walked in. */
export type Came = 'up' | 'packing' | 'job' | 'lot';

interface Hooks {
  /** Something was loaded, or hung back up. */
  stowed: () => void;
  /** They're taking this instead, so it wants bringing round to the door. */
  swapped: (is: RideId) => void;
  /** The board with the calls on it. */
  calls: () => void;
  /** Off to the job, or back out to wherever they were. */
  go: () => void;
  /** That's the day done, and they're turning in. */
  bed: () => void;
}

/** Any of their tools that has a name to put on a button. */
type Named = Exclude<ToolId, 'hands'>;

/**
 * The words over the garage: how full the back of the car is, which opens a drawer with each of their tools in it, a card
 * about whatever they're looking at, and one button for whatever comes next.
 */
export class GarageScreen {
  readonly #data: GameData;
  readonly #desk: Desk;
  readonly #root: HTMLElement;
  readonly #hooks: Hooks;
  readonly #get: (sel: string) => HTMLElement;
  #came: Came = 'up';
  #at: Sight | null = null;
  #newsS = 0;
  #drawn = '';
  /** The drawer with their tools in it is out, and which row a controller's on. */
  #out = false;
  #row = 0;

  constructor(root: HTMLElement, data: GameData, desk: Desk, hooks: Hooks) {
    this.#data = data;
    this.#desk = desk;
    this.#root = root;
    this.#hooks = hooks;
    root.innerHTML = `<header><button class="out"><span></span><kbd></kbd></button><div class="pegs rides" role="group" aria-label="What to take"></div></header>
      <div class="under"><button class="purse" aria-expanded="false"><b></b><small></small><kbd></kbd><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2l4 4-4 4"/></svg></button><p class="news" role="status"></p></div>
      <div class="tools" role="group"></div>
      <article class="ware"><h3></h3><i></i><p></p><button class="buy"><span></span><kbd></kbd></button></article>
      <button class="go"><span></span><kbd></kbd></button>`;
    this.#get = (sel) => root.querySelector(sel) as HTMLElement;
    this.#get('.out').addEventListener('click', () => {
      this.leave();
    });
    this.#get('.purse').addEventListener('click', () => {
      this.slide();
    });
    // Back to looking round, or walking off, it's in the way.
    window.addEventListener('pointerdown', (e) => {
      if (this.#out && !(e.target as Element | null)?.closest('.shed')) this.slide(false);
    });
    this.#get('.buy').addEventListener('click', () => {
      this.press();
    });
    this.#get('.go').addEventListener('click', () => {
      this.#next();
    });
  }

  /** The button to see who called, once they're looking at the board for it. */
  get board(): HTMLElement | null {
    return this.#at === 'calls' && this.#picks && !this.#done ? this.#get('.ware .buy') : null;
  }

  /** The button that gets the job they've taken a step further, if what they're looking at has one. */
  get next(): HTMLElement | null {
    const at = this.#at;
    if (at === null) return this.#root.querySelector('.go.on');
    const helps = at === 'back' ? this.#offer !== null : at !== 'calls' && this.wanted.includes(at);
    return helps ? this.#root.querySelector('.ware.does .buy:not([aria-disabled="true"])') : null;
  }

  /** What the job can only be done in, while they're taking something else. */
  get #onlyIn(): RideId | null {
    const only = this.#offer && rideFor(this.#data, this.#offer.neighbor);
    return only && only !== drives(this.#data, this.#desk.career) ? only : null;
  }

  #called = (is: RideId): string => this.#data.garage.holds[is].of.toLowerCase();

  /** They'd like to take this one. */
  #take(is: RideId): void {
    const { career } = this.#desk;
    const offer = this.#offer;
    if (is === drives(this.#data, career)) return;
    if (offer && rideFor(this.#data, offer.neighbor) && this.#onlyIn !== is) {
      this.tell(
        `${atStart(offer.neighbor.name)} needs the ${this.#called(drives(this.#data, career))}`,
      );
      return;
    }
    const left = this.#desk.ride(is);
    this.#hooks.swapped(is);
    const why = leftBehind(this.#data, is, left);
    this.tell(`Taking the ${this.#called(is)}${why && `. ${why}`}`);
  }

  /** Everything of theirs that hangs on a wall or rides in the back, which a toy never does. */
  get #gear(): ToolId[] {
    return [...this.#desk.career.tools];
  }

  /** The drawer's out. */
  get out(): boolean {
    return this.#out;
  }

  /** Slides the drawer out, or back in again. With the one tool there's nothing to pick. */
  slide(out = !this.#out): void {
    this.#out = out && this.#gear.length > 1;
    // On the one they've still to load, if there is one.
    const due = toStow(this.#data, this.#desk.career);
    this.#row = due ? this.#gear.indexOf(due) : 0;
    this.#drawn = '';
  }

  /** Up or down the drawer, for a controller. */
  step(by: number): void {
    const last = this.#gear.length - 1;
    this.#row = Math.max(0, Math.min(last, this.#row + by));
    this.#drawn = '';
  }

  /** Loads or takes out the one that's lit in the drawer, or the one with that number on it. */
  pull(row = this.#row): void {
    const tool = this.#gear[row];
    if (this.#out && tool) this.#stow(tool);
  }

  /** The other one of whatever they've got to drive, by a button. */
  swap(): void {
    const [, next] = ridesOf(this.#data, this.#desk.career);
    if (next) this.#take(next);
  }

  /** The job they're loading for, if there is one. */
  get #offer(): Offer | null {
    return this.#desk.out;
  }

  /** What that calls for, and isn't in yet. */
  get wanted(): ToolId[] {
    const offer = this.#offer;
    return offer ? leftHome(this.#data, this.#desk.career, offer) : [];
  }

  /** One press would load something that calls for. */
  get loads(): boolean {
    return this.#pack !== null;
  }

  /** What one press would load. Null when there's nothing more that it could. */
  get #pack(): ToolId[] | null {
    const offer = this.#offer;
    if (!offer) return null;
    const best = loadFor(this.#data, this.#desk.career, offer);
    return this.wanted.some((t) => best.includes(t)) ? best : null;
  }

  open(came: Came): void {
    this.#came = came;
    this.#at = null;
    this.slide(false);
    this.#root.hidden = false;
    this.#news();
  }

  close(): void {
    this.#root.hidden = true;
  }

  /** What to know as they come in: what the job needs, or what there is to do in here. */
  #news(): void {
    const offer = this.#offer;
    const { career } = this.#desk;
    const back = backOf(this.#data, career).name.toLowerCase();
    const only = this.#onlyIn;
    const due = toStow(this.#data, career);
    if (!offer && due)
      this.tell(`Your ${toolName(this.#data, due as Named)} is here! Load it in the ${back}`);
    else if (offer && only)
      this.tell(`${atStart(offer.neighbor.name)} needs the ${this.#called(only)}`);
    else if (offer?.neighbor.route)
      this.tell(`${offer.neighbor.name}: nothing to load for this one`);
    else if (offer) {
      const named = (tools: ToolId[]): string =>
        list(tools.map((t) => toolName(this.#data, t as Named)));
      const extras = extrasFor(career, offer);
      const more = extras.length ? `. The ${named(extras)} would help` : '';
      this.tell(
        `${offer.neighbor.name}: bring the ${named(needsFor(this.#data, career, offer))}${more}`,
      );
    } else this.tell(greet(this.#data, career, this.#desk.offers().length));
  }

  tell(news: string): void {
    this.#get('.news').textContent = news;
    this.#newsS = this.#data.garage.newsS;
  }

  /** Out by the button at the top. */
  leave(): void {
    if (this.#came === 'up' || this.#came === 'packing') this.#hooks.calls();
    else this.#hooks.go();
  }

  /** The one button: whatever they're looking at. With a job on, it's what comes next for that from anywhere else. */
  press(): void {
    const at = this.#at;
    if (this.#done && (at === null || at === 'calls')) this.#next();
    else if (at === 'calls') {
      if (this.#picks) this.#hooks.calls();
      else this.#next();
    } else if (at === null || at === 'back') {
      if (this.#offer || (!at && this.#came === 'lot')) this.#next();
      else if (at) this.slide();
      else this.tell('Who called is on the board by the kitchen door');
    } else if (this.#desk.career.tools.includes(at)) this.#stow(at);
    else this.tell("That one's still at the store");
  }

  /** There's no job on, and nobody left to pick one from, so all that's left is bed. */
  get #done(): boolean {
    return !this.#offer && this.#desk.offers().length === 0;
  }

  /** The button that gets them to bed from here, once there is one. */
  get bed(): HTMLElement | null {
    return this.#done ? this.#root.querySelector('.go.on, [data-at="calls"] .ware .buy') : null;
  }

  /** They can still say which job it'll be. */
  get #picks(): boolean {
    return !this.#offer || this.#came === 'up' || this.#came === 'packing';
  }

  /** What comes next for the job they've taken, or bed. */
  #next(): void {
    const pack = this.#pack;
    if (this.#done) this.#hooks.bed();
    else if (this.#onlyIn) this.#take(this.#onlyIn);
    else if (pack) {
      this.#desk.load(pack);
      this.#hooks.stowed();
      this.tell('All loaded up!');
    } else this.#hooks.go();
  }

  #stow(tool: ToolId): void {
    const why = this.#stuck(tool);
    const next = stow(this.#data, this.#desk.career, tool);
    if (why || typeof next === 'string') {
      this.tell(why);
      return;
    }
    const due = toStow(this.#data, this.#desk.career) === tool;
    this.#desk.load(next.load);
    this.#hooks.stowed();
    if (due) this.tell(`In it goes! The ${toolName(this.#data, tool as Named)} comes with you now`);
  }

  /** Why that one can't be loaded or hung up right now, or nothing if it can. */
  #stuck(tool: ToolId): string {
    const { career } = this.#desk;
    if (!career.tools.includes(tool)) return "That one's still at the store";
    const next = stow(this.#data, career, tool);
    return typeof next === 'string' ? this.#why(next) : '';
  }

  #why(no: No): string {
    const back = backOf(this.#data, this.#desk.career).name.toLowerCase();
    if (no === 'full') return `The ${back} is full. Take something out first`;
    if (no === 'tooBig') return `That won't fit in the ${back}`;
    // Whichever of them that is, it's the other one that has to be loaded to swap them.
    const { tools, load } = this.#desk.career;
    const other = this.#data.garage.lifts.find((t) => tools.includes(t) && !load.includes(t));
    return other
      ? `One shovel always comes along. To swap it, grab the ${toolName(this.#data, other as Named)}`
      : 'One shovel always comes along';
  }

  /**
   * One frame. `keys` is what does each thing on whatever they're using, or nothing on glass: presses, leaves, takes the other
   * ride, and slides the drawer. `by` is how they pick something out of that.
   */
  update(
    at: Sight | null,
    keys: { press: string; leave: string; swap: string; slide: string },
    by: DeviceKind | null,
    dt: number,
  ): void {
    const { career } = this.#desk;
    this.#newsS -= dt;
    this.#get('.news').classList.toggle('on', this.#newsS > 0);
    this.#at = at;
    this.#root.dataset['at'] = at ?? '';
    const key = JSON.stringify([
      drives(this.#data, career),
      career.rides,
      at,
      career.load,
      career.tools,
      keys,
      by,
      this.#out,
      this.#row,
      this.#came,
      !!this.#offer,
      this.#done,
    ]);
    if (key === this.#drawn) return;
    this.#drawn = key;
    const back = backOf(this.#data, career);
    this.#root.dataset['load'] = career.load.join(' ');
    this.#get('.purse b').textContent = `${String(career.load.length)} of ${String(back.room)}`;
    this.#get('.purse small').textContent = `in the ${back.name.toLowerCase()}`;
    const board = this.#came === 'up' || this.#came === 'packing';
    this.#get('.out span').textContent = board
      ? 'Job board'
      : this.#came === 'job'
        ? 'Back to the job'
        : 'Go outside';
    this.#get('.out kbd').textContent = keys.leave;
    this.#rides(keys.swap);
    this.#get('.purse kbd').textContent = this.#gear.length > 1 ? keys.slide : '';
    this.#drawer(by, keys.press);
    const next = this.#says();
    this.#get('.go span').textContent = next;
    this.#get('.go kbd').textContent = keys.press;
    this.#card(at, next, keys.press);
  }

  /** Whether this job could be done without it. */
  #extra(tool: ToolId): boolean {
    const offer = this.#offer;
    return offer !== null && extrasFor(this.#desk.career, offer).includes(tool);
  }

  /** What an extra's good for on this job. */
  #helps(tool: ToolId): string {
    return tool === 'brush'
      ? `You don't need it, but the car's worth ${dollars(this.#data.career.carPays)}.`
      : "You don't need it, but it melts the ice.";
  }

  /** What the big button does for the job they've taken. */
  #says(): string {
    if (this.#done) return 'Go to bed';
    if (this.#onlyIn) return `Take the ${this.#called(this.#onlyIn)}`;
    if (this.#pack)
      return this.wanted.every((t) => this.#extra(t))
        ? 'Load what would help'
        : 'Load what it needs';
    return this.#came === 'job' ? 'Back to the job' : 'Head out';
  }

  /** A button for each thing they could take, once there's more than the car. The key for it shows on the one that isn't lit. */
  #rides(key: string): void {
    const { career } = this.#desk;
    const now = drives(this.#data, career);
    const all = [...career.rides, this.#data.garage.starts];
    const rides = this.#get('.rides');
    rides.hidden = all.length < 2;
    rides.replaceChildren(
      ...all.map((is) => {
        const el = document.createElement('button');
        el.textContent = this.#data.garage.holds[is].of;
        el.setAttribute('aria-pressed', String(is === now));
        if (key) el.append(' ', Object.assign(document.createElement('kbd'), { textContent: key }));
        el.addEventListener('click', () => {
          this.#take(is);
        });
        return el;
      }),
    );
  }

  /** What's in there and what isn't, a row for each tool that says what a press on it does, so nobody has to walk up to anything. */
  #drawer(by: DeviceKind | null, press: string): void {
    const { career } = this.#desk;
    const handle = this.#get('.purse') as HTMLButtonElement;
    handle.disabled = this.#gear.length < 2;
    handle.setAttribute('aria-expanded', String(this.#out));
    const tools = this.#get('.tools');
    tools.setAttribute('aria-label', `In the ${backOf(this.#data, career).name.toLowerCase()}`);
    tools.classList.toggle('on', this.#out);
    const was = tools.scrollTop;
    tools.replaceChildren(
      ...this.#gear.map((tool, i) => {
        const el = document.createElement('button');
        const inIt = career.load.includes(tool);
        const lit = by === 'pad' && i === this.#row;
        // Every row keeps room for the button, so no name moves when another one's picked.
        const cap = by === 'keys' ? String(i + 1) : by === 'pad' ? press : '';
        const img = Object.assign(document.createElement('img'), {
          src: toolPicture(tool) ?? '',
          alt: '',
        });
        const name = Object.assign(document.createElement('span'), {
          textContent: wareName(this.#data, tool as Named),
        });
        const does = Object.assign(document.createElement('b'), {
          textContent: inIt ? 'Take out' : 'Load',
        });
        const kbd = Object.assign(document.createElement('kbd'), { textContent: cap });
        el.append(img, name, ' ', does, kbd);
        el.classList.toggle('in', inIt);
        el.classList.toggle('due', tool === toStow(this.#data, career));
        el.classList.toggle('picked', lit);
        // It looks switched off, and a press on it still says why.
        el.setAttribute('aria-disabled', String(this.#stuck(tool) !== ''));
        el.addEventListener('click', () => {
          this.pull(i);
        });
        return el;
      }),
    );
    tools.scrollTop = was;
    if (by === 'pad' && this.#out)
      tools.children.item(this.#row)?.scrollIntoView({ block: 'nearest' });
  }

  #card(at: Sight | null, next: string, press: string): void {
    const { career } = this.#desk;
    const card = this.#get('.ware');
    card.classList.toggle('on', at !== null);
    this.#get('.go').classList.toggle('on', at === null && (this.#offer !== null || this.#done));
    if (at === null) return;
    // With nothing to do about it there's no button.
    const set = (title: string, price: string, says: string, does: string, can = true): void => {
      card.classList.toggle('does', does !== '');
      this.#get('.ware h3').textContent = title;
      this.#get('.ware i').textContent = price;
      this.#get('.ware p').textContent = says;
      this.#get('.buy span').textContent = does;
      this.#get('.buy').setAttribute('aria-disabled', String(!can));
      this.#get('.buy kbd').textContent = press;
    };
    const back = backOf(this.#data, career);
    const offer = this.#offer;
    if (at === 'back') {
      const names = career.load.map((t) => toolName(this.#data, t as Named));
      const opens = this.#gear.length > 1 ? (this.#out ? 'Close it' : 'Change what goes') : '';
      set(back.name, '', `In there now: ${list(names)}.`, offer ? next : opens);
    } else if (at === 'calls') {
      const who = this.#desk.offers().map((o) => inWords(o.neighbor.name));
      const says = offer
        ? `You're off to ${inWords(offer.neighbor.name)}, for ${[payWords(this.#data, offer), whyDouble(this.#data, offer)].filter(Boolean).join(', ')}.`
        : who.length
          ? `${capital(list(who))}.`
          : 'Nobody else today.';
      set('Who called', '', says, this.#picks && !this.#done ? 'See who called' : next);
    } else {
      const name = wareName(this.#data, at as Named);
      if (!career.tools.includes(at)) {
        const price = this.#data.career.shop.find((w) => w.tool === at)?.price ?? 0;
        const place = at === 'blower' ? 'spot on the floor' : 'place on the wall';
        set(name, dollars(price), `It's at the store. Its ${place} is waiting.`, '');
        return;
      }
      const inIt = career.load.includes(at);
      const why = this.#stuck(at);
      const wants = this.wanted.includes(at);
      set(
        name,
        '',
        why ||
          (inIt
            ? `It's in the ${back.name.toLowerCase()}.`
            : wants
              ? this.#extra(at)
                ? this.#helps(at)
                : 'This job needs it.'
              : at === 'blower'
                ? 'Parked in its spot.'
                : 'On its peg.'),
        inIt ? 'Take it out' : 'Load it',
        why === '',
      );
    }
  }

  /** What they'll have in their hands on the job, with this load. */
  get along(): ToolId[] {
    const { career } = this.#desk;
    const { route, needs } = this.#offer?.neighbor ?? {};
    return alongOn(career, icyToday(this.#data, career) && !route, needs);
  }
}

/** What doesn't come along when they take the other one, and why, if anything stays. */
export function leftBehind(data: GameData, is: RideId, left: readonly ToolId[]): string {
  if (!left.length) return '';
  const { name, room, tooBig } = data.garage.holds[is];
  const back = name.toLowerCase();
  const named = `the ${list(left.map((t) => toolName(data, t as Named)))}`;
  return left.every((t) => tooBig.includes(t))
    ? `${named.replace('the', 'The')} won't fit in the ${back}`
    : `The ${back} holds ${String(room)}, so ${named} ${left.length > 1 ? 'stay' : 'stays'} at home`;
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** One thing, or two with an "and" between them, or more with commas. */
export const list = (names: readonly string[]): string =>
  names.length < 3
    ? names.join(' and ')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
