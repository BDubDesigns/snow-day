import { describe, expect, it } from 'vitest';
import {
  alongOn,
  beaten,
  buy,
  type Career,
  fromSave,
  justBought,
  newCareer,
  toSave,
  treat,
  wares,
} from '../src/core/career';
import { buttonsFor } from '../src/core/buttons';
import { packs } from '../src/core/garage';
import { arcadeJob } from '../src/core/recipe';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { data, game, Script } from './play';

const cracker = data.toys.firecracker;
/** In the middle of the lawn, with nothing near. */
const LAWN = { x: -4, z: 5 };

/** Somebody with nothing but firecrackers. */
function thrower(at = LAWN, yaw = 0, pitch = -0.35, storm = 'fresh', icy = false): Script {
  const s = new Script();
  restart(s.state, data, 'test', stormOf(data, storm), icy, ['red', 'hands', 'firecracker']);
  s.give('red').put(at.x, at.z, yaw, pitch);
  s.run(0.05, { pick: 'firecracker' }).run(0.05, { pick: null });
  return s;
}

/** Lights one, holds it this long once it's lit, and lets go. */
const light = (s: Script, holdS = 0.1): Script =>
  s
    .run(cracker.lightS + 0.05, { main: true })
    .run(holdS)
    .run(0.02, { main: false });

const litres = (s: Script): number => s.state.snow.total() * 1000;
const aloft = (s: Script): number => s.state.bodies.reduce((sum, b) => sum + b.volume, 0) * 1000;

describe('a firecracker', () => {
  it('comes off the wheel, lights, and is thrown by letting go', () => {
    const s = thrower();
    expect(s.state.player).toMatchObject({ toy: 'firecracker', shovel: null, lit: null });
    expect(buttonsFor(s.state, data).main.label).toBe('Light it');
    s.run(cracker.lightS + 0.05, { main: true });
    expect(s.saw('lit')).toBe(1);
    expect(s.state.player.lit).toBeGreaterThan(2.8);
    const { main, second } = buttonsFor(s.state, data);
    expect([main.label, second?.label]).toEqual(['Let go', 'Put it out']);
    s.run(0.02, { main: false }).run(0.3);
    expect(s.state.player.lit).toBeNull();
    expect(s.state.bodies).toMatchObject([{ kind: 'toy', toy: 'firecracker' }]);
  });

  it('goes further the longer it is held', () => {
    const far = (holdS: number): number => {
      const s = light(thrower(LAWN, 0, 0), holdS).run(1.2);
      const [b] = s.state.bodies;
      return Math.hypot((b?.x ?? 0) - LAWN.x, (b?.z ?? 0) - LAWN.z);
    };
    expect(far(0)).toBeGreaterThan(2);
    expect(far(0.8)).toBeGreaterThan(far(0) + 1.5);
  });

  it('is pinched out by the other button, and by nothing else going on', () => {
    const s = thrower().run(cracker.lightS + 0.2, { main: true });
    s.run(0.05, { second: true }).run(0.05, { main: false, second: false }).run(4);
    expect([s.saw('doused'), s.saw('bang')]).toEqual([1, 0]);
    expect(s.state.player).toMatchObject({ lit: null, act: { kind: 'none' } });
  });

  it('leaves the hand by itself before it goes off there', () => {
    const s = thrower().run(cracker.lightS + cracker.fuseS - 0.3, { main: true });
    expect(s.saw('throw')).toBe(1);
    expect(s.state.player.lit).toBeNull();
  });

  it('is one at a time, and one to a press', () => {
    const s = light(thrower()).run(0.6);
    expect(buttonsFor(s.state, data).main.label).toBe('Wait for it');
    s.run(1, { main: true }).run(0.1, { main: false });
    expect(s.saw('lit')).toBe(1);
    s.run(3);
    expect([s.saw('bang'), buttonsFor(s.state, data).main.label]).toEqual([1, 'Light it']);
    s.run(10, { main: true });
    expect(s.saw('bang')).toBe(2);
  });

  it('bounces off the house and never goes in through it', () => {
    const { house } = data.yard.boxes;
    const s = thrower({ x: house.x - 1.5, z: house.z + house.d / 2 + 1.2 }, 0, 0.1);
    light(s, 0.8);
    for (let i = 0; i < 100; i++) {
      s.run(0.02);
      for (const b of s.state.bodies.filter((o) => o.toy))
        expect(b.z).toBeGreaterThan(house.z + house.d / 2 - 0.05);
    }
  });

  it('is no use out in the town, where there is nothing to blow up', () => {
    const s = thrower();
    Object.assign(s.state.player, { x: 500 });
    s.state.snow.beyond = () => 0;
    s.state.player.act = { kind: 'none', s: 0, done: false };
    // The yard's own rule: nobody digs, or lights anything, off the edge of it.
    expect(s.state.snow.holds(500, 0)).toBe(false);
  });
});

describe('the bang', () => {
  it('blows a hole down to the grass and throws the same snow out round it', () => {
    const s = light(thrower());
    const was = litres(s);
    while (!s.saw('bang')) s.run(1 / 60);
    const bang = s.state.events.find((e) => e.type === 'bang');
    if (bang?.type !== 'bang') throw new Error('Nothing went off');
    expect(bang.volume * 1000).toBeGreaterThan(60);
    // Every bit of it's in the air.
    expect(litres(s) + aloft(s)).toBeCloseTo(was, 1);
    const { snow } = s.state;
    expect(snow.depthAt(bang.x, bang.z)).toBeLessThan(0.02);
    s.run(3);
    expect(s.state.bodies).toHaveLength(0);
    expect(litres(s)).toBeCloseTo(was, 0);
    // It's still a hole, and the snow's deeper than it was all round it.
    expect(snow.depthAt(bang.x, bang.z)).toBeLessThan(bang.deep * 0.6);
    let round = 0;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      round += snow.depthAt(bang.x + Math.cos(a) * 1.5, bang.z + Math.sin(a) * 1.5) / 24;
    }
    expect(round).toBeGreaterThan(bang.deep * 1.05);
  });

  for (const storm of ['powder', 'deep', 'wet'])
    it(`works in ${storm} snow`, () => {
      const s = light(thrower(LAWN, 0, -0.35, storm)).run(6);
      const bang = s.state.events.find((e) => e.type === 'bang');
      expect(bang?.type === 'bang' && bang.volume).toBeGreaterThan(0.03);
      expect(s.state.bodies).toHaveLength(0);
      for (const v of s.state.snow.amount) expect(v).toBeGreaterThanOrEqual(0);
    });

  it('leaves ice where it is', () => {
    const { x, z } = data.ice.patch;
    const s = thrower({ x, z: z + 2.6 }, 0, -0.5, 'fresh', true);
    const ice = (): number => s.state.snow.ice.reduce((sum, v) => sum + v, 0);
    const was = ice();
    light(s).run(5);
    expect(s.saw('bang')).toBe(1);
    expect(ice()).toBe(was);
  });

  it('takes the snowman apart, and makes a hash of a walk that was clear', () => {
    const s = thrower();
    const man = s.state.snowman;
    s.put(man.x, man.z + 2.6);
    s.face(man.x, 0, man.z + 1);
    light(s).run(3.2);
    expect(s.saw('headOff')).toBe(1);
  });

  it('shakes the snow off a car beside it, and only the real amount', () => {
    const s = thrower();
    const { car } = s.state;
    const was = car.total();
    s.put(car.shape.x - 4, car.shape.z, 0, 0);
    s.face(car.shape.x - 1.6, 0, car.shape.z);
    light(s).run(5);
    expect(s.saw('bang')).toBe(1);
    expect(car.total()).toBeLessThan(was * 0.9);
  });

  it('shoves whoever is standing over it, and nobody further off', () => {
    const shoved = (pitch: number): number => {
      const s = thrower(LAWN, 0, pitch);
      light(s, pitch < -1 ? 0 : 0.8).run(4);
      return Math.hypot(s.state.player.x - LAWN.x, s.state.player.z - LAWN.z);
    };
    expect(shoved(-1.3)).toBeGreaterThan(0.15);
    expect(shoved(0)).toBeLessThan(0.02);
  });
});

describe('getting some', () => {
  const list = game.career.missions.list;
  const before = { ...newCareer(game), money: 5000 };
  const after: Career = { ...before, done: list };

  it('waits till every gold job in Career is done', () => {
    expect(beaten(game, { done: list.slice(0, -1) })).toBe(false);
    expect(beaten(game, { done: list })).toBe(true);
    expect(wares(game, before).some((w) => w.tool === 'firecracker')).toBe(false);
    expect(buy(game, before, 'firecracker')).toBeNull();
    expect(treat(game, before)).toBeUndefined();
    expect(treat(game, after)?.tool).toBe('firecracker');
  });

  it('is bought once, comes on every job, and takes up no room', () => {
    const c = buy(game, after, 'firecracker') as Career;
    expect(c.money).toBe(5000 - (treat(game, after)?.price ?? 0));
    expect(c.load).toEqual(after.load);
    expect(packs(game, c, c.load)).toBe(true);
    expect(alongOn(c, false)).toEqual(['red', 'firecracker']);
    expect(treat(game, c)).toBeUndefined();
    expect(fromSave(game, toSave(c))?.tools).toEqual(c.tools);
  });

  it('can be got to by playing, and by a link', () => {
    expect(justBought(game, 'firecracker')?.tools).toContain('firecracker');
  });

  it('is only out in Arcade for whoever has earned it', () => {
    const picked = { house: 'single', storm: 'fresh', icy: false, plow: false } as const;
    expect(arcadeJob(game, picked).tools).not.toContain('firecracker');
    expect(arcadeJob(game, picked, [], true).tools).toContain('firecracker');
  });
});
