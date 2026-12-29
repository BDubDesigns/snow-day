import { describe, expect, it } from 'vitest';
import { walkLegs } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import { type GameData } from '../src/data';
import { game, Script } from './play';
import { clearLegs } from './walker';

const at = (id: string): GameData => atHouse(game, id);
/** Where the snow is, either side of a line across the yard (m of depth, summed). */
const parted = ({ state: { snow } }: Script, x: number): [west: number, east: number] => {
  const sums: [number, number] = [0, 0];
  snow.amount.forEach((h, k) => {
    sums[snow.xOf(k % snow.cols) < x ? 0 : 1] += h;
  });
  return sums;
};
/** Throws a load each way they might look, and says how much ended up west and east of a line. */
const throwWest = (id: string, x: number, z: number, line: number): [number, number] => {
  const s = new Script('yards', at(id)).give('red').put(x, z, -Math.PI / 2, 0);
  const before = parted(s, line);
  for (const pitch of [-0.6, -0.3, 0, 0.3]) {
    s.run(0.05, { pitch });
    s.state.player.load = 0.04;
    s.run(0.05, { main: true }).run(0.05, { main: false }).run(1.2);
  }
  const after = parted(s, line);
  return [after[0] - before[0], after[1] - before[1]];
};
/** Walks at a spot as long as it gets any nearer, and says how far off they end up. */
const walk = (s: Script, x: number, z: number): number => {
  const p = s.state.player;
  const off = (): number => Math.hypot(x - p.x, z - p.z);
  for (let was = Infinity; was - off() > 0.01 && off() > 0.15;) {
    was = off();
    s.face(x, 0, z).run(0.2, { moveZ: 1 });
  }
  s.run(0.3, { moveZ: 0 });
  return off();
};

describe('the hedge walk', () => {
  const [hedge] = at('short').yard.blocks;
  if (!hedge) throw new Error('no hedge');

  it('has a hedge right along one side of the walk, that nothing gets thrown over or through', () => {
    const { path } = at('short').yard;
    const gap = path.x - path.w / 2 - (hedge.x + hedge.w / 2);
    expect(gap).toBeGreaterThan(0.1);
    expect(gap).toBeLessThan(0.3);
    const [over, back] = throwWest('short', path.x, 3, hedge.x);
    expect(over).toBe(0);
    expect(back).toBeGreaterThan(1);
  });

  it('stops anybody walking through it', () => {
    const s = new Script('yards', at('short')).put(-3, 3);
    walk(s, -7, 3);
    expect(s.state.player.x).toBeGreaterThan(hedge.x + hedge.w / 2);
  });
});

describe('the side door', () => {
  const { yard } = at('side');
  const { fenceWest: fence, house } = yard.boxes;
  const [alley] = yard.legs;
  if (!fence || !alley) throw new Error('no alley');

  it('is walled in both sides, all the way down', () => {
    const [left, right] = [alley.x - alley.w / 2, alley.x + alley.w / 2];
    expect(left - (fence.x + fence.w / 2)).toBeLessThan(0.3);
    expect(house.x - house.w / 2 - right).toBeLessThan(0.3);
    expect(fence.z + fence.d / 2).toBeGreaterThan(alley.z + alley.d / 2 - 0.1);
    const [over, back] = throwWest('side', alley.x, -2, fence.x);
    expect(over).toBe(0);
    expect(back).toBeGreaterThan(1);
  });

  it('can be walked to from the street, and no further than the gate', () => {
    const s = new Script('yards', at('side'));
    walk(s, alley.x, alley.z);
    walk(s, alley.x, -9);
    const [gate] = yard.blocks;
    expect(s.state.player.z).toBeGreaterThan(gate?.z ?? 0);
    expect(s.state.player.z).toBeLessThan(alley.z - alley.d / 2 + 0.5);
  });
});

describe('round the old maple', () => {
  const { yard } = at('ring');

  it('goes both ways round to the porch', () => {
    const { boxes, path } = yard;
    const porch = boxes.porch;
    if (!porch) throw new Error('no porch');
    for (const side of [-1, 1]) {
      const s = new Script('yards', at('ring'));
      const x = side * 2.15;
      for (const [to, z] of [
        [path.x, 4.7],
        [x, 4.7],
        [x, -0.3],
        [0, -0.3],
        [0, porch.z + porch.d / 2 + 0.4],
      ] as const)
        expect(walk(s, to, z)).toBeLessThan(0.6);
    }
  });

  it('has the tree in the way of the short cut', () => {
    const s = new Script('yards', at('ring')).put(0, 4.4);
    walk(s, 0, 0);
    expect(s.state.player.z).toBeGreaterThan(2.2);
  });
});

describe.each(['short', 'side', 'ring'])('the walk at %s', (id) => {
  it('goes from the sidewalk to the house with no gaps', () => {
    const [first, ...rest] = walkLegs(at(id).yard);
    if (!first) throw new Error('no walk');
    // Or as good as: the one with a front fence starts at its gate.
    const { sidewalk } = at(id).yard;
    expect((sidewalk?.z ?? 99) - 0.65 - (first.z + first.d / 2)).toBeLessThan(1.2);
    const joined = [first];
    for (const leg of rest) {
      const near = joined.some(
        (o) =>
          Math.abs(o.x - leg.x) <= (o.w + leg.w) / 2 + 0.01 &&
          Math.abs(o.z - leg.z) <= (o.d + leg.d) / 2 + 0.01,
      );
      expect(near).toBe(true);
      joined.push(leg);
    }
  });

  it('can be finished with the red shovel, without it taking all day', () => {
    const s = new Script('snow-day', at(id));
    const { seconds } = clearLegs(s, 900);
    expect(s.sign().state.job.done).toBe(true);
    expect(seconds).toBeLessThan(700);
  }, 60_000);
});
