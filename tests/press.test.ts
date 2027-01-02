import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Press } from '../src/view/press';
import { data } from './play';

const { waitS, holdS } = data.lessons;

/** As much of a button as it needs. */
class Button extends EventTarget {
  disabled = false;
  readonly names = new Set<string>();
  readonly classList = {
    add: (name: string) => this.names.add(name),
    remove: (name: string) => this.names.delete(name),
  };

  fire(type: string, change: object = {}): void {
    this.dispatchEvent(Object.assign(new Event(type), { button: 0, detail: 1, ...change }));
  }

  /** A finger, for this long (ms), and the click a browser makes of it. */
  tap(ms: number): void {
    this.fire('pointerdown');
    vi.advanceTimersByTime(ms);
    this.fire('pointerup');
    this.fire('click');
  }
}

// He had a card about the pusher go away two seconds after it could be put away, and never meant to. Nothing but a tap could
// do that, so a tap doesn't any more.
describe('putting a card away', () => {
  let button: Button;
  let closed: number;
  let press: Press;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', new EventTarget());
    button = new Button();
    closed = 0;
    press = new Press(button as unknown as HTMLButtonElement, holdS, () => closed++);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('never happens by itself', () => {
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(closed).toBe(0);
  });

  it('takes more than a tap, or any number of them', () => {
    for (let i = 0; i < 50; i++) button.tap(120);
    expect(closed).toBe(0);
    expect(button.names.has('held')).toBe(false);
  });

  it('takes one good hold', () => {
    button.tap(holdS * 1000 + 20);
    expect(closed).toBe(1);
  });

  it("doesn't press whatever was behind it when they let go", () => {
    /** Whether a click gets as far as what it's on. */
    const gets = (detail: number): boolean =>
      window.dispatchEvent(Object.assign(new Event('click', { cancelable: true }), { detail }));
    button.fire('pointerdown');
    vi.advanceTimersByTime(holdS * 1000 + 20);
    expect(closed).toBe(1);
    expect(gets(1)).toBe(false);
    // A key's or a controller's press is its own.
    expect(gets(0)).toBe(true);
    // The next finger down means it.
    window.dispatchEvent(new Event('pointerdown'));
    expect(gets(1)).toBe(true);
  });

  it("isn't done by a finger that was down since before it could be", () => {
    button.disabled = true;
    button.fire('pointerdown');
    vi.advanceTimersByTime(waitS * 1000);
    button.disabled = false;
    vi.advanceTimersByTime(5000);
    button.fire('pointerup');
    button.fire('click');
    expect(closed).toBe(0);
  });

  it('is off if the finger slides away', () => {
    button.fire('pointerdown');
    vi.advanceTimersByTime(holdS * 500);
    button.fire('pointerleave');
    vi.advanceTimersByTime(5000);
    expect(closed).toBe(0);
  });

  it('works the same for a key or a controller, and for a screen reader', () => {
    press.down();
    vi.advanceTimersByTime(holdS * 500);
    press.up();
    vi.advanceTimersByTime(5000);
    expect(closed).toBe(0);
    press.down();
    // It goes on being pressed all the while a key's down.
    press.down();
    vi.advanceTimersByTime(holdS * 1000);
    expect(closed).toBe(1);
    button.fire('click', { detail: 0 });
    expect(closed).toBe(2);
  });

  it('with no hold at all is done by any press, once for each', () => {
    press.holdS = 0;
    button.tap(80);
    expect(closed).toBe(1);
    press.down();
    press.up();
    expect(closed).toBe(2);
    expect(button.names.has('held')).toBe(false);
  });
});
