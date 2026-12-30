import { describe, expect, it } from 'vitest';
import { behind } from '../src/core/drive';
import type { GameEvent } from '../src/core/events';
import { atHouse } from '../src/core/house';
import { type Neighbor, standsAt } from '../src/core/neighbors';
import type { GameState } from '../src/core/state';
import { GameDataError, parseGameData, rawGameData } from '../src/data';
import { data, Script } from './play';
import { Trip } from './trip';

const { manners } = data.people;
const theirs = (s: GameState): Neighbor => {
  const n = s.neighbors.find((p) => p.house === 'short');
  if (!n) throw new Error('Nobody is out');
  return n;
};
/** What each wave since the start was for. */
const waves = (events: readonly GameEvent[]): string[] =>
  events.flatMap((e) => (e.type === 'waved' ? [e.why] : []));

/** In at the gate of the short walk, looking where a job there starts them looking. */
const arrive = (at = atHouse(data, 'short')): Script => new Script('porch', at);
const up = (n: Neighbor): [number, number, number] => [n.x, n.y + 1.2, n.z];

describe('a neighbor on their porch', () => {
  it('looks over, waves once and leaves them to it', () => {
    const s = arrive();
    const n = theirs(s.state);
    s.run(manners.beforeS.hello / 2);
    expect(n.watching).toBe(true);
    expect(n.doing).toBe('stand');
    s.run(manners.beforeS.hello);
    expect(n.doing).toBe('wave');
    s.run(manners.waveS.hello);
    expect(n.doing).toBe('stand');
    // Ten minutes in the same yard and there isn't another, but they do look over now and then.
    let looked = 0;
    for (let i = 0; i < 600; i++) {
      s.run(1);
      looked += n.watching ? 1 : 0;
    }
    expect(waves(s.state.events)).toEqual(['hello']);
    expect(looked).toBeGreaterThan(30);
    expect(looked).toBeLessThan(400);
  });

  it('holds on to that wave until it would be seen', () => {
    const s = arrive();
    s.run(6, { yaw: Math.PI });
    expect(waves(s.state.events)).toEqual([]);
    s.face(...up(theirs(s.state))).run(0.1);
    expect(waves(s.state.events)).toEqual(['hello']);
  });

  it('says thank you for a job once, with a wave, before the card about it is up', () => {
    const s = arrive();
    s.run(5);
    const { job } = s.state;
    job.ready = job.started = job.done = true;
    s.run(data.jobs[0].sweepS);
    expect(waves(s.state.events)).toEqual(['hello', 'thanks']);
    expect(s.state.events.filter((e) => e.type === 'thanked')).toEqual([
      { type: 'thanked', house: 'short', says: 'Looks great, thank you!' },
    ]);
    s.run(60);
    expect(s.saw('thanked')).toBe(1);
  });

  it("isn't there to thank anybody for somebody else's job", () => {
    const s = arrive(atHouse(data, 'drive'));
    s.state.job.done = true;
    s.run(20);
    expect(s.saw('waved') + s.saw('thanked')).toBe(0);
  });

  const ahead = ({ state, car }: Trip): number => (state.town ? behind(car, state.town.place) : 0);
  /** Past their house at the wheel, looking down the road, from one end of the street or the other. */
  const past = (t: Trip, from: 'north' | 'south', s = 9): void => {
    const [z, yaw] = from === 'north' ? [-100, Math.PI] : [-8, 0];
    Object.assign(t.car, { x: 0, z, vx: 0, vz: 0, yaw, spin: 0 });
    for (let at = 0; at < s; at += 0.05) {
      t.go(0.05, { gas: 0.7, yaw: ahead(t) });
    }
  };

  it('waves at a car going past, and not again for a while', () => {
    const t = new Trip(0, -100, 180);
    const n = theirs(t.state);
    while (n.doing !== 'wave' && t.car.z < 0) t.go(0.05, { gas: 0.7, yaw: ahead(t) });
    // It starts while they're still ahead of the car, where it can be seen.
    expect(t.car.z).toBeLessThan(-53.5 - 12);
    t.go(4, { gas: 0.7 });
    past(t, 'north');
    expect(waves(t.state.events)).toEqual(['passing']);
    t.go(manners.restS, {});
    past(t, 'north');
    expect(waves(t.state.events)).toEqual(['passing', 'passing']);
  });

  it("doesn't wave from behind a pine, and has the wave left for the way back", () => {
    const t = new Trip(0, -8, 0);
    past(t, 'south');
    expect(waves(t.state.events)).toEqual([]);
    past(t, 'north');
    expect(waves(t.state.events)).toEqual(['passing']);
  });

  it('stands on the same spot whichever yard it is seen from', () => {
    const t = new Trip(0, -53.5, 0).go(0.05, {});
    const n = theirs(t.state);
    const at = standsAt(t.state, t.at, n);
    const { x, z } = t.state.player;
    // Straight across from the middle of their yard, on the road.
    const far = Math.hypot((at?.x ?? 0) - x, (at?.z ?? 0) - z);
    expect(far).toBeCloseTo(Math.hypot(18.05 - n.z, n.x), 0);
  });

  const pelt = (s: Script): Neighbor => {
    const n = theirs(s.state);
    s.run(5).put(-2.8, -1.5);
    s.give(null);
    Object.assign(s.state.player, { ball: true });
    s.face(n.x, n.y + 1.35, n.z)
      .run(0.7, { main: true })
      .run(0.6, { main: false });
    return n;
  };

  it('ducks a snowball in Arcade', () => {
    const s = arrive();
    const n = pelt(s);
    expect(s.saw('flinched')).toBe(1);
    expect(s.state.events.find((e) => e.type === 'splat')).toMatchObject({ on: 'coat' });
    s.run(manners.flinchS + 0.1);
    expect(n.doing).toBe('stand');
  });

  it('never does in Career, where there are none to throw', () => {
    const s = arrive();
    s.state.tools = ['red'];
    pelt(s);
    expect(s.saw('flinched')).toBe(0);
  });

  it('changes nothing about how the snow falls out', () => {
    const [a, b] = [arrive(), arrive()];
    b.state.neighbors = [];
    for (const s of [a, b]) s.run(1.2, { main: true, pitch: -0.8 }).run(1, { main: false }).run(1);
    expect(a.state.rng.state).toBe(b.state.rng.state);
    expect(a.state.job.share).toBe(b.state.job.share);
  });
});

describe('the data about people', () => {
  const broken = (change: (raw: typeof rawGameData) => void): (() => unknown) => {
    const raw = structuredClone(rawGameData);
    change(raw);
    return () => parseGameData(raw);
  };

  it('wants a porch under them, one to a porch', () => {
    const [one] = rawGameData.people.onPorch;
    if (!one) throw new Error('Nobody is out');
    expect(broken((raw) => (raw.people.onPorch = [{ ...one, x: 6 }]))).toThrow(GameDataError);
    expect(broken((raw) => (raw.people.onPorch = [{ ...one, house: 'hall' }]))).toThrow(/porch/);
    expect(broken((raw) => (raw.people.onPorch = [one, one]))).toThrow(/already/);
  });

  it('wants the thanks said before the card', () => {
    expect(broken((raw) => (raw.people.manners.thanksAfterS = 2))).toThrow(/card/);
  });
});
