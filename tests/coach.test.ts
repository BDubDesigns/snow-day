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
  ...{
    out: false,
    worked: 0,
    evening: false,
    going: false,
    strays: false,
    there: false,
    parks: false,
    droveM: 0,
  },
  ...{ onIt: false, load: false, tool: 'red', owns: 1, board: false, ready: false },
  ...{
    store: false,
    can: null,
    sees: null,
    packs: false,
    ...{ stows: false, drawer: false },
    calls: true,
    threw: 0,
  },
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
    return up && `${up.step.id}${up.well ? ' done' : ''}${up.small ? ' small' : ''}`;
  }

  does(e: GameEvent): this {
    this.coach.react(e);
    return this;
  }
}

describe('the how-to steps in Career', () => {
  it('sends them to bed from the garage too, and not to see who called once nobody has', () => {
    const b = new Beginner();
    expect(b.wait(1, { at: 'garage', evening: true })).toBe('bed');
    expect(b.wait(1, { at: 'board' })).toBe('bed');
    b.wait(2, { at: 'garage', evening: false });
    expect(b.had).toContain('bed');
    expect(b.wait(2)).toBe('calls');
  });

  it('never mentions loading to somebody who did that before it could', () => {
    // The pusher went in before they were ever told to, or it's an older save with it in there already.
    const b = new Beginner();
    expect(b.wait(1, { owns: 2 })).toBe('calls');
    expect(b.wait(3, { drawer: true })).toBe('calls');
    expect(b.wait(1, { drawer: false })).toBe('calls');
    expect(b.had).not.toContain('open');
    expect(b.had).not.toContain('stow');
    // Nor to somebody with the drawer out already when they buy it: it's straight to loading it, and then that's done.
    const c = new Beginner();
    expect(c.wait(1, { drawer: true, stows: true })).toBe('stow');
    c.wait(2, { stows: false, drawer: false });
    expect(c.had).toEqual(expect.arrayContaining(['open', 'stow']));
    for (let day = 0; day < 3; day++) expect(c.wait(1, { stows: true })).not.toMatch(/open|stow/);
  });

  it('has them open the drawer and load what they bought, and then find out who called', () => {
    const b = new Beginner();
    expect(b.wait(1, { stows: true })).toBe('open');
    expect(b.wait(2, { drawer: true })).toBe('stow');
    expect(b.wait(2, { stows: false })).toBe('calls');
    expect(b.had).toEqual(['open', 'stow']);
    // Or they walked up to the wall for it, and never needed the drawer.
    const c = new Beginner();
    expect(c.wait(1, { stows: true })).toBe('open');
    expect(c.wait(2, { stows: false })).toBe('calls');
    // A job that needs it has a button of its own for that.
    const d = new Beginner();
    expect(d.wait(1, { stows: true, out: true, packs: true })).toBe('load');
  });

  it('say to stop in the spot once they can see it, and then not where the line goes', () => {
    const b = new Beginner();
    b.had.push('calls', 'pick', 'go');
    expect(b.wait(1, { at: 'wheel', out: true, going: true })).toBe('line');
    expect(b.wait(1, { parks: true })).toBe('spot');
    // Out on foot short of it, it's still the spot they're after.
    expect(b.wait(1, { at: 'kerb' })).toBe('spot');
    expect(b.wait(1, { at: 'wheel', parks: false, going: false, there: true })).toBe('stop');
    expect(b.had).toEqual(expect.arrayContaining(['spot', 'line']));
  });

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

  // He put one away in the garage, and then had no idea what to do.
  it('go small and come back, as often as they like, and are never had till they are done', () => {
    const b = new Beginner();
    expect(b.wait(1)).toBe('calls');
    b.coach.shrink();
    expect(b.wait(600)).toBe('calls small');
    expect(b.had).toEqual([]);
    // It's still small after a look at Settings.
    b.coach.update(null, 5);
    expect(b.wait(1)).toBe('calls small');
    b.coach.shrink();
    expect(b.wait(1)).toBe('calls');
    b.coach.shrink();
    // The next one's news, so it's there in full.
    expect(b.wait(1, { at: 'board' })).toBe('pick');
    expect(b.wait(1, { at: 'garage' })).toBe('calls small');
  });

  it('say so in full once one that was small is done', () => {
    const b = new Beginner();
    b.wait(1, { at: 'yard', out: true, onIt: true });
    b.coach.shrink();
    b.does(lift);
    expect(b.wait(0.1, { load: true })).toBe('fill done');
    expect(b.wait(1)).toBe('throw');
  });

  it('are still there for somebody who wanders off without doing it', () => {
    const b = new Beginner();
    // To the board and back with nothing picked.
    b.wait(1);
    b.wait(1, { at: 'board' });
    expect(b.wait(1, { at: 'garage' })).toBe('calls');
    b.wait(1, { at: 'board' });
    b.wait(1, { at: 'wheel', out: true });
    expect(b.had).toEqual(expect.arrayContaining(['calls', 'pick']));
    // The clipboard up, and down again without signing.
    const c = new Beginner();
    c.had.push('over', 'fill', 'throw', 'more');
    expect(c.wait(1, { at: 'yard', out: true, onIt: true, ready: true })).toBe('ready');
    expect(c.wait(1, { board: true })).toBe('sign');
    expect(c.wait(1, { board: false })).toBe('ready');
    c.wait(1, { board: true });
    c.does({ type: 'cleared', seconds: 60 });
    expect(c.had).toEqual(expect.arrayContaining(['ready', 'sign']));
    // Up to the pusher in the store, and off to look at something else.
    const d = new Beginner();
    expect(d.wait(1, { at: 'store', can: 'pusher' })).toBe('ware');
    expect(d.wait(1, { sees: 'pusher' })).toBe('buy');
    expect(d.wait(1, { sees: 'brush' })).toBe('ware');
    d.wait(1, { sees: 'pusher' });
    d.wait(1, { sees: null, can: null, owns: 2 });
    expect(d.had).toEqual(expect.arrayContaining(['ware', 'buy']));
    // In the car, with nowhere to go.
    const e = new Beginner();
    e.had.push('go');
    expect(e.wait(1, { at: 'wheel' })).toBe('back');
  });

  it('say how to light up what is left, after a few throws', () => {
    const b = new Beginner();
    b.had.push('over', 'fill', 'throw');
    expect(b.wait(5, { at: 'yard', out: true, onIt: true, threw: 2 })).toBe('more');
    expect(b.wait(1, { threw: 3 })).toBe('look');
    // However long they leave it, and whatever they dig.
    b.does(lift).does(toss);
    expect(b.wait(600, { threw: 9 })).toBe('look');
    // Opening it is doing it, and then there's only the rest of the walk.
    b.does({ type: 'board', up: true });
    b.wait(2, { board: true });
    expect(b.had).toContain('look');
    expect(b.wait(1, { board: false })).toBe('more');
    // The last check beats them to it: then it's the signing that matters, and this waits for the next walk.
    const c = new Beginner();
    c.had.push('over', 'fill', 'throw', 'more');
    expect(c.wait(1, { at: 'yard', out: true, onIt: true, threw: 4 })).toBe('look');
    expect(c.wait(1, { ready: true })).toBe('ready');
  });

  it('never ask for what cannot be done', () => {
    const b = new Beginner();
    expect(b.wait(1, { at: 'board', calls: false })).toBeNull();
    // A push across a front walk is a short one.
    const c = new Beginner();
    c.wait(1, { at: 'yard', out: true, onIt: true, tool: 'pusher' });
    const push = { x: 0, z: 0, volume: 0.1, seconds: 1, maxKg: 9, stuckM: null, refused: false };
    c.does({ type: 'shoved', ...push, metres: 0.9, ran: false } as unknown as GameEvent);
    expect(c.had).toContain('push');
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
    expect(b.wait(1, { going: false, there: true, store: true })).toBe('park');
    expect(b.wait(2, { at: 'town' })).toBe('inside');
    expect(b.wait(1, { at: 'store' })).toBe('ware');
    expect(b.had).toEqual(expect.arrayContaining(['park', 'inside', 'ride']));
    expect(b.wait(1, { sees: 'pusher' })).toBe('buy');
    expect(b.wait(0.2, { can: null, sees: null, owns: 2 })).toBeNull();
    expect(b.wait(1, { at: 'town' })).toBe('back');
    expect(b.wait(1, { at: 'board' })).toBe('pick');
    expect(b.wait(1, { at: 'yard', out: true, onIt: true, tool: 'pusher' })).toBe('push');
  });

  it('go by how far off they are on foot: in at the doors from near, and back in the car from a way off', () => {
    const b = new Beginner();
    b.had.push('go', 'line', 'stop', 'home', 'calls', 'pick');
    const walks: Partial<Now> = { at: 'town', can: 'pusher', worked: 2, store: true };
    expect(b.wait(1, walks)).toBe('inside');
    expect(b.wait(1, { at: 'away', store: false })).toBe('ride');
    expect(b.wait(1, { at: 'wheel', strays: true })).toBeNull();
    expect(b.wait(1, { strays: false, there: true, store: true })).toBe('park');
    expect(b.wait(2, { at: 'town' })).toBe('inside');
    // It's the same with a job: nothing about shoveling till they're there.
    const job: Partial<Now> = { can: null, out: true, store: false, there: false };
    expect(b.wait(1, { ...job, at: 'away' })).toBe('ride');
    expect(b.wait(1, { at: 'yard' })).toBe('over');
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

  // On his phone the camera was over a word of the one about signing, beside the clipboard.
  it('keeps off the camera, whichever end of the phone it is at', () => {
    const wide = 986;
    const high = 443;
    for (const cut of [
      { top: 0, right: 0, bottom: 0, left: 48 },
      { top: 0, right: 48, bottom: 0, left: 0 },
      { top: 30, right: 44, bottom: 21, left: 44 },
    ]) {
      const edge = { x: cut.left + 14, y: cut.top + 12 };
      const clip = { ...edge, y: edge.y + 60, w: 140, h: 62 };
      const stick = { x: edge.x + 20, y: 300 - cut.bottom, w: 126, h: 126 };
      const shovel = { x: wide - cut.right - 110, y: 320 - cut.bottom, w: 100, h: 100 };
      const all = [clip, stick, shovel, { ...edge, w: 160, h: 48 }];
      for (const at of all)
        for (const size of [
          { w: 270, h: 56 },
          { w: 40, h: 40 },
        ]) {
          const others = all.filter((b) => b !== at);
          const { x, y } = beside(at, size, { wide, high }, others, undefined, cut);
          const where = JSON.stringify([cut, at, size, x, y]);
          expect(x, where).toBeGreaterThanOrEqual(cut.left);
          expect(y, where).toBeGreaterThanOrEqual(cut.top);
          expect(x + size.w, where).toBeLessThanOrEqual(wide - cut.right);
          expect(y + size.h, where).toBeLessThanOrEqual(high - cut.bottom);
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
