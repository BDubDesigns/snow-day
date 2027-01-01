import { describe, expect, it } from 'vitest';
import type { ToolId } from '../src/data';
import { walk } from '../src/view/input/moves';
import { Pad, type PadChanges } from '../src/view/input/pad';
import {
  ACTIONS,
  AT,
  brandOf,
  buttonName,
  buttonsOf,
  capFor,
  DEFAULT_BINDS,
  fillBinds,
  jobOf,
  type RawPad,
  rebind,
  Stick,
} from '../src/view/input/padLayout';
import { data, Script } from './play';

const DT = 1 / 60;

/** A pretend controller, reported the way a browser would. */
class Pretend {
  raw: { -readonly [K in keyof RawPad]: RawPad[K] } | null;
  readonly axes: number[];
  readonly buttons: { pressed: boolean; value: number }[];
  readonly calls = { used: 0, lost: 0 };
  readonly changes: PadChanges = {};
  readonly pad: Pad;

  constructor(id: string, mapping: string, buttons = 17, axes = 4) {
    this.axes = Array<number>(axes).fill(0);
    this.buttons = Array.from({ length: buttons }, () => ({ pressed: false, value: 0 }));
    this.raw = {
      id,
      mapping,
      index: 0,
      connected: true,
      axes: this.axes,
      buttons: this.buttons,
    };
    this.pad = new Pad(
      data,
      this.changes,
      { used: () => this.calls.used++, lost: () => this.calls.lost++ },
      () => [null, this.raw],
    );
  }

  press(button: number, value = 1): this {
    this.buttons[button] = { pressed: value > 0.5, value };
    return this;
  }

  /** One frame, with nothing to pick off the wheel of tools unless it's said. */
  frame(picks: readonly ToolId[] = []): ReturnType<Pad['read']> {
    this.pad.poll(DT);
    return this.pad.read(DT, { aiming: false, signing: false, picks });
  }
}

// What Chrome says about an original Switch Pro Controller: on a computer it maps it itself, and on
// Android it passes it through in the same order without calling it standard.
const onPc = (): Pretend =>
  new Pretend('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'standard', 18);
const onPhone = (): Pretend => new Pretend('Pro Controller (Vendor: 057e Product: 2009)', '');

describe('a game controller', () => {
  for (const [where, make] of [
    ['on a PC (standard)', onPc],
    ['on an Android phone (not standard)', onPhone],
  ] as const) {
    it(`walks, looks and shovels ${where}`, () => {
      const c = make();
      c.frame();
      expect(c.calls.used).toBe(0);
      c.press(AT.zr);
      expect(c.frame().main).toBe(true);
      expect(c.calls.used).toBe(1);
      c.press(AT.zr, 0);
      expect(c.frame().main).toBe(false);
      c.axes[1] = -1;
      const m = c.frame();
      expect(m.moveZ).toBeCloseTo(1, 2);
      expect(m.moveX).toBeCloseTo(0, 5);
      expect(m.run).toBe(true);
      c.axes[2] = 1;
      expect(c.frame().lookX).toBeGreaterThan(0.03);
      c.axes[3] = -1;
      expect(c.frame().lookY).toBeGreaterThan(0.01);
      c.press(AT.left);
      expect(c.frame().grab).toBe(true);
      expect(c.frame().grab).toBe(false);
    });
  }

  it('shovels with the button above the trigger too, since some phones mix the two up', () => {
    const c = onPhone().press(AT.r);
    expect(c.frame().main).toBe(true);
  });

  it('clears snow: hold to fill, aim with the stick, let go to throw', () => {
    const c = onPhone();
    const s = new Script().put(-3, 6, 0, -0.8);
    let yaw = 0;
    const play = (seconds: number): void => {
      for (let i = 0; i < seconds * 60; i++) {
        const m = c.frame();
        yaw += m.lookX;
        s.run(DT, { main: m.main, moveX: m.moveX, moveZ: m.moveZ, yaw });
      }
    };
    c.press(AT.zr);
    play(2);
    const { load } = s.state.player;
    expect(load).toBeGreaterThan(data.tools.shovels.red.liftM3 * 0.75);
    c.axes[2] = 0.9;
    play(0.55);
    expect(s.state.player.load).toBe(load);
    expect(yaw).toBeGreaterThan(0.8);
    c.axes[2] = 0;
    c.press(AT.zr, 0);
    play(1.2);
    expect(s.saw('toss')).toBe(1);
    // Every bit of it lands on the lawn beside the walk.
    const lands = s.state.events.filter((e) => e.type === 'land');
    expect(lands.length).toBeGreaterThan(2);
    for (const e of lands) expect(e.x).toBeGreaterThan(-3 + data.yard.path.w / 2);
  });

  // Which button each of these arrives as differs from phone to phone, so either way round has to work.
  it.each([
    ['ZR held, R pressed', AT.zr, AT.r],
    ['R held, ZR pressed', AT.r, AT.zr],
  ])('tips a load right with the other right shoulder button: %s', (_, held, other) => {
    for (const make of [onPhone, onPc]) {
      const c = make().press(held);
      for (let i = 0; i < 30; i++)
        expect(c.frame()).toMatchObject({ main: true, dumpRight: false });
      c.press(other);
      expect(c.frame()).toMatchObject({ main: true, dumpRight: true, dumpLeft: false });
      expect(c.frame()).toMatchObject({ main: true, dumpRight: false });
      // The other one still down isn't a shovel button, so letting go of the first is letting go.
      c.press(held, 0);
      expect(c.frame().main).toBe(false);
      c.frame();
      c.press(other, 0).frame();
      expect(c.press(other).frame()).toMatchObject({ main: true, dumpRight: false });
    }
  });

  it('tips a load left with L or ZL, or whatever button a phone says L is', () => {
    for (const left of [AT.l, AT.zl, AT.top, AT.dpadLeft]) {
      const c = onPhone().press(AT.zr);
      for (let i = 0; i < 30; i++) c.frame();
      expect(c.press(left).frame()).toMatchObject({ main: true, dumpLeft: true, dumpRight: false });
      expect(c.frame().dumpLeft).toBe(false);
    }
    // For a phone that never mentions the second shoulder button.
    const c = onPhone().press(AT.zr);
    for (let i = 0; i < 30; i++) c.frame();
    expect(c.press(AT.dpadRight).frame()).toMatchObject({ dumpRight: true, dumpLeft: false });
  });

  it('takes a trigger that shows up as two buttons at once for one press', () => {
    const c = onPhone().press(AT.r).press(AT.zr);
    for (let i = 0; i < 30; i++) expect(c.frame()).toMatchObject({ main: true, dumpRight: false });
  });

  it('tips a load whichever way round the phone has them, all the way into the snow', () => {
    for (const [held, other] of [
      [AT.zr, AT.r],
      [AT.r, AT.zr],
    ] as const) {
      const c = onPhone().press(held);
      const s = new Script().put(-3, 6, 0, -0.8);
      const play = (seconds: number): void => {
        for (let i = 0; i < seconds * 60; i++) {
          const m = c.frame();
          s.run(DT, { main: m.main, dumpLeft: m.dumpLeft, dumpRight: m.dumpRight });
        }
      };
      play(2);
      c.press(other);
      play(0.1);
      c.press(other, 0);
      play(1.5);
      expect([s.saw('dump'), s.saw('toss'), s.state.player.load]).toEqual([1, 0, 0]);
      expect(s.state.events.find((e) => e.type === 'dump')).toMatchObject({ side: 1 });
      c.press(held, 0);
      play(1);
      expect(s.saw('toss')).toBe(0);
    }
  });

  it('says so when it drops out, with no button left stuck down', () => {
    const c = onPc().press(AT.zr);
    c.axes[1] = -1;
    expect(c.frame().main).toBe(true);
    const { raw } = c;
    c.raw = null;
    const gone = c.frame();
    expect(c.calls.lost).toBe(1);
    expect(gone).toMatchObject({ main: false, moveX: 0, moveZ: 0 });
    c.frame();
    expect(c.calls.lost).toBe(1);
    // Back, with the trigger still squeezed: it has to be let go and pressed again to count.
    c.raw = raw;
    expect(c.frame().main).toBe(false);
    c.press(AT.zr, 0).frame();
    expect(c.press(AT.zr).frame().main).toBe(true);
  });

  it('asks browsers that refuse, and carries on without', () => {
    const pad = new Pad(data, {}, { used: () => undefined, lost: () => undefined }, () => {
      throw new Error('SecurityError');
    });
    pad.poll(DT);
    expect(pad.report().status).toBe('blocked');
    expect(pad.read(DT, { aiming: false, signing: false, picks: [] }).main).toBe(false);
  });

  it('can give a job to another button, and remembers it for that controller', () => {
    const c = onPhone();
    c.press(AT.up).frame();
    c.press(AT.up, 0).frame();
    c.pad.learn = (b) => {
      c.pad.bind('shovel', b);
    };
    c.press(AT.left);
    expect(c.frame().grab).toBe(false);
    expect(c.pad.binds().shovel).toEqual([AT.left]);
    // The job that button had gets one of the old ones, so there's still a way into the car.
    expect(c.pad.binds().grab).toEqual([AT.zr]);
    c.press(AT.left, 0).frame();
    expect(c.press(AT.left).frame().main).toBe(true);
    expect(Object.keys(c.changes)).toHaveLength(1);
  });

  it('changes tools with left or right on the arrows, once a press', () => {
    for (const [button, way] of [
      [AT.dpadLeft, 'toolBack'],
      [AT.dpadRight, 'tool'],
    ] as const) {
      // The first press only wakes it.
      const c = onPhone().press(AT.zr);
      c.frame();
      c.press(AT.zr, 0).press(button);
      expect(c.frame()[way]).toBe(true);
      expect(c.frame()[way]).toBe(false);
    }
  });

  it('turns the pusher with the arrows while it is pushing, whichever button a phone says ZR is', () => {
    for (const [button, side] of [
      [AT.dpadLeft, 'chuteLeft'],
      [AT.dpadRight, 'chuteRight'],
    ] as const)
      for (const push of [AT.zr, AT.r]) {
        const c = onPhone().press(push);
        for (let i = 0; i < 30; i++) expect(c.frame()[side]).toBe(false);
        expect(c.press(button).frame()).toMatchObject({ main: true, [side]: true });
        expect(c.frame()).toMatchObject({ main: true, [side]: false });
      }
  });

  it('buttons changed before the brush existed still work, and nothing does two jobs', () => {
    const old = { shovel: [AT.dpadLeft], second: [AT.zl], grab: [AT.left], swap: [AT.top] };
    const binds = fillBinds({ ...old, menu: [AT.plus] });
    expect(binds).toMatchObject(old);
    expect(binds.tool).toEqual([AT.dpadRight]);
    expect(binds.source).toEqual([AT.down]);
    expect(fillBinds()).toEqual(DEFAULT_BINDS);
    // A save from when a job could lose its last button.
    expect(fillBinds({ shovel: [AT.zr], grab: [], swap: [AT.top] }).grab).toEqual([AT.left]);
  });

  it('jumps with the bottom button for as long as it is held, and drifts with it at the wheel', () => {
    const p = onPc().press(AT.bottom);
    expect(p.frame()).toMatchObject({ jump: true, slide: true, main: false, grab: false });
    expect(p.frame().jump).toBe(true);
    expect(p.press(AT.bottom, 0).frame().jump).toBe(false);
    // The one beside it only ever drifts.
    expect(p.press(AT.right).frame()).toMatchObject({ jump: false, slide: true });
    p.press(AT.right, 0).frame();
    // Still down when everything's let go of for them, it has to come up first.
    p.press(AT.bottom).frame();
    p.pad.release();
    expect(p.frame().jump).toBe(false);
    p.press(AT.bottom, 0).frame();
    expect(p.press(AT.bottom).frame().jump).toBe(true);
  });

  it('goes through the GPS with down on the arrows, or the garage door by it, and brings up the clipboard with up', () => {
    const p = onPc();
    // The first press only says that there's a controller.
    p.press(AT.left).frame();
    p.press(AT.left, 0).frame();
    expect(p.press(AT.down).frame()).toMatchObject({ gps: true, opener: true, board: false });
    expect(p.frame().gps).toBe(false);
    p.press(AT.down, 0).frame();
    expect(p.press(AT.up).frame()).toMatchObject({ gps: false, opener: false, board: true });
    p.press(AT.up, 0).frame();
    // Given a job of its own, it's that and nothing else.
    p.pad.bind('board', AT.down);
    expect(p.press(AT.down).frame()).toMatchObject({ gps: false, board: true });
  });

  it('has the map on minus, and leaves alone whatever somebody had set up before that', () => {
    const p = onPc();
    p.press(AT.left).frame();
    p.press(AT.left, 0).frame();
    p.pad.navs();
    p.press(AT.minus).frame();
    expect(p.pad.navs()).toEqual(['map']);
    // All of theirs were saved along with the one they changed.
    const theirs = {
      ...{ shovel: [AT.zr, AT.r], second: [AT.zl, AT.l], jump: [AT.right], grab: [AT.left] },
      ...{ swap: [AT.top], tool: [AT.dpadLeft, AT.dpadRight], source: [AT.up, AT.down] },
      ...{ board: [AT.minus], report: [AT.stickR], menu: [AT.plus] },
    };
    expect(fillBinds(theirs)).toEqual({ ...theirs, map: [] });
    // Giving the map that one still leaves something for the clipboard.
    const next = fillBinds(rebind(fillBinds(theirs), 'map', AT.minus));
    expect(next).toMatchObject({ map: [AT.minus], board: [AT.up], source: [AT.down] });
  });

  it('finds jumping a button on one somebody had already set up their own way', () => {
    const old = { ...DEFAULT_BINDS, board: [AT.bottom] } as Partial<typeof DEFAULT_BINDS>;
    delete old.jump;
    expect(fillBinds(old).jump).toEqual([AT.right]);
    // With both taken, they can still give it one.
    expect(fillBinds({ ...old, source: [AT.right] }).jump).toEqual([]);
    const p = onPc();
    p.press(AT.left).frame();
    p.press(AT.left, 0).frame();
    p.pad.bind('jump', AT.stickL);
    expect(p.press(AT.stickL).frame().jump).toBe(true);
    expect(p.pad.slides()).toEqual([AT.bottom, AT.right, AT.stickL]);
  });

  it('X goes back to the last tool and Y goes on to the next, and the button test says which is which', () => {
    for (const b of [AT.top, AT.left]) {
      const c = onPhone();
      const s = new Script().put(1.5, 3);
      c.press(AT.right).frame();
      c.press(AT.right, 0).press(b);
      for (let i = 0; i < 20; i++) {
        const { grab, swap } = c.frame();
        s.run(DT, { grab, swap });
      }
      expect(s.state.player.shovel).toBe('pusher');
      expect(s.saw('putDown')).toBe(0);
    }
    const c = onPhone();
    c.press(AT.zr).frame();
    const job = (id: string) => c.pad.jobs().find((j) => j.id === id);
    expect(job('swap')).toMatchObject({ buttons: [AT.top] });
    expect(job('tool')).toMatchObject({ buttons: [AT.dpadLeft, AT.dpadRight] });
    // It's what gets them in and out of the car, so it has to be there to change.
    expect(job('grab')).toMatchObject({ buttons: [AT.left] });
    // Given another button, that one does it, and the old one doesn't. Y still gets them into the car.
    c.pad.bind('swap', AT.bottom);
    expect(job('swap')?.buttons).toEqual([AT.bottom]);
    expect(c.pad.binds().grab).toEqual([AT.left]);
  });

  it('works a card over the yard, wherever they are, and leaves them the rest of it', () => {
    const c = onPhone();
    c.press(AT.l).frame();
    c.press(AT.l, 0).frame();
    c.pad.navs();
    c.pad.card = true;
    // Walking off is only walking off.
    c.axes[0] = 1;
    c.press(AT.zr);
    const m = c.frame();
    expect(m.main).toBe(true);
    expect(m.moveX).toBeGreaterThan(0.5);
    expect(c.pad.navs()).toEqual([]);
    // The arrows and both answers are for the card, and nothing they usually do.
    for (const [button, nav] of [
      [AT.dpadRight, 'right'],
      [AT.dpadLeft, 'left'],
      [AT.right, 'yes'],
      [AT.bottom, 'no'],
    ] as const) {
      c.press(button);
      const { tool, toolBack, jump, slide, dumpLeft, dumpRight } = c.frame();
      expect([tool, toolBack, jump, slide, dumpLeft, dumpRight]).not.toContain(true);
      expect(c.pad.navs(), nav).toEqual([nav]);
      if (button !== AT.bottom) c.press(button, 0).frame();
    }
    // The one that sent it away doesn't jump as well, until it's pressed again.
    c.pad.card = false;
    for (let i = 0; i < 5; i++) expect(c.frame().jump).toBe(false);
    c.press(AT.bottom, 0).frame();
    expect(c.press(AT.bottom).frame().jump).toBe(true);
  });

  it('answers a card with a button that has a job in the yard, and one that was down goes on with it', () => {
    const c = onPc();
    c.press(AT.l).frame();
    c.press(AT.l, 0).frame();
    c.pad.bind('shovel', AT.right);
    c.press(AT.right);
    expect(c.frame().main).toBe(true);
    c.pad.navs();
    c.pad.card = true;
    for (let i = 0; i < 5; i++) expect(c.frame().main).toBe(true);
    expect(c.pad.navs()).toEqual([]);
    c.press(AT.right, 0).frame();
    expect(c.press(AT.right).frame().main).toBe(false);
    expect(c.pad.navs()).toEqual(['yes']);
  });

  it('works menus: one step a push, then repeats, with yes and no where the maker puts them', () => {
    const c = onPc();
    c.frame();
    c.press(AT.down);
    for (let i = 0; i < 10; i++) c.frame();
    expect(c.pad.navs()).toEqual(['down']);
    for (let i = 0; i < 40; i++) c.frame();
    expect(c.pad.navs().length).toBeGreaterThan(1);
    c.press(AT.down, 0).press(AT.right).frame();
    expect(c.pad.navs()).toEqual(['yes']);
    const x = new Pretend('Xbox Wireless Controller', 'standard');
    // The first press only wakes it, as browsers have it.
    x.press(AT.l).frame();
    x.press(AT.l, 0).frame();
    x.press(AT.right).frame();
    expect(x.pad.navs()).toEqual(['no']);
  });

  it('is left alone until someone touches it, whatever its triggers and sensors rest at', () => {
    const c = new Pretend('Some Pad', '', 11, 6);
    c.axes[2] = -1;
    for (let i = 0; i < 60; i++) c.frame();
    expect(c.calls.used).toBe(0);
    const motion = new Pretend('Pro Controller IMU', '', 0, 6);
    for (let i = 0; i < 60; i++) {
      motion.axes[0] = Math.sin(i);
      motion.frame();
    }
    expect(motion.calls.used).toBe(0);
  });

  it('knows both sticks pressed in together, once, and leaves the driving alone', () => {
    for (const make of [onPc, onPhone]) {
      const c = make();
      c.press(AT.zr);
      c.axes[0] = -0.7;
      c.frame();
      c.press(AT.stickL);
      expect(c.frame().gas).toBe(1);
      expect(c.pad.pinched()).toBe(false);
      c.press(AT.stickR);
      const { gas, moveX, slide, second, grab } = c.frame();
      expect([gas, slide, second, grab]).toEqual([1, false, false, false]);
      expect(moveX).toBeLessThan(-0.5);
      expect(c.pad.pinched()).toBe(true);
      c.frame();
      expect(c.pad.pinched()).toBe(false);
      c.press(AT.stickR, 0).frame();
      c.press(AT.stickR).frame();
      expect(c.pad.pinched()).toBe(true);
      expect(c.pad.navs()).toEqual(expect.not.arrayContaining(['yes', 'no', 'menu']));
    }
  });

  it('asks for a report when the right stick is held in, and never on a knock', () => {
    const { holdS } = data.logs.report;
    for (const make of [onPc, onPhone]) {
      const c = make();
      c.press(AT.zr).frame();
      c.press(AT.zr, 0).press(AT.stickR).frame();
      expect(c.pad.asked()).toBe('down');
      for (let s = 0; s < holdS / 2; s += DT) c.frame();
      expect(c.pad.asked()).toBeNull();
      c.press(AT.stickR, 0).frame();
      expect(c.pad.asked()).toBe('dropped');
      c.press(AT.stickR).frame();
      expect(c.pad.asked()).toBe('down');
      for (let s = 0; s < holdS + DT; s += DT) c.frame();
      expect(c.pad.asked()).toBe('held');
      // Once, however long it stays in.
      for (let s = 0; s < holdS * 3; s += DT) c.frame();
      expect(c.pad.asked()).toBeNull();
    }
  });

  it('never takes both sticks for a report, whichever goes in first', () => {
    for (const [first, then] of [
      [AT.stickL, AT.stickR],
      [AT.stickR, AT.stickL],
    ] as const) {
      const c = onPhone();
      c.press(AT.zr).frame();
      c.press(first).frame();
      c.pad.asked();
      c.press(then);
      const heard = [];
      for (let i = 0; i < 90; i++) {
        c.frame();
        heard.push(c.pad.asked());
      }
      expect(heard).not.toContain('held');
      expect(c.pad.pinched()).toBe(true);
    }
  });

  it('can have the report on another button, which then does nothing else', () => {
    const c = onPhone();
    c.press(AT.zr).frame();
    c.pad.bind('report', AT.l);
    expect(c.pad.jobs().find((j) => j.id === 'report')?.buttons).toEqual([AT.l]);
    expect(c.pad.sides().left).not.toContain(AT.l);
    c.press(AT.stickR).frame();
    expect(c.pad.asked()).toBeNull();
    c.press(AT.l).frame();
    expect(c.pad.asked()).toBe('down');
  });

  it('turns a page with the shoulder buttons, once for a trigger that a phone tells twice', () => {
    const c = onPhone();
    c.press(AT.l).frame();
    c.press(AT.l, 0).frame();
    c.pad.navs();
    c.press(AT.r).press(AT.zr).frame();
    c.press(AT.r, 0).frame();
    expect(c.pad.navs()).toEqual(['on']);
    c.press(AT.zr, 0).frame();
    c.press(AT.zl).frame();
    // The other one after it, with that still held, is the same press come late.
    c.press(AT.l).frame();
    expect(c.pad.navs()).toEqual(['back']);
  });

  it('says what a button does already, and puts them all back to how they were', () => {
    const c = onPhone();
    c.press(AT.zr).frame();
    expect(c.pad.changed).toBe(false);
    const was = c.pad.binds();
    expect(jobOf(was, AT.top, 'jump')).toBe('swap');
    expect(jobOf(was, AT.bottom, 'jump')).toBeNull();
    expect(jobOf(was, AT.stickL, 'jump')).toBeNull();
    // What it says would happen is what does.
    const next = rebind(was, 'jump', AT.top);
    expect(next).toMatchObject({ jump: [AT.top], swap: [AT.bottom] });
    c.pad.bind('jump', AT.top);
    expect(c.pad.binds()).toEqual(next);
    expect(c.pad.changed).toBe(true);
    // It's the same record that's saved, so it's gone from there as well.
    c.pad.putBack();
    expect(c.pad.binds()).toEqual(was);
    expect(c.pad.changed).toBe(false);
    expect(Object.values(c.changes)).toEqual([{}]);
  });

  it('never leaves a job without a button, whichever they change', () => {
    for (const { id } of ACTIONS)
      for (let b = 0; b <= AT.dpadRight; b++) {
        const next = rebind(DEFAULT_BINDS, id, b);
        expect(next[id]).toEqual([b]);
        const all = Object.values(next);
        expect(all.every((has) => has.length > 0)).toBe(true);
        expect(new Set(all.flat()).size).toBe(all.flat().length);
      }
  });

  it('calls buttons what is printed on them', () => {
    expect(brandOf('Pro Controller (Vendor: 057e Product: 2009)')).toBe('nintendo');
    expect(brandOf('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
    expect(brandOf('Wireless Controller (STANDARD GAMEPAD Vendor: 054c)')).toBe('playstation');
    expect(buttonName('nintendo', AT.right)).toBe('A');
    expect(buttonName('xbox', AT.right)).toBe('B');
    expect(buttonName('nintendo', AT.zr)).toBe('ZR');
  });

  it('finds the arrows wherever a browser hides them', () => {
    const c = new Pretend('x', '', 14, 10);
    const arrows = (v: number): number[] => {
      c.axes[9] = v;
      return buttonsOf(c.raw as RawPad).slice(AT.up, AT.dpadRight + 1);
    };
    expect(arrows(-1)).toEqual([1, 0, 0, 0]);
    expect(arrows(-1 + 4 / 3.5)).toEqual([0, 1, 0, 0]);
    expect(arrows(9 / 7)).toEqual([0, 0, 0, 0]);
    expect(arrows(0)).toEqual([0, 0, 0, 0]);
  });
});

it('draws a button the way it looks', () => {
  const minus = buttonName('nintendo', AT.minus);
  expect([minus, 'ZL', 'View', 'T'].map(capFor)).toEqual(['\u2212', 'ZL', 'View', 'T']);
});

describe('sticks', () => {
  it('learn where they rest and how far they reach', () => {
    const s = new Stick(0.8);
    for (let i = 0; i < 60; i++) s.read(0.08, -0.05, DT, 0.12);
    expect(s.read(0.08, -0.05, DT, 0.12)).toEqual({ x: 0, y: 0 });
    // One that only gets to 0.78 still counts as all the way over.
    expect(Math.hypot(...Object.values(s.read(0.08, -0.83, DT, 0.12)))).toBeCloseTo(1, 1);
    s.read(0.08, -1, DT, 0.12);
    expect(-s.read(0.08, -0.5, DT, 0.12).y).toBeLessThan(0.5);
  });

  it('walk dead straight when pushed nearly straight, and turn smoothly past that', () => {
    const at = (deg: number): number => {
      const a = (deg * Math.PI) / 180;
      const m = walk(Math.sin(a), -Math.cos(a), data.controls);
      return (Math.atan2(m.moveX, m.moveZ) * 180) / Math.PI;
    };
    expect(at(6)).toBeCloseTo(0, 6);
    expect(at(45)).toBeCloseTo(45, 4);
    expect(at(84)).toBeCloseTo(90, 4);
    let last = at(0);
    for (let d = 1; d <= 90; d++) {
      expect(at(d) - last).toBeLessThan(1.6);
      expect(at(d)).toBeGreaterThanOrEqual(last - 1e-9);
      last = at(d);
    }
  });
});
