import { describe, expect, it } from 'vitest';
import { belt } from '../src/core/belt';
import { buttonsFor } from '../src/core/buttons';
import type { SnowField } from '../src/core/snowField';
import { restart } from '../src/core/state';
import { data, Script } from './play';
import { clearIce, clearWalk, saltWalk } from './walker';

const { patch } = data.ice;

/** A morning with ice under the snow, and the snow already off it if asked. */
const icy = (bare = true): Script => {
  const s = new Script();
  restart(s.state, data, 'test', s.state.snow.storm, true);
  if (bare) {
    const { snow } = s.state;
    const ice = snow.ice.slice();
    snow.wipe({ x: patch.x, z: patch.z, w: 1.3, d: patch.d + 0.8 });
    snow.ice.set(ice);
  }
  return s.put(patch.x, patch.z + 1.2, 0, -0.85);
};
const sum = (a: Float32Array): number => a.reduce((all, v) => all + v, 0);
const hold = (s: Script, tool: string): Script => {
  for (let i = 0; i < 8 && buttonsFor(s.state, data).tool?.label !== tool; i++) s.tap('tool');
  return s.tap('tool');
};
/** Chops all over the patch until the ice is gone or time runs out. Returns how long it took. */
const chopAway = (s: Script, stepM: number, maxS = 400): number => {
  const from = s.state.elapsedS;
  const { snow } = s.state;
  while (s.state.elapsedS - from < maxS) {
    let best: { x: number; z: number } | null = null;
    for (let z = patch.z + 1.5; z > patch.z - 1.5 && !best; z -= stepM)
      for (let x = patch.x - 0.7; x <= patch.x + 0.7 && !best; x += stepM)
        best = snow.iceNear(x, z, stepM * 0.7);
    if (!best) break;
    s.put(best.x, best.z + 1.15).face(best.x, 0.02, best.z);
    s.run(data.ice.chop.doneS, { second: true });
  }
  s.run(0.7, { second: false });
  return s.state.elapsedS - from;
};

describe('the icy patch', () => {
  it('is only there when they ask for it, and brings its own tools', () => {
    expect(sum(new Script().state.snow.ice)).toBe(0);
    expect(belt(new Script().state)).toEqual(['red', 'pusher', 'blower', 'hands', 'brush']);
    const s = icy(false);
    expect(sum(s.state.snow.ice)).toBeGreaterThan(10);
    expect(belt(s.state)).toEqual(['red', 'pusher', 'blower', 'steel', 'salt', 'hands', 'brush']);
    restart(s.state, data, 'test', s.state.snow.storm, false);
    expect(sum(s.state.snow.ice)).toBe(0);
  });

  it('stays put under a shovel, and the walk is not clear until it goes', () => {
    const s = icy(false);
    const was = sum(s.state.snow.ice);
    clearWalk(s, { turnS: 0.4, thinkS: 0.2 }, 330);
    expect(sum(s.state.snow.ice)).toBeCloseTo(was, 5);
    expect(s.state.job.done).toBe(false);
    expect(s.state.job.share).toBeGreaterThan(0.7);
    expect(s.saw('iceSeen')).toBe(1);
  }, 20000);

  it('counts toward the walk: bare ice is not done, and breaking it up and clearing it is', () => {
    const s = icy(false).run(0.2);
    const { snow, job } = s.state;
    const ice = snow.ice.slice();
    snow.wipe({ x: patch.x, z: patch.z, w: 3, d: 30 });
    snow.ice.set(ice);
    s.run(0.1);
    const bare = job.share;
    expect(job.ready).toBe(false);
    expect(bare).toBeGreaterThan(0.6);
    expect(bare).toBeLessThan(data.jobs[0].doneShare);
    snow.ice.set(ice.map((v, k) => (k % 2 ? 0 : v)));
    s.run(0.1);
    expect(job.share).toBeGreaterThan(bare + 0.02);
    snow.ice.fill(0);
    s.run(0.1);
    expect(job.ready).toBe(true);
  });

  it('offers a chop only with a shovel in hand and bare ice in front', () => {
    const s = icy();
    expect(buttonsFor(s.state, data).second?.label).toBe('Chop');
    expect(buttonsFor(icy(false).state, data).second).toBeNull();
    hold(s, 'Pusher');
    expect(buttonsFor(s.state, data).second).toBeNull();
  });

  it('comes up in plates under steel, and slowly in chips under the red shovel', () => {
    const steel = chopAway(hold(icy(), 'Steel'), 0.18);
    const red = chopAway(icy(), 0.12);
    expect(steel).toBeLessThan(40);
    expect(red).toBeGreaterThan(steel * 2);
    expect(red).toBeLessThan(300);
  }, 20000);

  it('chopping the same spot again runs cracks out from the hole, and then breaks more of it', () => {
    const s = hold(icy(), 'Steel').face(patch.x, 0, patch.z);
    const { snow } = s.state;
    const left = [sum(snow.ice)];
    const cracks: number[] = [];
    for (let i = 0; i < 3; i++) {
      s.run(data.ice.chop.doneS, { second: true });
      left.push(sum(snow.ice));
      cracks.push(snow.loose.filter((v) => v > 0).length);
    }
    s.run(0.1, { second: false });
    // A hole, then cracks round it, then the cracked ones come loose.
    expect(left[1]).toBeLessThan(left[0] as number);
    expect(cracks[0]).toBe(0);
    expect(left[2]).toBe(left[1]);
    expect(cracks[1]).toBeGreaterThan(5);
    expect(left[3]).toBeLessThan(left[2] as number);
  });

  it('a shovel gets under it from a hole, and brings it up a slab at a time', () => {
    const under = (tool: 'Steel' | 'red'): Script => {
      const s = tool === 'Steel' ? hold(icy(), tool) : icy();
      s.state.snow.crack(patch.x, patch.z + 0.4, 0.21);
      s.face(patch.x, 0, patch.z + 0.2);
      s.state.events.length = 0;
      return s.run(1 / 60, { main: true });
    };
    /** How long they wiggle it before the first slab comes up. */
    const first = (s: Script): number => {
      for (let i = 0; i < 540 && !s.saw('pry'); i++) s.run(1 / 60, { moveZ: 0.6 });
      const [slab] = s.state.events.filter((e) => e.type === 'pry');
      return slab?.seconds ?? Infinity;
    };
    const steel = under('Steel');
    const quick = first(steel);
    const { player: p, snow } = steel.state;
    expect(steel.saw('wiggle')).toBeGreaterThan(1);
    expect(p.broken).toBeGreaterThan(0.9);
    expect(p.load).toBeGreaterThan(0);
    const was = sum(snow.ice);
    steel.run(4);
    expect(steel.saw('pry')).toBeGreaterThan(2);
    expect(sum(snow.ice)).toBeLessThan(was * 0.95);
    // The little red one does it too. It just takes longer to work it under.
    const slow = first(under('red'));
    expect(slow).toBeLessThan(6);
    expect(slow).toBeGreaterThan(quick * 1.7);
  });

  it('solid ice stops a shovel, and with no hole in it there is no way under', () => {
    for (const z of [patch.z + 1.9, patch.z + 0.6]) {
      const s = hold(icy(), 'Steel').put(patch.x, z, 0, -0.95);
      const was = sum(s.state.snow.ice);
      s.run(2.5, { main: true, moveZ: 0.6 });
      expect(s.saw('clunk')).toBe(1);
      expect(s.saw('pry')).toBe(0);
      expect(s.state.player.act.kind).toBe('none');
      expect(sum(s.state.snow.ice)).toBe(was);
    }
  });

  it('letting go halfway under leaves it there, as loose as it had got', () => {
    const s = icy();
    const { snow } = s.state;
    snow.crack(patch.x, patch.z + 0.4, 0.21);
    s.face(patch.x, 0, patch.z + 0.2).run(1 / 60, { main: true });
    const was = sum(snow.ice);
    for (let i = 0; i < 300 && s.state.player.scoop.work.loose < 0.4; i++)
      s.run(1 / 60, { moveZ: 0.6 });
    expect(sum(snow.lift)).toBeGreaterThan(0);
    s.run(0.2, { main: false, moveZ: 0 });
    expect(sum(snow.lift)).toBe(0);
    expect(sum(snow.ice)).toBe(was);
    expect(Math.max(...snow.loose)).toBeGreaterThan(0.35);
  });

  it('comes off without salt or steel, in a lot less time than chopping all of it', () => {
    for (const [tool, chops] of [
      ['Steel', 12],
      ['red', 16],
    ] as const) {
      const s = icy();
      const { snow, job } = s.state;
      const ice = snow.ice.slice();
      snow.wipe({ x: patch.x, z: patch.z, w: 3, d: 30 });
      snow.ice.set(ice);
      if (tool === 'Steel') hold(s, tool);
      s.run(0.1);
      const from = job.share;
      const r = clearIce(s, 'pry');
      expect(from).toBeLessThan(data.jobs[0].doneShare);
      expect(job.ready).toBe(true);
      expect(r.chops).toBeLessThan(chops);
      expect(r.seconds).toBeLessThan(tool === 'Steel' ? 75 : 130);
      expect(job.saltLb).toBe(0);
    }
  }, 20000);

  it('leaves the snow on top of it to be shoveled as ever', () => {
    const s = icy(false).put(patch.x, patch.z + 1.2, 0, -0.85);
    s.run(1.5, { main: true });
    expect(s.saw('clunk') + s.saw('wiggle')).toBe(0);
    expect(s.state.player.load).toBeGreaterThan(data.tools.shovels.red.liftM3 * 0.8);
  });

  it('salt turns it to slush while they are off doing something else', () => {
    const s = hold(icy(), 'Salt');
    for (let i = 0; i < 12; i++)
      s.put(patch.x + ((i % 3) - 1) * 0.35, patch.z + 2.4 - Math.floor(i / 3) * 0.7).run(0.7, {
        main: true,
      });
    s.run(0.1, { main: false });
    const { snow } = s.state;
    const was = sum(snow.ice);
    s.put(-8, 5).run(20);
    expect(sum(snow.ice)).toBeLessThan(was * 0.75);
    expect(sum(snow.ice)).toBeGreaterThan(0);
    s.run(40);
    expect(sum(snow.ice)).toBeLessThan(was * 0.12);
    expect(s.saw('slushy')).toBe(1);
    // It's still a mess until it's shoveled off.
    expect(snow.clearShare([{ x: patch.x, z: patch.z, w: 0.6, d: 1.2 }], 0.03)).toBeLessThan(0.3);
  });

  it('salt melts plain snow too: it sinks and goes grey, and it takes pounds of the stuff', () => {
    const s = hold(icy(false), 'Salt').put(-7, 2, 0, -0.85);
    const { snow, job } = s.state;
    const spot = { x: -7, z: 0.83 };
    const deep = snow.depthAt(spot.x, spot.z);
    s.run(1, { main: true }).run(1.5, { main: false });
    const dent = snow.depthAt(spot.x, spot.z);
    expect(dent).toBeLessThan(deep - 0.015);
    expect(dent).toBeGreaterThan(deep * 0.4);
    s.run(6, { main: true }).run(4, { main: false });
    expect(snow.depthAt(spot.x, spot.z)).toBeLessThan(0.02);
    expect(job.saltLb).toBeCloseTo(7 * data.ice.salt.lbPerS, 0);
    // Off to one side, nothing's changed.
    expect(snow.depthAt(spot.x + 1, spot.z)).toBeGreaterThan(0.1);
  });

  it('salt alone can do a whole walk, for a silly amount of it', () => {
    const s = icy(false);
    const { pounds } = saltWalk(s);
    expect(s.sign().state.job.done).toBe(true);
    expect(s.state.job.started).toBe(true);
    expect(pounds).toBeGreaterThan(40);
    expect(pounds).toBeLessThan(120);
    // The ice under it went as well, and all that's left is within what counts as clear.
    expect(s.state.ice.left).toBeLessThan(0.1);
  }, 30000);

  it('slush thrown on snow sinks it, where dry snow piles up', () => {
    const { snow } = icy(false).state;
    const throwAt = (x: number, how: (f: SnowField, x: number, z: number) => void): number => {
      const before = snow.heightAt(x, 5);
      for (let i = 0; i < 4; i++) how(snow, x + Math.sin(i * 2) * 0.08, 5 + Math.cos(i * 2) * 0.08);
      for (let i = 0; i < 60; i++) snow.settle();
      return snow.heightAt(x, 5) - before;
    };
    expect(
      throwAt(-5, (f, x, z) => {
        f.add(x, z, 0.21, 0.006);
      }),
    ).toBeGreaterThan(0.03);
    expect(
      throwAt(-7, (f, x, z) => {
        f.soak(x, z, 0.21, 0.006, 1);
      }),
    ).toBeLessThan(-0.03);
  });

  it('a shovel of slush lands as slush', () => {
    const s = icy();
    const { snow, player: p } = s.state;
    for (let i = 0; i < 90; i++)
      for (const dz of [-0.8, 0, 0.8]) snow.scatter(patch.x, patch.z + dz, 0.75, 0.03, 0.05);
    s.put(-8, 5)
      .run(50)
      .put(patch.x, patch.z + 1.8, 0, -0.85);
    s.run(1.6, { main: true, moveZ: 0.8 }).run(0.1, { moveZ: 0 });
    expect(p.wet).toBeGreaterThan(0.6);
    s.run(0.6, { yaw: -1.3, pitch: -0.4 }).run(1.6, { main: false });
    expect(s.saw('soak')).toBeGreaterThan(0);
  });
});
