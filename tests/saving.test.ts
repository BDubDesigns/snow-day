import { describe, expect, it } from 'vitest';
import {
  buyAndLoad,
  buyGear,
  buyRide,
  type Career,
  endingIn,
  getPaid,
  goldSpot,
  newCareer,
  offers,
  priceOf,
  sleep,
  soldBy,
  stockUp,
  turnPage,
  wares,
} from '../src/core/career';
import { Rng } from '../src/core/rng';
import { game } from './play';

// What the truck takes to save for. Brandon, Jan 1: the missions alone shouldn't pay for it. "They should have to do a few" of
// the ordinary ones, "maybe not a lot but at least a few". These play the real rules to find out. Everybody does each gold
// job the day it calls and finishes whatever they start, and what differs is how many ordinary ones they do and what they buy.

interface Style {
  /** How many ordinary jobs they do in a day, or only one, and only when nothing gold will call without more money. */
  ordinary: number | 'stuck';
  /** The brush and the snowshoes too, and not only what the jobs need. */
  everything?: boolean;
  /** Whose luck it is which ordinary job they pick. */
  seed: number;
}

/** What solid ice takes in ice melt (dollars): Mrs. Alder's walk, and more than any other icy job does. */
const MELT = 6;

function save({ ordinary, everything = false, seed }: Style): {
  c: Career;
  jobs: number;
  called: number;
} {
  const rng = new Rng(`saver ${String(seed)}`);
  const list = ['pusher', 'steel', ...(everything ? ['brush', 'snowshoes'] : [])];
  let c = newCareer(game);
  let [jobs, today, called] = [0, 0, 0];
  let banged = false;
  while (c.day < 60) {
    // Steel and the rest wait till the first freeze is over, and the ice melt's for that.
    const spot = goldSpot(game, c);
    const ready = (t: string): boolean => t === 'pusher' || c.done.includes('rink');
    const ware =
      spot.is === 'buy'
        ? spot.ware
        : wares(game, c).find((w) => list.includes(w.tool) && ready(w.tool));
    const bought = ware && buyAndLoad(game, c, ware.tool);
    if (bought) {
      c = bought;
      continue;
    }
    if (c.money >= priceOf(game, c, 'truck')) break;
    const open = offers(game, c);
    const gold = open.find((o) => o.story);
    if (gold?.neighbor.id === 'laurel') called = c.day;
    const most = ordinary === 'stuck' ? (spot.is === 'save' ? 1 : 0) : ordinary;
    const offer = gold ?? (today < most && open.length ? rng.pick(open) : undefined);
    if (!offer) {
      // A pocketful of firecrackers, the first night they're for sale out of the trunk.
      if (!banged && soldBy(game, c, 'firecracker')) {
        banged = true;
        for (let i = 0; i < 10; i++) c = stockUp(game, c, 'firecracker') ?? c;
      }
      c = sleep(game, c);
      today = 0;
      continue;
    }
    c = getPaid(game, c, offer, 100);
    if (!offer.story) {
      jobs++;
      today++;
    }
    if (offer.icy && c.tools.includes('salt')) c = { ...c, money: Math.max(0, c.money - MELT) };
  }
  return { c, jobs, called };
}
const everyone = (style: Omit<Style, 'seed'>): ReturnType<typeof save>[] =>
  Array.from({ length: 60 }, (_, seed) => save({ ...style, seed }));

describe('saving for the truck', () => {
  it('takes a few ordinary jobs on top of the missions: never none, and never a lot', () => {
    for (const everything of [false, true])
      for (const { c, jobs } of everyone({ ordinary: 'stuck', everything })) {
        expect(c.done).toContain('laurel');
        expect(c.money).toBeGreaterThanOrEqual(priceOf(game, c, 'truck'));
        expect(jobs).toBeGreaterThanOrEqual(1);
        expect(jobs).toBeLessThanOrEqual(5);
        expect(c.day).toBeLessThanOrEqual(14);
      }
  });

  it('is done by the time the favor is, for somebody who does one ordinary job a day', () => {
    for (const { c } of everyone({ ordinary: 1, everything: true }))
      expect(c.day).toBeLessThanOrEqual(10);
  });

  it('is done before she calls for somebody who never turns a job down, and they get it back after', () => {
    for (const { c, called } of everyone({ ordinary: 3 })) {
      expect(c.day).toBeGreaterThanOrEqual(7);
      expect(called).toBe(0);
      let next = buyRide(game, c, 'truck') as Career;
      while (!next.done.includes('laurel')) {
        const gold = offers(game, next).find((o) => o.story);
        if (gold?.neighbor.id === 'laurel') {
          expect(gold).toMatchObject({ pays: 300, back: 'truck' });
          expect(getPaid(game, next, gold, 100).money).toBe(next.money + 300);
        }
        next = gold ? getPaid(game, next, gold, 100) : sleep(game, next);
      }
    }
  });
});

/** On from the truck to the snowblower and then the plow: the missions first, and one ordinary job a day only when they're short of money. */
function onToPlow(seed: number): { c: Career; jobs: number } {
  const rng = new Rng(`plow ${String(seed)}`);
  /** What a tank of it comes to on each of the jobs that take the snowblower (dollars), or that they might as well use it on. */
  const gas: Record<string, number> = { linden: 13, sorrel: 20, clinic: 7 };
  let c = buyRide(game, save({ ordinary: 'stuck', seed }).c, 'truck') as Career;
  let [jobs, today] = [0, 0];
  while (!c.plow && c.day < 60) {
    if (endingIn(game, c, 'truck')) c = turnPage(c);
    const spot = goldSpot(game, c);
    const goal = spot.is === 'save' && spot.goal.price <= c.money ? spot.goal.what : null;
    const next =
      goal === 'blower'
        ? buyAndLoad(game, c, goal)
        : goal === 'plow'
          ? buyGear(game, c, goal)
          : null;
    if (next) {
      // Only what comes after the snowblower counts.
      if (goal === 'blower') jobs = 0;
      c = next;
      continue;
    }
    const open = offers(game, c);
    const gold = open.find((o) => o.story);
    const offer =
      gold ?? (spot.is === 'save' && today < 1 && open.length ? rng.pick(open) : undefined);
    if (!offer) {
      c = sleep(game, c);
      today = 0;
      continue;
    }
    c = getPaid(game, c, offer, 100);
    c = { ...c, money: Math.max(0, c.money - (gas[offer.neighbor.id] ?? 0)) };
    if (!offer.story) {
      jobs++;
      today++;
    }
  }
  return { c, jobs };
}

describe('saving for the plow', () => {
  it('takes a few ordinary jobs after the snowblower, on top of the two missions: never none, and never a lot', () => {
    const all = Array.from({ length: 60 }, (_, seed) => onToPlow(seed));
    for (const { c, jobs } of all) {
      expect(c.done).toEqual(expect.arrayContaining(['linden', 'clinic']));
      expect(c.plow).toBe(true);
      expect(jobs).toBeGreaterThanOrEqual(1);
      expect(jobs).toBeLessThanOrEqual(8);
    }
    const middle = all.map(({ jobs }) => jobs).sort((a, b) => a - b)[30];
    expect(middle).toBeGreaterThanOrEqual(3);
    expect(middle).toBeLessThanOrEqual(5);
  });
});
