import { describe, expect, it } from 'vitest';
import { Coach, type Now } from '../src/core/coach';
import type { GameEvent } from '../src/core/events';
import { beside } from '../src/view/beside';
import { COVERED, HINTS } from '../src/view/quiet';
import { data } from './play';

const DT = 1 / 60;
const { lessons } = data;

const start: Now = {
  at: 'garage',
  ...{ out: false, worked: 0, evening: false, going: false, there: false, droveM: 0 },
  ...{ onIt: false, load: false, tool: 'red', owns: 1, board: false, ready: false },
  ...{ store: false, can: null, sees: null, packs: false },
};
const lift: GameEvent = { type: 'lift', volume: 0.02, tool: 'red' };
const toss: GameEvent = { type: 'toss', volume: 0.02, gentle: 0 };

/** Somebody at it, with how things stand for them as they are till they're changed. */
class Beginner {
  readonly had: string[] = [];
  readonly coach = new Coach(
    lessons,
    () => this.had,
    (id) => this.had.push(id),
  );
  now: Now = start;

  /** A while goes by. Returns what's up at the end of it. */
  wait(s: number, change: Partial<Now> = {}): string | null {
    this.now = { ...this.now, ...change };
    let up: ReturnType<Coach['update']> = null;
    for (let t = 0; t < s; t += DT) up = this.coach.update(this.now, DT);
    return up && `${up.step.id}${up.well ? ' done' : ''}`;
  }

  does(e: GameEvent): this {
    this.coach.react(e);
    return this;
  }
}

describe('the how-to steps in Career', () => {
  it('go from the garage to the pay, each once the last is done', () => {
    const b = new Beginner();
    const well = lessons.wellS + 0.1;
    expect(b.wait(1)).toBe('calls');
    expect(b.wait(1, { at: 'board' })).toBe('pick');
    expect(b.wait(1, { at: 'wheel', out: true, going: true })).toBe('go');
    expect(b.wait(0.2, { droveM: 30 })).toBe('go done');
    expect(b.wait(well)).toBe('line');
    expect(b.wait(1, { going: false, there: true })).toBe('stop');
    expect(b.wait(1, { at: 'yard' })).toBe('over');
    expect(b.wait(well, { onIt: true })).toBe('fill');
    b.does(lift);
    expect(b.wait(0.2, { load: true })).toBe('fill done');
    expect(b.wait(well)).toBe('throw');
    b.does(toss);
    expect(b.wait(well, { load: false })).toBe('more');
    b.does({ type: 'progress', share: 0.25 });
    expect(b.wait(well)).toBeNull();
    expect(b.wait(1, { ready: true })).toBe('ready');
    expect(b.wait(1, { board: true })).toBe('sign');
    b.does({ type: 'cleared', seconds: 60 });
    expect(b.wait(1, { at: 'paid', out: false, board: false, ready: false })).toBe('home');
    expect(b.wait(1, { at: 'board', worked: 1 })).toBeNull();
    expect(b.wait(1, { worked: 3, evening: true })).toBe('bed');
  });

  it('stay for as long as it takes, however long that is', () => {
    const b = new Beginner();
    expect(b.wait(600)).toBe('calls');
    b.wait(1, { at: 'board' });
    expect(b.wait(600)).toBe('pick');
    b.wait(1, { at: 'yard', out: true, onIt: true });
    expect(b.wait(600)).toBe('fill');
    // Looking at something else for a while is no reason to lose it either.
    b.coach.update(null, 60);
    expect(b.wait(1)).toBe('fill');
  });

  it('are gone for good once hidden, and the next one comes up when it is time', () => {
    const b = new Beginner();
    b.wait(1, { at: 'yard', out: true, onIt: true });
    b.coach.hide();
    expect(b.had).toEqual(['fill']);
    expect(b.wait(5)).toBe('more');
    expect(b.wait(1, { load: true })).toBe('throw');
  });

  it('have nothing to say to somebody who does it unasked', () => {
    const b = new Beginner();
    b.does(lift).does(toss);
    expect(b.wait(1, { at: 'yard', out: true, onIt: true })).toBe('more');
  });

  it('show the way through buying the first tool', () => {
    const b = new Beginner();
    b.had.push('go', 'line', 'stop', 'home');
    const drives: Partial<Now> = { at: 'wheel', can: 'pusher', worked: 2, going: true };
    expect(b.wait(1, drives)).toBeNull();
    expect(b.wait(1, { going: false, there: true, store: true })).toBe('inside');
    expect(b.wait(1, { at: 'town' })).toBe('inside');
    expect(b.wait(1, { at: 'store' })).toBe('ware');
    expect(b.wait(1, { sees: 'pusher' })).toBe('buy');
    expect(b.wait(0.2, { can: null, sees: null, owns: 2 })).toBeNull();
    expect(b.wait(1, { at: 'town' })).toBe('back');
    expect(b.wait(1, { at: 'board' })).toBe('pick');
    expect(b.wait(1, { at: 'yard', out: true, onIt: true, tool: 'pusher' })).toBe('push');
  });

  it('are short enough to read at a glance, on whatever they are playing with', () => {
    for (const { say } of lessons.steps)
      for (const words of typeof say === 'string' ? [say] : Object.values(say))
        expect(words.length, words).toBeLessThanOrEqual(76);
  });

  it('take the place of the hints that say the same', () => {
    const ids = HINTS.map((h) => h.id);
    for (const id of COVERED) expect(ids).toContain(id);
  });
});

describe('where a step sits on the screen', () => {
  const screen = { wide: 986, high: 443 };
  const size = { w: 250, h: 56 };
  const inside = ({ x, y }: { x: number; y: number }): boolean =>
    x >= 0 && y >= 0 && x + size.w <= screen.wide && y + size.h <= screen.high;

  it('is beside what it is about, toward the middle', () => {
    const main = { x: 860, y: 320, w: 100, h: 100 };
    const spot = beside(main, size, screen, []);
    expect(spot.side).toBe('left');
    expect(spot.x + size.w).toBeLessThan(main.x);
    expect(beside({ x: 14, y: 70, w: 130, h: 60 }, size, screen, []).side).toBe('right');
  });

  it('never covers a button, and is always all on the screen', () => {
    // The big button, the tool and jump ones by it, the clipboard and the stick.
    const all = [
      { x: 860, y: 320, w: 100, h: 100 },
      { x: 744, y: 348, w: 72, h: 72 },
      { x: 874, y: 232, w: 72, h: 72 },
      { x: 14, y: 72, w: 140, h: 62 },
      { x: 34, y: 300, w: 126, h: 126 },
      { x: 12, y: 12, w: 160, h: 48 },
    ];
    for (const at of all) {
      const spot = beside(
        at,
        size,
        screen,
        all.filter((b) => b !== at),
      );
      expect(inside(spot)).toBe(true);
      for (const b of all) {
        const apart =
          spot.x + size.w <= b.x ||
          b.x + b.w <= spot.x ||
          spot.y + size.h <= b.y ||
          b.y + b.h <= spot.y;
        expect(apart, JSON.stringify([at, spot, b])).toBe(true);
      }
    }
  });

  it('covers some of the road before it covers a button, on the smallest phone there is', () => {
    const stick = { x: 34, y: 177, w: 126, h: 126 };
    // Settings, report and map, the clipboard, the garage door's opener, the GPS, then getting out and drifting.
    const all = [
      ...[12, 70, 128, 392].map((x) => ({ x, y: 14, w: 48, h: 48 })),
      { x: 14, y: 72, w: 124, h: 63 },
      { x: 268, y: 80, w: 162, h: 48 },
      { x: 444, y: 8, w: 108, h: 117 },
      { x: 462, y: 140, w: 88, h: 42 },
      { x: 450, y: 198, w: 100, h: 100 },
    ];
    const size = { w: 261, h: 74 };
    const small = { wide: 568, high: 320 };
    const view = { x: 193, y: 96, w: 182, h: 176 };
    const { x, y } = beside(stick, size, small, all, view);
    for (const b of [stick, ...all])
      expect(
        x + size.w <= b.x || b.x + b.w <= x || y + size.h <= b.y || b.y + b.h <= y,
        JSON.stringify([x, y, b]),
      ).toBe(true);
  });
});
