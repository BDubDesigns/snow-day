import { CarSnow } from './core/carSnow';
import { atHouse } from './core/house';
import { leftFrom } from './core/leaving';
import { ready, yardsNear } from './core/roam';
import { SnowField } from './core/snowField';
import { newSnowman } from './core/snowman';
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
  /** The one they're in, or that they'll start in. */
  #here: House['id'];
  /** Whether only the yards that are wanted are kept, till they've started. */
  readonly #lean: boolean;
  /** Yards to have on show as soon as can be, though nobody's in them. */
  wanted: readonly House['id'][] = [];
  /** The yard they're on their way to, which can't wait for its turn. */
  asked: House['id'] | null = null;
  /** Yards they may well start in, which are worth having ready. */
  likely: readonly House['id'][] = [];

  constructor(data: GameData, view: GameView, here: Ground, house: House['id'], lean = false) {
    this.#data = data;
    this.#view = view;
    this.#here = house;
    this.#lean = lean;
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
      ground = {
        data,
        snow: new SnowField(data, storm, true),
        car: new CarSnow(data, storm, undefined, { later: true }),
      };
      this.#grounds.set(house, ground);
    }
    this.#made.add(house);
    return ground;
  }

  /** Whether a yard's all there to be looked at close up, with snow in it. */
  shows(house: House['id']): boolean {
    return house === this.#here || this.#laid.has(house);
  }

  /** Has a yard there at once, for somebody who's skipped the drive to it. Returns whether it still has to be drawn. */
  rush(state: GameState, house: House['id']): boolean {
    const night = this.#night;
    if (!night || this.shows(house)) return false;
    const { data, snow, car } = this.take(house, night.storm);
    if (!state.town?.kept.has(house)) {
      snow.snowedIn = false;
      snow.left = state.town !== null && leftFrom(state.town.leavers, house);
      snow.fall(night.storm, night.icy);
      car.fall(night.storm);
      ready(state, data, snow, car, night.everyYard);
    }
    this.#laid.add(house);
    return true;
  }

  /** They're in this yard, and it's morning in all the others. */
  begin(house: House['id'], night: Night): void {
    this.#here = house;
    this.#night = night;
    this.#job = null;
    this.#laid.clear();
    this.#laid.add(house);
    this.#view.dawn(night.unplowed);
  }

  /** There's still something to get ready, as far as it knew the last time it looked. */
  busy = true;

  /** What it's on, for the log, with how long it took over it last time and the longest it went without a look at the clock (ms). */
  doing = '';
  tookMs = 0;
  stepMs = 0;

  /** Gets on with it for this long (ms). */
  work(state: GameState, ms: number): void {
    this.tookMs = this.stepMs = 0;
    if (ms <= 0) return;
    const from = performance.now();
    let now = from;
    do {
      this.#job ??= this.#next(state);
      this.busy = this.#job !== null;
      if (!this.#job) return;
      const began = now;
      const got = this.#job.next();
      now = performance.now();
      this.tookMs = now - from;
      this.stepMs = Math.max(this.stepMs, now - began);
      if (got.done) this.#job = null;
      // It's waiting for something, so there's no use in asking again before the next frame.
      else if (got.value === 'wait') return;
    } while (now < from + ms);
  }

  #next(state: GameState): Generator | null {
    const job = this.#pick(state);
    if (!job) this.doing = '';
    return job;
  }

  /** Says what it is, as it starts on it. */
  *#as(what: string, job: Generator): Generator {
    this.doing = what;
    yield* job;
  }

  #pick(state: GameState): Generator | null {
    // The store takes its turn with them: when it's the nearest, or there's nothing else to do.
    const store = this.#view.storeReady ? null : this.#as('store', this.#view.raiseStore());
    // Career starts in the garage at home, so that's first, unless they've gone straight off to play in a yard.
    const home = this.#view.homeReady ? null : this.#as('home', this.#view.raiseHome());
    if (home && !this.#night?.everyYard) return home;
    if (!this.#view.ridesReady) return this.#as('rides', this.#view.raiseRides());
    if (!this.#view.townReady) return this.#as('town', this.#view.raiseTown());
    const soon = this.#night && this.asked !== null ? [...this.wanted, this.asked] : this.wanted;
    const wanted = soon.find((house) => !this.shows(house));
    if (wanted) return this.#lay(state, wanted, this.#night);
    if (this.#night) {
      const to = yardsNear(state, this.#data).find(({ house }) => !this.#laid.has(house));
      if (!to || (store && storeAway(state, this.#data) < to.m)) return store ?? home;
      return this.#lay(state, to.house, this.#night);
    }
    if (this.#lean) this.#letGo();
    const all = this.#lean ? this.likely : this.#data.town.homes.map((h) => h.house);
    const next = all.find((house) => !this.#made.has(house));
    return next ? this.#make(next, state.snow.storm) : store;
  }

  /** Lets go of the yards that are neither on show nor about to be. Only in between jobs, since it could be one of those. */
  #letGo(): void {
    const keep = new Set([this.#here, ...this.likely, ...this.wanted]);
    for (const house of [...this.#made]) {
      if (keep.has(house)) continue;
      this.#made.delete(house);
      this.#laid.delete(house);
      this.#grounds.delete(house);
      this.#view.forget(house);
    }
  }

  *#make(house: House['id'], storm: Storm): Generator<unknown, Ground> {
    let ground = this.#grounds.get(house);
    this.doing = `make ${house}`;
    if (!ground) {
      const data = atHouse(this.#data, house);
      yield;
      const snow = yield* SnowField.making(data, storm);
      yield;
      ground = { data, snow, car: new CarSnow(data, storm, undefined, { later: true }) };
      this.#grounds.set(house, ground);
      yield;
    }
    this.doing = `raise ${house}`;
    yield* this.#view.raise(ground.data, ground);
    this.#made.add(house);
    return ground;
  }

  /** Without a night, it's only to be looked at, in the snow that lies where they'd start. */
  *#lay(state: GameState, house: House['id'], night: Night | null): Generator {
    const { storm, icy } = night ?? state.snow;
    const { data, snow, car } = yield* this.#make(house, storm);
    snow.snowedIn = night?.unplowed === true;
    snow.left = state.town !== null && leftFrom(state.town.leavers, house);
    this.doing = `snow on ${house}`;
    yield* snow.falling(storm, icy);
    yield* car.falls(storm);
    yield;
    const kept = night
      ? ready(state, data, snow, car, night.everyYard)
      : { snow, car, snowman: newSnowman(data) };
    yield;
    this.doing = `spread ${house}`;
    if (kept) yield* this.#view.spread(data, kept);
    this.#laid.add(house);
  }
}
