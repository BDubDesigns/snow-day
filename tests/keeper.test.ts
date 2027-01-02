import type { Log } from '@qcfailed/kit/logs';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Career, getPaid, morningOf, newCareer, offers, toSave } from '../src/core/career';
import { VERSION } from '../src/core/saves';
import { Desk } from '../src/view/desk';
import { Keeper } from '../src/view/keeper';
import { game as data } from './play';

const kept = new Map<string, string>();
/** How many more characters there's room for. */
let room = Infinity;
Object.assign(globalThis, {
  location: { search: '' },
  localStorage: {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, text: string) => {
      if (text.length > room) throw new Error('QuotaExceededError');
      kept.set(name, text);
    },
  },
});
const said: string[] = [];
const log = {
  log: (what: string, about: object) => said.push(`${what} ${JSON.stringify(about)}`),
} as unknown as Log;

const { full, demo } = data.editions;
const KEY = full.save;
const later: Career = { ...newCareer(data), day: 9, money: 400, tools: ['red', 'pusher'] };
const newer = JSON.stringify({ ...later, version: VERSION + 1 });
const desk = (edition = full): Desk => new Desk(data, log, edition);
const keeper = (edition = full): Keeper => new Keeper(data, log, edition, []);
const asides = (): string[] => [...kept.keys()].filter((key) => key.includes('-kept-'));

beforeEach(() => {
  kept.clear();
  said.length = 0;
  room = Infinity;
});

describe('a save that will not open', () => {
  it("is put aside just as it was, and they play on with a new one that's saved", () => {
    kept.set(KEY, '{"version":1,"day":');
    const d = desk();
    expect(d.shut).toBe('garbled');
    expect(d.fresh).toBe(true);
    d.sleep();
    expect(JSON.parse(kept.get(KEY) ?? '')).toMatchObject({ day: 2 });
    expect(asides()).toEqual([`${KEY}-kept-1`]);
    expect(JSON.parse(kept.get(`${KEY}-kept-1`) ?? '')).toEqual({
      why: 'garbled',
      text: '{"version":1,"day":',
    });
    // And that's the last that's said of it.
    expect(desk().shut).toBeNull();
  });

  it('never goes over another one that was, and the same one only goes there once', () => {
    for (const text of ['one', 'one', 'two', 'one', 'three']) {
      kept.set(KEY, text);
      expect(keeper().open()).toBeNull();
    }
    expect(asides()).toHaveLength(3);
  });

  it('is left where it is if there is no room to put it aside', () => {
    kept.set(KEY, 'garbled');
    room = 20;
    const d = desk();
    room = Infinity;
    d.sleep();
    expect(kept.get(KEY)).toBe('garbled');
    expect(asides()).toEqual([]);
  });

  it('is never written over if a newer game made it, and opens once this one is as new', () => {
    kept.set(KEY, newer);
    const d = desk();
    expect(d.shut).toBe('newer');
    d.sleep();
    d.startOver();
    expect(desk().shut).toBe('newer');
    expect([...kept]).toEqual([[KEY, newer]]);
  });

  it('may have come from another tab that has been updated meanwhile', () => {
    kept.set(KEY, toSave(later));
    const d = desk();
    expect(d.career.day).toBe(9);
    kept.set(KEY, newer);
    d.sleep();
    expect(d.career.day).toBe(10);
    expect(d.shut).toBe('newer');
    expect(kept.get(KEY)).toBe(newer);
  });
});

describe('a save that opens', () => {
  it('has a copy put aside first if some of it has no place any more', () => {
    const text = JSON.stringify({
      ...(JSON.parse(toSave(later)) as object),
      rides: ['hovercraft'],
    });
    kept.set(KEY, text);
    const d = desk();
    expect(d.shut).toBeNull();
    expect(d.career).toMatchObject({ day: 9, money: 400, rides: [] });
    d.sleep();
    expect(JSON.parse(kept.get(`${KEY}-kept-1`) ?? '')).toEqual({ why: 'rides.hovercraft', text });
  });

  it('leaves nothing else behind when there is nothing wrong with it', () => {
    kept.set(KEY, toSave(later));
    desk().sleep();
    expect([...kept.keys()]).toEqual([KEY]);
  });

  it('is not written over by one that has lost their money', () => {
    kept.set(KEY, toSave(later));
    const k = keeper();
    const career = k.open() as Career;
    k.save({ ...career, money: NaN });
    k.save({ ...career, day: NaN });
    expect(kept.get(KEY)).toBe(toSave(later));
    expect(said.filter((line) => line.startsWith('career.notSaved'))).toHaveLength(1);
    k.save({ ...career, day: 10 });
    expect(JSON.parse(kept.get(KEY) ?? '')).toMatchObject({ day: 10, money: 400 });
  });

  it('is still there when there is no room for the next, which goes in as soon as there is', () => {
    kept.set(KEY, toSave(later));
    const d = desk();
    room = 0;
    d.sleep();
    d.sleep();
    expect(kept.get(KEY)).toBe(toSave(later));
    room = Infinity;
    d.sleep();
    expect(JSON.parse(kept.get(KEY) ?? '')).toMatchObject({ day: 12 });
  });
});

describe("the demo's career", () => {
  const dawn = morningOf(data, 'pruitt') as Career;
  const [walk] = offers(data, dawn);
  if (!walk) throw new Error('Nobody called');
  /** As the demo leaves it: Mr. Pruitt's just paid them. */
  const over = getPaid(data, dawn, walk, 100);

  it('carries on in the full game, which never touches it', () => {
    kept.set(demo.save, toSave(over));
    expect(desk(demo).over).toBe(true);
    const d = desk();
    expect(d.career).toEqual(over);
    expect(d.over).toBe(false);
    d.sleep();
    expect(kept.get(demo.save)).toBe(toSave(over));
    expect(desk().career.day).toBe(over.day + 1);
    // From then on they're apart, whatever becomes of the demo's.
    kept.set(demo.save, toSave(newCareer(data)));
    expect(desk().career.day).toBe(over.day + 1);
  });

  it('stays in the demo with the one line in editions.ts that says so taken out', () => {
    kept.set(demo.save, toSave(over));
    const { save, title, arcade, friends, workshop } = full;
    expect(desk({ save, title, arcade, friends, workshop }).fresh).toBe(true);
  });

  it('never takes the place of their own, even one that will not open', () => {
    kept.set(demo.save, toSave(over));
    kept.set(KEY, newer);
    expect(desk().fresh).toBe(true);
    expect(kept.get(KEY)).toBe(newer);
  });

  it('does not stop the full game from saving if it will not open there', () => {
    kept.set(demo.save, newer);
    const d = desk();
    expect(d.shut).toBe('garbled');
    d.sleep();
    expect(JSON.parse(kept.get(KEY) ?? '')).toMatchObject({ day: 2 });
    expect(kept.get(demo.save)).toBe(newer);
  });
});
