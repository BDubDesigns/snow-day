import { describe, expect, it } from 'vitest';
import {
  affordable,
  buy,
  buyAndLoad,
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
  onTv,
  toSave,
  watched,
  wares,
  type Career,
  type GoldSpot,
  type Offer,
} from '../src/core/career';
import { repack, stow, toStow } from '../src/core/garage';
import { atHouse, jobIndex } from '../src/core/house';
import { jobAreas, leftAreas, newJob } from '../src/core/job';
import { Rng } from '../src/core/rng';
import { parseGameData, rawGameData } from '../src/data';
import { goldCard } from '../src/view/goldCard';
import { ofName } from '../src/view/jobBoard';
import { nextUp } from '../src/view/nextUp';
import { game, morning, Script } from './play';
import { CarSnow } from '../src/core/carSnow';
import { SnowField } from '../src/core/snowField';
import { newGame } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { clearIce } from './walker';

const { neighbors, missions, weather, parts } = game.career;
const { list } = missions;
const before = (id: string): string[] => list.slice(0, list.indexOf(id));
/** The missions they haven't finished. */
const left = (c: Career): string[] => list.filter((id) => !c.done.includes(id));
const goldOn = (c: Career): Offer | undefined => offers(game, c).find((o) => o.story);
const calls = (c: Career, id: string): Offer | undefined =>
  offers(game, c).find((o) => o.neighbor.id === id);

/** A career on a later morning with this in it, and everybody calling. */
const newCareerWith = (change: Partial<Career>): Career => morning(newCareer(game), change);

/** Every new thing they can pay for, soonest first. */
function shopFor(c: Career): Career {
  for (;;) {
    const ware = affordable(game, c);
    const ride = rideInReach(game, c);
    const gear = gearWanted(game, c);
    const next =
      (ware && buyAndLoad(game, c, ware.tool)) ??
      (ride && buyRide(game, c, ride)) ??
      (gear && buyGear(game, c, gear));
    if (!next) return c;
    c = next;
  }
}

/** They've put what they bought in the back. */
function loaded(c: Career): Career {
  const due = toStow(game, c);
  const next = due && stow(game, c, due);
  if (!next || typeof next === 'string') throw new Error('nothing to load');
  return repack(c, next.load);
}

/** A day of it: the gold one first, then whoever pays best, buying whatever they can as they go. */
function fullDay(c: Career, shops = shopFor): Career {
  for (c = shops(c); offers(game, c).length; c = shops(c)) {
    const [best] = [...offers(game, c)].sort(
      (a, b) => Number(b.story) - Number(a.story) || b.pays - a.pays,
    );
    c = getPaid(game, c, best as Offer, 100);
  }
  return c;
}

/** What's wrong with what the gold place says, if anything is. It has something in it whatever they've done. */
function checkSpot(c: Career): GoldSpot {
  const spot = goldSpot(game, c);
  const gold = goldOn(c);
  // What they've still to load goes ahead of all of it, for as long as they leave it.
  const due = toStow(game, c);
  expect(spot.is === 'load').toBe(due !== undefined);
  if (!due) expect(spot.is === 'ready').toBe(gold !== undefined);
  const card = goldCard(game, c, spot);
  // The line over everything says the same, whether they're between jobs or out on one.
  for (const out of [null, ...offers(game, c)]) {
    const { title, says } = nextUp(game, c, out);
    const text = `${title}|${says}`;
    expect(text).not.toMatch(/undefined|null|NaN|\s$|\. $|[–—]/);
    expect(title.length, text).toBeLessThanOrEqual(30);
    expect(says.length, text).toBeLessThanOrEqual(64);
    const who =
      (out?.story && out.neighbor) ||
      (spot.is === 'ready' && spot.offer.neighbor) ||
      (spot.is === 'save' && !out?.story && spot.goal.for) ||
      ('neighbor' in spot && spot.neighbor);
    if (who) expect(text.toLowerCase()).toContain(who.name.toLowerCase());
  }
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
  for (; c.day <= 8; c = sleep(game, fullDay(c))) {
    days.set(c.day, goldOn(c)?.neighbor.id);
    storms.set(c.day, c.storm);
  }

  it('has a mission every morning but the one the freeze is on TV, in the order they go', () => {
    expect([...days.values()]).toEqual([
      'alder',
      'hall',
      'juniper',
      'pruitt',
      undefined,
      'rink',
      'grange',
      'tamarack',
    ]);
    // And then chapter two.
    expect(list.slice(list.indexOf('linden'))).toEqual(['linden', 'clinic', 'sides']);
  });

  it('brings the first really deep snow for the firewood, and not a night sooner', () => {
    expect(storms.get(8)).toBe('deep');
    for (let d = 1; d < 8; d++) expect(storms.get(d)).not.toBe('deep');
  });

  it('has everybody still calling once they have been helped, at the usual pay for all of it', () => {
    const done = { ...c, done: list };
    for (const n of neighbors.filter((o) => o.mission && !o.once)) {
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

  it('says it in a line too, wherever they are, with something to do till then', () => {
    const says = (c: Career, out: Offer | null = null): string => {
      const { title, says: rest } = nextUp(game, c, out);
      return `${title}. ${rest}`;
    };
    let c = newCareer(game);
    const first = goldOn(c) as Offer;
    expect(says(c)).toBe("Mrs. Alder's mission. It's on the job board");
    expect(says(c, first)).toBe("Mrs. Alder's mission. You're on it now");
    c = getPaid(game, c, first, 100);
    expect(says(c)).toBe("The town hall's mission. Tomorrow morning. Take any job till then");
    c = getPaid(game, c, calls(c, 'birch') as Offer, 100);
    expect(says(c)).toBe("Get the wide pusher. $45, at the store. Then Mr. Pruitt's mission");
    // In bed early without it, it's still what's next once the morning's mission is out of the way.
    const early = sleep(game, c);
    expect(says(early)).toBe("The town hall's mission. It's on the job board");
    const after = getPaid(game, early, goldOn(early) as Offer, 100);
    expect(checkSpot(after)).toMatchObject({ is: 'buy', ware: { tool: 'pusher' } });
    // With it, there's a walk to try it out on, and after that there's only bed.
    c = buy(game, c, 'pusher') as Career;
    expect(says(c)).toBe("Load the wide pusher. It's in the garage, and not in the car yet");
    expect(checkSpot(c)).toEqual({ is: 'load', tool: 'pusher' });
    c = loaded(c);
    expect(says(c)).toBe("The town hall's mission. Tomorrow morning. Take any job till then");
    const last = offers(game, c)[0] as Offer;
    expect(says(c, last)).toBe("The town hall's mission. Tomorrow morning. Finish up here first");
    c = getPaid(game, c, last, 100);
    expect(says(c)).toBe(
      "The town hall's mission. Go to sleep, and it\u2019s on the board in the morning",
    );
  });

  it('is saving up for the pusher, then who it is for', () => {
    const c = morning(newCareer(game), { day: 4, money: 20, done: before('pruitt') });
    expect(checkSpot(c)).toMatchObject({
      is: 'save',
      goal: { what: 'pusher', for: { id: 'pruitt' } },
    });
    expect(goldCard(game, c, goldSpot(game, c))).toMatchObject({
      title: 'Saving for the wide pusher',
      says: "$20 of $45, for Mr. Pruitt's mission",
    });
    const owns = buyAndLoad(game, { ...c, money: 60 }, 'pusher') as Career;
    expect(checkSpot(owns)).toMatchObject({ is: 'tomorrow', neighbor: { id: 'pruitt' } });
    expect(goldOn(sleep(game, owns))?.neighbor.id).toBe('pruitt');
  });

  it('keeps what they bought first as the next thing till it is loaded, ahead of any mission', () => {
    for (const day of [1, 2, 4, 6]) {
      const c = morning(newCareer(game), { day, money: 60, done: before('juniper') });
      let left = buy(game, c, 'pusher') as Career;
      // However many nights go by, and it's in the way of nobody.
      for (let i = 0; i < 4; i++) {
        expect(checkSpot(left)).toEqual({ is: 'load', tool: 'pusher' });
        expect(goldCard(game, left, goldSpot(game, left))).toMatchObject({
          title: 'Load the wide pusher',
          go: { in: 'garage' },
        });
        left = sleep(game, left);
      }
      expect(goldOn(left)?.neighbor.id).toBe('juniper');
      // Done the once, it never comes back, and what was waiting behind it is next.
      let next = loaded(left);
      expect(checkSpot(next)).toMatchObject({
        is: 'ready',
        offer: { neighbor: { id: 'juniper' } },
      });
      for (let i = 0; i < 4; i++) {
        next = sleep(game, { ...next, load: ['red'] });
        expect(checkSpot(next).is).not.toBe('load');
      }
    }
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
          if (rng.next() < 0.3 && toStow(game, c)) c = loaded(c);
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
        expect(offers(game, dawn).filter((o) => o.story).length).toBeLessThanOrEqual(1);
        c = dawn;
      }
      // Nobody's stuck: played like that, every mission gets done in the end.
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
      { done: ['alder', 'hall', 'linden'], tools: ['red', 'pusher'], stash: { firecracker: 3 } },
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
      expect(calls(after, id)?.story).toBe(false);
      expect(calls(after, id)?.says).toBe(neighbors.find((n) => n.id === id)?.says);
    }
  });

  it('pay double, once', () => {
    for (const id of four) {
      const c = of(id, id === 'tamarack' ? { storm: 'deep' } : {});
      const offer = goldOn(c) as Offer;
      expect(offer.pays).toBe(offer.usual * game.career.double);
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
      const other = offers(game, late).find((o) => !o.story) as Offer;
      late = getPaid(game, late, other, 100);
    }
    expect(calls(late, 'grange')).toBeUndefined();
    expect(missed(game, late).map((n) => n.id)).toContain('grange');
    expect(late.worked.length).toBeLessThan(parts.length);
    const spot = checkSpot(late);
    expect(spot).toMatchObject({ is: 'tomorrow', neighbor: { id: 'grange' } });
    expect(goldCard(game, late, spot)?.title).toBe('The Grange is back tomorrow');
    // It's due by one again, and that's still only double: never once for that and again for the first time.
    const again = goldOn(sleep(game, { ...late, storm: 'fresh' }));
    expect(again).toMatchObject({ by: 'midday', double: 'rush', neighbor: { id: 'grange' } });
    const ice = again?.icy ? game.career.ice.pays : 0;
    expect(again?.pays).toBe(((again?.usual ?? 0) - ice) * 2 + ice);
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
    expect(helped(game, { done: list }).sort()).toEqual([
      'bar',
      'barn',
      'drive',
      'grange',
      'hens',
      'shed',
      'side',
      'single',
      'steps',
    ]);
  });
});

describe('a mission that needs something', () => {
  /** All of them there are, so there's no adding one without it going through this. */
  const needing = neighbors.filter((n) => list.includes(n.id) && n.needs);
  /** Everything they'd have to buy for it, in order, and what that comes to. */
  const buyAll = (c: Career, needs: string): Career => {
    for (let i = 0; i < 5; i++) {
      const spot = goldSpot(game, {
        ...c,
        done: before(needing.find((n) => n.needs === needs)?.id ?? ''),
      });
      if (spot.is !== 'save' && spot.is !== 'buy') break;
      const what = spot.is === 'buy' ? spot.ware.tool : spot.goal.what;
      const next =
        what in game.vehicles
          ? buyRide(game, c, what as 'truck')
          : what === 'plow'
            ? buyGear(game, c, what)
            : buyAndLoad(game, c, what as Parameters<typeof buy>[2]);
      if (!next) throw new Error(`Nobody can buy ${what}`);
      c = next;
    }
    return c;
  };
  const owns = (c: Career, needs: string): boolean =>
    needs === 'plow' ? c.plow : (c.tools as readonly string[]).includes(needs);
  /** Gets the one job done as soon as it's there, and sees to it that it's only ever paid double the once. */
  const finish = (c: Career, id: string): void => {
    for (let d = 0; d < 20 && !c.done.includes(id); d++) {
      const gold = goldOn(c);
      expect(nextUp(game, c, null).title).toContain(gold ? ofName(gold.neighbor.name) : '');
      if (gold) {
        const paid = getPaid(game, c, gold, 100);
        expect(paid.money).toBe(c.money + gold.pays);
        c = paid;
      }
      if (!c.done.includes(id)) c = sleep(game, c);
    }
    expect(c.done).toContain(id);
    const at = list.indexOf(id) + 1;
    for (let d = 0; d < 12; d++) {
      c = sleep(game, c);
      expect(calls(c, id)?.story ?? false).toBe(false);
      const { title, says } = nextUp(game, c, null);
      const now = neighbors.find((n) => n.id === list[at]);
      // A freeze is on TV before anybody calls about it.
      if (now)
        expect(`${title} ${says}`).toMatch(now.mission?.freeze ? /freez|Mrs\. Alder/ : now.name);
    }
  };
  const rich = { money: 3000, tools: ['red'] as Career['tools'], day: 8 };

  it('is checked for every one of them', () => {
    expect(needing.map((n) => n.id)).toEqual(expect.arrayContaining(['pruitt', 'linden', 'sides']));
  });

  describe.each(needing.map((n) => [n.name, n] as const))('%s', (_, { id, needs = '' }) => {
    it('goes straight to the job for somebody who owned it long before', () => {
      // And whatever the ones before it take, since nobody gets to it without those.
      let c = list
        .slice(0, list.indexOf(id) + 1)
        .flatMap((m) => needing.find((n) => n.id === m)?.needs ?? [])
        .reduce<Career>(buyAll, newCareerWith(rich));
      expect(owns(c, needs)).toBe(true);
      const { money, tools } = c;
      // Up to there by playing, and nobody asks them to buy it again on the way.
      for (let d = 0; d < 60 && before(id).some((b) => !c.done.includes(b)); d++) {
        const spot = checkSpot(c);
        if (spot.is === 'save') expect(spot.goal.what).not.toBe(needs);
        if (spot.is === 'buy') expect(spot.ware.tool).not.toBe(needs);
        c = sleep(
          game,
          fullDay(c, (x) => x),
        );
      }
      expect(c.money).toBeGreaterThan(money);
      expect(c.tools).toEqual(tools);
      finish(c, id);
    });

    it('says to buy it while it is what is waited for, and comes the morning after', () => {
      const c = { ...newCareerWith(rich), done: before(id), everybody: 0 };
      expect(goldOn(c)).toBeUndefined();
      expect(['save', 'buy']).toContain(checkSpot(c).is);
      expect(nextUp(game, c, null).title).toMatch(/^Get (the|Mr\. Larch's) /);
      const has = buyAll(c, needs);
      expect(checkSpot(has)).toMatchObject({ is: 'tomorrow', neighbor: { id } });
      finish(has, id);
    });

    it('takes it bought in the middle of a day, between two jobs', () => {
      let c: Career = { ...newCareerWith(rich), done: before(id), everybody: 0 };
      c = getPaid(game, c, offers(game, c)[0] as Offer, 100);
      c = buyAll(c, needs);
      const next = offers(game, c)[0];
      if (next) c = getPaid(game, c, next, 100);
      expect(checkSpot(c)).toMatchObject({ is: 'tomorrow', neighbor: { id } });
      finish(c, id);
    });

    it('is just there for an older save that owns it already', () => {
      const has = buyAll({ ...newCareerWith(rich), done: before(id) }, needs);
      const c = morning(has, { done: before(id), day: 12, night: 11, storm: 'fresh' });
      expect(owns(c, needs)).toBe(true);
      finish(c, id);
    });

    it('is no news to an older save that has done it already', () => {
      const has = buyAll({ ...newCareerWith(rich), done: before(id) }, needs);
      const c = morning(has, { done: [...before(id), id], day: 12, night: 11, storm: 'fresh' });
      expect(goldOn(c)?.neighbor.id).not.toBe(id);
      expect(calls(c, id)?.story ?? false).toBe(false);
    });
  });
});

describe('a mission that is on TV first', () => {
  const told = neighbors.filter((n) => n.mission?.freeze);
  const rich = { money: 3000, tools: ['red', 'pusher'] as Career['tools'], day: 8 };

  it('is checked for every one of them, and only ever needs one or the other', () => {
    expect(told.map((n) => n.id)).toEqual(['rink']);
    for (const n of told) expect([n.needs, n.once]).toEqual([undefined, true]);
  });

  describe.each(told.map((n) => [n.name, n] as const))('%s', (_, n) => {
    const { id } = n;
    const freeze = n.mission?.freeze as { buy: 'salt'; storm: string };
    /** The evening before it's on TV, with this in the garage. */
    const eve = (change: Partial<Career> = {}): Career => ({
      ...newCareerWith({ ...rich, ...change }),
      done: before(id),
      everybody: 0,
    });
    const has = (c: Career): boolean => (c.tools as readonly string[]).includes(freeze.buy);
    /** The morning it's on, with nothing bought for it yet unless they'd got it already. */
    const onTvNow = (c: Career): Career => {
      expect(checkSpot(c).is).toBe('news');
      const dawn = sleep(game, c);
      expect(onTv(game, dawn)).toEqual({ about: id, ready: has(c) });
      expect(goldOn(dawn)).toBeUndefined();
      // Once, and a game that's closed and opened again that morning knows.
      const seen = fromSave(game, toSave(watched(dawn))) as Career;
      expect(onTv(game, seen)).toBeNull();
      expect(onTv(game, fromSave(game, toSave(dawn)) as Career)).not.toBeNull();
      return seen;
    };
    /** The morning after: it's there, it's solid ice, and the next one's only to be had once it's done. */
    const frozen = (c: Career): void => {
      const dawn = sleep(game, c);
      const gold = goldOn(dawn) as Offer;
      expect([gold.neighbor.id, gold.icy, dawn.storm]).toEqual([id, true, freeze.storm]);
      const job = careerJob(game, dawn, gold.neighbor);
      expect(job).toMatchObject({ errand: true, icy: true });
      expect(job.tools.includes(freeze.buy)).toBe(dawn.load.includes(freeze.buy));
      expect(onTv(game, dawn)).toBeNull();
      // Everybody else's froze too, and nobody calls about that yard twice.
      for (const o of offers(game, dawn)) {
        if (o.neighbor.route) continue;
        expect(o.icy, o.neighbor.id).toBe(true);
        if (o !== gold) expect(o.neighbor.house === n.house && !o.story).toBe(false);
      }
      const paid = getPaid(game, dawn, gold, 100);
      expect(paid.money).toBe(dawn.money + gold.pays);
      expect(offers(game, paid).every((o) => o.icy || o.neighbor.route)).toBe(true);
      // And that's the last of it: nobody's told twice, and nobody calls about it again.
      let after = paid;
      for (let d = 0; d < 20; d++) {
        after = sleep(game, fullDay(after));
        expect([onTv(game, after), calls(after, id)]).toEqual([null, undefined]);
      }
    };

    it('plays the news and skips the store for somebody who owns it already', () => {
      const c = onTvNow(buy(game, eve(), freeze.buy) as Career);
      expect(checkSpot(c)).toMatchObject({ is: 'tomorrow', neighbor: { id } });
      frozen(c);
    });

    it('sends them for it that day, and then there is only the night to wait for', () => {
      const c = onTvNow(eve());
      expect(checkSpot(c)).toMatchObject({ is: 'buy', ware: { tool: freeze.buy } });
      expect(nextUp(game, c, null).says).toContain('It freezes tonight');
      const bought = buy(game, c, freeze.buy) as Career;
      expect(bought.money).toBe(
        c.money - (goldSpot(game, c) as { ware: { price: number } }).ware.price,
      );
      expect(checkSpot(bought)).toMatchObject({ is: 'tomorrow', neighbor: { id } });
      frozen(bought);
    });

    it('takes it bought in the middle of that day, or not till the ice is there', () => {
      let c = onTvNow(eve());
      c = getPaid(game, c, offers(game, c)[0] as Offer, 100);
      frozen(buy(game, c, freeze.buy) as Career);
      // Too late for the night, and no use waiting: it's the job itself that's next, with a word about what helps.
      const dawn = sleep(game, c);
      expect(checkSpot(dawn).is).toBe('ready');
      expect(nextUp(game, dawn, null).says).toContain('makes it easy');
      const late = buy(game, dawn, freeze.buy) as Career;
      expect(nextUp(game, late, null).says).not.toContain('makes it easy');
      expect(goldOn(late)?.neighbor.id).toBe(id);
    });

    it('comes for somebody who never buys it, or never could', () => {
      frozen(onTvNow(eve()));
      const poor = onTvNow(eve({ money: 0 }));
      expect(checkSpot(poor)).toMatchObject({ is: 'tomorrow', neighbor: { id } });
      frozen(poor);
    });

    it('is the same with the steel shovel bought first', () => {
      const steel = buy(game, eve(), 'steel') as Career;
      // There's no ice for it till then, whichever day it is.
      for (const day of [9, 10, 11])
        for (const o of offers(game, { ...steel, day })) expect(o.icy).toBe(false);
      const c = onTvNow(steel);
      expect(checkSpot(c)).toMatchObject({ is: 'buy', ware: { tool: freeze.buy } });
      frozen(buy(game, c, freeze.buy) as Career);
      frozen(c);
    });

    it('comes to an older save next, wherever that had got to, and whatever it owns', () => {
      const later = list.slice(list.indexOf(id) + 1);
      for (const more of [[], later.slice(0, 1), later.slice(0, -1)])
        for (const tools of [
          ['red', 'pusher'],
          ['red', 'pusher', 'steel', freeze.buy],
        ] as Career['tools'][]) {
          const old = JSON.parse(
            toSave(eve({ tools, load: ['red'], day: 12, night: 11, storm: 'fresh' })),
          ) as Record<string, unknown>;
          delete old.news;
          const text = JSON.stringify({ ...old, done: [...before(id), ...more] });
          const c = fromSave(game, text) as Career;
          expect(c.news).toBeNull();
          frozen(onTvNow(c));
        }
    });

    it('is back the next morning if they give up on it, frozen as hard as ever', () => {
      const dawn = sleep(game, onTvNow(buy(game, eve(), freeze.buy) as Career));
      const quit = getPaid(game, dawn, goldOn(dawn) as Offer, 40);
      expect(checkSpot(quit)).toMatchObject({ is: 'tomorrow', neighbor: { id } });
      const again = sleep(game, quit);
      expect(onTv(game, again)).toBeNull();
      expect(goldOn(again)).toMatchObject({ neighbor: { id }, icy: true });
    });
  });
});

describe('a walk of solid ice', () => {
  /** Out there on the morning, with the ice melt along or without. */
  const begin = (tools: readonly ('red' | 'steel' | 'salt')[]): Script => {
    const at = atHouse(game, 'single');
    const { iceAt } = at.jobs[1] ?? {};
    const storm = stormOf(game, 'powder');
    const snow = new SnowField(at, storm);
    snow.fall(storm, true, 1);
    // The one who chops it in these looks for it where the usual patch is, so that's told where this one goes.
    const patch = { ...at.ice.patch, ...iceAt, w: 1, d: 6.6 };
    const s = new Script('ice', { ...at, ice: { ...at.ice, patch } });
    Object.assign(s.state, newGame(at, 'snow-day', snow, new CarSnow(at, storm), tools, 1));
    s.input = { ...s.state.last };
    return s;
  };
  /** Chops and pries at whatever's left till it's all off. Returns how long that took (s). */
  const pry = (s: Script): number => {
    let took = 0;
    for (let i = 0; i < 4 && !s.state.job.ready; i++) took += clearIce(s, 'pry', 600).seconds;
    return took;
  };

  it('is ice from one end to the other and in plain sight, with the lawn as deep as ever', () => {
    const { state, data } = begin(['red']);
    const { path } = data.yard;
    for (let z = path.z - path.d / 2 + 0.2; z < path.z + path.d / 2 - 0.3; z += 0.25) {
      expect(state.snow.onIce(path.x, z), String(z)).toBe(true);
      expect(state.snow.depthAt(path.x, z)).toBeLessThan(0.021);
      expect(state.snow.depthAt(path.x + 2, z)).toBeGreaterThan(0.08);
    }
    // And none of it's on the sidewalk, or under the steps.
    expect(state.snow.onIce(path.x, path.z + path.d / 2 + 0.3)).toBe(false);
    // The usual job there has its usual puddle.
    const usual = new SnowField(data, stormOf(game, 'powder'));
    usual.fall(stormOf(game, 'powder'), true, 0);
    expect(usual.depthAt(path.x, path.z - 2)).toBeGreaterThan(0.08);
  });

  it('comes off with nothing but the red shovel, quicker with the steel one', () => {
    const [red, steel] = (['red', 'steel'] as const).map((tool) => {
      const s = begin([tool]);
      const took = pry(s);
      expect(s.sign().state.job.done, tool).toBe(true);
      return took;
    }) as [number, number];
    expect(red).toBeLessThan(300);
    expect(steel).toBeLessThan(red / 1.5);
  }, 30000);

  it('comes off a lot quicker with ice melt than with the red shovel alone, for a small share of the pay', () => {
    const s = begin(['red', 'salt']);
    const { job, player: p } = s.state;
    const { path } = s.data.yard;
    while (!p.salting) s.tap('tool').run(0.1);
    const from = s.state.elapsedS;
    for (let z = path.z + path.d / 2 - 0.3; z > path.z - path.d / 2; z -= 0.5)
      for (const x of [-0.25, 0.25])
        s.put(path.x, z + 1.4)
          .face(path.x + x, 0.03, z)
          .run(0.5, { main: true });
    s.run(0.1, { main: false });
    while (s.state.elapsedS - from < 90 && s.state.ice.left > 0.03) s.run(0.5);
    while (p.shovel !== 'red') s.tap('tool').run(0.1);
    pry(s);
    expect(s.sign().state.job.done).toBe(true);
    expect(s.state.elapsedS - from).toBeLessThan(150);
    const { pays } = neighbors.find((n) => n.id === 'rink') ?? { pays: 0 };
    expect(job.saltLb / game.career.ice.lbPerDollar).toBeLessThan((pays * game.career.double) / 3);
  }, 30000);
});

describe('the rules for a mission', () => {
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
