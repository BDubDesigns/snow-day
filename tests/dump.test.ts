import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import type { ShovelId, StormId } from '../src/data';
import { data, Script } from './play';
import { clearWalk } from './walker';

const { dump, shovels } = data.tools;
const TICK = 1 / 60;

/** Standing in the lawn, facing the house, with a load up and its button still held. */
function loaded(id: ShovelId = 'red', storm: StormId = 'fresh', yaw = 0): Script {
  const s = new Script();
  restart(s.state, data, 'test', stormOf(data, storm));
  s.give(id).put(1.5, 3, yaw, -0.8).run(1, { main: true });
  for (let i = 0; i < 90 && s.state.player.act.kind !== 'none'; i++) s.run(TICK);
  expect(s.state.player.load).toBeGreaterThan(0.005);
  return s.run(TICK, { yaw, pitch: -0.4 });
}
const press = (s: Script, way: 'left' | 'right'): Script =>
  s
    .run(TICK, { [way === 'left' ? 'dumpLeft' : 'dumpRight']: true })
    .run(TICK, { dumpLeft: false, dumpRight: false });

describe('tipping a load out to one side', () => {
  const ways = (['red', 'steel'] as const).flatMap((id) =>
    (['left', 'right'] as const).flatMap((way) =>
      [0, 1.2, Math.PI].map((yaw) => [id, way, yaw] as const),
    ),
  );
  it.each(ways)('the %s one lands it on their %s, facing %f', (id, way, yaw) => {
    const s = loaded(id, 'fresh', yaw);
    const total = s.state.snow.total();
    const { load, x, z } = s.state.player;
    press(s, way).run(1.6);
    expect(s.saw('dump')).toBe(1);
    expect(s.saw('toss')).toBe(0);
    expect(s.state.player.load).toBe(0);
    const lands = s.state.events.filter((e) => e.type === 'land');
    expect(lands.length).toBeGreaterThan(2);
    // How far to their right it came down.
    const across = lands.map((e) => (e.x - x) * Math.cos(yaw) + (e.z - z) * Math.sin(yaw));
    for (const m of across) {
      expect(way === 'left' ? -m : m).toBeGreaterThan(shovels[id].bladeW / 2);
      expect(Math.abs(m)).toBeLessThan(2);
    }
    // Every bit of it is still in the yard.
    expect(s.state.snow.total() - total).toBeCloseTo(load, 2);
  });

  it('is offered only with a load up on a shovel that scoops', () => {
    const s = new Script().give('red').put(1.5, 3, 0, -0.8);
    expect(buttonsFor(s.state, data).tip).toBe(false);
    expect(buttonsFor(loaded().state, data).tip).toBe(true);
    s.give('pusher').run(1, { main: true, moveZ: 1 });
    expect(buttonsFor(s.state, data).tip).toBe(false);
    press(s, 'left').run(1);
    expect(s.saw('dump')).toBe(0);
  });

  it('asked for while the blade is still filling, it happens once the load is up', () => {
    const s = new Script().give('red').put(1.5, 3, 0, -0.8).run(0.35, { main: true });
    expect(s.state.player.act.kind).toBe('dig');
    press(s, 'right').run(2);
    expect(s.saw('lift')).toBe(1);
    expect(s.saw('dump')).toBe(1);
    expect(s.state.player.load).toBe(0);
  });

  it('one press tips one load, and holding on afterwards does nothing more', () => {
    const s = loaded().run(3, { dumpLeft: true });
    expect(s.saw('dump')).toBe(1);
    expect(s.saw('stab')).toBe(1);
    expect(s.state.player.act.kind).toBe('none');
    // Let go and press again: straight into the next scoop.
    s.run(0.1, { main: false, dumpLeft: false }).run(1, { main: true, pitch: -0.8, moveZ: 0.6 });
    expect(s.saw('stab')).toBe(2);
  });

  it('letting go after it has tipped throws nothing', () => {
    const s = press(loaded(), 'left')
      .run(dump.tipS + 0.05)
      .run(1, { main: false });
    expect(s.saw('dump')).toBe(1);
    expect(s.saw('toss')).toBe(0);
  });

  it('without it, letting go throws just as it always has', () => {
    const s = loaded().run(1.5, { main: false });
    expect(s.saw('toss')).toBe(1);
    expect(s.saw('dump')).toBe(0);
  });

  it('never doubles as anything else the button does, chopping ice included', () => {
    for (const also of ['second', 'grab', 'swap', 'tool', 'toolBack'] as const) {
      const s = loaded('steel');
      s.run(1.5, { dumpLeft: true, [also]: true });
      expect(s.saw('dump')).toBe(1);
      expect(s.state.player.shovel).toBe('steel');
      expect(s.saw('chop')).toBe(0);
    }
  });

  it('chops ice with an empty blade, and never with the press that tipped a load', () => {
    const { patch } = data.ice;
    const s = new Script();
    restart(s.state, data, 'test', s.state.snow.storm, true);
    const { snow, player: p } = s.state;
    const ice = snow.ice.slice();
    snow.wipe({ x: patch.x, z: patch.z, w: 1.3, d: patch.d + 0.8 });
    snow.ice.set(ice);
    s.give('steel')
      .put(patch.x, patch.z + 1.2, 0, -0.85)
      .run(0.1);
    expect(buttonsFor(s.state, data).second?.label).toBe('Chop');
    // Given a load to hold over the bare ice, with ZL and L both the button for it.
    p.load = 0.01;
    p.mainSpent = true;
    s.run(1.5, { main: true, second: true, dumpLeft: true });
    expect(s.saw('dump')).toBe(1);
    expect(s.saw('chop')).toBe(0);
    s.run(0.2, { main: false, second: false, dumpLeft: false });
    s.run(0.6, { second: true, dumpLeft: true });
    expect(s.saw('dump')).toBe(1);
    expect(s.saw('chop')).toBe(1);
  });

  it('gets a load up over a deep bank beside them, with none of it lost', () => {
    const s = loaded('steel', 'deep');
    const { load } = s.state.player;
    const total = s.state.snow.total();
    press(s, 'left').run(1.6);
    expect(s.state.snow.total() - total).toBeCloseTo(load, 2);
  });
});

describe('the red shovel stays the weakest', () => {
  it('beside steel it holds less and bites narrower', () => {
    const { red, steel } = shovels;
    expect(red.liftM3).toBeLessThan(steel.liftM3);
    expect(red.bladeW).toBeLessThan(steel.bladeW);
  });

  it.each([false, true])(
    'is far slower than steel over a whole walk (tipping: %s)',
    (tips) => {
      const time = (id: ShovelId): number =>
        clearWalk(new Script().give(id), { turnS: 0.4, thinkS: 0.2, dump: tips }).seconds;
      expect(time('red')).toBeGreaterThan(time('steel') * 1.4);
    },
    30000,
  );
});
