import { describe, expect, it } from 'vitest';
import {
  buy,
  type Career,
  fromSave,
  getPaid,
  morningOf,
  newCareer,
  offers,
  sleep,
  toSave,
} from '../src/core/career';
import { earned, isOver, nextUp } from '../src/core/editions';
import type { Edition } from '../src/data';
import { GameDataError, parseGameData, rawGameData } from '../src/data';
import { data } from './play';

const { web, demo, full } = data.editions;
const start = newCareer(data);
const ending = (ends: NonNullable<Edition['ends']>): Edition => ({ ...demo, ends });
/** One job done, by whoever's asked for or whoever's first. */
const work = (career: Career, id?: string, percent = 100): Career => {
  const offer = offers(data, career).find((o) => id === undefined || o.neighbor.id === id);
  if (!offer) throw new Error('Nobody is waiting');
  return getPaid(data, career, offer, percent);
};
const ids = (career: Career): string[] => earned(data, career).map((a) => a.id);

describe('where the demo ends', () => {
  it('is nowhere on the web, or in the full game', () => {
    const rich = { ...start, day: 90, money: 5000 };
    expect(isOver(data, web, rich)).toBe(false);
    expect(isOver(data, full, rich)).toBe(false);
  });

  it('is somewhere they get to, playing it as it comes', () => {
    let career = start;
    const seen: boolean[] = [];
    for (let i = 0; i < 30 && !isOver(data, demo, career); i++) {
      seen.push(false);
      // They buy what they've saved for as soon as they can.
      const next = nextUp(data, career);
      career = (next && buy(data, career, next)) ?? career;
      const last = offers(data, career).find((o) => o.story) ?? offers(data, career).at(-1);
      career = last ? work(career, last.neighbor.id) : sleep(data, career);
    }
    expect(isOver(data, demo, career)).toBe(true);
    // Not before they've done a few jobs.
    expect(seen.length).toBeGreaterThan(2);
  });

  it('can be the moment they could buy a tool, whether or not they do', () => {
    const edition = ending({ at: 'afford', tool: 'pusher' });
    expect(isOver(data, edition, start)).toBe(false);
    const saved = work(work(start));
    expect(isOver(data, edition, saved)).toBe(true);
    expect(isOver(data, edition, { ...saved, money: 0, tools: ['red', 'pusher'] })).toBe(true);
  });

  it("can be one neighbor's job, once that's finished", () => {
    const edition = ending({ at: 'job', neighbor: 'birch' });
    const one = work(start, 'alder');
    expect(isOver(data, edition, one)).toBe(false);
    // Left early, they're still waiting.
    expect(isOver(data, edition, work(one, 'birch', 40))).toBe(false);
    const done = work(one, 'birch');
    expect(isOver(data, edition, done)).toBe(true);
    // And it stays over, whatever they do about it.
    expect(isOver(data, edition, sleep(data, done))).toBe(true);
  });

  it("is Mr. Pruitt's long walk, well before the day it stops at anyway", () => {
    const career = morningOf(data, 'pruitt') as Career;
    expect(isOver(data, demo, career)).toBe(false);
    expect(isOver(data, demo, work(career, 'pruitt', 60))).toBe(false);
    expect(isOver(data, demo, work(career, 'pruitt'))).toBe(true);
    expect(career.day).toBeLessThan((demo.lastDay as number) - 1);
  });

  it('comes round for somebody who puts that off', () => {
    let career = start;
    let last = 0;
    while (!isOver(data, demo, career) && career.day < 20) {
      last = career.day;
      const ware = nextUp(data, career);
      career = (ware && buy(data, career, ware)) ?? career;
      const other = offers(data, career).find((o) => o.neighbor.id !== 'pruitt');
      career = other ? work(career, other.neighbor.id) : sleep(data, career);
    }
    expect(career.done).not.toContain('pruitt');
    expect(last).toBe(demo.lastDay);
  });

  it('carries on from there in the full game, with everything they had', () => {
    const over = work(morningOf(data, 'pruitt') as Career, 'pruitt');
    expect(full.from).toBe(demo.save);
    const next = fromSave(data, toSave(over)) as Career;
    expect(next).toEqual(over);
    expect(isOver(data, full, next)).toBe(false);
    // The next morning has the first freeze on TV, just as it would have.
    expect(sleep(data, next).news?.about).toBe('rink');
  });

  it('can be the end of a day', () => {
    const edition = ending({ at: 'day', day: 2 });
    expect(isOver(data, edition, sleep(data, start))).toBe(false);
    expect(isOver(data, edition, sleep(data, sleep(data, start)))).toBe(true);
  });

  it('has to be somewhere there is', () => {
    const withDemo = (change: object): unknown => ({
      ...rawGameData,
      editions: { ...rawGameData.editions, demo: { ...rawGameData.editions.demo, ...change } },
    });
    for (const [change, what] of [
      [{ ends: undefined }, /never ends/],
      [{ lastDay: undefined }, /till they choose/],
      [{ ends: { at: 'job', neighbor: 'nobody' } }, /no neighbor with this id/],
      [{ ends: { at: 'afford', tool: 'hands' } }, /none of these/],
      [{ save: full.save }, /full game saves under this name/],
    ] as const) {
      expect(() => parseGameData(withDemo(change))).toThrow(GameDataError);
      expect(() => parseGameData(withDemo(change))).toThrow(what);
    }
  });
});

describe('achievements', () => {
  it('come from the career as it stands', () => {
    expect(ids(start)).toEqual([]);
    const one = work(start);
    expect(ids(one)).toEqual(['FIRST_JOB']);
    // A job left early doesn't count as finished.
    expect(ids(work(start, 'alder', 60))).toEqual([]);
    expect(ids(work(work(one)))).toEqual(['FIRST_JOB', 'FULL_DAY']);
    expect(ids({ ...start, tools: ['red', 'pusher'], rides: ['truck'] })).toEqual([
      'PUSHER',
      'TRUCK',
    ]);
    expect(ids({ ...start, day: 7 })).toEqual(['WEEK']);
    expect(ids({ ...start, feats: ['firecracker'] })).toEqual(['FIRECRACKERS_ONLY']);
  });

  it('says what is next in the shop', () => {
    expect(nextUp(data, start)).toBe('pusher');
    const some: Career = { ...start, tools: ['red', 'pusher', 'brush'] };
    expect(nextUp(data, some)).toBe('snowshoes');
    expect(nextUp(data, { ...some, snowshoes: true })).toBe('steel');
    const tools: Career['tools'] = [...some.tools, 'steel', 'blower', 'salt'];
    expect(nextUp(data, { ...some, tools, snowshoes: true })).toBeUndefined();
  });
});

describe('graphics', () => {
  it('starts a phone and a computer on what each has always had', () => {
    const { start, levels } = data.graphics;
    const at = (id: string): unknown => levels.find((l) => l.id === id)?.tier;
    expect(at(start.touch)).toEqual(data.look.tiers.phone);
    expect(at(start.desk)).toEqual(data.look.tiers.pc);
  });
});
