import { describe, expect, it } from 'vitest';
import { belt, inHand } from '../src/core/belt';
import { picks } from '../src/core/picks';
import type { ToolId } from '../src/data';
import { Pad } from '../src/view/input/pad';
import { AT, type RawPad } from '../src/view/input/padLayout';
import { Hold, ToolWheel } from '../src/view/input/wheel';
import { data, Script } from './play';

const DT = 1 / 60;
const { holdS, lingerS, at, settleS } = data.controls.toolWheel;
const ALL: readonly ToolId[] = ['red', 'steel', 'pusher', 'blower', 'salt', 'hands', 'brush'];

/** A push all the way toward a tool's place. */
const toward = (id: ToolId, push = 1): { x: number; y: number } => {
  const turn = (at[id] * Math.PI) / 180;
  return { x: Math.sin(turn) * push, y: -Math.cos(turn) * push };
};
const MIDDLE = { x: 0, y: 0 };

describe('the button for tools', () => {
  /** Holds it for so many frames, then lets go. What it said as it came up, and whether the wheel was ever there. */
  const press = (frames: number, may = true): { tap: boolean; opened: boolean; first: boolean } => {
    const hold = new Hold(data);
    const first = hold.step(true, true, may, DT);
    let opened = false;
    for (let i = 1; i < frames; i++) {
      hold.step(false, true, may, DT);
      opened ||= hold.isOpen();
    }
    return { first, tap: hold.step(false, false, may, DT), opened };
  };

  it('is a tap when it comes straight up, and the wheel when it stays down', () => {
    expect(press(4)).toEqual({ first: false, tap: true, opened: false });
    expect(press(Math.ceil(holdS / DT) + 2)).toEqual({ first: false, tap: false, opened: true });
  });

  it('does its other job the moment it goes down, with nothing to pick', () => {
    expect(press(40, false)).toEqual({ first: true, tap: false, opened: false });
  });

  it('counts a press that came and went between two frames', () => {
    expect(new Hold(data).step(true, false, true, DT)).toBe(true);
  });

  it('puts the wheel away when their hands start on something else, and waits for a new press', () => {
    const hold = new Hold(data);
    hold.step(true, true, true, DT);
    hold.step(false, true, true, holdS);
    expect(hold.isOpen()).toBe(true);
    expect(hold.step(false, true, false, DT)).toBe(false);
    expect(hold.isOpen()).toBe(false);
    hold.step(false, true, true, holdS * 2);
    expect(hold.isOpen()).toBe(false);
    expect(hold.step(false, false, true, DT)).toBe(false);
  });
});

describe('the wheel of tools', () => {
  it('has a tool every way it can be pushed, and picks the one that way', () => {
    for (const id of ALL) {
      const wheel = new ToolWheel(data);
      wheel.point(ALL, toward(id), DT);
      expect(wheel.over).toBe(id);
      expect(wheel.shut()).toBe(id);
      expect([wheel.tools, wheel.over]).toEqual([null, null]);
    }
  });

  it('picks nothing with the stick in the middle, or toward a place with no tool near it', () => {
    const wheel = new ToolWheel(data);
    wheel.point(ALL, toward('salt', 0.3), DT);
    expect(wheel.over).toBeNull();
    wheel.point(['red', 'hands'], toward('blower'), DT);
    expect(wheel.over).toBeNull();
    // A tool next to a gap takes up the slack.
    wheel.point(['red', 'hands'], toward('steel'), DT);
    expect(wheel.over).toBe('red');
  });

  it('keeps hold of a flick for a moment, and then lets it go', () => {
    const wheel = new ToolWheel(data);
    wheel.point(ALL, toward('brush'), DT);
    wheel.point(ALL, MIDDLE, lingerS / 2);
    expect(wheel.over).toBe('brush');
    wheel.point(ALL, MIDDLE, lingerS);
    expect(wheel.over).toBeNull();
  });

  it("doesn't flutter on the line between two tools", () => {
    const wheel = new ToolWheel(data);
    const between = (deg: number): { x: number; y: number } => ({
      x: Math.sin((deg * Math.PI) / 180),
      y: -Math.cos((deg * Math.PI) / 180),
    });
    const line = (at.steel + at.pusher) / 2;
    wheel.point(ALL, between(line - 3), DT);
    expect(wheel.over).toBe('steel');
    wheel.point(ALL, between(line + 2), DT);
    expect(wheel.over).toBe('steel');
    wheel.point(ALL, between(line + 8), DT);
    expect(wheel.over).toBe('pusher');
  });
});

describe('the wheel on a controller', () => {
  const make = (id = 'Xbox Wireless Controller') => {
    const axes = [0, 0, 0, 0];
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const raw: RawPad = { id, mapping: 'standard', index: 0, connected: true, axes, buttons };
    const hooks = { used: () => undefined, lost: () => undefined };
    const pad = new Pad(data, {}, hooks, () => [raw]);
    const go = (frames: number, what: readonly ToolId[] = ALL) => {
      let m = pad.read(0, { aiming: false, signing: false, picks: what });
      for (let i = 0; i < frames; i++) {
        pad.poll(DT);
        m = pad.read(DT, { aiming: false, signing: false, picks: what });
      }
      return m;
    };
    const press = (b: number, down: boolean): void => {
      buttons[b] = { pressed: down, value: down ? 1 : 0 };
    };
    const stick = (which: 'left' | 'right', { x, y }: { x: number; y: number }): void => {
      axes.splice(which === 'left' ? 0 : 2, 2, x, y);
    };
    // The first press only wakes it.
    press(AT.minus, true);
    go(1);
    press(AT.minus, false);
    go(1);
    return { go, press, stick };
  };
  const OPENS = Math.ceil(holdS / DT) + 2;

  it('taps as it comes up, and points with either stick once it is held', () => {
    const c = make();
    c.press(AT.top, true);
    expect(c.go(3)).toMatchObject({ swap: false, wheel: null });
    c.press(AT.top, false);
    expect(c.go(1).swap).toBe(true);
    for (const which of ['left', 'right'] as const) {
      c.press(AT.top, true);
      expect(c.go(OPENS).wheel).toEqual(MIDDLE);
      c.stick(which, toward('blower'));
      const m = c.go(1);
      expect(m.wheel?.x).toBeGreaterThan(0.9);
      expect([m.moveX, m.moveZ, m.lookX, m.lookY].every((v) => Math.abs(v) < 1e-9)).toBe(true);
      c.press(AT.top, false);
      expect(c.go(1)).toMatchObject({ swap: false, wheel: null });
      c.stick(which, MIDDLE);
      c.go(2);
    }
  });

  it('lets them keep walking, and only points once that stick is moved', () => {
    const c = make();
    c.stick('left', { x: 0, y: -1 });
    c.go(5);
    c.press(AT.top, true);
    const m = c.go(OPENS);
    expect(m.wheel).toEqual(MIDDLE);
    expect(m.moveZ).toBeCloseTo(1, 1);
    c.stick('left', { x: 1, y: 0 });
    const picking = c.go(1);
    expect(picking.wheel?.x).toBeGreaterThan(0.9);
    expect(Math.hypot(picking.moveX, picking.moveZ)).toBe(0);
    // Let go of the button, and the thumb gets a moment to come back before that's a step.
    c.press(AT.top, false);
    const after = c.go(2);
    expect(Math.hypot(after.moveX, after.moveZ)).toBe(0);
    expect(c.go(Math.ceil(settleS / DT) + 2).moveX).toBeGreaterThan(0.9);
  });

  it('walks straight on after a tap, however they were walking', () => {
    const c = make();
    c.press(AT.top, true);
    c.stick('left', { x: 0, y: -1 });
    c.go(3);
    c.press(AT.top, false);
    c.go(1);
    expect(c.go(1).moveZ).toBeCloseTo(1, 1);
  });

  it('works a blade or tips a load the moment it goes down, when that is its job', () => {
    const c = make('Pro Controller (Vendor: 057e)');
    c.press(AT.top, true);
    expect(c.go(1, [])).toMatchObject({ swap: true, blade: true, dumpLeft: true, wheel: null });
    c.press(AT.top, false);
    c.go(2);
    // With tools to pick from it's only ever that.
    c.press(AT.top, true);
    expect(c.go(1)).toMatchObject({ swap: false, dumpLeft: false, chuteLeft: false });
  });
});

describe('picking a tool', () => {
  it('goes straight there, and a press on the button after that goes back and forth', () => {
    const s = new Script();
    const [first] = belt(s.state);
    s.run(0.1, { pick: 'brush' }).run(0.1, { pick: null });
    expect(inHand(s.state)).toBe('brush');
    for (const to of [first, 'brush', first]) {
      s.tap('swap');
      expect(inHand(s.state)).toBe(to);
    }
    expect(s.state.events.filter((e) => e.type === 'tool').map((e) => e.by)).toEqual([
      'wheel',
      'last',
      'last',
      'last',
    ]);
  });

  it("waits for a push to be over, and isn't forgotten", () => {
    const s = new Script().run(0.1, { pick: 'pusher' }).run(0.1, { pick: null });
    s.run(1, { main: true });
    expect(s.state.player.act.kind).toBe('shove');
    expect(picks(s.state, data, true).length).toBeGreaterThan(1);
    s.run(0.1, { pick: 'hands' }).run(0.5, { pick: null });
    expect(inHand(s.state)).toBe('pusher');
    s.run(1, { main: false });
    expect(inHand(s.state)).toBe('hands');
  });

  it('picks once, however long it is asked for, and never what they have not got', () => {
    const s = new Script().run(0.3, { pick: 'brush' }).tap('tool');
    const now = inHand(s.state);
    expect(now).not.toBe('brush');
    s.run(0.3);
    expect(inHand(s.state)).toBe(now);
    s.run(0.1, { pick: null }).run(0.1, { pick: 'salt' });
    expect(inHand(s.state)).toBe(now);
  });

  it('has nothing on it while that button tips a load out, or with one tool', () => {
    const s = new Script();
    expect(picks(s.state, data, false)).toEqual(belt(s.state));
    s.run(0.6, { main: true, pitch: -0.86 });
    expect(picks(s.state, data, true)).toEqual([]);
    const alone = new Script();
    alone.state.tools = [];
    alone.give('red');
    expect(picks(alone.state, data, false)).toEqual([]);
  });
});
