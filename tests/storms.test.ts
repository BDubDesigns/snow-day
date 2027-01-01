import { describe, expect, it } from 'vitest';
import { tossReach } from '../src/core/aim';
import { SnowField } from '../src/core/snowField';
import { restart } from '../src/core/state';
import { isStorm, stormOf } from '../src/core/storm';
import type { StormId } from '../src/data';
import { data, Script } from './play';
import { clearWalk } from './walker';

const under = (id: StormId, seed = 'test'): Script => {
  const s = new Script();
  restart(s.state, data, seed, stormOf(data, id));
  return s;
};
const ids = data.storms.map((s) => s.id);

/** Throws one full load at the lawn, and says how high it lies and how much of it landed. */
function pile(id: StormId): { high: number; landed: number } {
  const s = under(id);
  const { snow, player } = s.state;
  snow.amount.fill(0);
  s.put(1.5, 6.4).face(1.5, 0, 4);
  player.load = 0.04;
  s.run(1 / 60, { main: false }).run(3);
  return { high: snow.amount.reduce((a, b) => Math.max(a, b)), landed: snow.total() / 0.04 };
}

describe('storms', () => {
  it('the first is the snow the game has always had, and an unknown one falls back to it', () => {
    expect(stormOf(data, 'hail')).toBe(data.storms[0]);
    expect(isStorm(data, 'hail')).toBe(false);
    expect(Object.keys(data.storms[0].snow)).toHaveLength(0);
    expect(new SnowField(data).storm.id).toBe('fresh');
  });

  it('starting over keeps the storm unless they pick another', () => {
    const s = under('deep');
    const deep = s.state.snow.heightAt(1, 3);
    restart(s.state, data, 'test');
    expect(s.state.snow.heightAt(1, 3)).toBe(deep);
    restart(s.state, data, 'test', stormOf(data, 'fresh'));
    expect(s.state.snow.heightAt(1, 3)).toBeLessThan(deep * 0.6);
  });

  it('powder runs out flat and some blows away; wet snow stands up in lumps and all of it lands', () => {
    const powder = pile('powder');
    const fresh = pile('fresh');
    const wet = pile('wet');
    expect(powder.high).toBeLessThan(fresh.high * 0.8);
    expect(wet.high).toBeGreaterThan(fresh.high * 1.1);
    expect(fresh.landed).toBeCloseTo(1, 2);
    expect(wet.landed).toBeCloseTo(1, 2);
    expect(powder.landed).toBeLessThan(0.85);
  });

  it('powder flies farthest and wet snow drops short', () => {
    const [fresh, powder, wet] = (['fresh', 'powder', 'wet'] as const).map((id) =>
      tossReach(under(id).state, data),
    ) as [number, number, number];
    expect(powder).toBeGreaterThan(fresh);
    expect(wet).toBeLessThan(fresh);
  });

  it.each(ids)(
    'a person can clear the walk after %s',
    (id) => {
      // Where each scoop happens to land is worth a minute either way, so it's six people, and how long they take between them.
      const people = ['a', 'b', 'c', 'd', 'e', 'f'];
      let seconds = 0;
      for (const who of people) {
        const s = under(id, who);
        const pace = { turnS: 0.55, thinkS: 0.5, slopM: 0.12, early: 0.15 };
        seconds += clearWalk(s, pace, 900, who).seconds / people.length;
        expect(s.sign().state.job.done).toBe(true);
      }
      // Powder is the quick one and deep snow the long one, and neither is a chore.
      expect(seconds).toBeGreaterThan(id === 'deep' ? 420 : 180);
      expect(seconds).toBeLessThan(id === 'deep' ? 720 : 480);
    },
    60_000,
  );
});
