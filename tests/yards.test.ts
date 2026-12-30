import { describe, expect, it } from 'vitest';
import { CarSnow } from '../src/core/carSnow';
import { atHouse } from '../src/core/house';
import { letOut, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { newGame } from '../src/core/state';
import { storeIn } from '../src/core/storeDoor';
import { toTown, toYard } from '../src/core/town';
import type { GameView } from '../src/view/gameView';
import { type Ground, Yards } from '../src/yards';
import { game as data } from './play';

/** Stands in for the drawing, and writes down what it was asked for. */
class Screen {
  readonly raised: string[] = [];
  readonly spread_: string[] = [];
  mornings = 0;
  /** Whether the store's been made ready, and how many yards had their snow by then. */
  storeReady = false;
  before = 0;
  /** The same for the garage at home. */
  homeReady = false;
  readonly #name = (at: unknown): string =>
    data.town.homes.find((h) => atHouse(data, h.house).yard === (at as Ground['data']).yard)
      ?.house ?? '';

  *raise(at: unknown): Generator {
    yield 'wait';
    this.raised.push(this.#name(at));
  }

  *spread(at: unknown): Generator {
    yield;
    this.spread_.push(this.#name(at));
  }

  *raiseStore(): Generator {
    yield;
    this.before = this.spread_.length;
    this.storeReady = true;
  }

  *raiseHome(): Generator {
    yield;
    expect(this.raised).toEqual([]);
    this.homeReady = true;
  }

  dawn(): void {
    this.mornings++;
  }
}

function start(): { screen: Screen; yards: Yards; state: ReturnType<typeof newGame> } {
  const here = atHouse(data, 'hall');
  const state = newGame(here, 'yards', new SnowField(here), new CarSnow(here));
  const screen = new Screen();
  const ground = { data: here, snow: state.snow, car: state.car };
  return { screen, state, yards: new Yards(data, screen as unknown as GameView, ground, 'hall') };
}

describe('getting the other yards ready', () => {
  it('makes what they need before anyone has started, and lays the snow once they have, nearest first', () => {
    const { screen, yards, state } = start();
    const { storm, icy } = state.snow;
    for (let i = 0; i < 40; i++) yards.work(state, 50);
    expect(screen.raised).toHaveLength(data.town.homes.length - 1);
    expect(screen.spread_).toEqual([]);
    // With nothing else to do, that's the time for the store too.
    expect(screen.storeReady).toBe(true);
    expect(screen.homeReady).toBe(true);

    letOut(state, atHouse(data, 'hall'), townOf(data));
    yards.begin('hall', { storm, icy, everyYard: false });
    for (let i = 0; i < 400; i++) yards.work(state, 20);
    expect(screen.mornings).toBe(1);
    expect(screen.spread_[0]).toBe('brick');
    expect([...screen.spread_].sort()).toEqual(
      data.town.homes
        .map((h) => h.house)
        .filter((h) => h !== 'hall')
        .sort(),
    );
    // Only the one they were sent to is anybody's job.
    expect([...(state.town?.kept.values() ?? [])].every((k) => k.job.off)).toBe(true);
  }, 60000);

  it('has the store ready before any yard, for somebody on their way there', () => {
    const { screen, yards, state } = start();
    const { storm, icy } = state.snow;
    letOut(state, atHouse(data, 'hall'), townOf(data));
    yards.begin('hall', { storm, icy, everyYard: false });
    const store = storeIn(data);
    if (!store || !state.town) throw new Error('No store');
    Object.assign(state.player, toYard(state.town.place, toTown(store.place, { x: 0, z: 30 })));
    for (let i = 0; i < 400 && !screen.storeReady; i++) yards.work(state, 20);
    expect(screen.storeReady).toBe(true);
    expect(screen.before).toBe(0);
  }, 60000);

  it('lays snow a little at a time just as it falls all at once', () => {
    const there = atHouse(data, 'brick');
    for (const icy of [false, true]) {
      const once = new SnowField(there);
      once.fall(once.storm, icy);
      const slowly = new SnowField(there, once.storm, true);
      const steps = slowly.falling(once.storm, icy);
      let n = 0;
      while (!steps.next().done) n++;
      expect(n).toBeGreaterThan(200);
      expect(slowly.amount).toEqual(once.amount);
      expect(slowly.ice).toEqual(once.ice);
    }
  });

  it('starts over with a new morning, on the same ground', () => {
    const { screen, yards, state } = start();
    const { storm, icy } = state.snow;
    const brick = yards.take('brick', storm);
    letOut(state, atHouse(data, 'hall'), townOf(data));
    yards.begin('hall', { storm, icy, everyYard: true });
    for (let i = 0; i < 80 && !screen.spread_.length; i++) yards.work(state, 20);
    expect(state.town?.kept.get('brick')?.snow).toBe(brick.snow);
    brick.snow.wipe({ x: 0, z: 0, w: 4, d: 4 });
    const cleared = brick.snow.total();
    yards.begin('hall', { storm, icy, everyYard: true });
    screen.spread_.length = 0;
    for (let i = 0; i < 80 && !screen.spread_.length; i++) yards.work(state, 20);
    expect(brick.snow.total()).toBeGreaterThan(cleared);
  }, 60000);
});
