import { afterEach, describe, expect, it, vi } from 'vitest';
import { Scrawl } from '../src/view/clipboard/scrawl';
import type { Stroke } from '../src/view/clipboard/pencil';
import { type ControlParts, Touch } from '../src/view/input/touch';
import { game as data } from './play';

const [W, H] = [844, 390];

/** As much of something on a page as these need, with no page. */
function part(): HTMLElement {
  const classes = new Set<string>();
  return Object.assign(new EventTarget(), {
    clientWidth: W,
    clientHeight: H,
    hidden: false,
    style: {},
    setPointerCapture: () => undefined,
    classList: {
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
      toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c: string) => classes.has(c),
    },
  }) as unknown as HTMLElement;
}

const finger = (el: HTMLElement, type: string, x: number, y: number, id = 1): void => {
  el.dispatchEvent(
    Object.assign(new Event(type, { cancelable: true }), {
      pointerType: 'touch',
      pointerId: id,
      clientX: x,
      clientY: y,
    }),
  );
};

const names = 'stage main second grab source opener gps tool jump left right board stick knob';

describe('walking on glass', () => {
  const held = (signing: boolean) => ({ aiming: false, signing, picks: [] });
  const fresh = (): { touch: Touch; stage: HTMLElement; stick: HTMLElement } => {
    const parts = Object.fromEntries(names.split(' ').map((n) => [n, part()])) as unknown;
    const { stage, stick } = parts as ControlParts;
    const none = (): void => undefined;
    return { touch: new Touch(data, parts as ControlParts, () => false, none, none), stage, stick };
  };

  it('stops for as long as there is a line to sign on, and starts again after', () => {
    const { touch, stage, stick } = fresh();
    finger(stage, 'pointerdown', 330, 280);
    finger(stage, 'pointermove', 330, 200);
    expect(touch.read(0.016, held(false)).moveZ).toBeGreaterThan(0.5);
    // The clipboard comes up to sign with the thumb still down.
    const signing = touch.read(0.016, held(true));
    expect([signing.moveX, signing.moveZ]).toEqual([0, 0]);
    expect(stick.classList.contains('on')).toBe(false);
    finger(stage, 'pointerup', 330, 200);
    // Where the line starts on a phone held sideways is on the walking side.
    finger(stage, 'pointerdown', 330, 280, 2);
    finger(stage, 'pointermove', 420, 270, 2);
    const wrote = touch.read(0.016, held(true));
    expect([wrote.moveX, wrote.moveZ, wrote.lookX]).toEqual([0, 0, 0]);
    finger(stage, 'pointerup', 420, 270, 2);
    // Put away, the next finger there walks.
    touch.read(0.016, held(false));
    finger(stage, 'pointerdown', 150, 280, 3);
    finger(stage, 'pointermove', 150, 200, 3);
    expect(touch.read(0.016, held(false)).moveZ).toBeGreaterThan(0.5);
  });
});

describe('signing with a finger', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('works from either end of the line, and from just off it', () => {
    vi.stubGlobal('document', { createElement: part });
    const line = { x: 327, y: 250, w: 170, h: 58 };
    for (const from of [line.x - 30, line.x + 1, line.x + line.w + 30]) {
      let drawn: readonly Stroke[] | null = null;
      let signed = 0;
      const scrawl = new Scrawl({
        draw: (strokes) => (drawn = strokes),
        signed: () => signed++,
      });
      scrawl.update(line, 0.016);
      // The patch of glass goes wherever it was put.
      const at = /translate\((.+)px, (.+)px\)/.exec(scrawl.el.style.transform) ?? [];
      const box = {
        left: Number(at[1]),
        top: Number(at[2]),
        width: parseFloat(scrawl.el.style.width),
        height: parseFloat(scrawl.el.style.height),
      };
      scrawl.el.getBoundingClientRect = () => box as DOMRect;
      expect(from).toBeGreaterThan(box.left);
      expect(from).toBeLessThan(box.left + box.width);
      const way = from > line.x + 100 ? -1 : 1;
      finger(scrawl.el, 'pointerdown', from, 290);
      for (let i = 1; i <= 12; i++)
        finger(scrawl.el, 'pointermove', from + way * i * 10, 290 + (i % 2) * 12);
      finger(scrawl.el, 'pointerup', from + way * 120, 290);
      const points = (drawn as readonly Stroke[] | null)?.flat() ?? [];
      expect(points.length).toBeGreaterThan(8);
      // All of it's on the paper.
      for (const [x, y] of points) {
        expect(x).toBeGreaterThan(80);
        expect(x).toBeLessThan(760);
        expect(y).toBeGreaterThan(600);
        expect(y).toBeLessThan(880);
      }
      for (let s = 0; s < 1; s += 0.1) scrawl.update(line, 0.1);
      expect(signed).toBe(1);
    }
  });
});
