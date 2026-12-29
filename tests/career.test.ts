import { describe, expect, it } from 'vitest';
import { belt, inHand } from '../src/core/belt';
import {
  affordable,
  buy,
  buyRide,
  type Career,
  careerJob,
  fromSave,
  getPaid,
  hourOf,
  justBought,
  lastNight,
  madeToday,
  newCareer,
  type Offer,
  offers,
  payFor,
  rideInReach,
  ridesFor,
  sleep,
  toSave,
  wares,
} from '../src/core/career';
import { atHouse } from '../src/core/house';
import { shareToSay } from '../src/core/job';
import { newGame } from '../src/core/state';
import { lookUnder, stormOf } from '../src/core/storm';
import { SnowField } from '../src/core/snowField';
import { CarSnow } from '../src/core/carSnow';
import type { Recipe } from '../src/data';
import { cardPicture } from '../src/view/cardPictures';
import { game as data, Script } from './play';
import { clearLegs, clearWalk, pushLegs } from './walker';

const { neighbors, parts, nights, quitPays } = data.career;
const start = newCareer(data);
/** Who calls with nothing but the red shovel to their name. */
const early = neighbors.filter((n) => !n.needs && !n.comes);
/** The ones who take turns, and whether one of them calls on a day. */
const turns = neighbors.filter((n) => n.comes);
const always = neighbors.filter((n) => !n.comes);
const who = (c: Career): string[] => offers(data, c).map((o) => o.neighbor.id);
const next = (c: Career): Offer => {
  const [offer] = offers(data, c);
  if (!offer) throw new Error('Nobody is waiting');
  return offer;
};
/** A whole day, finishing everything in the order it's listed. */
const wholeDay = (c: Career): Career =>
  parts.reduce((now) => getPaid(data, now, next(now), 100), c);

describe('a Career day', () => {
  it('starts with nothing but the red shovel and one neighbor, the quickest', () => {
    expect(start).toEqual({ day: 1, money: 0, tools: ['red'], rides: [], worked: [] });
    expect(who(start)).toHaveLength(1);
    expect(next(start).neighbor.house).toBe('single');
    expect(hourOf(data, start)).toBe('morning');
  });

  it('has one job for each part of it, and then evening', () => {
    const hours = [hourOf(data, start)];
    let c = start;
    while (offers(data, c).length) {
      c = getPaid(data, c, next(c), 100);
      hours.push(hourOf(data, c));
    }
    expect(hours).toEqual(['morning', 'midday', 'afternoon', 'evening']);
    expect(offers(data, c)).toEqual([]);
    expect(c.money).toBe(madeToday(c));
    expect(c.money).toBe(early.reduce((sum, n) => sum + n.pays, 0));
  });

  it('has a picture for every job card it can deal', () => {
    // One missing? `npm run cards` takes them all again.
    const missing = neighbors.flatMap(({ house }) =>
      nights.flatMap(({ storm }) =>
        parts
          .filter((hour) => !cardPicture(house, storm, hour))
          .map((hour) => `${house}-${storm}-${hour}`),
      ),
    );
    expect(missing).toEqual([]);
  });

  it('never offers the same job twice in a day, finished or quit', () => {
    const c = getPaid(data, start, next(start), 40);
    expect(who(c)).not.toContain(next(start).neighbor.id);
    expect(who(c)).toHaveLength(1);
  });

  it('lets them pick whoever they like once everybody has called', () => {
    const two = sleep(wholeDay(start));
    const all = who(two);
    expect(all).toEqual(expect.arrayContaining(early.map((n) => n.id)));
    const last = offers(data, two).at(-1) as Offer;
    expect(who(getPaid(data, two, last, 100))).toEqual(all.slice(0, -1));
  });

  it('has somebody different calling as the days go by, one at a time, and never on a bad night', () => {
    const owned = { ...start, tools: data.career.shop.map((w) => w.tool).concat(['red']) };
    const seen = new Map(turns.map((n) => [n.id, 0]));
    for (let day = 1; day <= 30; day++) {
      const c = { ...owned, day };
      const called = offers(data, c).map((o) => o.neighbor);
      const extra = called.filter((n) => n.comes);
      expect(extra.length).toBeLessThan(2);
      if (day > 1) expect(called).toHaveLength(always.length + extra.length);
      for (const { id, comes } of extra) {
        expect(day).toBeGreaterThanOrEqual(comes?.from ?? 0);
        expect(comes?.notAfter).not.toContain(lastNight(data, c).storm.id);
        seen.set(id, (seen.get(id) ?? 0) + 1);
      }
    }
    for (const n of seen.values()) expect(n).toBeGreaterThan(5);
  });

  it('keeps the money and the tools overnight, and brings new snow and every job back', () => {
    const one = wholeDay(start);
    const two = sleep(one);
    expect(two).toMatchObject({ day: 2, money: one.money, tools: one.tools, worked: [] });
    expect(hourOf(data, two)).toBe('morning');
    expect(lastNight(data, two).storm.id).not.toBe(lastNight(data, one).storm.id);
  });

  it('can be slept through at any point, for nothing', () => {
    expect(sleep(start)).toMatchObject({ day: 2, money: 0 });
    expect(sleep(getPaid(data, start, next(start), 100)).money).toBe(next(start).pays);
  });

  it('carries on for as many days as they like, always with fair pay and no ice', () => {
    let c = start;
    for (let d = 1; d <= nights.length * 2 + 1; d++) {
      expect(c.day).toBe(d);
      for (const o of offers(data, c)) {
        expect(o.pays).toBeGreaterThanOrEqual(o.neighbor.pays);
        expect(o.pays % data.career.roundTo).toBe(0);
        const job = careerJob(data, c, o.neighbor);
        expect(job.icy).toBe(false);
        expect(job.tools).toEqual(['red']);
      }
      c = sleep(wholeDay(c));
    }
  });

  it('never changes a career in place', () => {
    const before = structuredClone(start);
    getPaid(data, start, next(start), 100);
    sleep(start);
    expect(start).toEqual(before);
  });
});

describe('pay', () => {
  it('is all of it for a finished job, and the share they did less the cut for one they quit', () => {
    expect(quitPays).toBe(0.75);
    expect(payFor(data, 40, 100)).toBe(40);
    // Brandon's own example.
    expect(payFor(data, 40, 80)).toBe(24);
    expect(payFor(data, 40, 0)).toBe(0);
  });

  it('is always better for finishing', () => {
    for (const { pays } of neighbors)
      for (let p = 1; p < 100; p++) {
        expect(payFor(data, pays, p)).toBeLessThan(pays);
        expect(payFor(data, pays, p)).toBeGreaterThanOrEqual(payFor(data, pays, p - 1));
      }
  });

  it('never calls an unfinished job finished', () => {
    const { doneShare } = data.jobs[0];
    expect(Math.round(shareToSay(doneShare - 0.0001, data) * 100)).toBeLessThan(doneShare * 100);
    expect(shareToSay(0.4, data)).toBe(0.4);
  });
});

describe('the shop', () => {
  const [ware] = data.career.shop;
  if (!ware) throw new Error('Nothing for sale');
  const twoJobs = [1, 2].reduce((c) => getPaid(data, c, next(c), 100), start);

  it('sells the wide pusher first, for what the first two jobs pay', () => {
    expect(ware.tool).toBe('pusher');
    expect(affordable(data, start)).toBeUndefined();
    expect(affordable(data, getPaid(data, start, next(start), 100))).toBeUndefined();
    expect(affordable(data, twoJobs)).toEqual(ware);
    expect(offers(data, twoJobs)).toHaveLength(1);
  });

  it('brings in the driveway the moment the pusher is theirs, and not before', () => {
    expect(who({ ...twoJobs, day: 9, worked: [] })).not.toContain('linden');
    const c = buy(data, twoJobs, 'pusher') as Career;
    expect(who(c)).toEqual(['rowan', 'linden']);
    const [rowan, linden] = offers(data, c) as [Offer, Offer];
    expect(linden.pays).toBeGreaterThan(rowan.pays);
    expect(careerJob(data, c, linden.neighbor)).toMatchObject({
      house: 'drive',
      tools: ['pusher', 'red'],
    });
    // From then on there's always one more waiting than the day has room for.
    expect(who(sleep(c))).toEqual(expect.arrayContaining(always.map((n) => n.id)));
  });

  it('can start a playtest right there', () => {
    expect(justBought(data, 'pusher')).toEqual(buy(data, twoJobs, 'pusher'));
    expect(justBought(data, 'steel')).toBeNull();
  });

  it('takes the money once, and never sells the same thing twice', () => {
    const rich = { ...twoJobs, money: 500 };
    const c = buy(data, rich, 'pusher');
    expect(c).toEqual({ ...rich, money: 500 - ware.price, tools: ['red', 'pusher'] });
    expect(wares(data, c as Career).map((w) => w.tool)).toEqual(['brush']);
    expect(buy(data, c as Career, 'pusher')).toBeNull();
    expect(rich.tools).toEqual(['red']);
  });

  it("sells nothing they can't pay for, or that it hasn't got", () => {
    expect(buy(data, { ...start, money: ware.price - 1 }, 'pusher')).toBeNull();
    expect(buy(data, { ...start, money: 500 }, 'steel')).toBeNull();
  });

  it('is for good: the next job starts with it in hand, and so does tomorrow', () => {
    const c = buy(data, twoJobs, 'pusher') as Career;
    for (const day of [c, sleep(c), fromSave(data, toSave(sleep(c))) as Career]) {
      const { state } = work(careerJob(data, day, next(day).neighbor));
      expect(inHand(state)).toBe('pusher');
      expect(belt(state)).toEqual(['pusher', 'red']);
    }
  });

  it('is worth it: the third job goes a quarter quicker at least, with half the scoops', () => {
    const alone = work(careerJob(data, twoJobs, next(twoJobs).neighbor));
    const red = clearLegs(alone);
    const c = buy(data, twoJobs, 'pusher') as Career;
    const both = work(careerJob(data, c, next(c).neighbor));
    const pushed = pushLegs(both);
    expect(alone.sign().state.job.done && both.sign().state.job.done).toBe(true);
    expect(pushed.seconds).toBeLessThan(red.seconds * 0.75);
    expect(pushed.scoops).toBeLessThan(red.scoops / 2);
    // The steps still want the red shovel.
    expect(pushed.scoops).toBeGreaterThan(10);
  }, 90_000);
});

describe('the truck', () => {
  const { price } = data.vehicles.truck;
  const rich = { ...start, money: price };

  it('is there from the first day, for whoever has the money', () => {
    expect(ridesFor(data, start)).toEqual(['truck']);
    expect(rideInReach(data, { ...start, money: price - 1 })).toBeUndefined();
    expect(buyRide(data, { ...start, money: price - 1 }, 'truck')).toBeNull();
    expect(rideInReach(data, rich)).toBe('truck');
    const owned = buyRide(data, rich, 'truck') as Career;
    expect(owned).toEqual({ ...start, money: 0, rides: ['truck'] });
    // Only once, and it's kept.
    expect(ridesFor(data, owned)).toEqual([]);
    expect(buyRide(data, { ...owned, money: price }, 'truck')).toBeNull();
    expect(fromSave(data, toSave(owned))).toEqual(owned);
  });

  it('is out front of every job from then on', () => {
    const owned = buyRide(data, rich, 'truck') as Career;
    const [neighbor] = early;
    if (!neighbor) throw new Error('No neighbors');
    expect(careerJob(data, start, neighbor).rides).toEqual([]);
    expect(careerJob(data, owned, neighbor).rides).toEqual(['truck']);
  });

  it('takes three or four days of the best paid jobs, with the tools bought on the way', () => {
    let c = start;
    let jobs = 0;
    while (!rideInReach(data, c) || affordable(data, c)) {
      const ware = affordable(data, c);
      const [best] = [...offers(data, c)].sort((a, b) => b.pays - a.pays);
      if (ware) c = buy(data, c, ware.tool) as Career;
      else if (best) {
        c = getPaid(data, c, best, 100);
        jobs++;
      } else c = sleep(c);
      if (jobs > 40) throw new Error('Too dear');
    }
    expect(c.tools).toContain('brush');
    expect(jobs).toBeGreaterThan(7);
    expect(jobs).toBeLessThan(13);
    expect(c.day).toBe(4);
  });

  it('can be tried with it just bought', () => {
    const c = justBought(data, 'truck');
    expect(c?.rides).toEqual(['truck']);
    expect(c?.tools).toContain('brush');
  });
});

describe('the save', () => {
  const mid = getPaid(data, sleep(wholeDay(start)), next(sleep(wholeDay(start))), 63);

  it('comes back as it went, mid-day and all', () => {
    for (const c of [start, mid, wholeDay(start)]) expect(fromSave(data, toSave(c))).toEqual(c);
  });

  it("carries on from before there was a shop, and keeps what they've bought", () => {
    const old = '{"version":1,"day":3,"money":120,"tools":["red"],"worked":[]}';
    const c = fromSave(data, old) as Career;
    expect(c).toEqual({ day: 3, money: 120, tools: ['red'], rides: [], worked: [] });
    const bought = buy(data, c, 'pusher') as Career;
    expect(fromSave(data, toSave(bought))).toEqual(bought);
  });

  it('is thrown out when it is garbled, from another version, or does not fit the data', () => {
    const with_ = (change: object): string =>
      JSON.stringify({ ...(JSON.parse(toSave(mid)) as object), ...change });
    expect(fromSave(data, with_({}))).toEqual(mid);
    const [job] = mid.worked;
    const bad = [
      '',
      'null',
      '[]',
      '{"day":',
      with_({ version: 0 }),
      with_({ day: 0 }),
      with_({ day: 1.5 }),
      with_({ money: -5 }),
      with_({ money: '45' }),
      with_({ tools: [] }),
      with_({ tools: ['red', 'chainsaw'] }),
      with_({ rides: 'truck' }),
      with_({ rides: ['tank'] }),
      with_({ rides: ['truck', 'truck'] }),
      with_({ worked: null }),
      with_({ worked: [null] }),
      with_({ worked: [{ ...job, neighbor: 'gone' }] }),
      with_({ worked: [{ ...job, percent: 130 }] }),
      with_({ worked: [{ ...job, paid: -1 }] }),
      with_({ worked: [job, job] }),
    ];
    for (const text of bad) expect(fromSave(data, text), text).toBeNull();
  });
});

describe('the light', () => {
  const brightness = (c: number): number => (c >> 16) + ((c >> 8) & 255) + (c & 255);

  it("is Arcade's own without an hour, whatever fell", () => {
    for (const storm of data.storms)
      expect(lookUnder(data, storm).sun).toEqual({ ...data.look.sun, ...storm.look.sun });
  });

  it('moves the sun from east to west, highest at midday, and is nearly gone by evening', () => {
    const suns = (['morning', 'midday', 'afternoon', 'evening'] as const).map(
      (h) => lookUnder(data, data.storms[0], h).sun,
    );
    const [morning, midday, afternoon, evening] = suns as [
      (typeof suns)[0],
      (typeof suns)[0],
      (typeof suns)[0],
      (typeof suns)[0],
    ];
    expect(morning.x).toBeGreaterThan(midday.x);
    expect(midday.x).toBeGreaterThan(afternoon.x);
    expect(midday.y).toBeGreaterThan(Math.max(morning.y, afternoon.y));
    expect(evening.strength).toBeLessThan(afternoon.strength / 3);
  });

  it('shows less of the hour through thick cloud', () => {
    const shift = (id: string): number => {
      const storm = stormOf(data, id);
      const a = lookUnder(data, storm).sky.top;
      const b = lookUnder(data, storm, 'evening').sky.top;
      return Math.abs(brightness(a) - brightness(b)) / brightness(a);
    };
    expect(shift('wet')).toBeLessThan(shift('fresh') * 0.6);
  });
});

/** Out on a job, laid out the way the page does it, at the pace of a person with a phone. */
function work(job: Recipe): Script {
  const here = atHouse(data, job.house);
  const storm = stormOf(data, job.storm);
  const s = new Script('test', here);
  const snow = new SnowField(here, storm);
  snow.fall(storm, job.icy);
  Object.assign(s.state, newGame(here, 'snow-day', snow, new CarSnow(here, storm), job.tools));
  s.input = { ...s.state.last };
  return s;
}

describe('the first day, played', () => {
  it('can be finished with the red shovel, first job quickest and each one longer', () => {
    let c = start;
    const took: number[] = [];
    while (offers(data, c).length) {
      const offer = next(c);
      const s = work(careerJob(data, c, offer.neighbor));
      const { seconds } =
        offer.neighbor.house === 'single'
          ? clearWalk(s, { turnS: 0.5, thinkS: 0.4, slopM: 0.08 }, 900)
          : clearLegs(s, 1200);
      expect(s.sign().state.job.done, offer.neighbor.id).toBe(true);
      took.push(seconds);
      c = getPaid(data, c, offer, 100);
    }
    const [one = 0, two = 0, three = 0] = took;
    expect(one).toBeGreaterThan(40);
    expect(one).toBeLessThan(150);
    expect(two).toBeGreaterThan(one);
    expect(two).toBeLessThan(400);
    expect(three).toBeGreaterThan(two);
    expect(c.money).toBe(90);
  }, 60_000);

  it('pays part of it for walking away in the middle', () => {
    const offer = next(start);
    const s = work(careerJob(data, start, offer.neighbor));
    clearWalk(s, { turnS: 0.5, thinkS: 0.4, slopM: 0.08 }, 40);
    const percent = Math.round(shareToSay(s.state.job.share, data) * 100);
    expect(percent).toBeGreaterThan(10);
    expect(percent).toBeLessThan(95);
    const { money } = getPaid(data, start, offer, percent);
    expect(money).toBe(Math.round(offer.pays * (percent / 100) * 0.75));
    expect(money).toBeLessThan(offer.pays);
  });
});
