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
const storms: readonly StormId[] = ['fresh', 'powder', 'wet', 'deep'];
/** Where the snow is along the walk, as one number (kg·m): it goes up as snow is pushed on ahead. */
const carried = (f: SnowField): number =>
  f.amount.reduce((sum, h, k) => sum - h * f.zOf(Math.floor(k / f.cols)), 0) *
  f.cell ** 2 *
  f.storm.kgPerM3;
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

  it.each(storms)('leaves the pile where it is when they let go and walk on, in %s snow', (id) => {
    for (const run of [false, true]) {
      const s = pushing(id);
      const { snow, player: p } = s.state;
      upTheWalk(s, 2.5).run(0.5, { run });
      const { kg } = p.shove;
      const at = carried(snow);
      s.run(3, { main: false });
      // Its back slope slides a few centimetres, and nothing carries it on.
      expect((carried(snow) - at) / kg).toBeLessThan(0.03);
    }
  });

  it.each([
    [0.3, 0.46],
    [0.6, 0.4],
    [1.5, 0.5],
  ])('pushes nothing on between taps (%f s down, %f s up)', (press, up) => {
    for (const id of storms) {
      const s = pushing(id);
      const { snow, player: p } = s.state;
      s.run(0.4, { yaw: 0, main: true }).run(0, { moveZ: 1, run: true });
      let free = 0;
      for (let t = 0; t < 8; t += press + up) {
        const z = s.run(press, { main: true }).state.player.digAt.z;
        const at = carried(snow);
        s.run(up, { main: false });
        expect(z - p.digAt.z).toBeLessThan(0.001);
        free += carried(snow) - at;
      }
      expect(free).toBeLessThan(6);
    }
  });

  /** How far one held push goes before it sticks (m), with a thumb that wavers by `sway` radians. */
  const until = (id: StormId, run: boolean, sway: number): number => {
    const s = pushing(id);
    const { player: p } = s.state;
    // Along the lawn, where there's room for a long one.
    const yaw = Math.PI / 2;
    s.put(-9, 6, yaw).run(0.4, { main: true });
    const { x } = p.digAt;
    for (let t = 0; t < 20 && !p.shove.stuck && p.digAt.x - x < 13; t += 0.05)
      s.run(0.05, { moveZ: 1, run, yaw: yaw + sway * Math.sin(1.7 * t) });
    return p.shove.stuck ? p.digAt.x - x : Infinity;
  };

  // Nobody pushes dead straight on a phone, and zigzagging to shed the pile must not go any further.
  it.each([0, 0.06, 0.12, 0.3, 0.5])(
    'sticks about as soon however much they sway (%f), so the red shovel has work to do',
    (sway) => {
      const metres: readonly [StormId, number, number][] = [
        ['wet', 1.2, 2.4],
        ['deep', 1.6, 3],
        ['fresh', 2.6, 5],
      ];
      for (const [id, least, most] of metres)
        for (const run of [false, true]) {
          const m = until(id, run, sway);
          expect(m).toBeGreaterThan(least);
          expect(m).toBeLessThan(most);
        }
      expect(until('powder', true, sway)).toBe(Infinity);
    },
    20000,
  );

  it('takes a drift for snow that fell, and not for a pile', () => {
    // The wind has laid it deeper along the front of the house.
    const s = pushing('fresh');
    const { player: p } = s.state;
    const { path } = data.yard;
    s.put(path.x - 2.2, path.z - path.d / 2 + 0.5, Math.PI / 2);
    s.run(0.4, { main: true }).run(4, { moveZ: 1 });
    // Deeper snow is heavier, but none of it counts until the blade gets there.
    expect(p.shove.wentM).toBeGreaterThan(1.1);
  });

  it.each(['wet', 'deep'] as const)(
    'gets a stuck pile going again with a narrower bite, in %s snow',
    (id) => {
      const s = pushing(id);
      const { player: p } = s.state;
      const yaw = Math.PI / 2;
      s.put(-9, 6, yaw).run(0.4, { main: true }).run(8, { moveZ: 1 });
      expect(p.shove.stuck).toBe(true);
      s.run(0.4, { main: false, moveZ: 0 }).run(0.8, { moveZ: -1 });
      s.put(p.x, p.z + 0.4, yaw).run(0.7, { moveZ: 1 });
      s.run(0.4, { main: true }).run(4, { moveZ: 1 });
      expect(p.shove.wentM).toBeGreaterThan(0.5);
    },
  );

  it.each(storms)('leaves bare ground right behind the blade, pushing hard in %s snow', (id) => {
    const s = pushing(id);
    const { snow, player: p } = s.state;
    upTheWalk(s, 0.8).run(0, { run: true });
    for (let i = 0; i < 40; i++) {
      s.run(1 / 60);
      for (const dx of [-0.2, 0, 0.2])
        for (const back of [0.06, 0.15, 0.25])
          expect(snow.heightAt(p.digAt.x + dx, p.digAt.z + back)).toBeLessThan(0.03);
    }
  });

  it('loses no snow up against the house', () => {
    const s = pushing('wet');
    const { snow } = s.state;
    const before = all(snow);
    s.put(data.yard.path.x, data.yard.path.z - data.yard.path.d / 2 + 2);
    upTheWalk(s, 5);
    expect(all(snow)).toBeCloseTo(before, 1);
  });

  it('stops against the house, the snowman and the car without going into any of them', () => {
    const s = pushing();
    const { snowman } = data.yard;
    s.put(snowman.x, snowman.z + 1.9);
    upTheWalk(s, 2);
    const { digAt } = s.state.player;
    expect(s.state.snow.blocked(digAt.x, digAt.z)).toBe(false);
  });

  it('clears the whole walk in fresh snow, pushed across it from lawn to lawn', () => {
    const s = pushing();
    const { seconds, share } = pushWalk(s, 440);
    expect(s.state.job.done).toBe(true);
    expect(share).toBeGreaterThan(0.95);
    expect(seconds).toBeGreaterThan(110);
    expect(seconds).toBeLessThan(420);
    expect(s.state.job.liftedM3).toBeGreaterThan(1);
  }, 20000);
});
