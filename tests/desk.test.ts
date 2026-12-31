import type { Log } from '@qcfailed/kit/logs';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Career, newCareer, toSave } from '../src/core/career';
import { Desk } from '../src/view/desk';
import { game as data } from './play';

const kept = new Map<string, string>();
Object.assign(globalThis, {
  location: { search: '' },
  localStorage: {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, text: string) => kept.set(name, text),
  },
});

const log = { log: () => undefined } as unknown as Log;
const edition = data.editions.full;
/** Everything the drift takes, on a day nothing's been done yet. */
const digger: Career = {
  ...newCareer(data),
  ...{ day: 8, money: 40, plow: true, thrower: true },
  ...{ tools: ['red', 'pusher', 'brush', 'steel', 'salt'], rides: ['truck'] },
};
const open = (career: Career): Desk => {
  kept.set(edition.save, toSave(career));
  return new Desk(data, log, edition);
};
const takeOut = (desk: Desk, id: string): number => {
  const offer = desk.offers().find((o) => o.neighbor.id === id);
  if (!offer) throw new Error(`${id} isn't calling`);
  desk.take(offer);
  return offer.pays;
};

beforeEach(() => {
  kept.clear();
});

describe('the desk', () => {
  it('pays for the drift, though by then the drift is gone', () => {
    const desk = open(digger);
    const pays = takeOut(desk, 'drift');
    desk.openLoop();
    expect(desk.offers().some((o) => o.neighbor.id === 'drift')).toBe(false);
    expect(desk.paid(100, 0)?.paid).toBe(pays);
    expect(desk.career.money).toBe(40 + pays);
    // And the road in there is somebody's job the same day.
    expect(desk.offers().map((o) => o.neighbor.id)).toContain('loop');
  });

  it('pays once for a job, however many times the game is open', () => {
    const [one, two] = [open(digger), new Desk(data, log, edition)];
    const pays = takeOut(one, 'drift');
    takeOut(two, 'drift');
    one.openLoop();
    expect(one.paid(100, 0)?.paid).toBe(pays);
    two.openLoop();
    expect(two.paid(100, 0)).toBeNull();
    expect(two.career.money).toBe(40 + pays);
  });

  it('never puts an old career back by loading the car', () => {
    const [one, two] = [open(digger), new Desk(data, log, edition)];
    one.sleep();
    two.load(['steel', 'brush']);
    expect(two.career).toMatchObject({ day: 9, load: ['steel', 'brush'] });
    // Nor puts in what isn't theirs.
    const early = open(newCareer(data));
    early.load(['red', 'salt']);
    expect(early.career.load).toEqual(['red']);
  });
});
