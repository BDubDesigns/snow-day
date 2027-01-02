import { describe, expect, it } from 'vitest';
import {
  begun,
  buy,
  buyGear,
  type Career,
  careerJob,
  firstMorningOf,
  fromSave,
  gearCall,
  gearFor,
  gearWanted,
  getPaid,
  goldSpot,
  helped,
  morningOf,
  newCareer,
  offers,
  type Offer,
  readyToBuy,
  savedUpFor,
  sleep,
  startingOn,
  toSave,
  turnPage,
} from '../src/core/career';
import { atHouse } from '../src/core/house';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { rawGameData } from '../src/data';
import { parseGameData } from '../src/data/validate';
import { goldCard } from '../src/view/goldCard';
import { nextUp } from '../src/view/nextUp';
import { blowDrive } from './blowing';
import { game, morning, Script } from './play';

// How chapter two opens, and its first three missions: a text from Mr. Linden, a snowblower to save up for, and his whole
// driveway. The doctor, walled in. And the old plow guy, who sells them his plow and then hands them his route.

const { list } = game.career.missions;
const chapterOne = list.slice(0, list.indexOf('linden'));
const blower = game.career.shop.find((w) => w.tool === 'blower')?.price ?? 0;
const goldOn = (c: Career): Offer | undefined => offers(game, c).find((o) => o.story);
/** The evening they drove off in the truck, with chapter one behind them. */
const droveOff = (change: Partial<Career> = {}): Career =>
  turnPage(
    morning(newCareer(game), {
      ...{ day: 9, done: chapterOne, rides: ['truck'], tools: ['red', 'pusher'], storm: 'fresh' },
      ...change,
    }),
  );

describe('the start of chapter two', () => {
  it('is the morning after they drive off in the truck, and only that one', () => {
    const c = droveOff();
    expect(startingOn(game, c)).toBeNull();
    const woken = sleep(game, c);
    expect(startingOn(game, woken)).toMatchObject({ title: 'Chapter two', from: 'Mr. Linden' });
    const up = begun(woken);
    expect(startingOn(game, up)).toBeNull();
    for (let i = 0, next = up; i < 5; i++) {
      next = sleep(game, next);
      expect(startingOn(game, next)).toBeNull();
    }
  });

  it('never comes to anybody still in chapter one', () => {
    let c = newCareer(game);
    for (let i = 0; i < 8; i++) {
      expect(startingOn(game, c)).toBeNull();
      c = sleep(game, c);
    }
  });

  it('asks for what they have not got yet, and never for what they have', () => {
    const without = startingOn(game, sleep(game, droveOff()));
    const owner = startingOn(
      game,
      sleep(game, droveOff({ tools: ['red', 'pusher', 'blower'], load: ['red', 'blower'] })),
    );
    expect(without).toMatchObject({ jar: 'BLOWER' });
    expect(without?.text).toContain('Put a snowblower in the back');
    expect(owner).toMatchObject({ jar: 'PLOW' });
    expect(owner?.text).toContain('I hear you bought a snowblower');
  });

  it('is kept with everything else, seen or not', () => {
    const woken = sleep(game, droveOff());
    for (const c of [woken, begun(woken)]) expect(fromSave(game, toSave(c))).toEqual(c);
    const garbled = { ...(JSON.parse(toSave(woken)) as object), chapter: 'two' };
    expect(fromSave(game, JSON.stringify(garbled))?.chapter).toEqual({ is: 0, met: true });
  });

  it('comes to a save from before there was one, unless Mr. Linden is long done', () => {
    const old = (c: Career): Career => {
      const saved = JSON.parse(toSave(c)) as Record<string, unknown>;
      delete saved['chapter'];
      return fromSave(game, JSON.stringify(saved)) as Career;
    };
    const c = old(droveOff());
    expect(startingOn(game, c)).toBeNull();
    expect(startingOn(game, sleep(game, c))).not.toBeNull();
    const past = old(droveOff({ done: [...chapterOne, 'linden'] }));
    expect(startingOn(game, sleep(game, past))).toBeNull();
  });

  it('has to be about the first mission there is in it, and come after one that ends', () => {
    const { career } = rawGameData;
    const [one, two] = career.chapters;
    const says = (chapters: unknown[], what: RegExp): void => {
      const raw = { ...rawGameData, career: { ...career, chapters } } as typeof rawGameData;
      expect(() => parseGameData(raw)).toThrow(what);
    };
    says([one, { ...two, opens: { ...two?.opens, about: 'mill' } }], /first mission in it/);
    says([{ title: 'Chapter one' }, two], /ever get to the next one/);
  });
});

describe('saving up for the snowblower', () => {
  it('is what they are told to do next, all the way to the store', () => {
    const poor = begun(firstMorningOf(game, 2) as Career);
    expect(poor.money).toBeLessThan(blower);
    expect(goldSpot(game, poor)).toMatchObject({ is: 'save', goal: { what: 'blower' } });
    expect(nextUp(game, poor, null).says).toContain("Mr. Linden's mission");
    const ready = savedUpFor(game, 'blower') as Career;
    expect(startingOn(game, ready)).toBeNull();
    expect(goldCard(game, ready, goldSpot(game, ready))).toMatchObject({
      title: 'Get the snowblower',
      go: { in: 'store' },
    });
  });

  // Brandon, Jan 1: "They should have to do a few non career jobs to be able to afford stuff ... Maybe not a lot but at least a few".
  it('takes somebody who has just spent the lot on the truck a few regular jobs, and not a week of them', () => {
    let c: Career = { ...begun(firstMorningOf(game, 2) as Career), money: 0 };
    const from = c.day;
    let jobs = 0;
    while (c.money < blower) {
      const [offer] = [...offers(game, c)].sort((a, b) => b.pays - a.pays);
      if (!offer) {
        c = sleep(game, c);
        continue;
      }
      expect(offer.story).toBe(false);
      c = getPaid(game, c, offer, 100);
      jobs++;
    }
    expect(jobs).toBeGreaterThanOrEqual(3);
    expect(jobs).toBeLessThanOrEqual(8);
    expect(c.day - from).toBeLessThanOrEqual(2);
  });
});

describe("Mr. Linden's driveway", () => {
  const bought = buy(game, savedUpFor(game, 'blower') as Career, 'blower') as Career;

  it('calls the morning after they buy it, and it is in the truck already', () => {
    expect(bought.load).toContain('blower');
    expect(goldOn(bought)).toBeUndefined();
    expect(goldSpot(game, bought)).toMatchObject({ is: 'tomorrow', neighbor: { id: 'linden' } });
    const c = sleep(game, bought);
    expect(goldOn(c)).toMatchObject({ neighbor: { id: 'linden' }, mission: { id: 'driveway' } });
  });

  it('pays double the once, leaves his sign by the road, and then the Sorrels want theirs done', () => {
    let c = sleep(game, bought);
    const offer = goldOn(c) as Offer;
    expect(helped(game, c)).not.toContain('drive');
    const had = c.money;
    c = getPaid(game, c, offer, 100);
    expect(c.money - had).toBe(offer.pays);
    expect(helped(game, c)).toContain('drive');
    const after: Offer[] = [];
    for (let i = 0; i < 10; i++) after.push(...offers(game, (c = sleep(game, c))));
    expect(after.some((o) => o.neighbor.id === 'sorrel')).toBe(true);
    const again = after.filter((o) => o.neighbor.id === 'linden');
    expect(again.length).toBeGreaterThan(0);
    for (const o of again) expect(o.story || o.mission !== undefined).toBe(false);
  });

  it('is back in the morning if they pack it in halfway', () => {
    const c = sleep(game, bought);
    const half = getPaid(game, c, goldOn(c) as Offer, 50);
    expect(goldOn(sleep(game, half))?.neighbor.id).toBe('linden');
  });

  it('mostly goes on the tank that came with the snowblower', () => {
    const at = atHouse(game, 'drive');
    const s = new Script('linden', at);
    restart(s.state, at, 'linden', stormOf(game, 'fresh'), false, ['blower', 'red']);
    blowDrive(s);
    expect(s.state.job.share).toBeGreaterThan(0.75);
    const gas = (s.state.job.blownS / 60) * game.career.gasPerMin;
    expect(gas).toBeLessThan(game.career.firstTank);
  }, 30_000);

  it('opens from a link with chapter one all behind them', () => {
    const c = morningOf(game, 'linden') as Career;
    expect(goldOn(c)?.neighbor.id).toBe('linden');
    expect(c).toMatchObject({ ended: 1, chapter: { met: true } });
    expect(startingOn(game, c)).toBeNull();
    expect(c.load).toContain('blower');
  });
});

describe("the doctor's car", () => {
  const c = morningOf(game, 'clinic') as Career;
  const offer = goldOn(c) as Offer;

  it('comes the morning after Mr. Linden, and is due first thing, so it pays double and never more', () => {
    const before = morningOf(game, 'linden') as Career;
    const after = sleep(game, getPaid(game, before, goldOn(before) as Offer, 100));
    expect(goldOn(after)?.neighbor.id).toBe('clinic');
    expect(offer).toMatchObject({
      ...{ by: 'morning', double: 'rush', story: true, mission: { id: 'doctor' } },
    });
    // It's their first time there for this and there's a time it's due by, and that's still only the one double.
    expect(offer.pays).toBe(offer.usual * game.career.double);
    const there = offers(game, c).filter((o) => o.neighbor.house === 'steps');
    expect(there.map((o) => o.neighbor.id)).toEqual(['clinic']);
  });

  it('takes any shovel they like, and that is all they are there for', () => {
    expect(offer.neighbor.needs).toBeUndefined();
    const job = careerJob(game, c, offer.neighbor);
    expect(job).toMatchObject({ house: 'steps', errand: true, icy: false });
  });

  it('is gone for the day once they have done something else first, and back the next morning', () => {
    const other = offers(game, c).find((o) => !o.story) as Offer;
    const late = getPaid(game, c, other, 100);
    expect(goldOn(late)).toBeUndefined();
    expect(goldSpot(game, late)).toMatchObject({ is: 'tomorrow', neighbor: { id: 'clinic' } });
    const back = goldOn(sleep(game, late));
    expect(back).toMatchObject({ neighbor: { id: 'clinic' }, by: 'morning', double: 'rush' });
    // The same goes for packing it in halfway.
    expect(goldOn(sleep(game, getPaid(game, c, offer, 60)))?.neighbor.id).toBe('clinic');
  });

  it('is done once and for all, and the doctor is an ordinary call again after', () => {
    let next = getPaid(game, c, offer, 100);
    expect(helped(game, next)).toContain('steps');
    const after: Offer[] = [];
    for (let i = 0; i < 12; i++) after.push(...offers(game, (next = sleep(game, next))));
    expect(after.some((o) => o.neighbor.id === 'clinic')).toBe(false);
    expect(after.some((o) => o.neighbor.id === 'rowan')).toBe(true);
  });
});

describe("the old plow guy's route", () => {
  const ready = readyToBuy(game, 'plow') as Career;
  const bought = buyGear(game, ready, 'plow') as Career;
  const sides = (c: Career): Offer | undefined =>
    offers(game, c).find((o) => o.neighbor.id === 'sides');

  it('starts with him, out by his plow in the lot, and says so all the way there', () => {
    expect(goldOn(ready)).toBeUndefined();
    expect(goldCard(game, ready, goldSpot(game, ready))).toMatchObject({
      title: "Buy Mr. Larch's snowplow",
      go: { to: 'bar' },
    });
    const poor = { ...ready, money: 290 };
    expect(goldCard(game, poor, goldSpot(game, poor))).toMatchObject({
      title: "Saving for Mr. Larch's snowplow",
      says: "$290 of $500, and it's at the Plowed Inn",
    });
    expect(nextUp(game, poor, null).title).toBe("Get Mr. Larch's snowplow");
  });

  it('is his two streets, the morning after they buy it', () => {
    expect(sides(bought)).toBeUndefined();
    expect(gearCall(game, bought, 'plow')).toEqual({ who: 'Mr. Larch', today: false });
    const c = sleep(game, bought);
    expect(goldOn(c)).toMatchObject({
      ...{ neighbor: { id: 'sides', route: 'sides' }, double: 'first', mission: { id: 'route' } },
    });
  });

  it('calls whatever fell and whichever day it is, and not only every other one', () => {
    let c = bought;
    for (let i = 0; i < 6; i++) expect(goldOn((c = sleep(game, c)))?.neighbor.id).toBe('sides');
  });

  // Brandon, Jan 1: something a mission asks for that they bought early has to count.
  it('counts a plow they bought long before, and only the plowing is left to do', () => {
    // Before there was even a snowblower.
    let c = morning(newCareer(game), {
      ...{ day: 11, done: chapterOne, rides: ['truck'], plow: true, ended: 1 },
      ...{ chapter: { is: 1, met: true }, tools: ['red', 'pusher', 'blower'] },
    });
    const met: string[] = [];
    for (let d = 0; d < 6 && !c.done.includes('sides'); d++) {
      const gold = goldOn(c);
      // His streets wait their turn, and nobody's ever sent to buy what they have.
      if (gold?.neighbor.id !== 'sides') expect(sides(c)).toBeUndefined();
      expect(JSON.stringify(goldSpot(game, c))).not.toContain('"what":"plow"');
      if (gold) {
        met.push(gold.neighbor.id);
        c = getPaid(game, c, gold, 100);
      }
      c = sleep(game, c);
    }
    expect(met).toEqual(['linden', 'clinic', 'sides']);
  });

  it('is theirs from then on, every other day', () => {
    let c = sleep(game, bought);
    c = getPaid(game, c, goldOn(c) as Offer, 100);
    expect(helped(game, c)).toEqual(helped(game, { done: c.done.filter((id) => id !== 'sides') }));
    const on = Array.from({ length: 10 }, () => (c = sleep(game, c))).map((d) => sides(d));
    expect(on.filter(Boolean)).toHaveLength(5);
    for (const o of on) expect(o?.story || o?.double).toBeFalsy();
  });

  it('keeps his big blower to himself till it is done, and lets nobody go without for having one', () => {
    expect(gearFor(game, ready)).toBe('plow');
    expect(gearFor(game, bought)).toBeNull();
    expect(buyGear(game, { ...bought, money: 5000 }, 'thrower')).toBeNull();
    const c = sleep(game, bought);
    const done = getPaid(game, c, goldOn(c) as Offer, 100);
    expect(gearWanted(game, done)).toBe('thrower');
    expect(buyGear(game, { ...done, money: 5000 }, 'thrower')?.thrower).toBe(true);
    // Somebody who bought it while anybody could still has it, and all the work it brings.
    const had = morning(newCareer(game), {
      ...{ day: 11, done: [...chapterOne, 'linden'], rides: ['truck'], plow: true, thrower: true },
      tools: ['red', 'pusher', 'blower'],
    });
    expect(gearFor(game, had)).toBeNull();
    expect(had.thrower).toBe(true);
    expect(offers(game, had).some((o) => o.neighbor.id === 'drift')).toBe(true);
  });

  it('carries on from a save made before any of this, wherever that was', () => {
    const base = {
      ...{ day: 14, night: 14, rides: ['truck'] as const, ended: 1, storm: 'fresh' as const },
      ...{ tools: ['red', 'pusher', 'blower'] as const, chapter: { is: 1, met: true } },
    };
    const saved = (change: Partial<Career>): Career =>
      fromSave(game, toSave(morning(newCareer(game), { ...base, ...change }))) as Career;
    // Done with Mr. Linden, so the doctor's next. With the town's two streets plowed already, that's all there is to it.
    const plowed = saved({ done: [...chapterOne, 'linden', 'sides'], plow: true });
    const first = sleep(game, plowed);
    expect(goldOn(first)?.neighbor.id).toBe('clinic');
    const after = sleep(game, getPaid(game, first, goldOn(first) as Offer, 100));
    expect(goldOn(after)).toBeUndefined();
    // And a board from before it was a mission, with his streets on it ahead of their turn, has a place for them later.
    const early = {
      ...saved({ done: chapterOne, plow: true }),
      calls: ['sides', 'birch', 'linden'],
    };
    expect(sides(early)).toBeUndefined();
    expect(goldOn(early)?.neighbor.id).toBe('linden');
  });
});
