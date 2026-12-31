import type { GameData, House, TourPlace } from '../data';
import type { Yards } from '../yards';
import type { GameView } from './gameView';
import { gone, type Vista, vistaOf } from './vista';

/**
 * What it's doing: waiting in the first place while things are got ready, on its way through one, asked for another,
 * holding the last of the old one over the new, or letting that melt away.
 */
type Doing = 'off' | 'wait' | 'go' | 'asked' | 'hold' | 'melt';

/**
 * What's behind the main screen: a slow look round town, one place after another. Going from one to the next, the last frame
 * of the old one lies over the new one and melts away, so nothing's ever drawn twice. Getting a yard ready holds a frame
 * up now and then, which would show while the view's moving. So that's done while it's still: before it first sets off, and
 * then under each of those last frames, for the place after.
 */
export class Tour {
  readonly #data: GameData;
  readonly #view: GameView;
  readonly #yards: Yards;
  readonly #host: HTMLElement;
  readonly #over = document.createElement('canvas');
  readonly #calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  #doing: Doing = 'off';
  #at = 0;
  /** How long it's been going through this place, and how long it's been doing what it's doing now (s). */
  #goneS = 0;
  #s = 0;
  #begun = false;
  #showing = false;

  constructor(host: HTMLElement, data: GameData, view: GameView, yards: Yards, look?: string) {
    this.#data = data;
    this.#at = Tour.#from(data, look);
    this.#view = view;
    this.#yards = yards;
    this.#host = host;
    this.#over.className = 'melting';
    this.#over.style.transitionDuration = `${String(data.tour.meltS)}s`;
  }

  /** The first thing it'll show, for whatever's made before it is. A link can pick another place to begin at. */
  static first(data: GameData, look?: string): Vista {
    return vistaOf(data, data.tour.places[Tour.#from(data, look)] as TourPlace, 0, 0);
  }

  static #from({ tour }: GameData, look?: string): number {
    return Math.max(
      0,
      tour.places.findIndex((p) => p.id === look),
    );
  }

  /** It's what's on the screen now, and not still the last of what was there before. */
  get showing(): boolean {
    return this.#showing;
  }

  /** How much of a frame may go on getting things ready (ms), or null for as much as ever. */
  get workMs(): number | null {
    if (!this.#showing || this.#doing === 'wait') return null;
    const { holdS, workMs } = this.#data.tour;
    return this.#doing === 'hold' || this.#calm.matches || this.#goneS >= holdS ? workMs : 0;
  }

  /**
   * Before each frame's drawn. `on` is whether the main screen's up, with nothing under way behind it, and `stay` whether
   * something's being timed, so it isn't to go on to the next just yet.
   */
  before(on: boolean, dt: number, stay = false): void {
    if (on !== (this.#doing !== 'off')) {
      if (on) this.#begin();
      else this.#end();
    }
    if (!on) {
      // A link can go straight past the main screen, and the view was made looking at the first place.
      if (!this.#begun) this.#end();
      this.#begun = true;
      return;
    }
    const { holdS, meltS, waitS, underS } = this.#data.tour;
    const calm = this.#calm.matches;
    const next = this.#place(this.#at + 1);
    this.#yards.wanted = [this.#place(this.#at), ...(calm ? [] : [next])].flatMap((p) => p.near);
    this.#s += dt;
    if (this.#doing === 'wait') {
      // Its own yard is worth waiting for, however long that takes, and the rest isn't.
      if (this.#ready(this.#place(this.#at)) && (!this.#yards.busy || this.#s >= waitS))
        this.#now('go');
    } else if (this.#doing === 'hold') {
      // The new one has been drawn by now, and there's time for the one after that.
      if (this.#drawn && (this.#ready(next) || calm || this.#s >= underS)) {
        this.#over.classList.add('gone');
        this.#now('melt');
      }
    } else if (this.#doing === 'melt' && this.#s > meltS) {
      this.#clear();
      this.#now('go');
    }
    if (this.#doing === 'go' || this.#doing === 'melt') {
      // After a frame that was held up it carries on from where it was, and doesn't jump.
      this.#goneS += Math.min(dt, 0.05);
      const due = this.#doing === 'go' && this.#goneS >= holdS && !stay && !calm;
      if (due && this.#ready(next)) this.#now('asked');
    }
    // Asked for another, it draws what was there once more, for the picture that lies over the new one.
    if (this.#doing !== 'asked') this.#look(calm);
  }

  /** And straight after it's drawn, in the same breath. */
  after(): void {
    if (this.#doing === 'asked') {
      if (this.#view.copy(Infinity, this.#over)) this.#host.append(this.#over);
      // If it's only just come up, what was there wasn't one of these.
      if (this.#showing) this.#at = (this.#at + 1) % this.#data.tour.places.length;
      this.#goneS = 0;
      this.#drawn = false;
      this.#now('hold');
    } else this.#drawn = true;
  }
  #drawn = false;

  #begin(): void {
    // Back where it was, or somewhere that needs nothing got ready.
    if (this.#begun && !this.#ready(this.#place(this.#at))) this.#at = 0;
    this.#goneS = 0;
    this.#now(this.#begun ? 'asked' : 'wait');
    this.#begun = true;
  }

  #end(): void {
    this.#now('off');
    this.#clear();
    this.#view.from = null;
    this.#showing = false;
    this.#yards.wanted = [];
    delete document.body.dataset['tour'];
  }

  #now(doing: Doing): void {
    this.#doing = doing;
    this.#s = 0;
  }

  #look(calm: boolean): void {
    const { holdS, menu } = this.#data.tour;
    const place = this.#place(this.#at);
    const aside = Math.min(menu.most, menu.px / Math.max(1, this.#host.clientWidth));
    const along = calm ? 0.5 : gone(this.#goneS / holdS);
    this.#view.from = vistaOf(this.#data, place, along, aside, calm);
    this.#showing = true;
    // Test hook, like the one for the view, for when it's all there.
    if (this.#ready(place) && document.body.dataset['tour'] !== place.id)
      document.body.dataset['tour'] = place.id;
  }

  #ready({ near }: { near: readonly House['id'][] }): boolean {
    return near.every((house) => this.#yards.shows(house));
  }

  #place(n: number): TourPlace {
    const { places } = this.#data.tour;
    return places[n % places.length] as TourPlace;
  }

  /** Takes the old picture away, and gives back what it was kept in. */
  #clear(): void {
    this.#over.remove();
    this.#over.classList.remove('gone');
    this.#over.width = this.#over.height = 0;
  }
}
