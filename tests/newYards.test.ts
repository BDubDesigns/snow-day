import { describe, expect, it } from 'vitest';
import { walkLegs } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import type { GameData, Hour, StormId } from '../src/data';
import { cardPicture } from '../src/view/cardPictures';
import { type Career, newCareer, offers, sleep } from '../src/core/career';
import { game, Script } from './play';
import { wayThrough } from '../src/core/trail';
import { clearDrive } from './driver';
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

describe('a way through to the henhouse', () => {
  const hens = at('hens');
  const { openM } = hens.jobs[0].trail;
  type Strip = { x: number; z: number; w: number; d: number };
  /** Straight across in front of the woodpile, and up to the door. */
  const inFront: Strip[] = [
    { x: 0.45, z: -0.9, w: 15.2, d: 0.7 },
    { x: 8.2, z: -2.6, w: 0.9, d: 3.6 },
  ];
  /** Round behind it, up by the wall of the house. */
  const behind: Strip[] = [
    { x: -2, z: -0.6, w: 10, d: 0.7 },
    { x: -0.4, z: -2.3, w: 0.7, d: 4 },
    { x: 4, z: -3.95, w: 9.4, d: 0.75 },
  ];
  const share = (s: Script): number => wayThrough(s.state.snow, hens, openM);

  it('is nothing at all till somebody digs it, whatever fell, for all the sidewalk is clear', () => {
    for (const id of ['fresh', 'powder', 'wet', 'deep'] as const) {
      const s = new Script('hens', hens);
      restart(s.state, hens, 'hens', stormOf(hens, id));
      expect(share(s)).toBe(0);
    }
  });

  it('counts whichever way they go, and more the further they get', () => {
    for (const way of [inFront, behind]) {
      const s = new Script('hens', hens);
      let was = 0;
      for (const strip of way) {
        s.state.snow.wipe(strip);
        expect(share(s)).toBeGreaterThanOrEqual(was);
        was = share(s);
      }
      expect(was).toBeGreaterThan(hens.jobs[0].doneShare);
    }
  });

  it('has to be wide enough for boots, and go all the way', () => {
    const s = new Script('hens', hens);
    for (const a of inFront) s.state.snow.wipe(a.w > a.d ? { ...a, d: 0.2 } : { ...a, w: 0.2 });
    expect(share(s)).toBeLessThan(0.5);
    const t = new Script('hens', hens);
    t.state.snow.wipe(inFront[0] as Strip);
    expect(share(t)).toBeGreaterThan(0.6);
    expect(share(t)).toBeLessThan(0.95);
  });

  it('counts a path one shovel wide wherever it lies, and not only where it lines up with something', () => {
    for (const off of [0, 0.05, 0.1, 0.15, 0.2]) {
      const s = new Script('hens', hens);
      for (const a of inFront)
        s.state.snow.wipe(
          a.w > a.d ? { ...a, z: a.z + off, d: 0.42 } : { ...a, x: a.x + off, w: 0.42 },
        );
      expect(share(s), String(off)).toBeGreaterThan(hens.jobs[0].doneShare);
    }
  });

  it("isn't made by walking up and down it", () => {
    const s = new Script('hens', hens);
    for (let n = 0; n < 4; n++) {
      walk(s.put(-7.6, -0.9), 7.9, -0.9);
      walk(s, 8.2, -4);
    }
    expect(share(s)).toBeLessThan(0.3);
  });

  it('is a line of its own on the clipboard, which goes again when it gets filled in', () => {
    const s = new Script('hens', hens);
    const line = (id: string) => s.state.job.lines.find((l) => l.id === id);
    expect(s.state.job.lines.map((l) => l.id)).toEqual(['path', 'trail']);
    for (const strip of inFront) s.state.snow.wipe(strip);
    s.run(1);
    expect(line('trail')).toMatchObject({ checked: true, percent: 100 });
    expect(s.state.job.ready).toBe(false);
    for (const leg of walkLegs(hens.yard)) s.state.snow.wipe(leg);
    s.run(1);
    expect(s.state.job.ready).toBe(true);
    // A couple of loads dumped in the middle of it.
    for (const x of [1, 1.4])
      for (let i = 0; i < 6; i++) s.state.snow.add(x, -0.9 + (i - 3) * 0.12, 0.2, 0.05);
    s.run(1);
    expect(line('trail')?.checked).toBe(false);
    expect(s.state.job.ready).toBe(false);
  });

  it('gets both done with the red shovel, in a few minutes', () => {
    const s = new Script('snow-day', hens);
    const { seconds } = clearLegs(s, 900, inFront);
    expect(s.sign().state.job.done).toBe(true);
    expect(seconds).toBeLessThan(700);
  }, 60_000);
});

describe('the Grange hall', () => {
  const { steps, boxes } = at('grange').yard;
  if (!steps || !boxes.porch) throw new Error('no steps');
  const top = boxes.porch.z + boxes.porch.d / 2 + 0.4;

  it('has steps wide enough to go along, and a rail either side that snow goes over and nobody walks through', () => {
    expect(steps.w).toBeGreaterThan(4);
    expect(steps.rails).toBe('both');
    const [over] = throwWest(
      'grange',
      steps.x - steps.w / 2 + 0.7,
      0.9,
      steps.x - steps.w / 2 - 0.1,
    );
    expect(over).toBeGreaterThan(1);
    const s = new Script('yards', at('grange')).put(steps.x, 0.9);
    walk(s, steps.x - steps.w, 0.9);
    expect(s.state.player.x).toBeGreaterThan(steps.x - steps.w / 2);
  });

  it('can be walked right up to the doors', () => {
    const s = new Script('yards', at('grange')).put(0, 8);
    expect(walk(s, 0, top)).toBeLessThan(0.3);
  });
});

describe('the double driveway', () => {
  it('is half as wide again as the other one, with the car on it, and room for one more', () => {
    const [two, one] = [at('double'), at('drive')].map((d) => d.yard.driveway);
    expect(two?.w).toBeGreaterThan((one?.w ?? 9) * 1.4);
    expect(at('double').jobs[0]).toMatchObject({ area: 'driveway', car: true });
  });

  it('gets finished with the pusher and the red shovel', () => {
    const s = new Script('snow-day', at('double'));
    restart(s.state, s.data, 'snow-day', stormOf(s.data, 'powder'), false, ['red', 'pusher']);
    clearDrive(s, { pusher: true, toRoad: false }, 900);
    expect(s.sign().state.job.done).toBe(true);
  }, 60_000);
});

describe('the woodshed and the bins', () => {
  const shed = at('shed');
  const legs = walkLegs(shed.yard);
  const line = (s: Script, id: string) => s.state.job.lines.find((l) => l.id === id);
  const clear = (s: Script, of?: string): void => {
    for (const leg of legs) if (leg.line === of) s.state.snow.wipe(leg);
    s.run(1);
  };

  it('are lines of their own on the clipboard, done in any order', () => {
    const s = new Script('yards', shed).run(1);
    expect(s.state.job.lines.map((l) => l.id)).toEqual(['path', 'shed', 'bins']);
    expect(s.state.job.share).toBe(0);
    clear(s, 'bins');
    expect(line(s, 'bins')).toMatchObject({ checked: true, percent: 100 });
    for (const id of ['path', 'shed']) expect(line(s, id)?.percent).toBeLessThan(15);
    clear(s, 'shed');
    expect(line(s, 'shed')).toMatchObject({ checked: true, percent: 100 });
    expect(line(s, 'path')?.checked).toBe(false);
    expect(s.state.job.ready).toBe(false);
    clear(s);
    expect(s.state.job.ready).toBe(true);
    expect(s.state.job.share).toBeCloseTo(1, 5);
  });

  it('count for as much of it as there is of them', () => {
    const s = new Script('yards', shed).run(1);
    clear(s, 'shed');
    const size = (of: typeof legs): number => of.reduce((sum, l) => sum + l.w * l.d, 0);
    const share = size(legs.filter((l) => l.line === 'shed')) / size(legs);
    expect(Math.abs(s.state.job.share - share)).toBeLessThan(0.1);
  });

  it('are as far along for somebody who joins half way through', () => {
    const s = new Script('yards', shed).run(1);
    const { startM3 } = s.state.job;
    clear(s, 'bins');
    const was = s.state.job.lines.map((l) => l.percent);
    // All they're told is how much there was in the whole yard.
    s.state.job.startM3 = startM3;
    for (const l of s.state.job.lines) delete l.startM3;
    s.run(1);
    s.state.job.lines.forEach((l, i) => {
      expect(Math.abs(l.percent - (was[i] ?? 0))).toBeLessThan(12);
    });
  });
});

describe('the neighbors at the three newest yards', () => {
  const { career } = game;
  const theirs = career.neighbors.filter((n) => ['grange', 'shed', 'double'].includes(n.house));

  it('each have a job card picture for every snowfall and hour', () => {
    expect(theirs).toHaveLength(3);
    for (const { house } of theirs)
      for (const storm of Object.keys(career.weather.pays) as StormId[])
        for (const hour of career.parts as Hour[])
          expect(cardPicture(house, storm, hour), `${house} ${storm} ${hour}`).toBeTruthy();
  });

  /** Who's on the board over the first so many mornings, for somebody who owns these and does nothing but sleep. */
  const seen = (
    tools: Career['tools'],
    days: number,
  ): { id: string; day: number; storm: string }[] => {
    const all: { id: string; day: number; storm: string }[] = [];
    let now: Career = { ...newCareer(game), tools, done: ['alder', 'hall', 'linden'] };
    for (; now.day <= days; now = sleep(game, now))
      for (const { neighbor } of offers(game, now))
        all.push({ id: neighbor.id, day: now.day, storm: now.storm });
    return all;
  };

  it('take their turns with everybody else, and never on a night that would drag on', () => {
    const calls = seen(['red', 'pusher'], 60);
    for (const { id, comes } of theirs) {
      const mine = calls.filter((c) => c.id === id);
      expect(mine.length, id).toBeGreaterThan(8);
      for (const { storm } of mine) expect(comes?.notAfter, id).not.toContain(storm);
    }
  });

  it("have nobody at the double driveway without a pusher, nor before they've had a chance at Mr. Linden's", () => {
    expect(seen(['red'], 60).map((c) => c.id)).not.toContain('sorrel');
    const first = seen(['red', 'pusher'], 60).find((c) => c.id === 'sorrel');
    expect(first?.day).toBeGreaterThanOrEqual(4);
  });
});

describe.each(['short', 'side', 'ring', 'grange', 'shed'])('the walk at %s', (id) => {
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
