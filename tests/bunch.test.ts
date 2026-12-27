import { describe, expect, it } from 'vitest';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import type { StormId } from '../src/data';
import { data, Script } from './play';
import { brushCar, clearWalk } from './walker';

const morning = (id: StormId, seed = 'test'): Script => {
  const s = new Script(seed);
  restart(s.state, data, seed, stormOf(data, id));
  return s;
};

/** Pushes the red shovel in for a moment, and says how high the snow stands just ahead of it. */
const pushIn = (id: StormId): { pile: number; ran: number; s: Script } => {
  const s = morning(id).put(-3, 7, 0, -0.75);
  const { snow, player: p } = s.state;
  const lying = snow.heightAt(-3, 4.5);
  s.run(0.36, { main: true });
  let pile = 0;
  const from = p.scoop.reach;
  s.run(0.14);
  for (const on of [0.08, 0.12, 0.16])
    pile = Math.max(pile, snow.heightAt(p.digAt.x, p.digAt.z - on));
  return { pile: pile - lying, ran: p.scoop.reach - from, s };
};

describe('snow that pushes back', () => {
  it('bunches up ahead of the red shovel, and hardly at all in powder', () => {
    expect(pushIn('fresh').pile).toBeGreaterThan(0.025);
    expect(pushIn('deep').pile).toBeGreaterThan(0.025);
    expect(pushIn('powder').pile).toBeLessThan(pushIn('fresh').pile);
  });

  it('slows the push more the heavier the snow is', () => {
    const [powder, fresh, wet] = (['powder', 'fresh', 'wet'] as const).map((id) => pushIn(id).ran);
    expect(powder).toBeGreaterThan(fresh as number);
    expect(fresh).toBeGreaterThan((wet as number) * 1.2);
  });

  it('still fills on one press, and none of the snow goes missing', () => {
    const s = morning('fresh').put(-3, 7, 0, -0.75);
    const { snow, player: p } = s.state;
    const all = (): number =>
      snow.amount.reduce((sum, h) => sum + h, 0) * snow.cell * snow.cell + p.load;
    const before = all();
    s.run(2.2, { main: true });
    expect(p.load / data.tools.shovels.red.liftM3).toBeGreaterThan(0.9);
    expect(all()).toBeCloseTo(before, 3);
  });

  it('the walk takes about as long as it did before', () => {
    // Without it, the same people took 4:39 and 5:23 on average.
    const quick = clearWalk(morning('fresh', 'a'), { turnS: 0.4, thinkS: 0.2, slopM: 0.05 });
    expect(quick.seconds).toBeGreaterThan(190);
    expect(quick.seconds).toBeLessThan(330);
  }, 20000);

  it('comes off the car in big slabs when wet, and in puffs when powdery', () => {
    const lumps = (id: StormId): number => {
      const s = morning(id).tap('toolBack');
      const { shape } = s.state.car;
      s.put(shape.x - shape.halfW - data.car.standoffM - 0.03, shape.z, Math.PI / 2);
      brushCar(s, 40);
      const shed = s.state.events.flatMap((e) => (e.type === 'shed' ? [e.volume] : []));
      return shed.reduce((sum, v) => sum + v, 0) / shed.length;
    };
    expect(lumps('wet')).toBeGreaterThan(lumps('powder') * 1.6);
  }, 20000);
});

describe('filling the red shovel', () => {
  const full = data.tools.shovels.red.liftM3;

  it('starts from next to nothing and grows, with no sudden half load', () => {
    const s = morning('fresh', 'fill').give('red').put(-3, 4, 0, -0.86);
    const p = s.state.player;
    s.input.main = true;
    let last = 0;
    let most = 0;
    let first = 0;
    for (let i = 0; i < 90 && p.act.kind !== 'lift'; i++) {
      s.run(1 / 60);
      if (!first) first = p.load;
      if (p.act.kind === 'dig') most = Math.max(most, p.load - last);
      last = p.load;
    }
    expect(first).toBeLessThan(full * 0.03);
    expect(most).toBeLessThan(full * 0.08);
    expect(last).toBeGreaterThan(full * 0.9);
  });

  it('a quick tap picks up a little, and none of the snow goes missing', () => {
    const s = morning('fresh', 'tap').give('red').put(-3, 4, 0, -0.86);
    const { snow, player: p } = s.state;
    const all = snow.total();
    s.run(0.1, { main: true });
    let most = 0;
    for (let i = 0; i < 120; i++) {
      s.run(1 / 60, { main: false });
      most = Math.max(most, p.load);
    }
    s.run(2);
    expect(most).toBeGreaterThan(full * 0.05);
    expect(most).toBeLessThan(full * 0.3);
    expect(snow.total()).toBeCloseTo(all, 3);
  });

  /** Shovels along a line with bare ground on one side of it, so only part of the blade catches snow. */
  const along = (caught: number, yaw = 0) => {
    const s = morning('fresh', 'side').give('red').put(-3, 4, yaw, -0.86);
    const { snow, player: p } = s.state;
    const w = data.tools.shovels.red.bladeW;
    // From here on over, toward the right for a catch on the left.
    const from = Math.sign(-caught) * (Math.abs(caught) - 0.5) * w;
    const way = Math.sign(-caught);
    if (caught) snow.wipe({ x: p.x + Math.cos(yaw) * (from + way), z: p.z, w: 2, d: 8 });
    const all = snow.total();
    s.run(0.6, { main: true });
    // Some is still on its way up the blade, or about to roll off it.
    const held = p.load + p.scoop.spill + (p.scoop.entry ?? 0);
    return { p, share: p.load / full, lost: all - snow.total() - held };
  };

  it('lies on the side of the blade that caught it, whichever way they face', () => {
    const [left, right, back] = [along(-0.3), along(0.3), along(-0.3, Math.PI)];
    expect(left.share).toBeGreaterThan(0.05);
    expect(left.p.lean).toBeLessThan(-0.5);
    expect(right.p.lean).toBeGreaterThan(0.5);
    expect(back.p.lean).toBeLessThan(-0.5);
    for (const one of [left, right, back]) expect(one.lost).toBeCloseTo(0, 6);
  });

  it('lies in the middle when the whole blade catches it, and nearer it the more of it does', () => {
    const even = along(0);
    expect(Math.abs(even.p.lean)).toBeLessThan(0.08);
    expect(Math.abs(along(-0.6).p.lean)).toBeLessThan(Math.abs(along(-0.3).p.lean));
  });
});
