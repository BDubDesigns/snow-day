import { beforeAll, describe, expect, it } from 'vitest';
import {
  affordable,
  buy,
  buyRide,
  type Career,
  endingIn,
  fromSave,
  getPaid,
  goldSpot,
  newCareer,
  offers,
  type Offer,
  priceOf,
  rideInReach,
  sleep,
  toSave,
  turnPage,
} from '../src/core/career';
import { atHouse } from '../src/core/house';
import { leaversOn, type Leaving, leftFrom, there, trunkOf } from '../src/core/leaving';
import { letOut, townOf } from '../src/core/roam';
import { toYard } from '../src/core/town';
import { goldCard } from '../src/view/goldCard';
import { nextUp } from '../src/view/nextUp';
import { game, morning, Script } from './play';
import { clearLegs } from './walker';

// The last two missions of chapter one, and how it ends: the cars at the bar, the camper in the barn, and the truck.

const { list } = game.career.missions;
const before = (id: string): string[] => list.slice(0, list.indexOf(id));
const goldOn = (c: Career): Offer | undefined => offers(game, c).find((o) => o.story);
const goldOf = (c: Career, id: string): Offer => {
  const offer = goldOn(c);
  if (offer?.neighbor.id !== id) throw new Error(`It's ${offer?.neighbor.id ?? 'nobody'}`);
  return offer;
};
/** A morning with everything before this one done. */
const upTo = (id: string, change: Partial<Career> = {}): Career =>
  morning(newCareer(game), { done: before(id), storm: 'fresh', ...change });
const { price } = game.vehicles.truck;
const { takes = 0 } = game.career.neighbors.find((n) => n.id === 'laurel')?.mission?.off ?? {};

describe('the mill, and the cars at the Plowed Inn', () => {
  it('calls once the firewood is done, and not before', () => {
    expect(goldOn(upTo('tamarack', { storm: 'deep' }))?.neighbor.id).toBe('tamarack');
    const mill = goldOf(upTo('mill'), 'mill');
    expect(mill.neighbor.house).toBe('bar');
    expect(mill.pays).toBe(mill.neighbor.pays * 2);
  });

  it('pays in cash, once, and never needs them again', () => {
    let c = upTo('mill', { money: 10 });
    const mill = goldOf(c, 'mill');
    c = getPaid(game, c, mill, 100);
    expect(c.money).toBe(10 + mill.pays);
    for (let i = 0; i < 12; i++) {
      c = sleep(game, c);
      expect(offers(game, c).map((o) => o.neighbor.id)).not.toContain('mill');
    }
  });

  it('is back in the morning if they pack it in halfway', () => {
    const c = upTo('mill');
    const half = getPaid(game, c, goldOf(c, 'mill'), 50);
    expect(half.done).not.toContain('mill');
    expect(goldOn(sleep(game, half))?.neighbor.id).toBe('mill');
  });

  it('has something to grumble about for every car, and nothing anybody could mind', () => {
    const { mission } = game.career.neighbors.find((n) => n.id === 'mill') ?? {};
    const lines = new Script('inn', atHouse(game, 'bar')).state.job.lines.map((l) => l.id);
    expect(lines).toEqual(['path', 'second', 'third']);
    expect(Object.keys(mission?.grumbles ?? {}).sort()).toEqual([...lines].sort());
  });
});

describe('whoever is selling the truck', () => {
  it('only calls once they have half of it, and says so till then', () => {
    const tools = ['red', 'pusher'] as const;
    const short = upTo('laurel', { money: price / 2 - 1, tools });
    expect(goldOn(short)).toBeUndefined();
    const spot = goldSpot(game, short);
    expect(spot).toMatchObject({ is: 'save', goal: { what: 'truck', price: price / 2 } });
    expect(goldCard(game, short, spot)?.says).toContain(`of $${String(price / 2)}`);
    expect(nextUp(game, short, null).says).toContain('Mrs. Laurel');
    expect(goldOf(upTo('laurel', { money: price / 2 }), 'laurel').off).toBe('truck');
  });

  it('goes on calling if they spend it', () => {
    const c = upTo('laurel', { money: price / 2 });
    const spent = { ...c, money: 0 };
    expect(goldOn(sleep(game, spent))?.neighbor.id).toBe('laurel');
  });

  it('takes the same off it whatever the weather, in place of any cash', () => {
    for (const storm of ['powder', 'fresh', 'wet', 'deep'] as const) {
      const c = upTo('laurel', { money: price / 2, storm });
      const offer = goldOf(c, 'laurel');
      expect(offer).toMatchObject({ pays: takes, off: 'truck' });
      expect(priceOf(game, c, 'truck')).toBe(price);
      const done = getPaid(game, c, offer, 100);
      expect(done.money).toBe(price / 2);
      expect(priceOf(game, done, 'truck')).toBe(price - takes);
    }
  });

  it('leaves the full price on it for somebody who stops halfway', () => {
    const c = upTo('laurel', { money: price / 2 });
    const half = getPaid(game, c, goldOf(c, 'laurel'), 60);
    expect(priceOf(game, half, 'truck')).toBe(price);
    expect(half.money).toBeGreaterThan(c.money);
    // Nowhere near what it's worth to them finished, however nearly done it was.
    expect(getPaid(game, c, goldOf(c, 'laurel'), 99).money - c.money).toBeLessThan(takes / 3);
    expect(goldOn(sleep(game, half))?.neighbor.id).toBe('laurel');
  });

  it('sells it to them for what it has come down to, and no less', () => {
    const c = upTo('laurel', { money: price / 2 });
    const done = getPaid(game, c, goldOf(c, 'laurel'), 100);
    expect(rideInReach(game, done)).toBeUndefined();
    expect(buyRide(game, { ...done, money: price - takes - 1 }, 'truck')).toBeNull();
    const theirs = buyRide(game, { ...done, money: price - takes + 10 }, 'truck');
    expect(theirs?.money).toBe(10);
    expect(theirs?.rides).toEqual(['truck']);
  });
});

describe('a truck bought before any of that', () => {
  /** Plays on from there, a job a day and the gold one first, till the chapter's over. */
  const playOn = (from: Career): { c: Career; paid: Map<string, number> } => {
    let c = from;
    const paid = new Map<string, number>();
    for (let i = 0; i < 90 && !endingIn(game, c, 'truck'); i++) {
      const ware = affordable(game, c);
      if (ware) {
        c = buy(game, c, ware.tool) ?? c;
        continue;
      }
      const gold = goldOn(c);
      const offer = gold ?? offers(game, c)[0];
      if (!offer) {
        c = sleep(game, c);
        continue;
      }
      const had = c.money;
      c = getPaid(game, c, offer, 100);
      if (gold) paid.set(gold.neighbor.id, c.money - had);
    }
    return { c, paid };
  };

  it('never leaves anybody stuck, or paying for it twice, whenever they bought it', () => {
    for (const id of ['alder', 'pruitt', 'tamarack', 'mill', 'laurel']) {
      const rich = upTo(id, { money: price, storm: 'deep' });
      const early = buyRide(game, rich, 'truck');
      if (!early) throw new Error('not for sale');
      expect(early.money).toBe(0);
      const { c, paid } = playOn(early);
      expect(c.done, id).toEqual(expect.arrayContaining(before('linden')));
      // It's money then, since there's nothing left to take it off.
      expect(paid.get('laurel'), id).toBe(takes);
      expect(c.rides, id).toEqual(['truck']);
      expect(endingIn(game, c, 'truck')?.title, id).toBe('Chapter one');
    }
  });

  it('is the same bought between her calling and the camper being out', () => {
    const c = upTo('laurel', { money: price });
    expect(goldOf(c, 'laurel').off).toBe('truck');
    const early = buyRide(game, c, 'truck') as Career;
    const offer = goldOf(early, 'laurel');
    expect(offer).toMatchObject({ pays: takes, back: 'truck' });
    expect(offer.off).toBeUndefined();
    const done = getPaid(game, early, offer, 100);
    expect(done.money).toBe(takes);
    expect(endingIn(game, done, 'truck')).not.toBeNull();
  });
});

describe('the end of the chapter', () => {
  const done = upTo('linden', { money: price });

  it('comes the first time they drive off in the truck with it all done, and only then', () => {
    expect(endingIn(game, done, 'car')).toBeNull();
    expect(endingIn(game, done, 'truck')).toBeNull();
    const theirs = buyRide(game, done, 'truck') as Career;
    expect(endingIn(game, theirs, 'car')).toBeNull();
    expect(endingIn(game, theirs, 'truck')?.title).toBe('Chapter one');
    for (const id of before('linden'))
      expect(
        endingIn(game, { ...theirs, done: theirs.done.filter((d) => d !== id) }, 'truck'),
        id,
      ).toBeNull();
    const after = turnPage(theirs);
    expect(endingIn(game, after, 'truck')).toBeNull();
    expect(endingIn(game, fromSave(game, toSave(after)) as Career, 'truck')).toBeNull();
  });

  it('is still to come in a save from before there was one, even with Mr. Linden long done', () => {
    const old = JSON.parse(toSave(done)) as Record<string, unknown>;
    delete old['ended'];
    Object.assign(old, { rides: ['truck'], calls: undefined });
    old['done'] = ['alder', 'hall', 'juniper', 'pruitt', 'rink', 'grange', 'tamarack', 'linden'];
    let c = fromSave(game, JSON.stringify(old)) as Career;
    expect(c.ended).toBe(0);
    for (const id of ['mill', 'laurel']) {
      while (!goldOn(c)) c = sleep(game, c);
      c = getPaid(game, c, goldOf(c, id), 100);
    }
    expect(endingIn(game, c, 'truck')).not.toBeNull();
    for (const bad of [-1, 2.5, 'one', null, 99]) {
      const read = fromSave(game, JSON.stringify({ ...old, ended: bad })) as Career;
      expect([0, game.career.chapters.filter((ch) => ch.ends).length]).toContain(read.ended);
    }
  });
});

describe('chapter one from the first morning to the last, the way most people would play it', () => {
  let c: Career;
  const on = new Map<string, number>();
  beforeAll(() => {
    c = newCareer(game);
    while (!endingIn(game, c, 'truck') && c.day < 60) {
      const spot = goldSpot(game, c);
      const ware = spot.is === 'buy' ? spot.ware : affordable(game, c);
      // Anything that's in the way of the next one, and after that they're saving for the truck.
      const saving = c.done.includes('tamarack');
      if (ware && !saving && c.money >= ware.price) {
        c = buy(game, c, ware.tool) ?? c;
        continue;
      }
      if (c.done.includes('laurel') && rideInReach(game, c)) {
        c = buyRide(game, c, 'truck') ?? c;
        on.set('truck', c.day);
        continue;
      }
      const offer = goldOn(c) ?? [...offers(game, c)].sort((a, b) => b.pays - a.pays)[0];
      if (!offer) {
        c = sleep(game, c);
        continue;
      }
      if (offer.story) on.set(offer.neighbor.id, c.day);
      c = getPaid(game, c, offer, 100);
    }
  });

  it('has every mission in its turn, and then the truck', () => {
    expect([...on.keys()]).toEqual([...before('linden'), 'truck']);
  });

  it('takes ten days or so, with no long wait for anything', () => {
    const days = [...on.values()];
    expect(Math.max(...days)).toBeLessThanOrEqual(14);
    days.slice(1).forEach((day, i) => {
      expect(day - (days[i] as number)).toBeLessThanOrEqual(4);
    });
  });
});

/** Out in the town at a yard, with whoever's snowed in there. */
const out = (house: string, helped: string[] = []): Script => {
  const at = atHouse(game, house);
  const s = new Script('leaving', at);
  const leavers = leaversOn(game, helped);
  s.state.snow.left = leftFrom(leavers, house);
  letOut(s.state, at, townOf(game), leavers);
  return s;
};
const leaversOf = (s: Script, house: string): Leaving[] =>
  (s.state.town?.leavers ?? []).filter((l) => l.who.house === house);
/** Takes all the snow off these, and whatever slides back in from beside them. */
const clean = (s: Script, areas: Parameters<Script['state']['snow']['wipe']>[0][]): void => {
  for (let i = 0; i < 6; i++) {
    for (const a of areas) s.state.snow.wipe(a);
    s.run(0.3);
  }
};
/** Digs all of it out at once, and signs for it. */
const dug = (s: Script): Script => {
  clean(s, [s.data.yard.path, ...s.data.yard.legs]);
  return s.sign();
};

describe('whoever has been snowed in', () => {
  it('starts up as soon as there is a way out past them, and not before', () => {
    const s = out('bar');
    s.run(1);
    expect(leaversOf(s, 'bar').map((l) => l.is)).toEqual(['stuck', 'stuck', 'stuck']);
    clean(s, [s.data.yard.path]);
    expect(leaversOf(s, 'bar').map((l) => l.is)).toEqual(['running', 'stuck', 'stuck']);
    expect(s.saw('starts')).toBe(1);
  });

  it('all drive off once it is signed for, clear of each other and of everything in the street', () => {
    const s = dug(out('bar').put(10.5, 15));
    const { town } = s.state;
    if (!town) throw new Error('no town');
    const all = leaversOf(s, 'bar');
    for (let t = 0; t < 60 && all.some(there); t += 0.1) {
      s.run(0.1);
      for (const a of all.filter(there)) {
        // Nothing that stands there is anywhere near them: no pole, no bank of a yard, no wall.
        const kept = town.solids.keepOut(a.m.x, a.m.z, 0.95);
        expect(Math.hypot(kept.x - a.m.x, kept.z - a.m.z), a.who.id).toBeLessThan(0.01);
        for (const b of all)
          if (b !== a && there(b))
            expect(Math.hypot(a.m.x - b.m.x, a.m.z - b.m.z)).toBeGreaterThan(3.6);
      }
    }
    expect(all.map((l) => l.is)).toEqual(['gone', 'gone', 'gone']);
    expect(s.saw('pullsOut')).toBe(3);
    expect(s.saw('honk')).toBe(0);
    // And where they stood is somewhere to walk.
    expect(s.state.snow.left).toBe(true);
    s.put(1, 14.8, 0, 0).run(1.4, { moveZ: 1 });
    expect(s.state.player.z).toBeLessThan(12.5);
  });

  it('waits for somebody in the way, leaning on the horn, and goes round nobody', () => {
    const s = dug(out('bar'));
    const [first] = leaversOf(s, 'bar');
    if (!first) throw new Error('nobody');
    const { place } = s.state.town ?? {};
    if (!place) throw new Error('nowhere');
    s.put(-8.6, 13.4);
    s.run(12);
    expect(s.saw('honk')).toBeGreaterThan(1);
    expect(first.is).toBe('off');
    const gap = Math.hypot(toYard(place, first.m).x + 8.6, toYard(place, first.m).z - 13.4);
    expect(gap).toBeGreaterThan(first.who.size.d / 2);
    s.put(8, 15.4).run(60);
    expect(first.is).toBe('gone');
  });

  it('is something nobody walks through, stuck or in the lot', () => {
    const s = out('bar').put(1, 14.6, 0, 0);
    s.state.snow.wipe({ x: 1, z: 13.6, w: 1.4, d: 2 });
    s.run(2, { moveZ: 1 });
    expect(s.state.player.z).toBeGreaterThan(11.95 + 1.72 / 2);
    const later = out('bar', ['bar']);
    const [blue] = leaversOf(later, 'bar');
    const spot = blue && later.state.town && toYard(later.state.town.place, blue.m);
    if (!spot) throw new Error('no car');
    later.put(spot.x - 4, spot.z, Math.PI / 2, 0).run(3, { moveZ: 1 });
    expect(later.state.player.x).toBeLessThan(spot.x - 4.3 / 2);
  });

  it('is in the lot from the next morning on, each in a place of its own, with one trunk to buy from', () => {
    expect(trunkOf(game, leaversOn(game))).toBeNull();
    const all = leaversOn(game, ['bar']).filter((l) => l.who.house === 'bar');
    expect(all.map((l) => l.is)).toEqual(['later', 'later', 'later']);
    const lot = game.town.pads.find((p) => p.heapM > 0 && Math.abs(p.z + 170) < 12);
    if (!lot) throw new Error('no lot');
    for (const { m } of all) {
      expect(Math.abs(m.x - lot.x)).toBeLessThan(lot.w / 2 - 1.5);
      expect(Math.abs(m.z - lot.z)).toBeLessThan(lot.d / 2 - 0.9);
    }
    const trunk = trunkOf(game, all);
    if (!trunk) throw new Error('nobody sells anything');
    // There's room to stand behind it, out of everybody's way.
    for (const { m } of all) expect(Math.hypot(m.x - trunk.x, m.z - trunk.z)).toBeGreaterThan(2.3);
    expect(townOf(game).solids.keepOut(trunk.x, trunk.z, 0.35)).toMatchObject({
      x: trunk.x,
      z: trunk.z,
    });
    // Straight after the job they're still at work.
    expect(leaversOn(game, ['bar'], 'bar').filter(there)).toHaveLength(1);
  });

  it('gets the camper out of the barn, down both its tracks and away for good', () => {
    const s = dug(out('barn').put(1.5, 7));
    const [camper] = leaversOf(s, 'barn');
    const { town } = s.state;
    if (!camper || !town) throw new Error('no camper');
    for (let t = 0; t < 70 && there(camper); t += 0.1) {
      s.run(0.1);
      const at = toYard(town.place, camper.m);
      // Out past the doors, and as far as the road, it's on the tracks.
      if (at.z > 2.4 && at.z < 9) expect(Math.abs(at.x - 6.6)).toBeLessThan(0.4);
      if (at.z < 1) continue;
      const kept = town.solids.keepOut(camper.m.x, camper.m.z, 1);
      expect(Math.hypot(kept.x - camper.m.x, kept.z - camper.m.z)).toBeLessThan(0.01);
    }
    expect(camper.is).toBe('gone');
    expect(leaversOn(game, ['barn']).filter((l) => l.who.house === 'barn' && there(l))).toEqual([]);
  });

  it('never stands on a way that a yard has to have clear, or in the road', () => {
    for (const l of leaversOn(game, ['bar', 'barn'])) {
      if (!there(l)) continue;
      const main = game.town.streets.find((st) => st.id === 'main');
      expect(Math.abs(l.m.x)).toBeGreaterThan((main?.halfM ?? 0) + 1);
    }
  });
});

describe('the digging itself', () => {
  for (const [house, storm] of [
    ['bar', 'fresh'],
    ['bar', 'deep'],
    ['barn', 'fresh'],
  ] as const)
    it(`at the ${house} gets done with a shovel after ${storm}`, { timeout: 120_000 }, () => {
      const at = atHouse(game, house);
      const s = new Script('dig', at).give('steel');
      s.state.snow.fall(game.storms.find((w) => w.id === storm));
      const { seconds } = clearLegs(s, 1500);
      expect(s.state.job.lines.filter((l) => !l.checked)).toEqual([]);
      expect(seconds).toBeLessThan(900);
    });
});
