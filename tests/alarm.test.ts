import { describe, expect, it } from 'vitest';
import { type Alarm, buzzes, hasRung, newAlarm, stepAlarm } from '../src/core/alarm';
import { game as data } from './play';

const { beforeS, buzz, upS } = data.opening;
/** So many seconds of it, and how many times it started buzzing. */
function wait(alarm: Alarm, s: number): number {
  let bursts = 0;
  for (let t = 0; t < s; t += 1 / 60) if (stepAlarm(alarm, data, 1 / 60).starts) bursts++;
  return bursts;
}

describe('the alarm', () => {
  it('rings at six and not before, in bursts, for as long as nobody shuts it off', () => {
    const alarm = newAlarm();
    expect(wait(alarm, beforeS - 0.1)).toBe(0);
    expect(hasRung(alarm, data)).toBe(false);
    expect(wait(alarm, 0.2)).toBe(1);
    expect(buzzes(alarm, data)).toBe(true);
    expect(wait(alarm, (buzz.onS + buzz.offS) * 40)).toBe(40);
    expect(stepAlarm(alarm, data, 1 / 60).up).toBe(false);
  });

  it('stops at one press, and then they get up', () => {
    // Beating it to it counts too.
    for (const s of [1, beforeS + 1]) {
      const alarm = newAlarm();
      wait(alarm, s);
      alarm.off = true;
      expect(buzzes(alarm, data)).toBe(false);
      expect(wait(alarm, upS - 0.1)).toBe(0);
      expect(stepAlarm(alarm, data, 0).up).toBe(false);
      wait(alarm, 0.2);
      expect(stepAlarm(alarm, data, 0).up).toBe(true);
    }
  });
});
