import type { GameData } from '../../data';
import type { Graphics } from '../graphics';
import type { DeviceKind } from '../input/moves';
import type { Nav, Pad } from '../input/pad';
import { ControlsPage, type Press } from './controlsPage';
import { Deck, type Page } from './deck';
import { gamePage } from './gamePage';
import { GraphicsPage } from './graphicsPage';
import { HelpPage } from './helpPage';
import { BACK_ARROW } from './icons';
import { near } from './near';
import { button, find, write } from './rows';
import './settings.css';

/** What's kept that Settings can change. It's all part of what the game saves (`Saved`, hud.ts). */
export interface SettingsSaved {
  sensitivity: number;
  muted: boolean;
  fps: boolean;
  tuning: boolean;
  mini: boolean;
  full: boolean;
  /** Everything they'd have to buy in Career first is out in Arcade already. */
  unlocked: boolean;
}

export interface SettingsHooks {
  /** Something in what's kept has changed. */
  save: () => void;
  sensitivity: (v: number) => void;
  muted: (v: boolean) => void;
  mini: (on: boolean) => void;
  unlock: (on: boolean) => void;
  full: (v: boolean) => void;
  fps: (on: boolean) => void;
  tuning: (on: boolean) => void;
  install: () => void;
  saveLog: () => Promise<string>;
  sendLog: () => Promise<string>;
  /** Over to another panel: the lessons, a report, the sliders, or the controller test. */
  lessons: () => void;
  report: () => void;
  tuner: () => void;
  test: () => void;
  /** The way back, and everywhere else there is to go. */
  back: () => void;
  home: () => void;
  fresh: () => void;
  map: () => void;
  pop: () => void;
  /** They've gone to another page. */
  turned: (page: string) => void;
  /** What a controller should have picked, if they're using one. */
  pick: (el: HTMLElement) => void;
}

/** Which of those there are right now, and what the two that change are called. Null isn't there. */
export interface Ways {
  back: string;
  fresh: string | null;
  home: boolean;
  map: boolean;
  pop: boolean;
  /** There's no job on, so what's next goes at the top, with the rest of these along with it. */
  lead: boolean;
}

/** How far up and down goes on a page with nothing more to pick that way, but more to read (px). */
const READ_PX = 90;

/**
 * Settings: a page for each kind of thing, a small arrow back in the top corner, and along the bottom everywhere else
 * there is to go. Those are there whatever page they're on. A new page is one more in the list, and a new row goes in the file for its page.
 */
export class Settings {
  readonly #deck: Deck;
  readonly #graphics: GraphicsPage;
  readonly #controls: ControlsPage;
  readonly #help: HelpPage;
  readonly #root: HTMLElement;
  readonly #bar = document.createElement('div');
  readonly #back: HTMLButtonElement;
  readonly #ways: Record<Exclude<keyof Ways, 'back' | 'lead'>, HTMLButtonElement>;

  constructor(
    root: HTMLElement,
    data: GameData,
    saved: SettingsSaved,
    may: { tune: boolean; preview: boolean },
    graphics: Graphics,
    hooks: SettingsHooks,
  ) {
    this.#root = root;
    const { pages: feel } = data.look;
    this.#graphics = new GraphicsPage(data, saved, graphics, hooks);
    this.#controls = new ControlsPage(feel.learnS, hooks);
    this.#help = new HelpPage(data, saved, may, hooks);
    const pages: Page[] = [
      gamePage(data, saved, hooks),
      this.#graphics,
      this.#controls,
      this.#help,
    ];
    this.#deck = new Deck(pages, feel, ({ id }) => {
      hooks.turned(id);
    });
    this.#ways = {
      home: button('Main screen', hooks.home, 'to-home'),
      fresh: button('New storm', hooks.fresh, 'fresh'),
      pop: button('Go home for a tool', hooks.pop, 'pop-home'),
      map: button('Map', hooks.map, 'see-map'),
    };
    this.#back = button('', hooks.back, 'out');
    this.#back.innerHTML = `${BACK_ARROW}<kbd aria-hidden="true" hidden></kbd>`;
    this.#bar.className = 'acts ways';
    this.#bar.append(...Object.values(this.#ways));
    root.append(this.#back, this.#deck.el, this.#bar);
  }

  /** What's next in Career, under whatever page they're on. */
  next(el: HTMLElement): void {
    this.#bar.before(el);
  }

  meet(pad: Pad): void {
    this.#controls.meet(pad);
  }

  /** Shows only what this device can do: go full screen, and be installed (and how). */
  offers(canFill: boolean, install: 'ask' | 'share' | null): void {
    this.#graphics.canFill(canFill);
    this.#help.offers(install);
  }

  filled(on: boolean): void {
    this.#graphics.filled(on);
  }

  /** What's next, while that's at the top. */
  get leads(): HTMLButtonElement | null {
    return this.#lead ? this.#ways.fresh : null;
  }
  #lead = false;

  /** The ways out of it, for wherever they are now. Anything a page was in the middle of is off. */
  ways({ back, fresh, home, map, pop, lead }: Ways): void {
    this.#lead = lead && fresh !== null;
    this.#root.classList.toggle('lead', this.#lead);
    this.#deck.page.left?.();
    this.#back.setAttribute('aria-label', back);
    this.#back.title = back;
    this.#ways.fresh.textContent = fresh ?? '';
    this.#ways.fresh.hidden = fresh === null;
    this.#ways.home.hidden = !home;
    this.#ways.map.hidden = !map;
    this.#ways.pop.hidden = !pop;
    // With nowhere else to go the pages have all the room.
    this.#bar.hidden = Object.values(this.#ways).every((way) => way.hidden);
  }

  /** What every button does, and the hints, in the words for what they're using. `turns` is what turns the page on it, and
   * `out` what goes back. Nothing on glass. */
  words(
    using: DeviceKind,
    presses: readonly Press[],
    hints: readonly string[],
    turns: [back: string, on: string],
    out: string,
  ): void {
    this.#controls.draw(using, presses);
    this.#help.hints(hints);
    this.#deck.keys(...turns);
    const cap = find(this.#back, 'kbd');
    write(cap, out);
    cap.hidden = !out;
  }

  /**
   * A step with a controller or the arrow keys, from what's picked. Returns what to pick now, or null for a step that's
   * about something else. At the end of a row, left and right go on to the next page.
   */
  step(picked: HTMLElement | null, step: Nav): HTMLElement | null {
    const page = this.#page();
    const ways = this.#all(this.#bar);
    const on = picked && page.includes(picked);
    const below = picked && ways.includes(picked);
    const first = this.leads ?? page[0] ?? this.#back;
    if (step === 'back' || step === 'on') return this.#turn(step === 'on' ? 1 : -1, picked);
    // The arrow's up in the corner, before everything else.
    if (picked === this.#back) {
      if (step === 'right' || step === 'down') return first;
      return step === 'left' || step === 'up' ? picked : null;
    }
    if (!on && !below) {
      if (step === 'left' || step === 'right') return this.#turn(step === 'right' ? 1 : -1, null);
      return step === 'no' || step === 'menu' ? null : first;
    }
    if (step === 'left' || step === 'right') {
      if (picked instanceof HTMLInputElement && picked.type === 'range') return null;
      const next = this.#near(picked, on ? page : ways, step);
      return next ?? (on ? this.#turn(step === 'right' ? 1 : -1, picked) : picked);
    }
    if (step !== 'up' && step !== 'down') return null;
    const next = this.#near(picked, on ? page : ways, step);
    if (next) return next;
    if (on && this.#read(step)) return picked;
    // The bar's under the page, or over it while it leads.
    const toBar = this.#lead ? 'up' : 'down';
    if (on && step === toBar) return this.#near(picked, ways, step) ?? ways[0] ?? picked;
    if (below && step !== toBar) return this.#near(picked, page, step) ?? page[0] ?? picked;
    if (step === 'up') return this.#back;
    return picked;
  }

  /** Which way a key turns the page, if it's one that does. */
  key(code: string): Nav | null {
    return code === 'KeyQ' ? 'back' : code === 'KeyE' ? 'on' : null;
  }

  #turn(by: 1 | -1, picked: HTMLElement | null): HTMLElement {
    const stays = picked === this.#back || (picked && this.#bar.contains(picked)) ? picked : null;
    if (!this.#deck.turn(by) && picked) return picked;
    return stays ?? this.#page()[0] ?? this.#back;
  }

  /** What there is to pick on the page they're on, and in the bar under it. */
  #page(): HTMLElement[] {
    return this.#all(this.#deck.page.el);
  }

  #all(root: HTMLElement): HTMLElement[] {
    return [...root.querySelectorAll<HTMLElement>('input, button')].filter(
      (el) => !el.closest('[hidden]') && !(el as HTMLButtonElement).disabled,
    );
  }

  /** A row is as big as all of it, and not just the switch at its end. */
  #near(from: HTMLElement, all: readonly HTMLElement[], way: 'up' | 'down' | 'left' | 'right') {
    const box = (el: HTMLElement): DOMRect => (el.closest('.opt') ?? el).getBoundingClientRect();
    const others = all.filter((el) => el !== from);
    const at = near(box(from), others.map(box), way);
    return at === null ? null : (others[at] ?? null);
  }

  /** Scrolls the page, if there's any more of it that way. */
  #read(way: 'up' | 'down'): boolean {
    const { el } = this.#deck.page;
    const more = way === 'down' ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop;
    if (more < 2) return false;
    el.scrollBy({ top: way === 'down' ? READ_PX : -READ_PX });
    return true;
  }
}
