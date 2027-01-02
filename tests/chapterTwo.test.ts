import { describe, expect, it } from 'vitest';
import {
  begun,
  buy,
  type Career,
  firstMorningOf,
  fromSave,
  getPaid,
  goldSpot,
  helped,
  morningOf,
  newCareer,
  offers,
  type Offer,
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

// How chapter two opens, and its first gold job: a text from Mr. Linden, a snowblower to save up for, and his whole driveway.

const { list } = game.career.missions;
const chapterOne = list.slice(0, list.indexOf('linden'));
const blower = game.career.shop.find((w) => w.tool === 'blower')?.price ?? 0;
const goldOn = (c: Career): Offer | undefined => offers(game, c).find((o) => o.gold);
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

  it('has to be about the first gold job there is in it, and come after one that ends', () => {
    const { career } = rawGameData;
    const [one, two] = career.chapters;
    const says = (chapters: unknown[], what: RegExp): void => {
      const raw = { ...rawGameData, career: { ...career, chapters } } as typeof rawGameData;
      expect(() => parseGameData(raw)).toThrow(what);
    };
    says([one, { ...two, opens: { ...two?.opens, about: 'mill' } }], /first gold job in it/);
    says([{ title: 'Chapter one' }, two], /ever get to the next one/);
  });
});

describe('saving up for the snowblower', () => {
  it('is what they are told to do next, all the way to the store', () => {
    const poor = begun(firstMorningOf(game, 2) as Career);
    expect(poor.money).toBeLessThan(blower);
    expect(goldSpot(game, poor)).toMatchObject({ is: 'save', goal: { what: 'blower' } });
    expect(nextUp(game, poor, null).says).toContain("Mr. Linden's gold job");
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
      expect(offer.gold).toBe(false);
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
    for (const o of again) expect(o.gold || o.mission !== undefined).toBe(false);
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
