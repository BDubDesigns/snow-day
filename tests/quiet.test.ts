import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events';
import { HINTS, Hints, KEPT, type Label, Labels, type Learned, RingTimer } from '../src/view/quiet';
import { data } from './play';

const t = data.look.screen;
const DT = 1 / 60;
const lift: GameEvent = { type: 'lift', volume: 0.02, tool: 'red' };
const toss: GameEvent = { type: 'toss', volume: 0.02, gentle: 0 };
const land: GameEvent = { type: 'land', volume: 0.02, broken: 0, packed: 0, x: 0, y: 0, z: 0 };
const say = (id: string) => HINTS.find((h) => h.id === id)?.say;

describe('the progress ring', () => {
  /** Runs a while, and says whether it was up at the end. */
  const wait = (
    r: RingTimer,
    s: number,
    share: number,
    done = false,
    finishing = false,
  ): boolean => {
    let up = false;
    for (let i = 0; i < s / DT; i++) up = r.update(share, done, finishing, DT);
    return up;
  };

  it('shows while the walk is getting clearer, then goes', () => {
    const r = new RingTimer(t);
    expect(wait(r, 5, 0)).toBe(false);
    expect(wait(r, 0.1, 0.05)).toBe(true);
    expect(wait(r, t.ringS + 0.5, 0.05)).toBe(false);
    // Snow thrown back on the walk is worth seeing too.
    expect(wait(r, 0.1, 0.03)).toBe(true);
  });

  it('stays for the last stretch and the finish card, then goes', () => {
    const r = new RingTimer(t);
    expect(wait(r, 60, 0.91)).toBe(true);
    expect(wait(r, 60, 1, true, true)).toBe(true);
    expect(wait(r, t.ringS + 0.5, 1, true)).toBe(false);
  });
});

describe('hints', () => {
  const start = (seen: string[] = []) => {
    let saves = 0;
    const hints = new Hints(t, seen, () => saves++);
    const wait = (s: number, awake = true, kept = false) => {
      let last = null as ReturnType<Hints['update']>;
      for (let i = 0; i < s / DT; i++) last = hints.update(kept, awake, DT);
      return last;
    };
    return { hints, seen, wait, saves: () => saves };
  };

  it('stays till it is done or hidden, and never comes back after that', () => {
    const { hints, seen, wait, saves } = start();
    expect(wait(60, false)).toBe(say('fill'));
    expect(wait(300)).toBe(say('fill'));
    expect(seen).toEqual([]);
    hints.dismiss();
    expect(wait(1)).toBeNull();
    expect(seen).toEqual(['fill']);
    expect(saves()).toBe(1);
    expect(start(seen).wait(1)).toBeNull();
  });

  it('says how to clear steps for as long as there are some below them, and then the usual', () => {
    const { hints, seen, wait } = start();
    expect(wait(1)).toBe(say('fill'));
    hints.onSteps = true;
    expect(wait(1)).toBe('On steps, start at the top and push down');
    // That's nothing to do with any of the others.
    hints.dismiss();
    hints.react(land);
    expect(wait(1)).toBe(say('stakes'));
    hints.onSteps = false;
    expect(wait(1)).toBe(say('stakes'));
    expect(seen).toEqual(['fill']);
  });

  it('takes turns when there is more than one, and none of them is lost', () => {
    const { hints, seen, wait } = start();
    wait(0.5);
    hints.react(land);
    expect(wait(t.hintS - 1)).toBe(say('fill'));
    expect(wait(1)).toBe(say('stakes'));
    expect(wait(t.hintS)).toBe(say('fill'));
    expect(seen).toEqual([]);
  });

  it('leaves out what Career is teaching some other way', () => {
    const { hints, wait } = start();
    hints.taught = ['fill', 'throw'];
    expect(wait(1)).toBeNull();
    hints.react(lift);
    expect(wait(1)).toBeNull();
    hints.react(toss);
    expect(wait(1)).toBe(say('dump'));
  });

  it('leaves when they do it, or wave it away', () => {
    const { hints, wait } = start();
    wait(0.5);
    hints.react(lift);
    expect(wait(0.1)).toBe(say('throw'));
    hints.dismiss();
    expect(wait(0.1)).toBeNull();
    hints.react(lift);
    expect(wait(0.1)).toBeNull();
  });

  it('skips what they already know', () => {
    const { hints, wait } = start();
    wait(0.5);
    hints.react(lift);
    hints.react(toss);
    // On to the next thing: tipping one out beside them.
    expect(wait(0.1)).toBe(say('dump'));
    hints.react({ type: 'dump', volume: 0.02, tool: 'red', side: -1 });
    expect(wait(0.1)).toBeNull();
  });

  it('says what to do about a kept load every time, and that can be waved away too', () => {
    const { hints, wait } = start(HINTS.map((h) => h.id));
    expect(wait(0.1, true, true)).toBe(KEPT);
    hints.dismiss();
    expect(wait(1, true, true)).toBeNull();
    wait(0.1);
    expect(wait(120, true, true)).toBe(KEPT);
  });
});

describe('button labels', () => {
  const shovel: Label = { press: 'ZR', does: 'Shovel' };
  const letGo: Label = { press: 'ZR', does: 'Let go' };
  const press = (l: Labels, label: Label, times: number): void => {
    for (let i = 0; i < times; i++) {
      l.update([label], [true], DT);
      l.update([label], [false], DT);
    }
  };

  it('are not learned from one long frame, with a yard still loading', () => {
    const labels = new Labels(t, {}, () => undefined);
    for (let i = 0; i < 5; i++) labels.update([shovel], [false], t.labelS);
    expect(labels.known(shovel)).toBe(false);
    for (let s = 0; s < t.labelS; s += DT) labels.update([shovel], [false], DT);
    expect(labels.known(shovel)).toBe(true);
  });

  it('go once used a few times, and a new job for the button shows again', () => {
    const learned: Learned = {};
    const labels = new Labels(t, learned, () => undefined);
    press(labels, shovel, t.labelUses - 1);
    expect(labels.known(shovel)).toBe(false);
    press(labels, shovel, 1);
    expect(labels.known(shovel)).toBe(true);
    expect(labels.known(letGo)).toBe(false);
    expect(labels.known({ press: 'R', does: 'Shovel' })).toBe(false);
    // And they stay learned on the next visit.
    expect(new Labels(t, learned, () => undefined).known(shovel)).toBe(true);
  });

  it('count one long hold once, and letting go when that is the job', () => {
    const labels = new Labels(t, {}, () => undefined);
    for (let i = 0; i < 60; i++) labels.update([shovel], [true], DT);
    for (let i = 0; i < t.labelUses - 1; i++) press(labels, shovel, 1);
    expect(labels.known(shovel)).toBe(false);
    for (let i = 0; i < t.labelUses; i++) {
      labels.update([letGo], [true], DT);
      labels.update([letGo], [false], DT);
    }
    expect(labels.known(letGo)).toBe(true);
  });

  it("don't sit there forever for a button nobody presses", () => {
    const labels = new Labels(t, {}, () => undefined);
    const down: Label = { press: 'Y', does: 'Put shovel down' };
    for (let i = 0; i < (t.labelS + 1) / DT; i++) labels.update([null, null, down], [], DT);
    expect(labels.known(down)).toBe(true);
  });
});

describe('hints about one tool', () => {
  it('wait until that tool is in hand', () => {
    const hints = new Hints(data.look.screen, [], () => undefined);
    expect(hints.update(false, true, 0.1)).toBe(say('fill'));
    hints.react({ type: 'tool', to: 'pusher', by: 'wheel', of: 5 });
    expect(hints.update(false, true, 0.1)).toBe(say('lane'));
    hints.react({ type: 'tool', to: 'red', by: 'wheel', of: 5 });
    expect(hints.update(false, true, 0.1)).toBe(say('fill'));
  });

  it('about driving are for the wheel, and the rest for on foot', () => {
    const hints = new Hints(data.look.screen, ['fill'], () => undefined);
    const now = () => hints.update(false, true, 0.1);
    hints.react({ type: 'gotIn', is: 'car' });
    hints.driving = true;
    expect(now()).toBe(say('drive'));
    // Off to the next job, without ever getting out.
    hints.driving = false;
    expect(now()).toBeNull();
    hints.react({ type: 'toss' } as Parameters<Hints['react']>[0]);
    expect(now()).toBe(say('dump'));
    hints.driving = true;
    expect(now()).toBe(say('drive'));
  });

  it('about the trampoline come up as they get on it, and what was up before waits its turn', () => {
    const hints = new Hints(data.look.screen, [], () => undefined);
    const now = () => hints.update(false, true, 0.1);
    expect(now()).toBe(say('fill'));
    hints.react({ type: 'onMat', clear: 0, springs: false });
    expect(now()).toBe(say('mat'));
    hints.react({ type: 'onMat', clear: 0.8, springs: true });
    expect(now()).toBe(say('bounce'));
    const at = { x: 0, y: 0, z: 0, speed: 4, volume: 0 };
    hints.react({ type: 'bounce', ...at, times: 4, muffled: false });
    expect(now()).toBe(say('fill'));
  });

  it('says there is a wheel once they go through a lot of tools one at a time, and not to someone who found it', () => {
    const hear = (by: 'step' | 'wheel', of: number): string | null => {
      const hints = new Hints(data.look.screen, ['fill'], () => undefined);
      hints.react({ type: 'tool', to: 'hands', by, of });
      hints.react({ type: 'tool', to: 'red', by: 'step', of });
      const up = hints.update(false, true, 0.1);
      return up && typeof up !== 'string' ? up.pad : up;
    };
    expect(hear('step', 7)).toBe('Hold {tool} to pick from all your tools');
    expect(hear('step', 2)).toBeNull();
    expect(hear('wheel', 7)).toBeNull();
  });
});
