import { describe, expect, it } from 'vitest';
import { Voice } from '../src/view/voice';

/** Stands in for a number the browser glides, and counts what it's told. */
class Param {
  value = 0;
  automationRate = 'a-rate';
  sent: [string, number][] = [];
  setTargetAtTime(v: number): void {
    this.sent.push(['glide', v]);
  }
  setValueAtTime(v: number): void {
    this.sent.push(['jump', v]);
  }
  cancelScheduledValues(): void {
    this.sent = [];
  }
}

function voice(): { v: Voice; gain: Param; hz: Param; plugged: () => boolean } {
  const [gain, hz] = [new Param(), new Param()];
  let on = false;
  const node = {
    gain,
    connect: () => (on = true),
    disconnect: () => (on = false),
  };
  const filter = { frequency: hz, Q: new Param(), connect: () => undefined };
  const ctx = { createGain: () => node };
  const v = new Voice(
    ctx as unknown as AudioContext,
    {} as AudioNode,
    filter as unknown as BiquadFilterNode,
  );
  return { v, gain, hz, plugged: () => on };
}

describe('a sound that is always there', () => {
  it('is only plugged in while there is something to hear', () => {
    const { v, plugged } = voice();
    v.loud(0, 0, 0.1);
    expect(plugged()).toBe(false);
    v.loud(0.2, 1, 0.1);
    expect(plugged()).toBe(true);
    // It has to fade before it goes.
    v.loud(0, 1.5, 0.1);
    expect(plugged()).toBe(true);
    v.loud(0, 2.2, 0.1);
    expect(plugged()).toBe(false);
    v.loud(0.2, 3, 0.1);
    expect(plugged()).toBe(true);
  });

  it('sends a number once, however many frames ask for it', () => {
    const { v, gain } = voice();
    for (let i = 0; i < 100; i++) v.loud(0.2, i / 100, 0.1);
    expect(gain.sent).toEqual([
      ['jump', 0],
      ['glide', 0.2],
    ]);
    v.loud(0.3, 1.1, 0.1);
    expect(gain.sent.at(-1)).toEqual(['glide', 0.3]);
  });

  it('comes on at the pitch it was last given while nobody heard it', () => {
    const { v, hz } = voice();
    for (let i = 0; i < 50; i++) v.hz(400 + i, i / 100, 0.1);
    expect(hz.sent).toEqual([]);
    v.loud(0.2, 1, 0.1);
    expect(hz.sent).toEqual([['jump', 449]]);
  });
});
