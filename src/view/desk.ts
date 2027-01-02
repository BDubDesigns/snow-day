import type { Log } from '@qcfailed/kit/logs';
import {
  asLoaded,
  begun,
  buy,
  buyGear,
  buyRide,
  type Career,
  careerJob,
  type Ending,
  endingIn,
  eveningOf,
  firstMorningOf,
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
  savedUpFor,
  sleep,
  type Starting,
  startingOn,
  stockUp,
  stillWaits,
  takeRide,
  toSave,
  type Spent,
  watched,
  wellTravelled,
  wentTo,
  type Worked,
  turnPage,
  priceOf,
} from '../core/career';
import { earned, isOver } from '../core/editions';
import type { Purse } from '../core/purse';
import { drives, packs, repack } from '../core/garage';
import { lessonDue, lessonIds, type Moment } from '../core/lessons';
import { isStorm } from '../core/storm';
import { toyIds } from '../core/belt';
import type {
  Achievement,
  Edition,
  Fitted,
  Fuel,
  GameData,
  Recipe,
  RideId,
  ToolId,
  ToyId,
  VehicleId,
  Ware,
} from '../data';
import { app, storage } from './app';

/** What the job they're on has used up so far. Till it's paid it isn't kept, and nor is that (`#save`). */
interface Tab {
  money: number;
  credit: { melt: number; gas: number };
  spent: Partial<Record<keyof Spent, number>>;
}
const noTab = (): Tab => ({ money: 0, credit: { melt: 0, gas: 0 }, spent: {} });

/**
 * Career as it stands on this device: which day it is, the job they're out on, and what's saved. It
 * saves at every step between jobs. A job they're in the middle of isn't in it, so closing the page
 * then leaves that neighbor still waiting, and whatever they'd used up there is back with them too.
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
    this.#career = repack(this.#career, load);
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
    const theirs = this.#load(this.#edition.save);
    if (theirs) this.#career = this.#back(theirs, -1);
    this.#starts++;
  }

  /** What they have to spend while they work (core/purse.ts). */
  get purse(): Purse {
    const { money, credit, stash } = this.#career;
    return { money, credit, stash };
  }

  /** What the job they're on has cost so far. */
  get spent(): Spent {
    return this.#tab.spent;
  }
  #tab = noTab();

  /** They've been working, and this is what's left. */
  used({ money, credit, stash }: Purse): void {
    const was = this.#career;
    if (money === was.money && credit === was.credit && stash === was.stash) return;
    this.#career = { ...was, money, credit, stash };
    if (!this.#out) {
      // Just messing about. A fraction of a dollar isn't worth writing down.
      if (money !== was.money || stash !== was.stash) this.#save();
      return;
    }
    const tab = this.#tab;
    tab.money += was.money - money;
    for (const what of ['melt', 'gas'] as const)
      tab.credit[what] += was.credit[what] - credit[what];
    for (const toy of toyIds) this.#adds(toy, (was.stash[toy] ?? 0) - (stash[toy] ?? 0));
  }

  /** Another dollar of something, or another toy, for the job they're on. */
  #adds(what: keyof Spent, n: number): void {
    const { spent } = this.#tab;
    if (n) spent[what] = (spent[what] ?? 0) + n;
  }

  /** A dollar's gone on this. */
  spend(what: Fuel): void {
    if (this.#out) this.#adds(what, 1);
  }

  /** The same career with what's on the tab put back, or (-1) taken off again. */
  #back(career: Career, way: 1 | -1): Career {
    const { money, credit, spent } = this.#tab;
    const some = (n: number): number => Math.max(0, n);
    const stash = { ...career.stash };
    for (const toy of toyIds)
      if (spent[toy]) stash[toy] = some((stash[toy] ?? 0) + way * spent[toy]);
    return {
      ...career,
      money: some(career.money + way * money),
      credit: {
        melt: some(career.credit.melt + way * credit.melt),
        gas: some(career.credit.gas + way * credit.gas),
      },
      stash,
    };
  }

  take(offer: Offer): Recipe {
    this.#settle();
    this.#out = offer;
    return this.job(offer);
  }

  /** Back without having done anything there, so they're still waiting. What they used up is gone all the same. */
  drop(): void {
    this.#out = null;
    this.#settle();
  }

  /** Whatever's on the tab is gone for good. */
  #settle(): void {
    const { spent } = this.#tab;
    this.#tab = noTab();
    if (Object.keys(spent).length) this.#save();
  }

  /**
   * Done there, or as good as: paid for whatever share of it (whole percent). `only` is the one toy they did it all with,
   * if they did.
   */
  paid(percent: number, only: ToyId | null = null): Worked | null {
    const offer = this.out;
    if (!offer) return null;
    this.catchUp();
    const { spent } = this.#tab;
    this.#out = null;
    this.#settle();
    // Paid for already, or that day's over, somewhere else.
    if (!stillWaits(this.#data, this.#career, offer)) return null;
    const hour = hourOf(this.#data, this.#career);
    const had = earned(this.#data, this.#career);
    this.#career = getPaid(this.#data, this.#career, offer, percent, { spent, only });
    this.#found = earned(this.#data, this.#career).filter((a) => a.hidden && !had.includes(a));
    for (const { id } of this.#found) this.#log.log('career.found', { id });
    this.#save();
    const { day, money, worked } = this.#career;
    const last = worked.at(-1) as Worked;
    this.#log.log('career.paid', { ...last, of: offer.pays, day, hour, money });
    return last;
  }

  /** The secret achievements that the last job they were paid for earned them. */
  get found(): readonly Achievement[] {
    return this.#found;
  }
  #found: Achievement[] = [];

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

  /** So many of a toy, from somebody who isn't the store. Returns how many they had the money for. */
  stockUp(toy: ToyId, most: number): number {
    this.catchUp();
    let n = 0;
    for (; n < most; n++) {
      const next = stockUp(this.#data, this.#career, toy);
      if (!next) break;
      this.#career = next;
    }
    if (!n) return 0;
    this.#save();
    const { day, money } = this.#career;
    this.#log.log('career.bought', { tool: toy, n, from: 'trunk', day, money });
    return n;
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
  driveOff(ride: RideId): Ending | null {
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
    this.#settle();
    const { day, money, worked } = this.#career;
    this.#log.log('career.sleep', { day, jobs: worked.length, money });
    this.#out = null;
    this.#career = sleep(this.#data, this.#career);
    this.#save();
  }

  /** How the chapter they've woken up in starts, if they haven't seen that. */
  get starting(): Starting | null {
    return startingOn(this.#data, this.#career);
  }

  /** They've shut the alarm off, so they have. */
  begun(): void {
    this.catchUp();
    this.#career = begun(this.#career);
    this.#save();
    this.#log.log('career.begun', { chapter: this.#career.chapter.is, day: this.#career.day });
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
    this.#tab = noTab();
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
   * firewood, ice, inn, sale and driveway, for the missions that call themselves that (career.ts), and ?day=freeze the morning that one's
   * on TV. ?day=truck is the last stretch of chapter one: all that's left is to buy it and drive off. ?day=crackers
   * is that evening, with somebody selling firecrackers in the Plowed Inn's lot. ?day=chapter2 is waking up on the first
   * morning of that one, and ?day=blower is up and about that day with the money for a snowblower.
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
          ? (firstMorningOf(this.#data, Number(/^chapter(\d)$/.exec(day)?.[1])) ??
            savedUpFor(this.#data, day) ??
            lastStretch(this.#data, day === 'crackers' ? 'truck' : day))
          : morningOf(this.#data, id);
    if (career) this.#log.log('career.aside', { day: career.day, for: day });
    return career && day === 'crackers' ? eveningOf(this.#data, career) : career;
  }

  #save(): void {
    if (!this.#keeps) return;
    for (const { id } of earned(this.#data, this.#career)) app?.earn(id);
    try {
      const text = toSave(this.#back(this.#career, 1));
      storage.setItem(this.#edition.save, text);
      this.#text = text;
    } catch {
      // The same.
    }
  }
}
