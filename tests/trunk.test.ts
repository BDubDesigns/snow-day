import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { type Career, newCareer, sleep, soldBy, stockUp, wares } from '../src/core/career';
import { leaversOn } from '../src/core/leaving';
import { letOut, townOf } from '../src/core/roam';
import { toYard } from '../src/core/town';
import { atTrunk, openTrunk } from '../src/core/trunk';
import { game, morning, Script } from './play';

// Firecrackers out of a trunk in the Plowed Inn's lot, at night, from one of the mill guys they dug out.

const toy = 'firecracker';
const inStore = (c: Career): boolean => wares(game, c).some((w) => w.tool === toy);
const worked = [{ neighbor: 'mill', percent: 100, paid: 120 }];

describe('who sells the firecrackers', () => {
  const fresh = morning(newCareer(game), { storm: 'fresh' });
  it('is the store, till the night after the mill guys are dug out', () => {
    expect(inStore(newCareer(game))).toBe(true);
    const all = game.career.missions.list;
    const before = all.slice(0, all.indexOf('mill'));
    expect(inStore({ ...fresh, done: before })).toBe(true);
    // He's at work for the rest of that day, and there's nobody else to get them from.
    const today = { ...fresh, done: [...before, 'mill'], worked };
    expect(inStore(today)).toBe(true);
    const next = sleep(game, today);
    expect(inStore(next)).toBe(false);
    expect(soldBy(game, next, toy)?.house).toBe('bar');
    // Nothing else in there goes anywhere.
    expect(wares(game, next)).toHaveLength(wares(game, today).length - 1);
  });

  it('takes a dollar for each, for as many as they can pay for', () => {
    let c: Career | null = { ...fresh, done: ['mill'], money: 3 };
    for (let i = 1; i <= 3; i++) {
      c = c && stockUp(game, c, toy);
      expect(c).toMatchObject({ money: 3 - i, stash: { [toy]: i } });
    }
    expect(c && stockUp(game, c, toy)).toBeNull();
  });
});

describe('the trunk', () => {
  const back = leaversOn(game, ['bar']);

  it('is only open after dark, and only once he is back from work', () => {
    expect(openTrunk(game, leaversOn(game), true)).toBeNull();
    expect(openTrunk(game, leaversOn(game, ['bar'], 'bar'), true)).toBeNull();
    expect(openTrunk(game, back, false)).toBeNull();
    expect(openTrunk(game, back, true)).toMatchObject({ sells: toy });
  });

  /** On foot in the town, this far from where he serves people. */
  const nearIt = (awayM: number): Script => {
    const s = new Script('trunk');
    letOut(s.state, s.data, townOf(game), back);
    const { state } = s;
    state.trunk = openTrunk(game, back, true);
    const { trunk, town } = state;
    if (!trunk || !town) throw new Error('nobody there');
    const at = {
      x: trunk.x - Math.sin(trunk.yaw) * awayM,
      z: trunk.z + Math.cos(trunk.yaw) * awayM,
    };
    Object.assign(state.player, toYard(town.place, at), { y: 0 });
    return s;
  };
  const asked = (s: Script): number =>
    s.state.events.filter((e) => e.type === 'trunk' && e.sells === toy).length;

  it('can be asked about once for each press, standing behind it', () => {
    const far = nearIt(5);
    expect(atTrunk(far.state, game)).toBeNull();
    far.run(0.2, { grab: true });
    expect(asked(far)).toBe(0);

    const s = nearIt(0.3);
    s.run(0.1);
    expect(buttonsFor(s.state, s.data).grab).toBe('For sale: firecrackers');
    s.run(0.6, { grab: true });
    expect(asked(s)).toBe(1);
    s.run(0.1, { grab: false }).run(0.1, { grab: true });
    expect(asked(s)).toBe(2);
  });

  it('is nothing to them by day', () => {
    const s = nearIt(0.3);
    s.state.trunk = null;
    s.run(0.3, { grab: true });
    expect(asked(s)).toBe(0);
    expect(buttonsFor(s.state, s.data).grab ?? '').not.toContain('For sale');
  });
});
