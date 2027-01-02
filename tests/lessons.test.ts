import { describe, expect, it } from 'vitest';
import {
  buyAndLoad,
  type Career,
  fromSave,
  getPaid,
  justBought,
  morningOf,
  newCareer,
  type Offer,
  offers,
  sleep,
  toSave,
} from '../src/core/career';
import { lessonDue, lessonIds, longSince, type Moment, wordsAgain } from '../src/core/lessons';
import { parseGameData, rawGameData } from '../src/data';
import { cardPicture } from '../src/view/cardPictures';
import { toolPicture } from '../src/view/toolPictures';
import { game as data } from './play';

const { cards } = data.lessons;

/** Somebody playing Career, who's told about each new thing the way the game does it (view/desk.ts). */
class Player {
  career: Career;
  /** Every card they've had, with the day and how many jobs they'd done by then. */
  readonly had: { id: string; day: number; jobs: number }[] = [];
  /** Where they've had one since they were last out on a job. */
  #told: string[] = [];

  constructor(career = newCareer(data)) {
    this.career = career;
  }

  #look(moment: Moment): void {
    const { day, worked } = this.career;
    const slot = `${String(day)}.${String(worked.length)} ${moment.at}`;
    const due = this.#told.includes(slot) ? null : lessonDue(data, this.career, moment);
    if (!due) return;
    this.#told.push(slot);
    this.had.push({ id: due.card.id, day, jobs: worked.length });
    this.career = { ...this.career, taught: [...this.career.taught, due.card.id] };
  }

  /** A day of it: every job there's time for, best paid first or whoever's `wanted`, and the pusher when they can. */
  day(percent = 100, wanted: string[] = []): this {
    this.#look({ at: 'garage' });
    for (;;) {
      this.#look({ at: 'board' });
      this.career = buyAndLoad(data, this.career, 'pusher') ?? this.career;
      this.#look({ at: 'board' });
      const all = offers(data, this.career);
      const out = all.find((o) => wanted.includes(o.neighbor.id)) ?? all[0];
      if (!out) break;
      this.#look({ at: 'yard', out });
      this.career = getPaid(data, this.career, out, percent);
      const paid = this.career.worked.at(-1);
      if (paid && percent === 100) this.#look({ at: 'paid', paid });
    }
    this.career = sleep(data, this.career);
    return this;
  }
}

describe('the cards about something new', () => {
  it('come one at a time over the first eight days, each on the day it belongs to', () => {
    const p = new Player();
    for (let d = 1; d <= 8; d++) p.day(100, ['pruitt', 'rowan']);
    expect(p.had.map(({ id, day, jobs }) => `${String(day)}.${String(jobs)} ${id}`)).toEqual([
      '1.0 start',
      '1.0 walk',
      '1.1 paid',
      '1.1 few',
      '1.2 store',
      '1.3 evening',
      '2.0 mission',
      '2.1 everybody',
      '3.0 wet',
      '4.0 rush',
      '4.0 longWalk',
      '8.0 deep',
    ]);
  });

  it('never come twice, nor two in one place without a job in between, however somebody plays', () => {
    for (const percent of [100, 40])
      for (const wanted of [[], ['pruitt'], ['birch', 'hawthorn'], ['rowan', 'grange']]) {
        const p = new Player();
        for (let d = 0; d < 25; d++) p.day(d % 4 === 3 ? 10 : percent, wanted);
        expect(new Set(p.had.map((h) => h.id)).size).toBe(p.had.length);
        const most = new Map<string, number>();
        for (const h of p.had) {
          const slot = `${String(h.day)}.${String(h.jobs)}`;
          most.set(slot, (most.get(slot) ?? 0) + 1);
        }
        // At the most it's one at the board and one in the yard.
        expect(Math.max(...most.values())).toBeLessThanOrEqual(2);
      }
  });

  it('only promise both neighbors, and a mission in the morning, when that is how it goes', () => {
    const { few } = data.career.firstDays;
    // Mrs. Alder's finished, or given up on, on the first day or after some slept away.
    for (const percent of [100, 30])
      for (const nights of [0, 1, 4]) {
        let c = newCareer(data);
        for (let n = 0; n < nights; n++) c = sleep(data, c);
        c = getPaid(data, c, offers(data, c)[0] as Offer, percent);
        expect(lessonDue(data, c, { at: 'board' })?.card.id).toBe('few');
        for (const id of few) {
          const offer = offers(data, c).find((o) => o.neighbor.id === id);
          expect(offer).toBeDefined();
          c = getPaid(data, c, offer as Offer, percent);
        }
        const [first, ...others] = offers(data, sleep(data, c));
        expect([first?.story, others.length]).toEqual([true, 0]);
      }
  });

  it('wait for whoever sleeps the days away', () => {
    const p = new Player();
    const { career } = p;
    p.career = sleep(data, sleep(data, sleep(data, career)));
    expect(lessonDue(data, p.career, { at: 'board' })).toBeNull();
    p.day();
    expect(p.had.map((h) => h.id)).toEqual(expect.arrayContaining(['walk', 'paid', 'few']));
    expect(p.had.every((h) => h.day === 4)).toBe(true);
  });

  it('say who it is and when it is due, for the ones that have to', () => {
    const at = (id: string, when?: 'rush'): ReturnType<typeof lessonDue> =>
      lessonDue(data, morningOf(data, id, when) as Career, { at: 'board' });
    // The town hall's first time is a mission with no hurry to it. It's the second time that there is one.
    expect(at('hall')).toMatchObject({ card: { id: 'mission' }, words: { who: 'Town hall' } });
    expect(at('hall')?.words.by).toBeUndefined();
    expect(at('hall', 'rush')).toMatchObject({
      card: { id: 'rush' },
      words: { who: 'Town hall', by: 'morning' },
    });
    expect(data.career.neighbors.find((n) => n.id === 'hall')?.name).toBe('Town hall');
  });

  it('leave out what somebody has been doing for days, in a career from before there were any', () => {
    const old = (change: Partial<Career>): Career => {
      const saved = { ...newCareer(data), ...change, everybody: undefined, taught: undefined };
      return fromSave(data, JSON.stringify({ version: 1, ...saved })) as Career;
    };
    const done = ['alder', 'birch', 'pruitt'];
    const tools = ['red', 'pusher'] as Career['tools'];
    // The town hall's new to them, and so are a rush and a snowblower, so they still hear about those.
    expect([...old({ day: 12, night: 12, done, tools, load: tools }).taught].sort()).toEqual(
      lessonIds(data)
        .filter((id) => !['mission', 'rush', 'driveway', 'trunk'].includes(id))
        .sort(),
    );
    const third = old({ day: 3, night: 3, storm: 'wet', done: ['alder'] });
    for (const id of ['few', 'everybody']) expect(third.taught).toContain(id);
    for (const id of ['wet', 'deep', 'rush', 'longWalk']) expect(third.taught).not.toContain(id);
    expect(old({}).taught).toEqual([]);
  });

  it('are kept in the save, and only the ones there are', () => {
    const c: Career = { ...newCareer(data), taught: ['few', 'store'] };
    expect(fromSave(data, toSave(c))?.taught).toEqual(
      cards.map((l) => l.id).filter((id) => c.taught.includes(id)),
    );
    const odd = JSON.stringify({ ...(JSON.parse(toSave(c)) as object), taught: ['gone', 'few'] });
    expect(fromSave(data, odd)?.taught).toEqual(['few']);
  });

  it('are behind anybody a playtest link drops in the middle', () => {
    const c = justBought(data, 'truck') as Career;
    expect(c.taught).toEqual(longSince(data, c));
    // How to hold a shovel is a thing of the past as well.
    for (const { id } of data.lessons.steps) expect(c.taught).toContain(id);
    expect(c.taught).toContain('store');
    expect(lessonDue(data, c, { at: 'board' })).toBeNull();
  });

  it('are short, and have a picture of what they show', () => {
    for (const { title, says, shows, storm } of cards) {
      expect(title.length).toBeLessThanOrEqual(34);
      expect(says.length).toBeLessThanOrEqual(150);
      expect(says.split(/[.!?] /).length).toBeLessThanOrEqual(2);
      expect(data.career.weather.pays).toHaveProperty(storm ?? 'fresh');
      for (const s of shows)
        expect(
          'tool' in s ? toolPicture(s.tool) : cardPicture(s.yard, s.storm ?? 'fresh', 'midday'),
        ).toBeTruthy();
    }
    // What skipping them asks is on the same card.
    const { sure } = data.lessons;
    expect(sure.title.length).toBeLessThanOrEqual(34);
    expect(sure.says.length).toBeLessThanOrEqual(150);
    expect(data.lessons.waitS).toBeGreaterThanOrEqual(2);
    expect(data.lessons.waitS).toBeLessThanOrEqual(4);
  });

  it('start over with a new career, and can be read again with nobody to say who it was about', () => {
    expect(newCareer(data).taught).toEqual([]);
    for (const card of cards) {
      const words = wordsAgain(data, card);
      const gaps = [...`${card.title}${card.says}`.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      for (const gap of gaps) {
        const from = gap === 'price' ? 'tool' : gap;
        if (from !== 'store') expect(words, card.id).toHaveProperty(from as string);
      }
    }
  });

  it('are checked when the game starts', () => {
    const with_ = (change: object) => (): unknown => {
      const raw = structuredClone(rawGameData);
      Object.assign(raw.lessons.cards[0] as object, change);
      return parseGameData(raw);
    };
    expect(with_({})).not.toThrow();
    expect(with_({ id: 'store' })).toThrow('share this id');
    expect(with_({ when: 'storm' })).toThrow('says which');
    expect(with_({ says: 'It costs {much}' })).toThrow('nothing to put');
    expect(with_({ shows: [{ yard: 'moon' }] })).toThrow('no job card');
  });
});
