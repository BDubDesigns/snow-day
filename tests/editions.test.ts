import { describe, expect, it } from 'vitest';
import { type Career, getPaid, newCareer, offers, sleep } from '../src/core/career';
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
    for (let i = 0; i < 12 && !isOver(data, demo, career); i++) {
      seen.push(false);
      // They buy what they've saved for as soon as they can.
      const next = data.career.shop.find((w) => !career.tools.includes(w.tool));
      if (next && next.price <= career.money)
        career = {
          ...career,
          money: career.money - next.price,
          tools: [...career.tools, next.tool],
        };
      const last = offers(data, career).at(-1);
      career = last ? work(career, last.neighbor.id) : sleep(career);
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

  it("can be one neighbor's job, done or left early", () => {
    const edition = ending({ at: 'job', neighbor: 'birch' });
    const one = work(start, 'alder');
    expect(isOver(data, edition, one)).toBe(false);
    expect(isOver(data, edition, work(one, 'birch', 40))).toBe(true);
  });

  it('can be the end of a day', () => {
    const edition = ending({ at: 'day', day: 2 });
    expect(isOver(data, edition, sleep(start))).toBe(false);
    expect(isOver(data, edition, sleep(sleep(start)))).toBe(true);
  });

  it('comes round for somebody who puts off the job it ends with', () => {
    const seen: number[] = [];
    let career = start;
    while (!isOver(data, demo, career) && career.day < 20) {
      const other = offers(data, career).find((o) => o.neighbor.id !== 'linden');
      seen.push(career.day);
      career = other ? work(career, other.neighbor.id) : sleep(career);
    }
    expect(career.day).toBe(4);
    expect(seen.at(-1)).toBe(3);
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
  });

  it('says what is next in the shop', () => {
    expect(nextUp(data, start)).toBe('pusher');
    expect(nextUp(data, { ...start, tools: ['red', 'pusher', 'brush'] })).toBe('steel');
    const all = data.career.shop.map((w) => w.tool);
    expect(nextUp(data, { ...start, tools: ['red', ...all] })).toBeUndefined();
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
