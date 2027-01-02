import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { burn, perDollar, type Purse } from '../src/core/purse';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { data, Script } from './play';

const purse = (money: number, gas = 0): Purse => ({ money, credit: { melt: 0, gas }, stash: {} });

/** Somebody out in the snow with this in hand, and so much to spend. */
function out(tool: 'salt' | 'blower', has: Purse | null): Script {
  const s = new Script();
  restart(s.state, data, 'test', stormOf(data, 'fresh'), true, ['red', 'salt', 'blower']);
  s.state.purse = has;
  const { x, z } = data.ice.patch;
  s.put(x, z + 2, 0, -0.7);
  return s.run(0.05, { pick: tool }).run(0.6, { pick: null });
}
const money = (s: Script): number | undefined => s.state.purse?.money;

describe('paying as they go', () => {
  it('takes a dollar just before what it buys gets used', () => {
    const s = out('salt', purse(20));
    expect(money(s)).toBe(20);
    s.run(0.4, { main: true });
    expect(money(s)).toBe(19);
    // A dollar's so many pounds, and they can see it go.
    s.run((3 * perDollar(data, 'melt')) / data.ice.salt.lbPerS);
    expect(money(s)).toBe(16);
    expect(s.saw('spent')).toBe(4);
    expect(s.state.job.saltLb).toBeLessThan(4 * perDollar(data, 'melt'));
  });

  it('charges a dollar for each half pound, one at a time, and never more than a dollar ahead', () => {
    expect(perDollar(data, 'melt')).toBe(0.5);
    const s = out('salt', purse(20)).run(0.05, { main: true });
    for (let i = 0; i < 120; i++) {
      const before = s.saw('spent');
      s.run(0.1);
      expect(s.saw('spent') - before).toBeLessThanOrEqual(1);
      const over = 20 - (money(s) ?? 0) - s.state.job.saltLb / 0.5;
      expect(over).toBeGreaterThanOrEqual(-1e-6);
      expect(over).toBeLessThanOrEqual(1);
    }
    expect(s.saw('spent')).toBeGreaterThan(3);
  });

  it('carries on with what is left of a dollar the next time', () => {
    const s = out('blower', purse(20));
    for (let i = 0; i < 8; i++) s.run(0.5, { main: true }).run(0.5, { main: false });
    expect(money(s)).toBe(19);
  });

  it('runs the gas by the clock', () => {
    const s = out('blower', purse(20)).run(60, { main: true });
    expect(20 - (money(s) ?? 0)).toBe(data.career.gasPerMin);
  });

  for (const tool of ['salt', 'blower'] as const)
    it(`stops the ${tool} when the money does, says so once a press, and leaves the shovel be`, () => {
      const s = out(tool, purse(1)).run(40, { main: true });
      expect(money(s)).toBe(0);
      expect([s.saw('spent'), s.saw('broke')]).toEqual([1, 1]);
      expect(s.state.player.act.kind).toBe('none');
      expect(buttonsFor(s.state, data).main.label).toBe('No money');
      const { saltLb, blownS } = s.state.job;
      s.run(0.1, { main: false }).run(1, { main: true }).run(0.1, { main: false });
      expect(s.saw('broke')).toBe(2);
      expect(s.state.job).toMatchObject({ saltLb, blownS });
      s.run(0.05, { pick: 'red' }).run(0.5, { pick: null, pitch: -0.9 }).run(1, { main: true });
      expect(s.saw('cut')).toBeGreaterThan(0);
    });

  it('burns the tank they have before it costs them anything', () => {
    const s = out('blower', purse(0, 2)).run(60 / data.career.gasPerMin, { main: true });
    expect([s.saw('spent'), s.saw('broke')]).toEqual([0, 0]);
    expect(s.state.purse?.credit.gas).toBeCloseTo(1);
  });

  it('costs nothing where there is no purse', () => {
    for (const tool of ['salt', 'blower'] as const) {
      const s = out(tool, null).run(5, { main: true });
      expect([s.saw('spent'), s.saw('broke')]).toEqual([0, 0]);
    }
  });

  it('never charges for more than there was', () => {
    const s = out('salt', purse(2));
    expect(burn(s.state, data, 'melt', 100)).toBe(false);
    expect(s.state.purse).toMatchObject({ money: 0 });
  });
});
