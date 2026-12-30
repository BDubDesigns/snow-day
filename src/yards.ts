import { CarSnow } from './core/carSnow';
import { atHouse } from './core/house';
import { ready, yardsNear } from './core/roam';
import { SnowField } from './core/snowField';
import type { GameState } from './core/state';
import { storeAway } from './core/storeDoor';
import type { Unplowed } from './core/townSnow';
import type { GameData, House, Storm } from './data';
import type { GameView } from './view/gameView';

/** One yard's snow, and its car's. They're used again every morning. */
export interface Ground {
  data: GameData;
  snow: SnowField;
  car: CarSnow;
}

/** The night's weather, for every yard but the one it's laid in at once. */
interface Night {
  storm: Storm;
  icy: boolean;
  /** The roads nobody has plowed. */
  unplowed?: Unplowed;
  /** Whether every yard's a job, or only the one they were sent to. */
  everyYard: boolean;
}

/**
 * Gets the yards round about, and the store, ready to walk into, a sliver of every frame at a time and the nearest first,
 * so nobody ever waits for one. What doesn't change from day to day is made before they've started.
 */
export class Yards {
  readonly #data: GameData;
  readonly #view: GameView;
  readonly #grounds = new Map<House['id'], Ground>();
  readonly #made = new Set<House['id']>();
  readonly #laid = new Set<House['id']>();
  #night: Night | null = null;
  #job: Generator | null = null;

  constructor(data: GameData, view: GameView, here: Ground, house: House['id']) {
    this.#data = data;
    this.#view = view;
    this.#grounds.set(house, here);
    this.#made.add(house);
  }

  /** A yard's snow and car, at once, for the job they're off to. */
  take(house: House['id'], storm: Storm): Ground {
    // Whatever was half made stays half made, and is begun again when its turn comes.
    this.#job = null;
    let ground = this.#grounds.get(house);
    if (!ground) {
      const data = atHouse(this.#data, house);
      ground = { data, snow: new SnowField(data, storm, true), car: new CarSnow(data, storm) };
      this.#grounds.set(house, ground);
    }
    this.#made.add(house);
    return ground;
  }

  /** They're in this yard, and it's morning in all the others. */
  begin(house: House['id'], night: Night): void {
    this.#night = night;
    this.#job = null;
    this.#laid.clear();
    this.#laid.add(house);
    this.#view.dawn(night.unplowed);
  }

  /** Gets on with it for this long (ms). */
  work(state: GameState, ms: number): void {
    const until = performance.now() + ms;
    do {
      this.#job ??= this.#next(state);
      if (!this.#job) return;
      const got = this.#job.next();
      if (got.done) this.#job = null;
      // It's waiting for something, so there's no use in asking again before the next frame.
      else if (got.value === 'wait') return;
    } while (performance.now() < until);
  }

  #next(state: GameState): Generator | null {
    // The store takes its turn with them: when it's the nearest, or there's nothing else to do.
    const store = this.#view.storeReady ? null : this.#view.raiseStore();
    // Career starts in the garage at home, so that's first, unless they've gone straight off to play in a yard.
    const home = this.#view.homeReady ? null : this.#view.raiseHome();
    if (home && !this.#night?.everyYard) return home;
    if (this.#night) {
      const to = yardsNear(state, this.#data).find(({ house }) => !this.#laid.has(house));
      if (!to || (store && storeAway(state, this.#data) < to.m)) return store ?? home;
      return this.#lay(state, to.house, this.#night);
    }
    const next = this.#data.town.homes.find(({ house }) => !this.#made.has(house));
    return next ? this.#make(next.house, state.snow.storm) : store;
  }

  *#make(house: House['id'], storm: Storm): Generator<unknown, Ground> {
    let ground = this.#grounds.get(house);
    if (!ground) {
      const data = atHouse(this.#data, house);
      const snow = new SnowField(data, storm, true);
      yield;
      ground = { data, snow, car: new CarSnow(data, storm) };
      this.#grounds.set(house, ground);
      yield;
    }
    yield* this.#view.raise(ground.data, ground);
    this.#made.add(house);
    return ground;
  }

  *#lay(state: GameState, house: House['id'], night: Night): Generator {
    const { data, snow, car } = yield* this.#make(house, night.storm);
    snow.snowedIn = night.unplowed === true;
    yield* snow.falling(night.storm, night.icy);
    yield* car.falls(night.storm);
    yield;
    const kept = ready(state, data, snow, car, night.everyYard);
    yield;
    if (kept) yield* this.#view.spread(data, kept);
    this.#laid.add(house);
  }
}
