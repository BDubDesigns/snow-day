import { describe, expect, it } from 'vitest';
import { belt, inHand } from '../src/core/belt';
import {
  affordable,
  buy,
  buyPlow,
  buyRide,
  type Career,
  careerJob,
  fromSave,
  getPaid,
  hourOf,
  justBought,
  lastNight,
  madeToday,
  meltCost,
  newCareer,
  type Offer,
  offers,
  openLoop,
  payFor,
  plowWanted,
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
    expect(start).toEqual({
      day: 1,
      money: 0,
      tools: ['red'],
      load: ['red'],
      rides: [],
      plow: false,
      opened: false,
      worked: [],
    });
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
    const missing = neighbors.flatMap(({ house, route }) =>
      nights.flatMap(({ storm }) =>
        parts
          .filter((hour) => !cardPicture(route ?? house, storm, hour))
          .map((hour) => `${route ?? house}-${storm}-${hour}`),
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
    const owned = {
      ...start,
      plow: true,
      tools: data.career.shop.map((w) => w.tool).concat(['red']),
    };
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

  it('has ice for each of those now and then, and not always for the same one', () => {
    const owned = { ...start, tools: data.career.shop.map((w) => w.tool).concat(['red']) };
    const icy = new Map(turns.map((n) => [n.id, new Set<boolean>()]));
    for (let day = 2; day <= 60; day++)
      for (const o of offers(data, { ...owned, day })) icy.get(o.neighbor.id)?.add(o.icy);
    for (const days of icy.values()) expect(days.size).toBe(2);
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

  it('carries on for as many days as they like, always with fair pay, and no ice for the red shovel', () => {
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
    expect(who(sleep(c))).toEqual(expect.arrayContaining([...early.map((n) => n.id), 'linden']));
  });

  it('can start a playtest right there', () => {
    expect(justBought(data, 'pusher')).toEqual(buy(data, twoJobs, 'pusher'));
    expect(justBought(data, 'hands')).toBeNull();
  });

  it('takes the money once, and never sells the same thing twice', () => {
    const rich = { ...twoJobs, money: 500 };
    const c = buy(data, rich, 'pusher');
    expect(c).toEqual({
      ...rich,
      money: 500 - ware.price,
      tools: ['red', 'pusher'],
      load: ['red', 'pusher'],
    });
    expect(wares(data, c as Career).map((w) => w.tool)).toEqual(['brush', 'steel', 'salt']);
    expect(buy(data, c as Career, 'pusher')).toBeNull();
    expect(rich.tools).toEqual(['red']);
  });

  it("sells nothing they can't pay for, or that it hasn't got", () => {
    expect(buy(data, { ...start, money: ware.price - 1 }, 'pusher')).toBeNull();
    expect(buy(data, { ...start, money: 500 }, 'hands')).toBeNull();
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

describe('ice', () => {
  const { ice, shop, carPays } = data.career;
  const priceOf = (tool: string): number => shop.find((w) => w.tool === tool)?.price ?? NaN;
  const before: Career = { ...start, day: ice.everyDays, tools: ['red', 'pusher'], money: 200 };
  const steel = buy(data, before, 'steel') as Career;
  const both = buy(data, steel, 'salt') as Career;

  it('waits for the steel shovel, then comes every few days and pays more', () => {
    for (const o of offers(data, before)) expect(o.icy).toBe(false);
    const plain = offers(data, before);
    offers(data, steel).forEach((o, i) => {
      expect(o.icy).toBe(true);
      expect(o.pays).toBe((plain[i]?.pays ?? 0) + ice.pays);
      expect(careerJob(data, steel, o.neighbor)).toMatchObject({ icy: true });
    });
    const icy = [];
    for (let c: Career = { ...both, day: 1 }; c.day <= 9; c = sleep(c))
      if (offers(data, c).every((o) => o.icy)) icy.push(c.day);
    expect(icy).toEqual([3, 6, 9]);
  });

  it('adds to a car on the same job', () => {
    const c: Career = { ...steel, tools: [...steel.tools, 'brush'] };
    const [with_, without] = [c, steel].map((x) =>
      offers(data, x).find((o) => o.neighbor.id === 'linden'),
    );
    expect(with_?.pays).toBe((without?.pays ?? 0) + carPays);
  });

  it('sells the shaker only to somebody with the steel shovel', () => {
    expect(buy(data, before, 'salt')).toBeNull();
    expect(both.money).toBe(200 - priceOf('steel') - priceOf('salt'));
    // They're never told they've enough for it before then, though it's the cheapest thing there.
    const poor: Career = { ...start, money: priceOf('salt') };
    expect(affordable(data, poor)).toBeUndefined();
    expect(
      affordable(data, { ...steel, money: priceOf('salt'), tools: [...steel.tools, 'brush'] }),
    ).toMatchObject({ tool: 'salt' });
  });

  it('leaves the shaker at home when there is none', () => {
    const [job] = [offers(data, both)[0] as Offer];
    const loaded: Career = { ...both, load: ['pusher', 'steel', 'salt'] };
    expect(careerJob(data, loaded, job.neighbor).tools).toEqual(['salt', 'steel', 'pusher']);
    expect(careerJob(data, sleep(loaded), job.neighbor).tools).toEqual(['steel', 'pusher']);
    // The shovel's still what's in their hands.
    expect(inHand(work(careerJob(data, both, job.neighbor)).state)).toBe('steel');
  });

  it('charges for what they shake out by the pound, rounded up to a dollar', () => {
    expect(meltCost(data, 0, 40)).toBe(0);
    expect(meltCost(data, 0.1, 40)).toBe(1);
    expect(meltCost(data, 1.3, 40)).toBe(3);
    const offer = next(both);
    const c = getPaid(data, both, offer, 100, 1.3);
    expect(c.money).toBe(both.money + offer.pays - 3);
    expect(c.worked.at(-1)).toMatchObject({ paid: offer.pays - 3, melt: 3 });
    expect(fromSave(data, toSave(c))).toEqual(c);
  });

  it("can take all of a job's pay, and never a dollar they already had", () => {
    const offer = next(both);
    for (const percent of [100, 40]) {
      const c = getPaid(data, both, offer, percent, 500);
      expect(c.money).toBe(both.money);
      expect(c.worked.at(-1)).toMatchObject({ paid: 0, melt: payFor(data, offer.pays, percent) });
    }
  });

  it('is really there in every yard that calls', () => {
    for (const { neighbor } of offers(data, both)) {
      const s = work(careerJob(data, both, neighbor));
      expect(s.state.snow.icy).toBe(true);
      expect(
        s.state.snow.ice.some((m) => m > 0.01),
        neighbor.id,
      ).toBe(true);
    }
  });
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
    // Till then it's the little car they've always had.
    expect(careerJob(data, start, neighbor).rides).toEqual(['car']);
    expect(careerJob(data, owned, neighbor).rides).toEqual(['truck']);
  });

  it('takes four or five days of the best paid jobs, with the tools bought on the way', () => {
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
    expect(jobs).toBeLessThan(15);
    expect(c.day).toBeLessThanOrEqual(5);
  });

  it('can be tried with it just bought', () => {
    const c = justBought(data, 'truck');
    expect(c?.rides).toEqual(['truck']);
    expect(c?.tools).toContain('brush');
  });
});

describe('the plow', () => {
  const { price } = data.plow.sale;
  const trucker: Career = { ...start, day: 5, money: price, rides: ['truck'] };

  it('is only for somebody with a truck to put it on, and the money', () => {
    expect(plowWanted(data, start)).toBe(false);
    expect(buyPlow(data, { ...start, money: price })).toBeNull();
    expect(plowWanted(data, trucker)).toBe(true);
    expect(buyPlow(data, { ...trucker, money: price - 1 })).toBeNull();
    const owned = buyPlow(data, trucker) as Career;
    expect(owned).toEqual({ ...trucker, money: 0, plow: true });
    expect(plowWanted(data, owned)).toBe(false);
    expect(buyPlow(data, { ...owned, money: price })).toBeNull();
    expect(fromSave(data, toSave(owned))).toEqual(owned);
  });

  it('brings in the loop, the best paid job there is, and nobody rings about it before', () => {
    expect(who(trucker)).not.toContain('loop');
    const owned = buyPlow(data, trucker) as Career;
    const loop = offers(data, owned).find((o) => o.neighbor.route === 'loop') as Offer;
    for (const o of offers(data, owned))
      if (o.neighbor !== loop.neighbor) expect(o.pays * 2).toBeLessThanOrEqual(loop.pays);
    // They start behind the wheel of the truck, with the blade on. There's no car to clear.
    const all = { ...owned, tools: ['red', 'pusher', 'brush'] as const };
    expect(offers(data, all).find((o) => o.neighbor === loop.neighbor)?.car).toBe(false);
    expect(careerJob(data, all, loop.neighbor)).toMatchObject({
      route: 'loop',
      blade: true,
      rides: ['truck'],
    });
    // Every other job has them turn up with it as well.
    const [first] = offers(data, all) as [Offer];
    expect(careerJob(data, all, first.neighbor)).toMatchObject({ blade: true, rides: ['truck'] });
    expect(careerJob(data, all, first.neighbor).route).toBeUndefined();
    expect(careerJob(data, trucker, first.neighbor).blade).toBeUndefined();
  });

  it('breaks through to the loop once, and has it as a contract every snowfall after', () => {
    const owned = buyPlow(data, trucker) as Career;
    const loop = (c: Career): Offer =>
      offers(data, c).find((o) => o.neighbor.route === 'loop') as Offer;
    expect(loop(owned).neighbor.contract).toMatch(/^Contract/);
    expect(careerJob(data, owned, loop(owned).neighbor).opened).toBeUndefined();
    const through = openLoop(owned);
    expect(fromSave(data, toSave(through))).toEqual(through);
    // It's gone wherever they go from now on, and stays gone.
    let c = getPaid(data, through, loop(through), 100);
    for (let n = 0; n < 6; n++) {
      c = sleep(c);
      expect(loop(c).pays).toBeGreaterThanOrEqual(loop(c).neighbor.pays);
      for (const o of offers(data, c)) expect(careerJob(data, c, o.neighbor).opened).toBe(true);
    }
  });

  it('takes a few more days after the truck, and can be tried with it just bought', () => {
    const truck = justBought(data, 'truck') as Career;
    const c = justBought(data, 'plow') as Career;
    expect(c).toMatchObject({ rides: ['truck'], plow: true });
    expect(c.day - truck.day).toBeGreaterThan(1);
    expect(c.day - truck.day).toBeLessThan(7);
    expect(who(c)).toContain('loop');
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
    expect(c).toEqual({
      day: 3,
      money: 120,
      tools: ['red'],
      load: ['red'],
      rides: [],
      plow: false,
      opened: false,
      worked: [],
    });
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
      with_({ plow: 'yes' }),
      with_({ opened: 1 }),
      with_({ worked: null }),
      with_({ worked: [null] }),
      with_({ worked: [{ ...job, neighbor: 'gone' }] }),
      with_({ worked: [{ ...job, percent: 130 }] }),
      with_({ worked: [{ ...job, paid: -1 }] }),
      with_({ worked: [job, job] }),
      with_({ worked: [{ ...job, melt: -2 }] }),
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
