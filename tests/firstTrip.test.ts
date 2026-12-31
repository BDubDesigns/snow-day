import type { Log } from '@qcfailed/kit/logs';
import { beforeEach, describe, expect, it } from 'vitest';
import { CarSnow } from '../src/core/carSnow';
import {
  type Career,
  fromSave,
  newCareer,
  offers,
  sleep,
  toSave,
  wentTo,
} from '../src/core/career';
import { rideOf } from '../src/core/drive';
import { atHouse } from '../src/core/house';
import { jobOn } from '../src/core/job';
import { landIn, spareAtHome, stopAt } from '../src/core/places';
import { ask, askedJob, cross, letOut, ready, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { type GameState, newGame } from '../src/core/state';
import { suits } from '../src/core/townSnow';
import { Desk } from '../src/view/desk';
import { game as data } from './play';

// They drive to everywhere once. After that it's on their map, and they can skip the trip.

const kept = new Map<string, string>();
Object.assign(globalThis, {
  location: { search: '' },
  localStorage: {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, text: string) => kept.set(name, text),
  },
});
const log = { log: () => undefined } as unknown as Log;
const start = newCareer(data);
const town = townOf(data);

beforeEach(() => {
  kept.clear();
});

describe('where they have been', () => {
  it('is only home to begin with, and each place the once', () => {
    expect(start.been).toEqual(['home']);
    const c = wentTo(start, 'single');
    expect(c.been).toEqual(['home', 'single']);
    expect(wentTo(c, 'single')).toBe(c);
    expect(sleep(data, c).been).toEqual(['home', 'single']);
    expect(fromSave(data, toSave(c))).toEqual(c);
  });

  it('comes over from an old save: what was on their map, wherever they have worked, and the store', () => {
    const old = (change: Partial<Career>, mapped: string[] = []): readonly string[] => {
      const text = JSON.stringify({ version: 1, ...start, ...change, been: undefined });
      return fromSave(data, text, mapped)?.been ?? [];
    };
    expect(old({})).toEqual(['home']);
    expect(old({ done: ['alder'], tools: ['red', 'pusher'] }, ['hall', 'nowhere'])).toEqual([
      'home',
      'hall',
      'single',
      'store',
    ]);
    const paid = { neighbor: 'birch', percent: 100, paid: 20 };
    expect(old({ day: 2, worked: [paid] })).toEqual(['home', 'short']);
  });

  it('is kept as soon as they get there, and starting over forgets it', () => {
    const desk = new Desk(data, log, data.editions.full);
    const morning = desk.morning;
    expect(desk.went('single')).toBe(true);
    expect(desk.went('single')).toBe(false);
    expect(new Desk(data, log, data.editions.full).career.been).toEqual(['home', 'single']);
    // Getting somewhere isn't another morning, so the town stays as it is.
    expect(desk.morning).toBe(morning);
    desk.sleep();
    const next = desk.morning;
    expect(next).not.toBe(morning);
    desk.startOver();
    expect(desk.career.been).toEqual(['home']);
    expect([morning, next]).not.toContain(desk.morning);
  });
});

describe('a job somewhere else in town', () => {
  const at = (house: string): { state: GameState; here: ReturnType<typeof atHouse> } => {
    const here = atHouse(data, house);
    const state = newGame(here, 'trip', new SnowField(here));
    letOut(state, here, town);
    state.motor = stopAt(data, 'home');
    return { state, here };
  };
  const get = (state: GameState, house: string): void => {
    const next = atHouse(data, house);
    ready(state, next, new SnowField(next), new CarSnow(next), false);
  };

  it('has its clipboard along wherever they are, and nobody else is asking', () => {
    const { state } = at('single');
    get(state, 'short');
    ask(state, data, 'short');
    const job = askedJob(state);
    expect(job).not.toBeNull();
    expect(state.job.off).toBe(true);
    expect(job?.off).toBe(false);
    expect(jobOn(state)).toBe(job);
    // It's the same one once they've got there, and after they've walked off again.
    cross(state, 'short');
    expect(state.job).toBe(job);
    cross(state, 'single');
    expect(jobOn(state)).toBe(job);
  });

  it('can be only the front walk of a yard with a driveway, whether or not that was laid already', () => {
    const frozen = (state: GameState): string => {
      const { ice, cols } = state.snow;
      const on = [...ice.keys()].filter((k) => ice[k]);
      return on.length ? (state.snow.xOf((on[0] as number) % cols) < 0 ? 'walk' : 'drive') : '';
    };
    for (const first of [true, false]) {
      const { state } = at('single');
      if (first) get(state, 'drive');
      ask(state, data, 'drive', 1, true);
      if (!first) get(state, 'drive');
      expect(askedJob(state)?.lines.map((l) => l.id)).toEqual(['car', 'path']);
      cross(state, 'drive');
      expect(frozen(state)).toBe('walk');
      expect(state.ice.left).toBe(1);
      const here = atHouse(data, 'drive');
      landIn(state, here, 'drive');
      expect(state.player.x).toBe(here.jobs[1]?.spawn?.x);
      // The other way round it's the driveway again.
      ask(state, data, 'drive', 0, true);
      expect([state.job.index, frozen(state)]).toEqual([0, 'drive']);
    }
  });

  it('is ready with a clipboard even if the yard is only laid once they are on their way', () => {
    const { state } = at('single');
    ask(state, data, 'short');
    expect(askedJob(state)).toBeNull();
    get(state, 'short');
    expect(askedJob(state)?.off).toBe(false);
    get(state, 'brick');
    expect(state.town?.kept.get('brick')?.job.off).toBe(true);
  });

  it('puts them on their feet where they start, with the car out front, when they skip the drive', () => {
    const { state } = at('single');
    get(state, 'short');
    cross(state, 'short');
    const here = atHouse(data, 'short');
    if (state.motor) state.motor.on = true;
    landIn(state, here, 'short');
    const { spawn } = here.yard;
    expect(state.player).toMatchObject({ x: spawn.x, z: spawn.z, load: 0 });
    expect(state.motor).toEqual(stopAt(data, 'short'));
    expect(state.motor?.on).toBe(false);
  });
});

describe('the roads', () => {
  it('stay as they are all day, unless a job needs them some other way', () => {
    expect(suits('loop', 'loop', false)).toBe(true);
    expect(suits('loop+sides', 'loop', false)).toBe(true);
    expect(suits('loop', 'loop+sides', false)).toBe(false);
    expect(suits('open', 'done', false)).toBe(false);
    expect(suits('open', 'done', true)).toBe(true);
    expect(suits('loop', 'done', true)).toBe(false);
  });

  it('have room by home for whatever else is theirs, clear of the driveway', () => {
    const car = stopAt(data, 'home');
    for (const is of ['car', 'truck'] as const)
      for (const nth of [1, 2]) {
        const m = spareAtHome(data, is, nth);
        const { w, d } = rideOf(data, is);
        expect(Math.hypot(m.x - car.x, m.z - car.z)).toBeGreaterThan(d);
        for (const x of [-d / 2, 0, d / 2]) {
          const out = town.solids.keepOut(m.x + x, m.z, w / 2);
          expect(Math.hypot(out.x - m.x - x, out.z - m.z), `${is} ${String(nth)}`).toBeLessThan(
            0.01,
          );
        }
      }
  });

  it('have nobody on the board who asks for more than the drive there', () => {
    // The first morning's one job is across the street from home, so the first drive's a short one.
    const [only, ...more] = offers(data, start);
    expect(more).toEqual([]);
    expect(only?.neighbor.house).toBe('single');
  });
});
