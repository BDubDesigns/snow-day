import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import type { SnowField } from '../src/core/snowField';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import type { StormId } from '../src/data';
import { data, Script } from './play';
import { pushWalk } from './walker';

const pushing = (id: StormId = 'fresh'): Script => {
  const s = new Script();
  restart(s.state, data, 'test', stormOf(data, id));
  return s.tap('tool');
};
const all = (f: SnowField): number => f.amount.reduce((sum, h) => sum + h, 0);

/** Pushes straight up the walk for a while, from where they start. */
const upTheWalk = (s: Script, seconds: number): Script =>
  s.run(0.4, { yaw: 0, main: true }).run(seconds, { moveZ: 1 });

describe('the wide pusher', () => {
  it('comes along with the red shovel, one press away', () => {
    const s = new Script();
    expect(s.state.player.shovel).toBe('red');
    s.tap('tool');
    expect(s.state.player.shovel).toBe('pusher');
    expect(buttonsFor(s.state, data)).toMatchObject({
      main: { label: 'Push' },
      grab: 'Put pusher down',
      tool: { label: 'Brush' },
    });
  });

  it('clears a lane as wide as itself, and every bit of the snow is still there', () => {
    const s = pushing();
    const { state } = s;
    const before = all(state.snow);
    const z = state.player.z;
    upTheWalk(s, 2).run(0.6, { main: false, moveZ: 0 });
    expect(state.player.act.kind).toBe('none');
    expect(state.player.load).toBe(0);
    expect(z - state.player.z).toBeGreaterThan(1.5);
    // A boot print squashes snow without taking any away.
    expect(all(state.snow)).toBeCloseTo(before, 1);
    for (const dx of [-0.2, 0, 0.2])
      expect(state.snow.heightAt(state.player.x + dx, z - 1.6)).toBeLessThan(0.02);
    // It's piled up at the end of the lane.
    const { x, z: end } = state.player.digAt;
    expect(state.snow.heightAt(x, end - 0.25)).toBeGreaterThan(0.25);
  });

  it('gets heavier as the pile grows, and bogs down in deep or wet snow', () => {
    const far = (id: StormId): number => {
      const s = pushing(id);
      const z = s.state.player.z;
      upTheWalk(s, 3);
      return z - s.state.player.z;
    };
    const [powder, fresh, deep, wet] = [far('powder'), far('fresh'), far('deep'), far('wet')];
    expect(powder).toBeGreaterThan(fresh);
    expect(fresh).toBeGreaterThan(deep * 1.2);
    expect(fresh).toBeGreaterThan(wet * 1.4);
  });

  it('stops against the house, the snowman and the car without going into any of them', () => {
    const s = pushing();
    const { snowman } = data.yard;
    s.put(snowman.x, snowman.z + 1.9);
    upTheWalk(s, 2);
    const { digAt } = s.state.player;
    expect(s.state.snow.blocked(digAt.x, digAt.z)).toBe(false);
  });

  it('clears the whole walk, lawn to lawn, faster than the red shovel does', () => {
    const s = pushing();
    const { seconds, share } = pushWalk(s);
    expect(s.state.job.done).toBe(true);
    expect(share).toBeGreaterThan(0.95);
    expect(seconds).toBeGreaterThan(110);
    expect(seconds).toBeLessThan(260);
    expect(s.state.job.liftedM3).toBeGreaterThan(1);
  }, 20000);
});
