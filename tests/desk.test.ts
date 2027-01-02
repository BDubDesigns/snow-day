import type { Log } from '@qcfailed/kit/logs';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Career, fromSave, newCareer, toSave } from '../src/core/career';
import { Desk } from '../src/view/desk';
import { game as data, morning } from './play';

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
const digger = morning(newCareer(data), {
  ...{ day: 8, money: 40, plow: true, thrower: true },
  ...{ tools: ['red', 'pusher', 'brush', 'steel', 'salt'], rides: ['truck'] },
});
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
  it('opens on a morning a link asks for, and leaves their own career as it was', () => {
    const theirs = toSave(digger);
    const at = (search: string): Desk => {
      kept.set(edition.save, theirs);
      globalThis.location.search = search;
      const desk = new Desk(data, log, edition);
      globalThis.location.search = '';
      return desk;
    };
    const [alarm, hall, rush] = ['?opening', '?day=hall', '?day=rush'].map(at) as [
      Desk,
      Desk,
      Desk,
    ];
    expect(alarm.fresh).toBe(true);
    expect(hall.offers()[0]).toMatchObject({
      story: true,
      urgent: false,
      neighbor: { id: 'hall' },
    });
    expect(rush.offers().find((o) => o.urgent)?.neighbor.id).toBe('hall');
    for (const desk of [alarm, hall, rush]) {
      const [first] = desk.offers();
      if (!first) throw new Error('Nobody called');
      desk.take(first);
      expect(desk.paid(100)?.paid).toBe(first.pays);
      desk.sleep();
      expect(kept.get(edition.save)).toBe(theirs);
    }
    // Chapter two: in bed, then up with the money for a snowblower, then the driveway itself.
    const [wakes, saved, driveway] = ['chapter2', 'blower', 'driveway'].map((d) =>
      at(`?day=${d}`),
    ) as [Desk, Desk, Desk];
    expect(wakes.starting?.title).toBe('Chapter two');
    wakes.begun();
    expect(wakes.starting).toBeNull();
    const ware = data.career.shop.find((w) => w.tool === 'blower');
    expect(ware && saved.buy(ware)).toBe(true);
    expect(driveway.offers()[0]).toMatchObject({ story: true, neighbor: { id: 'linden' } });
    expect(kept.get(edition.save)).toBe(theirs);
    expect(at('').career).toEqual(digger);
    expect(at('?day=nobody').career).toEqual(digger);
  });

  it('pays for the drift, though by then the drift is gone', () => {
    const desk = open(digger);
    const pays = takeOut(desk, 'drift');
    desk.openLoop();
    expect(desk.offers().some((o) => o.neighbor.id === 'drift')).toBe(false);
    expect(desk.paid(100)?.paid).toBe(pays);
    expect(desk.career.money).toBe(40 + pays);
    // And the road in there is somebody's job the same day.
    expect(desk.offers().map((o) => o.neighbor.id)).toContain('loop');
  });

  it('pays once for a job, however many times the game is open', () => {
    const [one, two] = [open(digger), new Desk(data, log, edition)];
    const pays = takeOut(one, 'drift');
    takeOut(two, 'drift');
    one.openLoop();
    expect(one.paid(100)?.paid).toBe(pays);
    two.openLoop();
    expect(two.paid(100)).toBeNull();
    expect(two.career.money).toBe(40 + pays);
  });

  describe('with money to burn', () => {
    const rich = morning(newCareer(data), {
      ...{ day: 8, money: 60, tools: ['red', 'pusher', 'steel', 'salt', 'blower'] },
      ...{ rides: ['truck'], stash: { firecracker: 9 }, credit: { melt: 0, gas: 2.5 } },
    });
    const saved = (): Career => fromSave(data, kept.get(edition.save) ?? '') as Career;
    /** They go through some of it, as the rules would have it. */
    const use = (desk: Desk): void => {
      desk.used({ money: 55, credit: { melt: 0.4, gas: 0.1 }, stash: { firecracker: 6 } });
      for (const what of ['melt', 'melt', 'gas', 'gas', 'gas'] as const) desk.spend(what);
    };

    it('takes it as they go, and has all of it back if they leave the page half way', () => {
      const desk = open(rich);
      takeOut(desk, desk.offers()[0]?.neighbor.id ?? '');
      use(desk);
      expect(desk.career).toMatchObject({ money: 55, stash: { firecracker: 6 } });
      expect(desk.spent).toEqual({ melt: 2, gas: 3, firecracker: 3 });
      // Something else gets saved meanwhile.
      desk.went('side');
      desk.taught('firstWalk');
      expect(saved()).toMatchObject({ money: 60, stash: { firecracker: 9 } });
      expect(saved().credit.gas).toBeCloseTo(2.5);
      expect(desk.career.money).toBe(55);
    });

    it('keeps the rest once they are paid, and writes down what it took', () => {
      const desk = open(rich);
      const pays = takeOut(desk, desk.offers()[0]?.neighbor.id ?? '');
      use(desk);
      const paid = desk.paid(100);
      expect(paid).toMatchObject({ paid: pays, spent: { melt: 2, gas: 3, firecracker: 3 } });
      expect(desk.career).toMatchObject({ money: 55 + pays, stash: { firecracker: 6 } });
      expect(saved()).toEqual(desk.career);
      expect(desk.spent).toEqual({});
    });

    it('is gone all the same if they go home without doing anything, or there was no job', () => {
      const desk = open(rich);
      takeOut(desk, desk.offers()[0]?.neighbor.id ?? '');
      use(desk);
      desk.drop();
      expect(saved()).toMatchObject({ money: 55, stash: { firecracker: 6 } });
      desk.used({ ...desk.purse, stash: { firecracker: 5 } });
      expect(saved().stash.firecracker).toBe(5);
    });

    it('is not handed back by the same game open somewhere else', () => {
      const [one, two] = [open(rich), new Desk(data, log, edition)];
      takeOut(one, one.offers()[0]?.neighbor.id ?? '');
      use(one);
      two.went('side');
      one.catchUp();
      expect(one.career.been).toContain('side');
      expect(one.career).toMatchObject({ money: 55, stash: { firecracker: 6 } });
    });

    it('finds the secret one the first time a whole job goes up in smoke, and says so once', () => {
      const desk = open(rich);
      const [a, b, c] = desk.offers().map((o) => o.neighbor.id) as [string, string, string];
      takeOut(desk, a);
      desk.paid(60, 'firecracker');
      expect([desk.found, desk.career.feats]).toEqual([[], []]);
      takeOut(desk, b);
      desk.paid(100, 'firecracker');
      expect(desk.found.map((f) => f.id)).toEqual(['FIRECRACKERS_ONLY']);
      expect(saved().feats).toEqual(['firecracker']);
      takeOut(desk, c);
      desk.paid(100, 'firecracker');
      expect(desk.found).toEqual([]);
    });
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
