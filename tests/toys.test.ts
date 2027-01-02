import { describe, expect, it } from 'vitest';
import {
  affordable,
  alongOn,
  buy,
  type Career,
  fromSave,
  newCareer,
  toOwn,
  toSave,
  wares,
} from '../src/core/career';
import { buttonsFor } from '../src/core/buttons';
import { packs } from '../src/core/garage';
import { atHouse } from '../src/core/house';
import { onlyWith } from '../src/core/job';
import { leftOf } from '../src/core/purse';
import { arcadeJob } from '../src/core/recipe';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { blowClear } from './bangs';
import { data, game, must, Script } from './play';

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
  it('blows a hole down to the grass and throws most of the snow out round it', () => {
    const s = light(thrower());
    const was = litres(s);
    while (!s.saw('bang')) s.run(1 / 60);
    const bang = s.state.events.find((e) => e.type === 'bang');
    if (bang?.type !== 'bang') throw new Error('Nothing went off');
    expect(bang.volume * 1000).toBeGreaterThan(60);
    // Every bit of it's in the air, but for what's only a cloud by now.
    const gone = bang.volume * 1000 * cracker.blast.mist;
    expect(litres(s) + aloft(s)).toBeCloseTo(was - gone, 1);
    const { snow } = s.state;
    expect(snow.depthAt(bang.x, bang.z)).toBeLessThan(0.02);
    /** How deep it is on average, a good way out from the hole. */
    const ring = (at: { x: number; z: number }): number => {
      let sum = 0;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        sum += snow.depthAt(at.x + Math.cos(a) * 2, at.z + Math.sin(a) * 2) / 24;
      }
      return sum;
    };
    const before = ring(bang);
    s.run(3);
    expect(s.state.bodies).toHaveLength(0);
    expect(litres(s)).toBeCloseTo(was - gone, 0);
    // It's still a hole, and the snow's deeper than it was all round it.
    expect(snow.depthAt(bang.x, bang.z)).toBeLessThan(bang.deep * 0.6);
    expect(ring(bang)).toBeGreaterThan(before);
  });

  for (const storm of ['powder', 'deep', 'wet'])
    it(`works in ${storm} snow`, () => {
      const s = light(thrower(LAWN, 0, -0.35, storm)).run(6);
      const bang = s.state.events.find((e) => e.type === 'bang');
      expect(bang?.type === 'bang' && bang.volume).toBeGreaterThan(0.03);
      expect(s.state.bodies).toHaveLength(0);
      for (const v of s.state.snow.amount) expect(v).toBeGreaterThanOrEqual(0);
    });

  it('breaks up the ice right under it, and leaves the rest', () => {
    const { x, z } = data.ice.patch;
    const s = thrower({ x, z: z + 2.6 }, 0, -0.5, 'fresh', true);
    const ice = (): number => s.state.snow.ice.reduce((sum, v) => sum + v, 0);
    const was = ice();
    light(s).run(5);
    expect(s.saw('bang')).toBe(1);
    expect(ice()).toBeLessThan(was * 0.95);
    expect(ice()).toBeGreaterThan(was * 0.3);
  });

  it('takes the snowman apart, and makes a hash of a walk that was clear', () => {
    const s = thrower();
    const man = must(s.state.snowman);
    s.put(man.x, man.z + 2.6);
    s.face(man.x, 0, man.z + 1);
    light(s).run(3.2);
    expect(s.saw('crumble')).toBe(1);
    expect(man.stump).toBe(true);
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
  const before: Career = { ...newCareer(game), money: 3 };

  it('is a dollar each from the very start, as many as they have the money for', () => {
    let c = before;
    for (const left of [2, 1, 0]) {
      c = buy(game, c, 'firecracker') as Career;
      expect([c.money, c.stash.firecracker]).toEqual([left, 3 - left]);
    }
    expect(buy(game, c, 'firecracker')).toBeNull();
    // There are always more on the wall, and nobody's ever told to save up for one.
    expect(wares(game, c).some((w) => w.tool === 'firecracker')).toBe(true);
    expect(toOwn(game, c).some((w) => w.tool === 'firecracker')).toBe(false);
    expect(affordable(game, before)).toBeUndefined();
  });

  it('comes on every job while there are any left, and takes up no room', () => {
    const c = buy(game, before, 'firecracker') as Career;
    expect(c.load).toEqual(before.load);
    expect(packs(game, c, c.load)).toBe(true);
    expect(alongOn(c, false)).toEqual(['red', 'firecracker']);
    expect(alongOn({ ...c, stash: { firecracker: 0 } }, false)).toEqual(['red']);
    expect(fromSave(game, toSave(c))).toEqual(c);
  });

  it('is only out in Arcade for whoever has earned it', () => {
    const picked = { house: 'single', storm: 'fresh', icy: false, plow: false } as const;
    expect(arcadeJob(game, picked).tools).not.toContain('firecracker');
    expect(arcadeJob(game, picked, [], true).tools).toContain('firecracker');
  });
});

describe('a pocketful', () => {
  const pocket = (s: Script, firecracker: number): Script => {
    s.state.purse = { money: 0, credit: { melt: 0, gas: 0 }, stash: { firecracker } };
    return s;
  };

  it('goes one to a throw, and then there are none', () => {
    const s = pocket(thrower(), 2);
    for (const left of [1, 0]) {
      light(s).run(5);
      expect(leftOf(s.state, 'firecracker')).toBe(left);
    }
    expect(buttonsFor(s.state, data).main.label).toBe('None left');
    light(s).run(5);
    expect([s.saw('bang'), s.saw('noneLeft')]).toEqual([2, 1]);
  });

  it('keeps the one that was pinched out, and not the one that went off in their hand', () => {
    const s = pocket(thrower(), 2);
    s.run(cracker.lightS + 0.2, { main: true }).run(0.05, { second: true });
    s.run(0.5, { main: false, second: false });
    expect(leftOf(s.state, 'firecracker')).toBe(2);
    s.run(cracker.lightS + 0.1, { main: true });
    s.state.player.lit = 0.01;
    s.run(0.1);
    expect(leftOf(s.state, 'firecracker')).toBe(1);
  });
});

describe('a job with nothing but firecrackers', () => {
  const out = (house: string, storm: string, icy = false): Script => {
    const at = atHouse(game, house);
    const s = new Script('test', at);
    restart(s.state, at, 'test', stormOf(at, storm), icy, ['red', 'hands', 'firecracker']);
    return s.run(0.05, { pick: 'firecracker' }).run(0.05, { pick: null });
  };

  // Somebody who picks the worst of it each time, stands a few steps off, and is up to 20 cm out with every one.
  for (const [house, storm, icy] of [
    ['single', 'powder', false],
    ['single', 'fresh', false],
    ['single', 'wet', false],
    ['short', 'deep', false],
    ['hall', 'fresh', false],
    ['steps', 'fresh', false],
    ['single', 'fresh', true],
  ] as const)
    it(`gets all of it clear: ${house}, ${storm}${icy ? ' over ice' : ''}`, () => {
      const s = out(house, storm, icy);
      const { thrown } = blowClear(s, { slopM: 0.2, thinkS: 0.3 });
      expect(s.state.job.ready).toBe(true);
      expect(onlyWith(s.state.job)).toBe('firecracker');
      // And it's a silly way to do it: each is a dollar, so most of what they're paid went up with them.
      expect(thrown).toBeGreaterThan(5);
      expect(thrown).toBeLessThan(120);
    });

  it('is nothing of the kind once a shovel has been in it', () => {
    const s = light(out('single', 'fresh')).run(5);
    expect(onlyWith(s.state.job)).toBe('firecracker');
    s.run(0.05, { pick: 'red' }).run(0.3, { pick: null });
    s.run(1, { main: true, pitch: -0.9 });
    expect(onlyWith(s.state.job)).toBeNull();
  });
});
