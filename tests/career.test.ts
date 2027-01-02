import { describe, expect, it } from 'vitest';
import { belt, inHand } from '../src/core/belt';
import {
  affordable,
  buy,
  buyAndLoad,
  buyGear,
  buyRide,
  type Career,
  careerJob,
  fromSave,
  gearCall,
  gearFor,
  gearWanted,
  getPaid,
  hourOf,
  justBought,
  lastNight,
  madeToday,
  missed,
  missionsOn,
  morningOf,
  newCareer,
  type Offer,
  offers,
  questOn,
  openLoop,
  payFor,
  rideInReach,
  ridesFor,
  readSave,
  sleep,
  toSave,
  urgentOn,
  waitsFor,
  wares,
  weatherTold,
} from '../src/core/career';
import { walkLegs } from '../src/core/ground';
import { atHouse, jobIndex } from '../src/core/house';
import { shareToSay } from '../src/core/job';
import { newGame } from '../src/core/state';
import { tick } from '../src/core/step';
import { lookUnder, stormOf } from '../src/core/storm';
import { VERSION } from '../src/core/saves';
import { SnowField } from '../src/core/snowField';
import { CarSnow } from '../src/core/carSnow';
import { parseGameData, rawGameData, type Recipe, type Ware } from '../src/data';
import { cardPicture, pictureOf } from '../src/view/cardPictures';
import { game as data, morning, Script } from './play';
import { clearLegs, clearWalk, pushLegs } from './walker';

const { neighbors, parts, weather, missions, urgent, quitPays, firstDays } = data.career;
const start = newCareer(data);
/** The same, for somebody who has everybody calling from the start. */
const known: Career = { ...start, everybody: 0 };
/** Every mission there is, up to but not including this one. */
const goldBefore = (id: string): string[] => missions.list.slice(0, missions.list.indexOf(id));
/** Who calls with nothing but the red shovel to their name, besides the missions that wait behind one that needs more. */
const early = neighbors.filter(
  (n) => !n.needs && !n.loop && !n.comes?.from && !missions.list.slice(4).includes(n.id),
);
const from = (c: Career, neighbor: string): Offer | undefined =>
  offers(data, c).find((o) => o.neighbor.id === neighbor);
const who = (c: Career): string[] => offers(data, c).map((o) => o.neighbor.id);
const next = (c: Career): Offer => {
  const [offer] = offers(data, c);
  if (!offer) throw new Error('Nobody is waiting');
  return offer;
};
/** A whole day, finishing everything in the order it's listed. */
const wholeDay = (c: Career): Career =>
  parts.reduce((now) => getPaid(data, now, next(now), 100), c);
/** One day after another, with something done on each of them. */
const daysOf = (c: Career, many: number, does: (c: Career) => Career = wholeDay): Career[] => {
  const all = [c];
  while (all.length < many) all.push(sleep(data, does(all.at(-1) as Career)));
  return all;
};

describe('a Career day', () => {
  it('starts with nothing but the red shovel and one neighbor, the quickest', () => {
    expect(start).toMatchObject({
      day: 1,
      money: 0,
      tools: ['red'],
      load: ['red'],
      rides: [],
      plow: false,
      thrower: false,
      opened: false,
      worked: [],
      done: [],
      storm: 'powder',
      night: 1,
      everybody: null,
      taught: [],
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
  });

  it('has a picture for every job card it can deal', () => {
    // One missing? `npm run cards` takes them all again.
    const missing = neighbors.flatMap((n) =>
      (Object.keys(weather.pays) as Career['storm'][]).flatMap((storm) =>
        parts
          .filter((hour) => !cardPicture(pictureOf(n), storm, hour))
          .map((hour) => `${pictureOf(n)}-${storm}-${hour}`),
      ),
    );
    expect(missing).toEqual([]);
  });

  it('never offers the same job twice in a day, finished or quit', () => {
    const c = getPaid(data, start, next(start), 40);
    expect(who(c)).not.toContain(next(start).neighbor.id);
  });

  it('has more of them call than there is time for, and one fewer after each job', () => {
    const c = getPaid(data, known, next(known), 100);
    expect(offers(data, c).length).toBe(parts.length + data.career.spare - 1);
    const all = who(c);
    const last = offers(data, c).at(-1) as Offer;
    expect(who(getPaid(data, c, last, 100))).toEqual(all.slice(0, -1));
  });

  it('always has five to pick from in the morning, whatever they own and however they play', () => {
    const owned: Career = { ...known, tools: ['red', 'pusher', 'brush', 'steel', 'salt'] };
    for (const from of [known, owned, { ...owned, plow: true, thrower: true, opened: true }])
      for (const does of [wholeDay, (c: Career) => c])
        for (const c of daysOf(from, 40, does).slice(1)) {
          // Fewer after a deep night, but still one for every part of the day.
          const most = parts.length + data.career.spare;
          if (c.storm === 'deep') expect(who(c).length).toBeGreaterThanOrEqual(parts.length);
          else expect(who(c)).toHaveLength(most);
          expect(new Set(who(c)).size).toBe(who(c).length);
          expect(who(c).length).toBeLessThanOrEqual(data.career.most);
        }
  });

  it('has room for a sixth, with a fourth part to the day', () => {
    // As it will be with a headlamp.
    const late = structuredClone(rawGameData);
    late.career.parts = ['morning', 'midday', 'afternoon', 'afternoon'];
    // That would take one more walk that's no slog after a deep night.
    late.career.neighbors = late.career.neighbors.map((n) =>
      n.id === 'tamarack' ? { ...n, comes: undefined } : n,
    );
    const longer = parseGameData(late);
    expect(offers(longer, sleep(longer, { ...newCareer(longer), everybody: 0 }))).toHaveLength(6);
  });

  it('is a different lot from one day to the next, and gets round to everybody', () => {
    const days = daysOf(start, 20);
    const seen = new Set(days.flatMap(who));
    for (const n of early) expect(seen).toContain(n.id);
    for (const [i, c] of days.slice(2).entries())
      expect(who(c)).not.toEqual(who(days[i + 1] as Career));
  });

  it('deals the same board to everybody who has done the same', () => {
    expect(daysOf(start, 12)).toEqual(daysOf(newCareer(data), 12));
  });

  it('keeps the money and the tools overnight, and brings new snow and every job back', () => {
    const one = wholeDay(start);
    const two = sleep(data, one);
    expect(two).toMatchObject({ day: 2, money: one.money, tools: one.tools, worked: [] });
    expect(hourOf(data, two)).toBe('morning');
    expect(lastNight(data, two).storm.id).not.toBe(lastNight(data, one).storm.id);
  });

  it('can be slept through at any point, for nothing', () => {
    expect(sleep(data, start)).toMatchObject({ day: 2, money: 0 });
    expect(sleep(data, getPaid(data, start, next(start), 100)).money).toBe(next(start).pays);
  });

  it('carries on for as many days as they like, always with fair pay, and no ice for the red shovel', () => {
    let c = start;
    for (let d = 1; d <= 24; d++) {
      expect(c.day).toBe(d);
      for (const o of offers(data, c)) {
        expect(o.pays).toBeGreaterThanOrEqual(o.usual);
        expect(o.usual).toBeGreaterThanOrEqual(o.neighbor.pays);
        expect(o.pays % data.career.roundTo).toBe(0);
        const job = careerJob(data, c, o.neighbor);
        expect(job.icy).toBe(false);
        expect(job.tools).toEqual(['red']);
      }
      c = sleep(data, wholeDay(c));
    }
  });

  it('never changes a career in place', () => {
    const before = structuredClone(start);
    getPaid(data, start, next(start), 100);
    sleep(data, start);
    expect(start).toEqual(before);
  });
});

describe('the weather', () => {
  const { first, deck, waits } = weather;
  /** Someone who does whatever the first few days ask of them. */
  const keen = (c: Career): Career => ({
    ...c,
    tools: ['red', waits.needs],
    done: [...goldBefore(waits.done), waits.done],
  });
  const fell = (many: number, does: (c: Career) => Career): string[] =>
    daysOf(does(start), many, does).map((c) => c.storm);

  it('is the same for everybody for the first few nights, easiest first', () => {
    expect(fell(5, keen)).toEqual(['powder', 'fresh', 'wet', 'fresh', 'deep']);
    expect(fell(4, (c) => c)).toEqual(fell(4, keen));
  });

  it('keeps the first deep night back till the pusher is theirs and the dance is done, and then it is next', () => {
    const held = daysOf(start, 14, (c) => c);
    for (const c of held) expect(c.storm).not.toBe('deep');
    for (const [i, c] of held.slice(1).entries()) expect(c.storm).not.toBe(held[i]?.storm);
    const last = held.at(-1) as Career;
    expect(sleep(data, keen(last)).storm).toBe('deep');
    expect(sleep(data, { ...keen(last), tools: ['red'] }).storm).not.toBe('deep');
    expect(sleep(data, { ...keen(last), done: goldBefore(waits.done) }).storm).not.toBe('deep');
  });

  it('is shuffled after that, with all of them as often, never twice running, the same for everybody', () => {
    const later = fell(first.length + deck.length * 25, keen).slice(first.length);
    for (const s of deck) expect(later.filter((l) => l === s)).toHaveLength(25);
    later.forEach((s, i) => {
      if (i) expect(s).not.toBe(later[i - 1]);
    });
    expect(
      new Set([0, 1, 2, 3, 4, 5].map((i) => later.slice(i * 4, i * 4 + 4).join())).size,
    ).toBeGreaterThan(3);
  });

  it('is told by whoever they turn up for first, for what they have brought', () => {
    const days = daysOf(keen(start), 6, keen);
    days.slice(0, 5).forEach((c, i) => {
      expect(weatherTold(data, c)).toBe(first[i]?.says.red);
      const loaded: Career = { ...c, tools: ['red', 'pusher'], load: ['red', 'pusher'] };
      expect(weatherTold(data, loaded)).toBe(first[i]?.says.pusher);
    });
    expect(weatherTold(data, days[5] as Career)).toBeNull();
    // Only the once.
    expect(weatherTold(data, getPaid(data, start, next(start), 100))).toBeNull();
    // Nothing's new on a night that's only filling in, and the deep one's told whenever it comes.
    const held = daysOf(start, 9, (c) => c);
    for (const c of held.slice(4)) expect(weatherTold(data, c)).toBeNull();
    expect(weatherTold(data, sleep(data, keen(held.at(-1) as Career)))).toBe(first[4]?.says.red);
  });
});

describe('the missions', () => {
  const [one, two] = missions.list as [string, string];
  const twoDone = sleep(data, wholeDay(start));

  it('come one at a time', () => {
    expect(missions.atOnce).toBe(1);
    const offer = next(start);
    expect(offer).toMatchObject({ story: true, double: 'first', pays: offer.usual * 2 });
    for (const c of daysOf(start, 20))
      expect(offers(data, c).filter((o) => o.story).length).toBeLessThanOrEqual(1);
    // Nothing about rushing at the town hall the first time, only that it's new to them.
    expect(from(twoDone, two)).toMatchObject({ story: true, double: 'first', urgent: false });
    expect(from(twoDone, two)?.by).toBeUndefined();
    expect(who(twoDone)[0]).toBe(two);
  });

  it('are regular jobs after that, for the regular pay', () => {
    const after = daysOf(twoDone, 12).slice(1);
    for (const id of [one, two]) {
      const again = after.flatMap((c) => from(c, id) ?? []);
      expect(again.length).toBeGreaterThan(2);
      for (const o of again)
        expect(o).toMatchObject({ story: false, pays: o.usual * (o.urgent ? 2 : 1) });
    }
  });

  it('wait for as long as it takes, and only pay the usual share for some of it', () => {
    for (const c of daysOf(start, 9, (x) => x)) expect(next(c)).toMatchObject({ story: true });
    const offer = next(start);
    const quit = getPaid(data, start, offer, 60);
    expect(quit.money).toBe(Math.round(offer.usual * 0.6 * quitPays));
    expect(missionsOn(data, quit)).toEqual([one]);
    expect(from(sleep(data, quit), one)?.story).toBe(true);
  });

  it('waits all day at the town hall, and is back the next day for somebody who leaves it', () => {
    const crowded: Career = { ...twoDone, everybody: 0 };
    const other = offers(data, crowded).find((o) => !o.story) as Offer;
    const later = getPaid(data, crowded, other, 100);
    expect(from(later, two)).toMatchObject({ story: true, double: 'first' });
    expect(missed(data, later)).toEqual([]);
    expect(from(sleep(data, later), two)).toMatchObject({ story: true, double: 'first' });
  });
});

describe('double pay', () => {
  it('is for the first job finished for anybody, and after that it is the usual', () => {
    const seen = new Set<string>();
    // Every morning, and what's on the board after each job of the day as well.
    const all = daysOf(start, 40).flatMap((morning) => {
      const day = [morning];
      while (day.length <= parts.length) {
        const now = day.at(-1) as Career;
        day.push(getPaid(data, now, next(now), 100));
      }
      return day;
    });
    for (const c of all) {
      for (const o of offers(data, c)) {
        const first = !c.done.includes(o.neighbor.id);
        // What's off the price of something is only ever that.
        const why = o.off || o.back ? null : o.by ? 'rush' : first ? 'first' : null;
        expect(o.double, o.neighbor.id).toBe(why);
        const extra = (o.car ? data.career.carPays : 0) + (o.icy ? data.career.ice.pays : 0);
        if (!o.off && !o.back) expect(o.pays - extra).toBe((o.usual - extra) * (why ? 2 : 1));
        if (why) seen.add(`${why} ${o.neighbor.id}`);
      }
    }
    for (const id of ['birch', 'hawthorn', 'halloran', 'sorrelWalk', 'lindenWalk', 'rowan'])
      expect([...seen]).toContain(`first ${id}`);
  });

  it('is still to come for somebody who left the first one half done', () => {
    const c: Career = { ...known, done: ['alder', 'hall'], day: 3 };
    const offer = offers(data, { ...c, calls: ['birch'] })[0] as Offer;
    const half = getPaid(data, { ...c, calls: ['birch'] }, offer, 50);
    expect(half.money).toBe(Math.round(offer.usual * 0.5 * quitPays));
    const again = { ...sleep(data, half), calls: ['birch'] };
    expect(from(again, 'birch')?.double).toBe('first');
  });

  it('is done with already at a house in an old save that they have finished', () => {
    const c: Career = { ...known, day: 6, done: ['alder', 'hall', 'birch'], calls: ['birch'] };
    const old = fromSave(data, toSave(c)) as Career;
    expect(from(old, 'birch')).toMatchObject({ double: null, pays: 30 });
  });
});

describe('the first days', () => {
  const { opens, few } = firstDays;
  const one = getPaid(data, start, next(start), 100);
  const two = getPaid(data, one, from(one, 'birch') as Offer, 100);
  /** The second morning, with the pusher bought the night before. */
  const second = sleep(data, buy(data, two, 'pusher') as Career);

  it('has a choice of two after the very first job, and nobody else', () => {
    expect(who(one).sort()).toEqual([...few].sort());
    // Quit early, it's the same two.
    expect(who(getPaid(data, start, next(start), 30)).sort()).toEqual([...few].sort());
  });

  it('has enough for the pusher after two jobs, whichever of them they pick', () => {
    for (const id of few) {
      const c = getPaid(data, one, from(one, id) as Offer, 100);
      expect(affordable(data, c)?.tool).toBe('pusher');
      expect(offers(data, c)).toHaveLength(1);
    }
  });

  it('has each gold one by itself on its morning, however many mornings that takes', () => {
    expect(who(start)).toEqual([missions.list[0]]);
    expect(who(second)).toEqual([opens]);
    for (const c of daysOf(second, 6, (x) => x)) expect(who(c)).toEqual([opens]);
    // Sent home from the first one, it has the second morning too.
    expect(who(sleep(data, getPaid(data, start, next(start), 30)))).toEqual([missions.list[0]]);
  });

  it('have buying the pusher as the next thing to do once there is the money, and one gold thing at a time', () => {
    expect(questOn(data, start)).toBeUndefined();
    expect(questOn(data, one)).toBeUndefined();
    expect(questOn(data, two)?.tool).toBe('pusher');
    // Going there isn't one of the day's jobs, and that's the end of it.
    const bought = buy(data, two, 'pusher') as Career;
    expect(bought.worked).toHaveLength(two.worked.length);
    expect(questOn(data, bought)).toBeUndefined();
    // Passed over, it's still there with the day's work done. In the morning the mission goes first, and it's back after that.
    const evening = getPaid(data, two, next(two), 100);
    expect([offers(data, evening).length, questOn(data, evening)?.tool]).toEqual([0, 'pusher']);
    const morning = sleep(data, evening);
    expect([next(morning).story, questOn(data, morning)]).toEqual([true, undefined]);
    expect(questOn(data, getPaid(data, morning, next(morning), 100))?.tool).toBe('pusher');
    // However somebody plays, and however long they leave it, it's never up beside a mission.
    let c = two;
    for (let i = 0; i < 60; i++) {
      c = offers(data, c).length ? getPaid(data, c, next(c), i % 3 ? 100 : 40) : sleep(data, c);
      const gold = offers(data, c).filter((o) => o.story).length;
      expect(gold + (questOn(data, c) ? 1 : 0)).toBeLessThanOrEqual(1);
    }
    // And only the pusher's. What's after it is for them to find in the store.
    expect(questOn(data, { ...bought, money: 2000 })).toBeUndefined();
  });

  it('has everybody calling for good from then on, whether that one was finished or not', () => {
    for (const percent of [100, 20]) {
      const c = getPaid(data, second, next(second), percent);
      expect(c.everybody).toBe(2);
      expect(who(c).length).toBeGreaterThan(2);
      const third = sleep(data, c);
      expect(who(third)).toHaveLength(parts.length + data.career.spare);
      expect(who(third).includes(opens) && from(third, opens)?.story).toBe(percent < 100);
    }
  });

  it('are over already for a career from before they were there', () => {
    const text = (c: Career, change: object = {}): string =>
      JSON.stringify({
        ...(JSON.parse(toSave(c)) as object),
        ...{ everybody: undefined, taught: undefined, ...change },
      });
    const old = fromSave(data, text(second)) as Career;
    expect(old.everybody).toBe(0);
    expect(who(old).length).toBeGreaterThan(3);
    // One that's hardly begun gets them all the same.
    expect(fromSave(data, text(start))).toEqual(start);
    expect(who(fromSave(data, text(one)) as Career).sort()).toEqual([...few].sort());
    for (const c of [start, one, two, second]) expect(fromSave(data, toSave(c))).toEqual(c);
  });
});

describe('somebody in a rush', () => {
  const [hall, doctor] = urgent.who.map((w) => w.id) as [string, string];
  const rushes = (days: Career[]): NonNullable<Career['rush']>[] =>
    days.flatMap((c) => urgentOn(c) ?? []);

  it('is first the town hall, a couple of mornings after they have done it, with the doors opening at nine', () => {
    const c = morningOf(data, hall, 'rush') as Career;
    expect(c.day).toBe(urgent.first);
    expect(c.done).toContain(hall);
    expect(urgentOn(c)).toEqual({ id: hall, by: 'morning', day: urgent.first });
    const offer = from(c, hall) as Offer;
    expect(offer).toMatchObject({ urgent: true, story: false, double: 'rush', by: 'morning' });
    expect(offer.pays).toBe(offer.usual * 2);
  });

  it('is only ever somebody they have finished a job for, so that is the one reason it pays double', () => {
    for (const pick of [(c: Career) => next(c), (c: Career) => offers(data, c).at(-1) as Offer]) {
      let c = start;
      for (let i = 0; i < 160; i++) {
        const rush = urgentOn(c);
        if (rush) expect(c.done).toContain(rush.id);
        c = offers(data, c).length ? getPaid(data, c, pick(c), 100) : sleep(data, c);
      }
    }
    // However late they get to the town hall, nobody rushes them till they have, and then it's there first.
    let late = start;
    for (let i = 0; i < 12; i++) late = sleep(data, late);
    expect(late.rush).toBeNull();
    for (let i = 0; i < 40 && !late.rush; i++) {
      const offer = offers(data, late).find((o) => o.story);
      late = offer ? getPaid(data, late, offer, 100) : sleep(data, late);
    }
    expect(late.rush?.id).toBe(hall);
  });

  it('comes on days nobody could guess, never two running', () => {
    const all = rushes(daysOf(start, 80)).map((r) => r.day);
    const gaps = all.slice(1).map((d, i) => d - (all[i] as number));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2);
    expect(new Set(gaps).size).toBeGreaterThan(2);
    expect(rushes(daysOf(start, 80)).map((r) => r.id)).toContain(doctor);
  });

  it('is on the board first thing with when it is due, and is gone after', () => {
    for (const c of daysOf(start, 20)) {
      const due = urgentOn(c);
      if (!due) continue;
      const offer = from(c, due.id);
      if (!offer) throw new Error(`${due.id} never called on day ${String(c.day)}`);
      expect(offer).toMatchObject({ urgent: true, by: due.by, double: 'rush' });
      const others = offers(data, c).filter((o) => o !== offer && !o.by);
      const [a, b] = others as [Offer, Offer];
      const midday = getPaid(data, c, a, 100);
      expect(from(midday, due.id) !== undefined).toBe(due.by === 'midday');
      const after = getPaid(data, midday, b, 100);
      expect(from(after, due.id)).toBeUndefined();
      expect(from(sleep(data, c), due.id)?.urgent ?? false).toBe(false);
    }
  });

  it('means double whatever has a time it is due by, and never more than that', () => {
    for (const c of daysOf(start, 60))
      for (const o of offers(data, c)) {
        if (o.by) expect(o.double).toBe('rush');
        expect(o.pays).toBeLessThanOrEqual(Math.max(o.usual * 2, 300));
      }
  });

  it('is the doctor too, but not before somebody has been there on an ordinary day', () => {
    const first = daysOf(start, 40).flatMap((c) => from(c, doctor) ?? [])[0];
    expect(first).toMatchObject({ urgent: false, double: 'first' });
  });

  it('is kept in a save, and one from before it was has the town hall still to come', () => {
    const c = morningOf(data, hall, 'rush') as Career;
    expect(fromSave(data, toSave(c))?.rush).toEqual(c.rush);
    const { rush, ...old } = JSON.parse(toSave(c)) as Record<string, unknown>;
    expect(rush).toBeTruthy();
    const back = fromSave(data, JSON.stringify(old)) as Career;
    expect(back.rush).toBeNull();
    expect(sleep(data, back).rush?.id).toBe(hall);
    for (const bad of [
      { id: 'birch' },
      'hall',
      { id: hall, by: 'evening', day: 2 },
      { id: hall, by: 'morning', day: 99 },
    ])
      expect(fromSave(data, JSON.stringify({ ...old, rush: bad }))?.rush).toBeNull();
  });

  it('can be gone straight to, the same as the town hall morning', () => {
    expect(from(morningOf(data, 'hall') as Career, 'hall')).toMatchObject({ story: true });
    expect(morningOf(data, 'hall')?.day).toBe(2);
    expect(morningOf(data, 'nobody')).toBeNull();
  });
});

describe('pay', () => {
  const job = (pays: number, usual = pays): Parameters<typeof payFor>[1] => ({
    ...{ pays, usual },
    neighbor: early[0] as Offer['neighbor'],
  });

  it('is all of it for a finished job, and the share they did less the cut for one they quit', () => {
    expect(quitPays).toBe(0.75);
    expect(payFor(data, job(40), 100)).toBe(40);
    // Brandon's own example.
    expect(payFor(data, job(40), 80)).toBe(24);
    expect(payFor(data, job(40), 0)).toBe(0);
  });

  it('is only ever double for one that is finished', () => {
    expect(payFor(data, job(80, 40), 100)).toBe(80);
    expect(payFor(data, job(80, 40), 80)).toBe(24);
  });

  it('is always better for finishing', () => {
    for (const { pays } of neighbors)
      for (let p = 1; p < 100; p++) {
        expect(payFor(data, job(pays), p)).toBeLessThan(pays);
        expect(payFor(data, job(pays), p)).toBeGreaterThanOrEqual(payFor(data, job(pays), p - 1));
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
    // And there's still time today to try it out.
    expect(offers(data, twoJobs)).toHaveLength(1);
  });

  it('brings in the long walk from the second day, once the pusher is theirs, and not before', () => {
    for (const c of daysOf(start, 9)) expect(who(c)).not.toContain('pruitt');
    const c = {
      ...(buyAndLoad(data, twoJobs, 'pusher') as Career),
      done: goldBefore('grange'),
    };
    expect(who(c)).not.toContain('pruitt');
    const two = { ...sleep(data, c), everybody: 0, calls: ['pruitt', 'birch', 'hawthorn'] };
    const pruitt = from(two, 'pruitt') as Offer;
    for (const o of offers(data, two))
      if (!o.story && o.neighbor !== pruitt.neighbor)
        expect(pruitt.usual).toBeGreaterThanOrEqual(o.usual);
    expect(careerJob(data, two, pruitt.neighbor)).toMatchObject({
      house: 'side',
      tools: ['pusher', 'red'],
    });
  });

  it('has word get round the same day, when there is somebody waiting for it', () => {
    const day = { ...sleep(data, { ...twoJobs, done: goldBefore('grange') }), everybody: 0 };
    expect(who(day)).not.toContain('pruitt');
    const c = buy(data, day, 'pusher') as Career;
    expect(who(c)).toEqual(expect.arrayContaining([...who(day), 'pruitt']));
    expect(who(c)).toHaveLength(who(day).length + 1);
    // The first time it's gold, and those only ever come in the morning.
    const gold = { ...sleep(data, { ...twoJobs, done: goldBefore('pruitt') }), everybody: 0 };
    const owns = buy(data, gold, 'pusher') as Career;
    expect(who(owns)).toEqual(who(gold));
    expect(from(sleep(data, owns), 'pruitt')?.story).toBe(true);
  });

  it('can start a playtest right there', () => {
    // The next morning, that is, with somebody who wants it on the board.
    const c = justBought(data, 'pusher') as Career;
    const slept = sleep(data, buyAndLoad(data, twoJobs, 'pusher') as Career);
    expect(c).toMatchObject({
      day: slept.day,
      money: slept.money,
      tools: slept.tools,
      everybody: 0,
    });
    // Everybody the pusher's for is one of the regular jobs by then, and not waiting their turn to be gold.
    expect(from(c, 'pruitt')?.story).toBe(false);
    expect(who(c)).toContain('pruitt');
    expect(justBought(data, 'hands')).toBeNull();
  });

  it('takes the money once, and never sells the same thing twice', () => {
    const rich = { ...twoJobs, money: 500 };
    const c = buy(data, rich, 'pusher');
    expect(c).toMatchObject({
      ...rich,
      money: 500 - ware.price,
      tools: ['red', 'pusher'],
      // That's for them to load.
      load: ['red'],
      toLoad: 'pusher',
      // They were standing in it, so they know the way.
      been: [...rich.been, 'store'],
    });
    expect(wares(data, c as Career).map((w) => w.tool)).toEqual([
      'brush',
      'snowshoes',
      'steel',
      'blower',
      'salt',
      // There's no end to those.
      'firecracker',
    ]);
    expect(buy(data, c as Career, 'pusher')).toBeNull();
    expect(rich.tools).toEqual(['red']);
  });

  it('sells the snowblower only to somebody with a truck to put it in', () => {
    const rich: Career = { ...start, money: 5000, everybody: 0 };
    expect(buy(data, rich, 'blower')).toBeNull();
    expect(waitsFor(wares(data, rich).find((w) => w.tool === 'blower') as Ware, rich)).toBe(
      'truck',
    );
    const c = buy(data, buyRide(data, rich, 'truck') as Career, 'blower') as Career;
    expect(c.load).toContain('blower');
    expect(justBought(data, 'blower')).toMatchObject({ rides: ['truck'] });
  });

  it("sells nothing they can't pay for, or that it hasn't got", () => {
    expect(buy(data, { ...start, money: ware.price - 1 }, 'pusher')).toBeNull();
    expect(buy(data, { ...start, money: 500 }, 'red')).toBeNull();
  });

  it('is for good: the next job starts with it in hand, and so does tomorrow', () => {
    const c = buyAndLoad(data, twoJobs, 'pusher') as Career;
    for (const day of [c, sleep(data, c), fromSave(data, toSave(sleep(data, c))) as Career]) {
      const { state } = work(careerJob(data, day, next(day).neighbor));
      expect(inHand(state)).toBe('pusher');
      expect(belt(state)).toEqual(['pusher', 'red']);
    }
  });

  it('is worth it: a walk with steps goes a quarter quicker at least, with half the scoops', () => {
    const steps = neighbors.find((n) => n.house === 'steps') as Offer['neighbor'];
    const alone = work(careerJob(data, twoJobs, steps));
    const red = clearLegs(alone);
    const c = buyAndLoad(data, twoJobs, 'pusher') as Career;
    const both = work(careerJob(data, c, steps));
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
  const { list } = data.career.missions;
  const upTo = list.slice(0, list.indexOf(ice.after));
  const warm = morning(start, {
    ...{ day: ice.everyDays, tools: ['red', 'pusher'], money: 200, done: upTo },
  });
  const before = morning(warm, { done: [...upTo, ice.after] });
  const steel = buy(data, before, 'steel') as Career;
  const both = buy(data, steel, 'salt') as Career;

  it('waits for the first freeze, whatever they own, then comes every few days and pays more', () => {
    for (const c of [warm, buy(data, warm, 'steel') as Career])
      for (const o of offers(data, c)) expect(o.icy).toBe(false);
    const plain = offers(data, { ...before, day: before.day + 1 });
    offers(data, before).forEach((o) => {
      // The one that can't wait has no ice on the way to it.
      if (o.story) return;
      expect(o.icy).toBe(true);
      const same = plain.find((p) => p.neighbor.id === o.neighbor.id);
      if (same) expect(o.pays).toBe(same.pays + ice.pays);
      expect(careerJob(data, before, o.neighbor)).toMatchObject({ icy: true });
    });
    const icy = [];
    for (const c of daysOf({ ...both, day: 1 }, 9, (x) => x))
      if (offers(data, c).every((o) => o.icy)) icy.push(c.day);
    expect(icy).toEqual([3, 6, 9]);
  });

  it('adds to a car on the same job', () => {
    const done = goldBefore('linden');
    const blows = morning(steel, { tools: [...steel.tools, 'blower'], done });
    const c: Career = { ...blows, tools: [...blows.tools, 'brush'] };
    const [with_, without] = [c, blows].map((x) => from(x, 'linden')) as [Offer, Offer];
    expect(with_.pays).toBe(without.pays + carPays);
  });

  it('sells the shaker to anybody, with the steel shovel or without', () => {
    expect(buy(data, before, 'salt')?.tools).toEqual(['red', 'pusher', 'salt']);
    expect(both.money).toBe(200 - priceOf('steel') - priceOf('salt'));
    // They're never told they've enough for it before the rest, though it's the cheapest thing there.
    const poor: Career = { ...start, money: priceOf('salt') };
    expect(affordable(data, poor)).toBeUndefined();
    expect(
      affordable(data, {
        ...steel,
        money: priceOf('salt'),
        tools: [...steel.tools, 'brush'],
        snowshoes: true,
      }),
    ).toMatchObject({ tool: 'salt' });
  });

  it('leaves the shaker at home when there is none', () => {
    const [job] = [offers(data, both)[0] as Offer];
    const loaded: Career = { ...both, load: ['pusher', 'steel', 'salt'] };
    expect(careerJob(data, loaded, job.neighbor).tools).toEqual(['salt', 'steel', 'pusher']);
    expect(careerJob(data, sleep(data, loaded), job.neighbor).tools).toEqual(['steel', 'pusher']);
    // The shovel's still what's in their hands.
    expect(inHand(work(careerJob(data, both, job.neighbor)).state)).toBe('steel');
  });

  it('never comes off the pay: that is all theirs, and what it cost them is only written down', () => {
    const offer = next(both);
    const c = getPaid(data, both, offer, 100, { spent: { melt: 3, firecracker: 2 } });
    expect(c.money).toBe(both.money + offer.pays);
    expect(c.worked.at(-1)).toMatchObject({ paid: offer.pays, spent: { melt: 3, firecracker: 2 } });
    // The dollars count against the day. What they paid for firecrackers was paid at the store.
    expect(madeToday(c) - madeToday(both)).toBe(offer.pays - 3);
    expect(fromSave(data, toSave(c))).toEqual(c);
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

describe('the snowblower', () => {
  const tools: Career['tools'] = ['red', 'pusher', 'brush', 'blower'];
  const done = goldBefore('linden');
  const owner = morning(start, {
    ...{ day: 7, night: 7, storm: 'fresh', rides: ['truck'], tools, done },
    load: ['red', 'pusher', 'brush', 'blower'],
  });
  const before = morning(owner, { tools: tools.slice(0, 3) });

  it('is what every driveway waits for, and till then the same people want their walk done', () => {
    const houses = ['drive', 'double'];
    const seen = new Set<string>();
    for (const c of daysOf(before, 30))
      for (const { neighbor: n, car } of offers(data, c)) {
        if (n.route || !houses.includes(n.house)) continue;
        seen.add(n.id);
        expect(n.walk, n.id).toBe(true);
        expect(car).toBe(true);
      }
    expect([...seen].sort()).toEqual(['lindenWalk', 'sorrelWalk']);
    for (const c of daysOf(owner, 30))
      for (const { neighbor: n } of offers(data, c)) expect(n.walk, n.id).toBe(false);
  });

  it('makes Mr. Linden gold, and brings the Sorrels in once his is done', () => {
    expect(from(owner, 'linden')).toMatchObject({ story: true });
    expect(who(owner)).not.toContain('sorrel');
    const paid = getPaid(data, owner, from(owner, 'linden') as Offer, 100);
    const later = daysOf(sleep(data, paid), 12).flatMap((c) => offers(data, c));
    expect(later.some((o) => o.neighbor.id === 'sorrel')).toBe(true);
    expect(later.some((o) => o.neighbor.id === 'linden' && o.story)).toBe(false);
  });

  it('gets no driveway done by paying for the walk, nor both on one day', () => {
    const walk = { ...before, calls: ['lindenWalk'] };
    const paid = getPaid(data, walk, from(walk, 'lindenWalk') as Offer, 100);
    expect(paid.done).not.toContain('linden');
    const bought = buy(data, { ...paid, money: 5000 }, 'blower') as Career;
    expect(who(bought)).not.toContain('linden');
    expect(from(sleep(data, bought), 'linden')?.story).toBe(true);
  });

  it('is in their hands for a driveway, and put by for anything else', () => {
    const first = (id: string): string | undefined => {
      const n = neighbors.find((other) => other.id === id) as Offer['neighbor'];
      return careerJob(data, owner, n).tools.find((t) => t in data.tools.shovels);
    };
    expect(first('linden')).toBe('blower');
    expect(first('birch')).toBe('pusher');
  });

  it('comes with a full tank, so the last of their money can go on it', () => {
    const price = data.career.shop.find((w) => w.tool === 'blower')?.price ?? 0;
    const c = buy(data, { ...before, money: price }, 'blower') as Career;
    expect(c).toMatchObject({ money: 0, credit: { melt: 0, gas: data.career.firstTank } });
    expect(fromSave(data, toSave(c))).toEqual(c);
  });

  it('has its own clock, which runs only while it works', () => {
    const offer = from(owner, 'linden') as Offer;
    const s = work(careerJob(data, owner, offer.neighbor));
    s.run(1);
    expect(s.state.job.blownS).toBe(0);
    s.run(2, { main: true });
    expect(s.state.job.blownS).toBeGreaterThan(1.5);
  });

  it('leaves the front walk a job of its own, with its own clipboard, start and ice', () => {
    const icy: Career = { ...before, day: 9, tools: [...before.tools, 'steel'], load: ['steel'] };
    const n = neighbors.find((other) => other.id === 'lindenWalk') as Offer['neighbor'];
    const { state } = work(careerJob(data, icy, n));
    const { path, driveway } = atHouse(data, 'drive').yard;
    expect(state.job.lines.map((l) => l.id)).toEqual(['path']);
    expect(state.player.x).toBe(path.x);
    const ice = [...state.snow.ice].flatMap((m, k) =>
      m > 0.01 ? [state.snow.xOf(k % state.snow.cols)] : [],
    );
    expect(ice.length).toBeGreaterThan(100);
    for (const x of ice) expect(Math.abs(x - path.x)).toBeLessThan(path.w / 2 + 0.05);
    for (const leg of walkLegs(atHouse(data, 'drive').yard)) state.snow.wipe(leg);
    tick(state, state.last, atHouse(data, 'drive'));
    for (let i = 0; i < 10; i++) tick(state, state.last, atHouse(data, 'drive'));
    expect(state.job.ready).toBe(true);
    expect(state.snow.heightAt(driveway.x, driveway.z)).toBeGreaterThan(0.05);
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
    expect(owned).toEqual({ ...start, money: 0, rides: ['truck'], been: ['home', 'store'] });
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
    expect(careerJob(data, owned, neighbor).rides).toEqual(['truck', 'car']);
  });

  it('can be tried with it just bought', () => {
    const c = justBought(data, 'truck');
    expect(c?.rides).toEqual(['truck']);
    expect(c?.tools).toContain('steel');
  });
});

describe('what goes on the front of the truck', () => {
  const { price } = data.plow.sale;
  const big = data.thrower.sale.price;
  // With every mission behind them, so it's ordinary work from then on. How they come to that is in chapterTwo.test.ts.
  const done = [...data.career.missions.list];
  const trucker = morning(start, { day: 5, money: price, rides: ['truck'], done });
  const plower = buyGear(data, trucker, 'plow') as Career;
  const digger = buyGear(data, { ...plower, money: big }, 'thrower') as Career;
  const on = (c: Career, route: string): Offer | undefined =>
    offers(data, c).find((o) => o.neighbor.route === route);
  const days = (c: Career, many: number): Career[] => daysOf(c, many, (x) => x);

  it('is for somebody with a truck to put it on, and the money: the plow first, then the blower', () => {
    expect(gearWanted(data, start)).toBeNull();
    expect(gearFor(data, start)).toBe('plow');
    expect(buyGear(data, { ...start, money: price }, 'plow')).toBeNull();
    expect(gearWanted(data, trucker)).toBe('plow');
    expect(buyGear(data, { ...trucker, money: price - 1 }, 'plow')).toBeNull();
    expect(plower).toEqual({ ...trucker, money: 0, plow: true, calls: plower.calls });
    expect(gearFor(data, plower)).toBe('thrower');
    expect(gearWanted(data, plower)).toBe('thrower');
    expect(buyGear(data, { ...plower, money: big - 1 }, 'thrower')).toBeNull();
    expect(buyGear(data, { ...plower, money: price }, 'plow')).toBeNull();
    expect(digger).toEqual({ ...plower, thrower: true, calls: digger.calls });
    expect(gearFor(data, digger)).toBeNull();
    for (const c of [plower, digger]) expect(fromSave(data, toSave(c))).toEqual(c);
  });

  it('gives the plow the side streets, from the day it is bought, and nothing past the drift', () => {
    expect(on(trucker, 'sides')).toBeUndefined();
    expect(on(plower, 'sides')?.pays).toBeGreaterThan(Math.max(...early.map((n) => n.pays)));
    for (const c of days(plower, 8)) {
      expect(c.plow).toBe(true);
      expect(on(c, 'drift')).toBeUndefined();
      expect(on(c, 'loop')).toBeUndefined();
      expect(who(c)).not.toContain('manor');
    }
    // They start behind the wheel with the blade on, and every other job has them turn up with it as well.
    const { neighbor } = on(plower, 'sides') as Offer;
    const gear = { route: 'sides', fitted: 'plow', rides: ['truck', 'car'] };
    expect(careerJob(data, plower, neighbor)).toMatchObject(gear);
    const [first] = offers(data, plower).filter((o) => !o.neighbor.route) as [Offer];
    expect(careerJob(data, plower, first.neighbor)).toMatchObject({ fitted: 'plow' });
    expect(careerJob(data, trucker, first.neighbor).fitted).toBeUndefined();
  });

  it('puts whatever the job takes on the truck before they set off', () => {
    const drift = on(digger, 'drift') as Offer;
    expect(careerJob(data, digger, drift.neighbor)).toMatchObject({ fitted: 'thrower' });
    const sides = on(digger, 'sides') as Offer;
    expect(careerJob(data, digger, sides.neighbor)).toMatchObject({ fitted: 'plow' });
  });

  it('has whoever wants a new one on the board the same day, however full that is', () => {
    expect(on(plower, 'sides')).toBeDefined();
    expect(on(digger, 'drift')).toBeDefined();
    expect(on(digger, 'sides')).toBeDefined();
    expect(offers(data, digger).length).toBeLessThanOrEqual(data.career.most);
  });

  it('digs through the drift once, for the most there is, and has the road and the big house after', () => {
    const drift = on(digger, 'drift') as Offer;
    for (const o of offers(data, digger))
      if (o.neighbor !== drift.neighbor) expect(o.pays).toBeLessThan(drift.pays);
    // Half a way through is no way through, so there's nothing in digging a bit of it every day.
    expect(getPaid(data, digger, drift, 70).money).toBe(digger.money);
    expect(getPaid(data, digger, drift, 100).money).toBe(digger.money + drift.pays);
    const through = openLoop(data, digger);
    expect(fromSave(data, toSave(through))).toEqual(through);
    const manor = neighbors.find((n) => n.id === 'manor');
    const without = morning(through, { tools: ['red', 'pusher'] });
    expect(days(without, 8).flatMap(who)).not.toContain('manor');
    const equipped = morning(through, { tools: ['red', 'pusher', 'blower'] });
    for (const c of days(equipped, 8)) {
      expect(on(c, 'drift')).toBeUndefined();
      expect(who(c)).toContain(manor?.id);
      for (const o of offers(data, c)) expect(careerJob(data, c, o.neighbor).opened).toBe(true);
    }
    // One road or the other wants plowing, turn about.
    const roads = days(equipped, 8).map((c) =>
      ['sides', 'loop'].filter((r) => on(c, r) !== undefined),
    );
    for (const r of roads) expect(r).toHaveLength(1);
    expect(new Set(roads.flat()).size).toBe(2);
  });

  it('has the big house pay better than any other shoveling', () => {
    const yards = neighbors.filter((n) => !n.route && n.id !== 'manor');
    const manor = neighbors.find((n) => n.id === 'manor');
    expect(manor?.pays).toBeGreaterThan(1.5 * Math.max(...yards.map((n) => n.pays)));
  });

  it('never has more on the board than fit across a phone', () => {
    const all: Career = {
      ...openLoop(data, digger),
      tools: ['red', 'pusher', 'brush', 'steel', 'blower', 'salt'],
    };
    for (const c of days(all, 20)) {
      expect(offers(data, c).length).toBeLessThanOrEqual(data.career.most);
      expect(offers(data, c).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('takes days to save for each, and can be tried with it just bought', () => {
    const [truck, plow, blower, loop] = (['truck', 'plow', 'thrower', 'loop'] as const).map(
      (what) => justBought(data, what) as Career,
    ) as [Career, Career, Career, Career];
    expect(plow).toMatchObject({ rides: ['truck'], plow: true, thrower: false });
    expect(plow.day - truck.day).toBeGreaterThan(1);
    expect(plow.day - truck.day).toBeLessThan(7);
    expect(blower).toMatchObject({ plow: true, thrower: true, opened: false });
    expect(blower.day - plow.day).toBeGreaterThan(1);
    expect(blower.day - plow.day).toBeLessThan(8);
    expect(on(blower, 'drift')).toBeDefined();
    expect(loop).toMatchObject({ thrower: true, opened: true });
    expect(who(loop)).toContain('manor');
  });

  it('has a way in for nobody who only ever rammed it, in an old save', () => {
    const old = JSON.stringify({ ...(JSON.parse(toSave(plower)) as object), opened: true });
    expect(fromSave(data, old)).toEqual(plower);
  });

  it('says who has work for it, and never that somebody called who has not', () => {
    const call = (day: number, change: Partial<Career> = {}): ReturnType<typeof gearCall> =>
      gearCall(data, morning(plower, { day, ...change }), 'plow');
    const worked = early.slice(0, 3).map((n) => ({ neighbor: n.id, percent: 100, paid: 1 }));
    // Mr. Larch takes turns, so it's today or tomorrow, and by the evening it's always tomorrow.
    const [first, second] = [7, 8].map((day) => call(day)?.today);
    expect(first).not.toBe(second);
    for (const day of [7, 8]) expect(call(day)).toMatchObject({ who: 'Mr. Larch' });
    const theirs = first ? 7 : 8;
    expect(call(theirs - 1, { worked })).toEqual({ who: 'Mr. Larch', today: false });
    expect(gearCall(data, morning(digger, { day: 8 }), 'thrower')).toEqual({
      who: 'Rosewater Ln',
      today: true,
    });
  });
});

describe('the save', () => {
  const mid = getPaid(data, sleep(data, wholeDay(start)), next(sleep(data, wholeDay(start))), 63);

  it('comes back as it went, mid-day and all', () => {
    for (const c of [start, mid, wholeDay(start)]) expect(fromSave(data, toSave(c))).toEqual(c);
  });

  it("carries on from before there was a shop, and keeps what they've bought", () => {
    const old = '{"version":1,"day":3,"money":120,"tools":["red"],"worked":[]}';
    const c = fromSave(data, old) as Career;
    expect(c).toMatchObject({
      day: 3,
      money: 120,
      tools: ['red'],
      load: ['red'],
      rides: [],
      plow: false,
      thrower: false,
      opened: false,
      worked: [],
    });
    const bought = buy(data, c, 'pusher') as Career;
    expect(fromSave(data, toSave(bought))).toEqual(bought);
  });

  it('carries on from before there were missions, and never pays double for a job they have done for weeks', () => {
    const old = (change: object): Career => {
      const { day, money, tools, load, worked } = start;
      const text = JSON.stringify({ version: 1, day, money, tools, load, worked, ...change });
      return fromSave(data, text) as Career;
    };
    // The first morning's the first morning.
    expect(old({})).toEqual(start);
    const tools = ['red', 'pusher', 'brush'];
    const later = old({ day: 9, tools, load: tools });
    expect(later.done).toContain('alder');
    expect(offers(data, later).length).toBeGreaterThanOrEqual(5);
    expect(from(later, 'hall')?.story).toBe(true);
    // Whatever they'd done that day already is still done.
    const half = old({ day: 9, tools, worked: [{ neighbor: 'birch', percent: 100, paid: 30 }] });
    expect(who(half)).not.toContain('birch');
    expect(offers(data, half).length).toBeGreaterThan(1);
    for (const c of daysOf(later, 9)) expect(fromSave(data, toSave(c))).toEqual(c);
  });

  it('is only ever no use without a day or any tools, or when a newer game made it', () => {
    const with_ = (change: object): string =>
      JSON.stringify({ ...(JSON.parse(toSave(mid)) as object), ...change });
    expect(readSave(data, with_({}))).toEqual({ career: mid, lost: [], was: VERSION });
    const garbled = [
      ...['', 'null', '[]', '7', '{}', '{"day":'],
      ...[{ version: 0 }, { version: '1' }, { day: 0 }, { day: 1.5 }, { tools: 'red' }].map(with_),
    ];
    for (const text of garbled) expect(readSave(data, text), text).toBe('garbled');
    expect(readSave(data, with_({ version: VERSION + 1 }))).toBe('newer');
    expect(fromSave(data, with_({ version: VERSION + 1 }))).toBeNull();
  });

  it('only loses what does not fit, and says what that was', () => {
    const [job] = mid.worked;
    const read = (change: object): { career: Career; lost: readonly string[] } => {
      const old = { ...(JSON.parse(toSave(mid)) as object), ...change };
      const now = readSave(data, JSON.stringify(old));
      if (typeof now === 'string') throw new Error(`${now}: ${JSON.stringify(change)}`);
      // Whatever it came to, it's one they can play on with.
      expect(fromSave(data, toSave(now.career))).toEqual(now.career);
      expect(now.career).toMatchObject({ day: mid.day, done: mid.done });
      sleep(data, now.career);
      return now;
    };
    const none = { ...mid, worked: [] };
    for (const [change, lost, is] of [
      [{ money: -5 }, 'money', { ...mid, money: 0 }],
      [{ money: null }, 'money', { ...mid, money: 0 }],
      [{ money: 45.5 }, undefined, { ...mid, money: 45 }],
      [{ tools: [] }, undefined, mid],
      [{ tools: ['red', 'chainsaw'] }, 'tools.chainsaw', mid],
      [{ rides: 'truck' }, 'rides', mid],
      [{ rides: ['tank'] }, 'rides.tank', mid],
      [{ rides: ['truck', 'truck'] }, undefined, { ...mid, rides: ['truck'] }],
      [{ plow: 'yes' }, undefined, mid],
      [{ storm: 'hail' }, 'storms.hail', { done: mid.done }],
      [{ worked: null }, 'worked', none],
      [{ worked: [null] }, 'neighbors.', none],
      [{ worked: [{ ...job, neighbor: 'gone' }] }, 'neighbors.gone', none],
      [{ worked: [{ ...job, percent: 130 }] }, `worked.${String(job?.neighbor)}`, none],
      [{ worked: [{ ...job, paid: -1 }] }, `worked.${String(job?.neighbor)}`, none],
      [{ worked: [job, job] }, `worked.${String(job?.neighbor)}`, mid],
      [{ boots: 'red' }, 'boots', mid],
    ] as const) {
      const now = read(change);
      expect(now.lost, JSON.stringify(change)).toEqual(lost === undefined ? [] : [lost]);
      expect(now.career, JSON.stringify(change)).toMatchObject(is);
    }
  });

  it('only loses what is garbled about their pockets', () => {
    const with_ = (change: object): Career =>
      fromSave(
        data,
        JSON.stringify({ ...(JSON.parse(toSave(mid)) as object), ...change }),
      ) as Career;
    const none = { credit: { melt: 0, gas: 0 }, stash: {}, feats: [] };
    expect(mid).toMatchObject(none);
    expect(with_({ credit: 'lots', stash: [3], feats: 1 })).toEqual(mid);
    expect(with_({ credit: { gas: -4, melt: null }, stash: { firecracker: 1.5 } })).toEqual(mid);
    expect(with_({ credit: { gas: 4.25 }, stash: { firecracker: 7, rocket: 2 } })).toMatchObject({
      credit: { melt: 0, gas: 4.25 },
      stash: { firecracker: 7 },
    });
  });

  it('carries on from when ice melt and gas came off the pay, and a toy was bought like a tool', () => {
    const [job] = mid.worked;
    const old = { ...mid, credit: undefined, stash: undefined, feats: undefined };
    const text = JSON.stringify({
      ...{ version: 1, ...old, tools: [...mid.tools, 'firecracker'] },
      worked: [{ ...job, melt: 4, gas: 2 }],
    });
    expect(fromSave(data, text)).toEqual(mid);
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
  const which = jobIndex(job);
  snow.fall(storm, job.icy, which);
  const car = new CarSnow(here, storm);
  Object.assign(s.state, newGame(here, 'snow-day', snow, car, job.tools, which));
  s.input = { ...s.state.last };
  return s;
}

describe('the first day, played', () => {
  it('can be finished with the red shovel, the first job quickest of all', () => {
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
    const [one = 0, ...rest] = took;
    expect(one).toBeGreaterThan(40);
    expect(one).toBeLessThan(150);
    expect(rest).toHaveLength(2);
    for (const other of rest) {
      expect(other).toBeGreaterThan(one);
      expect(other).toBeLessThan(400);
    }
    // And it's enough for the pusher by bedtime.
    expect(affordable(data, c)?.tool).toBe('pusher');
  }, 60_000);

  it('pays part of it for walking away in the middle', () => {
    const offer = next(start);
    const s = work(careerJob(data, start, offer.neighbor));
    clearWalk(s, { turnS: 0.5, thinkS: 0.4, slopM: 0.08 }, 40);
    const percent = Math.round(shareToSay(s.state.job.share, data) * 100);
    expect(percent).toBeGreaterThan(10);
    expect(percent).toBeLessThan(95);
    const { money } = getPaid(data, start, offer, percent);
    expect(money).toBe(Math.round(offer.usual * (percent / 100) * 0.75));
    expect(money).toBeLessThan(offer.pays);
  });
});
