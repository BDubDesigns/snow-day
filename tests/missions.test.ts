import { describe, expect, it } from 'vitest';
import {
  affordable,
  buy,
  buyGear,
  buyRide,
  careerJob,
  fromSave,
  gearWanted,
  getPaid,
  goldSpot,
  helped,
  missed,
  newCareer,
  offers,
  rideInReach,
  sleep,
  toSave,
  wares,
  type Career,
  type GoldSpot,
  type Offer,
} from '../src/core/career';
import { atHouse, jobIndex } from '../src/core/house';
import { jobAreas, leftAreas, newJob } from '../src/core/job';
import { Rng } from '../src/core/rng';
import { parseGameData, rawGameData } from '../src/data';
import { goldCard } from '../src/view/goldCard';
import { game, morning, Script } from './play';
import { newGame } from '../src/core/state';

const { neighbors, missions, weather, parts } = game.career;
const { list } = missions;
const before = (id: string): string[] => list.slice(0, list.indexOf(id));
/** The gold jobs they haven't finished. */
const left = (c: Career): string[] => list.filter((id) => !c.done.includes(id));
const goldOn = (c: Career): Offer | undefined => offers(game, c).find((o) => o.gold);
const calls = (c: Career, id: string): Offer | undefined =>
  offers(game, c).find((o) => o.neighbor.id === id);

/** Every new thing they can pay for, soonest first. */
function shopFor(c: Career): Career {
  for (;;) {
    const ware = affordable(game, c);
    const ride = rideInReach(game, c);
    const gear = gearWanted(game, c);
    const next =
      (ware && buy(game, c, ware.tool)) ??
      (ride && buyRide(game, c, ride)) ??
      (gear && buyGear(game, c, gear));
    if (!next) return c;
    c = next;
  }
}

/** A day of it: the gold one first, then whoever pays best, buying whatever they can as they go. */
function fullDay(c: Career, shops = shopFor): Career {
  for (c = shops(c); offers(game, c).length; c = shops(c)) {
    const [best] = [...offers(game, c)].sort(
      (a, b) => Number(b.gold) - Number(a.gold) || b.pays - a.pays,
    );
    c = getPaid(game, c, best as Offer, 100);
  }
  return c;
}

/** What's wrong with what the gold place says, if anything is. It has something in it whatever they've done. */
function checkSpot(c: Career): GoldSpot {
  const spot = goldSpot(game, c);
  const gold = goldOn(c);
  expect(spot.is === 'ready').toBe(gold !== undefined);
  const card = goldCard(game, c, spot);
  if (spot.is === 'ready') expect(card).toBeNull();
  else {
    expect(card?.title).toBeTruthy();
    // Nothing's left half said.
    expect(`${card?.title ?? ''} ${card?.says ?? ''}`).not.toMatch(/undefined|null|NaN|\s$|\. $/);
    // What they've the money for, they can go and get. What they haven't shows how far off it is.
    if (spot.is === 'save' || spot.is === 'buy') {
      const price = spot.is === 'save' ? spot.goal.price : spot.ware.price;
      expect(Boolean(card?.go)).toBe(c.money >= price);
      expect(card?.saved === undefined).toBe(c.money >= price);
    }
  }
  return spot;
}

describe('chapter one, in a normal game', () => {
  const days = new Map<number, string | undefined>();
  const storms = new Map<number, string>();
  let c = newCareer(game);
  for (; c.day <= 6; c = sleep(game, fullDay(c))) {
    days.set(c.day, goldOn(c)?.neighbor.id);
    storms.set(c.day, c.storm);
  }

  it('has a gold job waiting every morning, in the order they were thought up', () => {
    expect([...days.values()]).toEqual([
      'alder',
      'hall',
      'juniper',
      'pruitt',
      'grange',
      'tamarack',
    ]);
    expect(list.at(-1)).toBe('linden');
  });

  it('brings the first really deep snow for the firewood, and not a night sooner', () => {
    expect(storms.get(6)).toBe('deep');
    for (let d = 1; d < 6; d++) expect(storms.get(d)).not.toBe('deep');
  });

  it('has everybody still calling once they have been helped, at the usual pay for all of it', () => {
    const done = { ...c, done: list };
    for (const n of neighbors.filter((o) => o.mission)) {
      const [job, gold] = [done, { ...done, done: before(n.id) }].map((x) =>
        careerJob(game, { ...x, storm: n.mission?.snow ?? 'fresh' }, n),
      );
      const yard = atHouse(game, n.house);
      const lines = (which: typeof job): string[] =>
        newJob(yard, ['red'], jobIndex(which ?? {})).lines.map((l) => l.id);
      expect(job?.errand ?? false).toBe(false);
      expect(lines(job).length).toBeGreaterThanOrEqual(lines(gold).length);
    }
  });
});

describe('the gold place on the board', () => {
  it('says what is next from the very first day', () => {
    const c = newCareer(game);
    expect(checkSpot(c).is).toBe('ready');
    const one = getPaid(game, c, goldOn(c) as Offer, 100);
    expect(checkSpot(one)).toMatchObject({ is: 'tomorrow', neighbor: { id: list[1] } });
    const two = getPaid(game, one, offers(game, one)[0] as Offer, 100);
    expect(checkSpot(two)).toMatchObject({ is: 'buy', ware: { tool: 'pusher' } });
  });

  it('is saving up for the pusher, then who it is for', () => {
    const c = morning(newCareer(game), { day: 4, money: 20, done: before('pruitt') });
    expect(checkSpot(c)).toMatchObject({
      is: 'save',
      goal: { what: 'pusher', for: { id: 'pruitt' } },
    });
    expect(goldCard(game, c, goldSpot(game, c))).toMatchObject({
      title: 'Saving for the wide pusher',
      says: "$20 of $45, for Mr. Pruitt's gold job",
    });
    const owns = buy(game, { ...c, money: 60 }, 'pusher') as Career;
    expect(checkSpot(owns)).toMatchObject({ is: 'tomorrow', neighbor: { id: 'pruitt' } });
    expect(goldOn(sleep(game, owns))?.neighbor.id).toBe('pruitt');
  });

  it('starts with the truck for what only fits in one', () => {
    const c = morning(newCareer(game), {
      ...{ day: 9, money: 100, tools: ['red', 'pusher'], done: before('linden') },
    });
    const spot = checkSpot(c);
    expect(spot).toMatchObject({ is: 'save', goal: { for: { id: 'linden' } } });
    const has = { ...c, rides: ['truck' as const, ...c.rides] };
    expect(checkSpot(has)).toMatchObject({ is: 'save', goal: { what: 'blower' } });
  });

  it('has the plow and the big blower to save for after that, and only then is it done', () => {
    const c = morning(newCareer(game), {
      ...{ day: 20, money: 100, done: list, rides: ['truck'] },
      tools: ['red', 'pusher', 'brush', 'steel', 'salt', 'blower'],
    });
    expect(checkSpot(c)).toMatchObject({ is: 'save', goal: { what: 'plow' } });
    const plows = { ...c, plow: true, loop: true };
    const next = checkSpot(plows);
    expect(['save', 'done']).toContain(next.is);
    expect(checkSpot({ ...plows, thrower: true }).is).toBe('done');
  });

  // However somebody plays: what they do, how well, what they buy and in what order, and when they give up for the day.
  it.each(Array.from({ length: 24 }, (_, i) => i))(
    'always has something in it, and what it promises for the morning comes (player %i)',
    (seed) => {
      const rng = new Rng(`gold ${String(seed)}`);
      let c = newCareer(game);
      let last = 0;
      for (let d = 0; d < 90; d++) {
        for (;;) {
          checkSpot(c);
          // Anything in town they've the money for, in no order at all.
          const all = wares(game, c).map((w) => w.tool);
          const some = all[Math.floor(rng.next() * all.length)];
          const ride = rideInReach(game, c);
          const gear = gearWanted(game, c);
          if (rng.next() < 0.3 && some) c = buy(game, c, some) ?? c;
          if (rng.next() < 0.1 && ride) c = buyRide(game, c, ride) ?? c;
          if (rng.next() < 0.1 && gear) c = buyGear(game, c, gear) ?? c;
          const open = offers(game, c);
          if (!open.length || rng.next() < 0.15) break;
          const offer = open[Math.floor(rng.next() * open.length)] as Offer;
          c = getPaid(game, c, offer, rng.next() < 0.7 ? 100 : Math.round(rng.next() * 90));
        }
        // And a game saved and loaded says the same.
        const spot = checkSpot(c);
        expect(goldSpot(game, fromSave(game, toSave(c)) as Career)).toEqual(spot);
        const dawn = sleep(game, c);
        if (spot.is === 'tomorrow') {
          expect(goldOn(dawn)?.neighbor.id).toBe(spot.neighbor.id);
          last = d;
        }
        expect(offers(game, dawn).filter((o) => o.gold).length).toBeLessThanOrEqual(1);
        c = dawn;
      }
      // Nobody's stuck: played like that, every gold job gets done in the end.
      expect(last).toBeGreaterThan(0);
      for (let d = 0; d < 40 && left(c).length; d++) c = sleep(game, fullDay(c));
      expect(left(c)).toEqual([]);
    },
  );

  it('picks up where an older save left off, whatever it had and had done', () => {
    const olds: Partial<Career>[] = [
      { done: ['alder'] },
      { done: ['alder', 'hall'] },
      { done: ['alder', 'hall', 'linden'] },
      { done: ['alder', 'hall', 'linden'], tools: ['red', 'pusher', 'blower'], rides: ['truck'] },
      { done: ['alder', 'hall', 'linden'], tools: ['red', 'pusher', 'firecracker'] },
      { done: [], tools: ['red', 'steel'] },
    ];
    for (const old of olds)
      for (const storm of ['powder', 'fresh', 'wet', 'deep'] as const)
        for (const day of [3, 8, 30]) {
          let c = morning(newCareer(game), { day, night: day, storm, money: 300, ...old });
          for (let d = 0; d < 40 && left(c).length; d++) {
            checkSpot(c);
            c = sleep(game, fullDay(c));
          }
          expect(left(c)).toEqual([]);
          expect(c.tools).toEqual(expect.arrayContaining([...(old.tools ?? [])]));
        }
  });
});

describe('the four in the middle', () => {
  const of = (id: string, change: Partial<Career> = {}): Career =>
    morning(newCareer(game), {
      ...{ day: 5, storm: 'fresh', tools: ['red', 'pusher'], done: before(id) },
      ...change,
    });
  const four = ['juniper', 'pruitt', 'grange', 'tamarack'] as const;

  it('each say what they want, and thank them for it, in a couple of lines', () => {
    for (const id of four) {
      const { mission } = neighbors.find((n) => n.id === id) ?? {};
      if (!mission) throw new Error(id);
      expect(mission.says.length, id).toBeLessThanOrEqual(52);
      expect(mission.asks.length, id).toBeLessThanOrEqual(100);
      expect(mission.thanks.length, id).toBeLessThanOrEqual(90);
      expect(`${mission.says}${mission.asks}${mission.thanks}`).not.toMatch(/[–—]/);
      const c = of(id, mission.snow ? { storm: mission.snow } : {});
      expect(goldOn(c)).toMatchObject({ neighbor: { id }, says: mission.says });
      // After that it's the same as anybody's.
      const after = { ...c, storm: 'fresh' as const, done: list, calls: [id] };
      expect(calls(after, id)?.gold).toBe(false);
      expect(calls(after, id)?.says).toBe(neighbors.find((n) => n.id === id)?.says);
    }
  });

  it('pay double, once', () => {
    for (const id of four) {
      const c = of(id, id === 'tamarack' ? { storm: 'deep' } : {});
      const offer = goldOn(c) as Offer;
      expect(offer.pays).toBe(offer.usual * missions.pays);
      // Given up on, they're back in the morning. Finished, that's that.
      const quit = getPaid(game, c, offer, 50);
      expect(quit.done).not.toContain(id);
      expect(goldOn(sleep(game, quit))?.neighbor.id, id).toBe(id);
      expect(getPaid(game, c, offer, 100).done).toContain(id);
    }
  });

  it('ask for only the way to the hens and to the woodshed', () => {
    for (const [id, line] of [
      ['juniper', 'trail'],
      ['tamarack', 'shed'],
    ] as const) {
      const c = of(id, id === 'tamarack' ? { storm: 'deep' } : {});
      const offer = goldOn(c) as Offer;
      const job = careerJob(game, c, offer.neighbor);
      const at = atHouse(game, job.house);
      const s = new Script('x', at);
      Object.assign(s.state, newGame(at, 'x', undefined, undefined, job.tools, jobIndex(job)));
      expect(s.state.job.lines.map((l) => l.id)).toEqual([line]);
      expect(jobAreas(s.state, at).every((a) => a.line === line)).toBe(true);
      // And there's nothing lit up that they needn't touch.
      expect(leftAreas(s.state, at).length).toBeGreaterThan(0);
      expect(leftAreas(s.state, at).length).toBeLessThan(
        leftAreas(newGame(at, 'x', undefined, undefined, ['red'], 0), at).length,
      );
    }
  });

  it('never have ice under them, so nobody is stuck without a steel shovel', () => {
    for (let day = 3; day < 30; day++)
      for (const id of four) {
        const c = of(id, {
          ...{ day, night: day, tools: ['red', 'pusher', 'steel', 'salt'] },
          storm: id === 'tamarack' ? 'deep' : 'fresh',
        });
        const gold = goldOn(c);
        if (gold && careerJob(game, c, gold.neighbor).errand) expect(gold.icy).toBe(false);
      }
  });

  it('has the Grange want it done by one, and back tomorrow if it was not', () => {
    const c = of('grange');
    const gold = goldOn(c);
    expect(gold?.by).toBe('midday');
    let late = c;
    for (let i = 0; i < 2; i++) {
      const other = offers(game, late).find((o) => !o.gold) as Offer;
      late = getPaid(game, late, other, 100);
    }
    expect(calls(late, 'grange')).toBeUndefined();
    expect(missed(game, late).map((n) => n.id)).toContain('grange');
    expect(late.worked.length).toBeLessThan(parts.length);
    const spot = checkSpot(late);
    expect(spot).toMatchObject({ is: 'tomorrow', neighbor: { id: 'grange' } });
    expect(goldCard(game, late, spot)?.title).toBe('The Grange is back tomorrow');
    expect(goldOn(sleep(game, late))?.neighbor.id).toBe('grange');
    // Done, it's in no more of a hurry than anybody.
    expect(calls({ ...c, done: list, calls: ['grange'] }, 'grange')?.by).toBeUndefined();
  });

  it('has the firewood wait for the big snow, and then for as long as it takes them', () => {
    const c = of('tamarack', { storm: 'wet' });
    expect(goldOn(c)).toBeUndefined();
    expect(['tomorrow', 'snow']).toContain(checkSpot(c).is);
    let d = of('tamarack', { storm: 'deep' });
    for (let i = 0; i < 6; i++) {
      expect(goldOn(d)?.neighbor.id).toBe('tamarack');
      d = sleep(game, d);
    }
    expect(d.storm).toBeDefined();
  });

  it('leaves the deep snow till after the dance', () => {
    expect(weather.waits.done).toBe('grange');
    let c = of('grange', { day: 5, night: 4, storm: 'powder' });
    for (let i = 0; i < 12; i++) {
      c = sleep(game, c);
      expect(c.storm).not.toBe('deep');
    }
    c = getPaid(game, c, goldOn(c) as Offer, 100);
    expect(sleep(game, c).storm).toBe('deep');
  });

  it('change something at their place for good', () => {
    expect(helped(game, { done: [] })).toEqual([]);
    expect(helped(game, { done: ['alder', 'hall'] })).toEqual([]);
    expect(helped(game, { done: list }).sort()).toEqual(['grange', 'hens', 'shed', 'side']);
  });
});

describe('the rules for a gold job', () => {
  /** The game's own numbers with something changed about one neighbor, or the missions. */
  const withNeighbor = (id: string, change: object): unknown => ({
    ...rawGameData,
    career: {
      ...rawGameData.career,
      neighbors: rawGameData.career.neighbors.map((n) => (n.id === id ? { ...n, ...change } : n)),
    },
  });
  const mission = neighbors.find((n) => n.id === 'pruitt')?.mission;

  it('catch one that could never come up', () => {
    expect(() => parseGameData(rawGameData)).not.toThrow();
    expect(() => parseGameData(withNeighbor('birch', { mission }))).toThrow(/no mission/);
    expect(() => parseGameData(withNeighbor('grange', { mission }))).toThrow(/share this id/);
    expect(() => parseGameData(withNeighbor('juniper', { mission: undefined }))).toThrow();
    expect(() => parseGameData(withNeighbor('pruitt', { needs: 'blower' }))).toThrow(/waits for/);
  });
});
