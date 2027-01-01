import type { Log } from '@qcfailed/kit/logs';
import {
  asLoaded,
  buy,
  buyGear,
  buyRide,
  type Career,
  type Chapter,
  careerJob,
  endingIn,
  fromSave,
  getPaid,
  hourOf,
  justBought,
  lastStretch,
  newCareer,
  type Offer,
  offers,
  morningOf,
  onTv,
  openLoop,
  sleep,
  stillWaits,
  takeRide,
  toSave,
  type Used,
  watched,
  wellTravelled,
  wentTo,
  type Worked,
  turnPage,
  priceOf,
} from '../core/career';
import { earned, isOver } from '../core/editions';
import { drives, packs } from '../core/garage';
import { lessonDue, lessonIds, type Moment } from '../core/lessons';
import { isStorm } from '../core/storm';
import type { Edition, Fitted, GameData, Recipe, RideId, ToolId, VehicleId, Ware } from '../data';
import { app, storage } from './app';

/**
 * Career as it stands on this device: which day it is, the job they're out on, and what's saved. It
 * saves at every step between jobs. A job they're in the middle of isn't in it, so closing the page
 * then leaves that neighbor still waiting.
 */
export class Desk {
  readonly #data: GameData;
  readonly #log: Log;
  readonly #edition: Edition;
  #career: Career;
  #out: Offer | null = null;
  /** The save as this page last read or wrote it. */
  #text: string | null = null;
  /** Whether it's saved. One that a link has started is only for looking at, and leaves their own as it was. */
  readonly #keeps: boolean;

  /** What was on their map before a career kept that for itself. */
  readonly #mapped: readonly string[];

  constructor(data: GameData, log: Log, edition: Edition, mapped: readonly string[] = []) {
    this.#mapped = mapped;
    this.#data = data;
    this.#log = log;
    this.#edition = edition;
    const { save, from } = edition;
    const aside = this.#aside();
    this.#keeps = aside === null;
    this.#career =
      aside ??
      this.#load(save) ??
      (from === undefined ? null : this.#load(from)) ??
      this.#ahead() ??
      newCareer(data);
  }

  get edition(): Edition {
    return this.#edition;
  }

  get career(): Career {
    return this.#career;
  }

  /** Which morning of which career it is. It changes whenever everything's snowed under again. */
  get morning(): string {
    const { day, night } = this.#career;
    return [this.#starts, day, night].join();
  }
  #starts = 0;

  /** The road somebody wants plowed today, if they've what it takes, so the town's left that one alone. */
  get toPlow(): 'sides' | undefined {
    const { calls } = this.#career;
    return calls.includes('sides') ? 'sides' : undefined;
  }

  /** They've got to somewhere, so it's on their map. That's kept at once. Returns whether it's news. */
  went(place: string): boolean {
    if (this.#career.been.includes(place)) return false;
    this.catchUp();
    this.#career = wentTo(this.#career, place);
    this.#save();
    return true;
  }

  /** The job they're out on, until it's paid. */
  get out(): Offer | null {
    // Nobody's paid for a car they can't clear.
    return this.#out && asLoaded(this.#data, this.#career, this.#out);
  }

  /** Changes what's in the back of the car. That's kept, so it's still in there tomorrow. */
  load(load: readonly ToolId[]): void {
    this.catchUp();
    // Played on somewhere else, and there's a bigger or a smaller back to put it in, or it isn't all theirs.
    if (!packs(this.#data, this.#career, load)) return;
    this.#career = { ...this.#career, load };
    this.#save();
    this.#log.log('career.loaded', { load: load.join(), day: this.#career.day });
  }

  /** What they'll go to work in. What's loaded goes over into it. Returns what there's no room for, so it's on the wall. */
  ride(is: RideId): ToolId[] {
    this.catchUp();
    const had = this.#career.load;
    const next = takeRide(this.#data, this.#career, is, this.out);
    if (!next || is === drives(this.#data, this.#career)) return [];
    this.#career = next;
    this.#save();
    this.#log.log('career.ride', { ride: is, load: next.load.join(), day: next.day });
    return had.filter((t) => !next.load.includes(t));
  }

  /** They haven't done a thing in it yet, or been given a start by a link. */
  get fresh(): boolean {
    const { day, money, worked } = this.#career;
    return day === 1 && money === 0 && worked.length === 0;
  }

  /** This was the demo, and that's the end of it. */
  get over(): boolean {
    return isOver(this.#data, this.#edition, this.#career);
  }

  offers(): Offer[] {
    return offers(this.#data, this.#career);
  }

  /** The yard an offer is about. */
  job(offer: Offer): Recipe {
    return careerJob(this.#data, this.#career, offer.neighbor);
  }

  /**
   * The game can be open twice on one device. If the other one's been played since, this carries on from there, so
   * an old tab never puts back a career they've left behind.
   */
  catchUp(): void {
    if (!this.#keeps) return;
    let text: string | null;
    try {
      text = storage.getItem(this.#edition.save);
    } catch {
      return;
    }
    if (text === null || text === this.#text) return;
    this.#career = this.#load(this.#edition.save) ?? this.#career;
    this.#starts++;
  }

  take(offer: Offer): Recipe {
    this.#out = offer;
    return this.job(offer);
  }

  /** Back without having done anything there, so they're still waiting. */
  drop(): void {
    this.#out = null;
  }

  /** Done there, or as good as: paid for whatever share of it (whole percent), less what they used up. */
  paid(percent: number, used: Used): Worked | null {
    const offer = this.out;
    if (!offer) return null;
    this.#out = null;
    this.catchUp();
    // Paid for already, or that day's over, somewhere else.
    if (!stillWaits(this.#data, this.#career, offer)) return null;
    const hour = hourOf(this.#data, this.#career);
    this.#career = getPaid(this.#data, this.#career, offer, percent, used);
    this.#save();
    const { day, money, worked } = this.#career;
    const last = worked.at(-1) as Worked;
    this.#log.log('career.paid', { ...last, of: offer.pays, day, hour, money });
    return last;
  }

  /** Buys something from the shop, if they can. */
  buy({ tool, price }: Ware): boolean {
    this.catchUp();
    const next = buy(this.#data, this.#career, tool);
    if (!next) return false;
    this.#career = next;
    this.#save();
    this.#log.log('career.bought', { tool, price, day: next.day, money: next.money });
    return true;
  }

  /** Buys something to drive, if they can. */
  buyRide(ride: VehicleId): boolean {
    this.catchUp();
    const price = priceOf(this.#data, this.#career, ride);
    const next = buyRide(this.#data, this.#career, ride);
    if (!next) return false;
    this.#career = next;
    this.#save();
    this.#log.log('career.bought', { ride, price, day: next.day, money: next.money });
    return true;
  }

  /** Buys something for the front of the truck, if they can. */
  buyGear(what: Fitted): boolean {
    this.catchUp();
    const next = buyGear(this.#data, this.#career, what);
    if (!next) return false;
    this.#career = next;
    this.#save();
    const { price } = this.#data[what].sale;
    this.#log.log('career.bought', { [what]: true, price, day: next.day, money: next.money });
    return true;
  }

  /** They're through what shut the loop off. That's kept at once, whatever becomes of the job they're on. */
  openLoop(): void {
    this.catchUp();
    if (this.#career.opened) return;
    this.#career = openLoop(this.#data, this.#career);
    this.#save();
    this.#log.log('career.opened', { day: this.#career.day });
  }

  /** They're driving off in this. Returns the chapter that's the end of, if it is, and that's kept at once. */
  driveOff(ride: RideId): Chapter | null {
    const ends = endingIn(this.#data, this.#career, ride);
    if (!ends) return null;
    this.catchUp();
    this.#career = turnPage(this.#career);
    this.#save();
    this.#log.log('career.chapter', { ended: this.#career.ended, day: this.#career.day });
    return ends;
  }

  /** A walk round town with no job on: the yard the next one's in, or anybody's, lying behind it. */
  dayOff(): Recipe {
    const first = this.offers().find((o) => !o.neighbor.route);
    const { neighbors } = this.#data.career;
    const neighbor = first?.neighbor ?? neighbors[0];
    if (!neighbor) throw new Error('There are no neighbors');
    return careerJob(this.#data, this.#career, neighbor);
  }

  /** The card about something new to put up here. Never a second one in the same place before they've been out on a job. */
  lesson(moment: Moment): ReturnType<typeof lessonDue> {
    return this.#toldAt.includes(`${this.#slot} ${moment.at}`)
      ? null
      : lessonDue(this.#data, this.#career, moment);
  }

  /** They've read it, so that's the last they'll see of it, unless they ask. `at` is where that was. */
  read(id: string, at: Moment['at']): void {
    this.#toldAt = [...this.#toldAt.filter((t) => t.startsWith(this.#slot)), `${this.#slot} ${at}`];
    this.taught(id);
  }

  /** They've had one of the cards, or done one of the steps. */
  taught(id: string): void {
    if (this.#career.taught.includes(id)) return;
    this.catchUp();
    this.#career = { ...this.#career, taught: [...this.#career.taught, id] };
    this.#save();
    this.#log.log('career.taught', { id, day: this.#career.day });
  }

  /** They know how it goes, so there'll be no more of any of it. */
  skipLessons(): void {
    this.catchUp();
    this.#career = { ...this.#career, taught: lessonIds(this.#data) };
    this.#save();
    this.#log.log('career.skipLessons', { day: this.#career.day });
  }

  /** They'd like to be shown how again, from the next thing they do. */
  stepsAgain(): void {
    this.catchUp();
    const steps = this.#data.lessons.steps.map((s): string => s.id);
    this.#career = {
      ...this.#career,
      taught: this.#career.taught.filter((id) => !steps.includes(id)),
    };
    this.#save();
    this.#log.log('career.stepsAgain', { day: this.#career.day });
  }

  /** Which part of which day it is. */
  get #slot(): string {
    return `${String(this.#career.day)}.${String(this.#career.worked.length)}`;
  }
  #toldAt: string[] = [];

  sleep(): void {
    const { day, money, worked } = this.#career;
    this.#log.log('career.sleep', { day, jobs: worked.length, money });
    this.#out = null;
    this.#career = sleep(this.#data, this.#career);
    this.#save();
  }

  /** What's on TV this morning, if they haven't watched it: whether they've what it's about already. */
  get onTv(): { ready: boolean } | null {
    return onTv(this.#data, this.#career);
  }

  /** They have now, or they've turned it off. */
  watched(skipped: boolean): void {
    this.catchUp();
    this.#career = watched(this.#career);
    this.#save();
    this.#log.log('career.watched', { day: this.#career.day, skipped });
  }

  startOver(): void {
    const { day, money } = this.#career;
    this.#log.log('career.startOver', { day, money });
    this.#out = null;
    this.#career = newCareer(this.#data);
    this.#starts++;
    this.#toldAt = [];
    this.#save();
  }

  #load(key: string): Career | null {
    try {
      const text = storage.getItem(key);
      if (text === null) return null;
      if (key === this.#edition.save) this.#text = text;
      const career = fromSave(this.#data, text, this.#mapped);
      if (career) {
        const { day, money, worked } = career;
        this.#log.log('career.load', { key, day, money, jobs: worked.length });
      } else this.#log.log('career.discarded');
      return career;
    } catch {
      // No storage here, so a career lasts until the page closes.
      return null;
    }
  }

  /**
   * For playtests: a new career opened with ?with=pusher starts the moment that's been bought, and one
   * opened with ?money=65 starts with that much saved, after a night of whatever ?storm=deep asks for. Either way they've been
   * all over town by then.
   */
  #ahead(): Career | null {
    const ask = new URLSearchParams(location.search);
    const money = Number(ask.get('money'));
    if (Number.isSafeInteger(money) && money > 0) {
      const fell = ask.get('storm');
      const start = newCareer(this.#data);
      const storm = isStorm(this.#data, fell) ? fell : start.storm;
      this.#log.log('career.ahead', { money, storm });
      return wellTravelled(this.#data, { ...start, money, storm });
    }
    const tool = ask.get('with');
    if (!tool) return null;
    const career = justBought(this.#data, tool as ToolId | VehicleId | Fitted | 'loop');
    if (career) this.#log.log('career.ahead', { tool, jobs: career.worked.length });
    return career && wellTravelled(this.#data, career);
  }

  /**
   * For showing somebody something: a career that a link starts and nothing keeps, over whatever they've saved. ?opening
   * is the very start, and ?day=hall and ?day=doctor the mornings those are gold, and can't wait. So are ?day=hens, shop, dance,
   * firewood, ice, inn and sale, for the missions that call themselves that (career.ts), and ?day=freeze the morning that one's
   * on TV. ?day=truck is the last stretch of chapter one: all that's left is to buy it and drive off.
   */
  #aside(): Career | null {
    const ask = new URLSearchParams(location.search);
    const day = ask.get('day');
    const start = newCareer(this.#data);
    if (day === null) return ask.has('opening') ? start : null;
    const { missions, urgent, neighbors } = this.#data.career;
    const named = neighbors.find((n) => n.mission?.id === day)?.id ?? day;
    const id = day === 'doctor' ? urgent.who[0] : missions.list.find((m) => m === named);
    const told = day === 'freeze' ? neighbors.find((n) => n.mission?.freeze)?.id : undefined;
    const career =
      told !== undefined
        ? morningOf(this.#data, told, true)
        : id === undefined
          ? lastStretch(this.#data, day)
          : morningOf(this.#data, id);
    if (career) this.#log.log('career.aside', { day: career.day, for: day });
    return career;
  }

  #save(): void {
    if (!this.#keeps) return;
    for (const { id } of earned(this.#data, this.#career)) app?.earn(id);
    try {
      const text = toSave(this.#career);
      storage.setItem(this.#edition.save, text);
      this.#text = text;
    } catch {
      // The same.
    }
  }
}
