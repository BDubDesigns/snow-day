import { describe, expect, it } from 'vitest';
import { atHouse } from '../src/core/house';
import { restart } from '../src/core/state';
import { SnowField } from '../src/core/snowField';
import { stormOf } from '../src/core/storm';
import type { StormId } from '../src/data';
import { data, Script } from './play';

const STORMS = ['fresh', 'powder', 'deep', 'wet'] as const;

/** The lawn in front of the house, with a shovel in hand and somewhere clean to throw. */
function onLawn(storm: StormId, icy = false): Script {
  const s = new Script();
  restart(s.state, data, 'test', stormOf(data, storm), icy);
  return s.give('red').put(1.5, 4, 0, -0.6);
}

/** Throws a load that's like this, and says how much the snow rose where it came down, most and on average (m). */
function toss(
  s: Script,
  like: { packed?: number; broken?: number },
  volume: number = data.tools.shovels.red.liftM3,
): { most: number; mean: number; landed: number } {
  const { snow, player: p } = s.state;
  const was = Array.from(snow.amount, (_, k) => snow.surface(k));
  const total = snow.total();
  Object.assign(p, { wet: 0, broken: 0, packed: 0, solid: 1, load: volume, ...like });
  s.run(0.05, { main: true }).run(2, { main: false });
  expect(p.load).toBe(0);
  const rose = was.map((h, k) => snow.surface(k) - h).filter((d) => Math.abs(d) > 0.002);
  return {
    most: Math.max(...rose),
    mean: rose.reduce((a, b) => a + b, 0) / rose.length,
    landed: snow.total() - total,
  };
}

/** Pushes a pile up the walk with the pusher, then stands by it with the red shovel. */
function pile(storm: StormId): Script {
  const s = new Script();
  restart(s.state, data, 'test', stormOf(data, storm));
  const { path } = data.yard;
  s.give('pusher').put(path.x, path.z + path.d / 2 + 0.6, 0, -0.6);
  s.run(0.3, { main: true }).run(1.6, { moveZ: 1 }).run(0.5, { main: false, moveZ: 0 });
  return s.give('red').run(0.1, { pitch: -0.72 });
}

function scoop(s: Script): Script {
  s.run(1 / 60, { main: true });
  for (let i = 0; i < 200 && s.state.player.act.kind !== 'none'; i++) s.run(1 / 60, { moveZ: 0.4 });
  return s.run(1 / 60, { moveZ: 0 });
}

describe('packed snow and ice thrown onto fresh snow', () => {
  it.each(STORMS)('packed lumps sink in instead of heaping up, in %s snow', (storm) => {
    const loose = toss(onLawn(storm), {});
    const packed = toss(onLawn(storm), { packed: 0.9 });
    // On the whole the snow there ends up lower than it was, and nowhere near as high as a loose heap.
    expect(loose.mean).toBeGreaterThan(0.015);
    expect(packed.mean).toBeLessThan(0.005);
    expect(packed.most).toBeLessThan(loose.most * 0.6);
  });

  it.each(STORMS)('and so does ice, which stays ice, in %s snow', (storm) => {
    const s = onLawn(storm, true);
    const volume = 0.016;
    const { mean, landed } = toss(s, { broken: 1 }, volume);
    expect(mean).toBeLessThan(0);
    expect(landed).toBeCloseTo(volume, 4);
    const { snow } = s.state;
    const icy = snow.broken.reduce((sum, b, k) => sum + b * (snow.amount[k] as number), 0);
    // All that ice is still there to be dug up again, mixed in with the snow it fell into.
    expect(icy * snow.cell ** 2).toBeCloseTo(volume, 3);
  });

  it('adds up: every bit of a packed load is in the yard, only denser', () => {
    for (const storm of STORMS)
      expect(toss(onLawn(storm), { packed: 1 }).landed).toBeCloseTo(
        data.tools.shovels.red.liftM3,
        3,
      );
  });

  it('throwing more on the same spot does build a pile in the end', () => {
    const s = onLawn('fresh');
    for (let i = 0; i < 5; i++) toss(s, { packed: 0.9 });
    const { snow } = s.state;
    let high = 0;
    for (let z = 0; z < 4; z += 0.05) high = Math.max(high, snow.heightAt(1.5, z));
    expect(high).toBeGreaterThan(0.25);
  });

  it('tossed again and again on one spot it makes one wide heap, not a few tall columns', () => {
    const hall = atHouse(data, 'hall');
    const s = new Script('test', hall);
    restart(s.state, hall, 'test', stormOf(data, 'fresh'));
    s.give('red').put(4, 4, 0, -0.6);
    const { snow } = s.state;
    const was = Array.from(snow.amount, (_, k) => snow.surface(k));
    const heap = (): { tops: number[]; m2: number; steep: number } => {
      const rose = was.map((h, k) => snow.surface(k) - h);
      const { cols, cell } = snow;
      const near = (k: number, far: number): number[] => {
        const all: number[] = [];
        for (let a = -far; a <= far; a++)
          for (let b = -far; b <= far; b++) all.push(rose[k + a + b * cols] ?? 0);
        return all;
      };
      const up = rose.flatMap((d, k) => (d > 0.03 ? [k] : []));
      return {
        tops: up.filter((k) => rose[k] === Math.max(...near(k, 2))).map((k) => rose[k] as number),
        m2: up.length * cell ** 2,
        steep: Math.max(...up.map((k) => ((rose[k] ?? 0) - (rose[k + 1] ?? 0)) / cell)),
      };
    };
    const tosses = [1, 2, 3, 4, 5, 6].map(() => {
      toss(s, { packed: 0.9 });
      return heap();
    });
    const [, , third, , , last] = tosses;
    // It was four tops by the third one, each 20 cm or more and nearly straight up and down.
    expect(third?.tops).toHaveLength(1);
    expect(third?.tops[0]).toBeLessThan(0.18);
    expect(last?.tops[0]).toBeLessThan(0.3);
    for (const { steep } of tosses) expect(steep).toBeLessThan(1.5);
    // More of it goes on making the heap wider.
    expect(last?.m2).toBeGreaterThan((third?.m2 ?? 0) * 1.5);
  });

  it('loose snow on loose snow lands just as it always has', () => {
    const { storm } = onLawn('fresh').state.snow;
    const field = new SnowField(data, storm);
    const pack = field.pack.slice();
    field.add(1.5, 2, 0.21, 0.02);
    // Nothing under it gets squashed.
    expect(field.pack.every((v, k) => v <= (pack[k] as number))).toBe(true);
  });

  it('falls on bare ground as a heap of lumps', () => {
    const s = onLawn('fresh');
    const { snow } = s.state;
    snow.wipe({ x: 1.5, z: 2, w: 3, d: 3 });
    const { most, landed } = toss(s, { packed: 0.9 });
    expect(landed).toBeCloseTo(data.tools.shovels.red.liftM3, 3);
    expect(most).toBeGreaterThan(0.04);
  });
});

describe('what a shovel remembers about its load', () => {
  it.each(STORMS)('a scoop out of a pile the pusher packed is packed, in %s snow', (storm) => {
    const s = scoop(pile(storm));
    expect(s.state.player.load).toBeGreaterThan(0.01);
    expect(s.state.player.packed).toBeGreaterThan(0.5);
  });

  it('snow nobody has pushed is loose, even where they have walked', () => {
    const s = onLawn('fresh');
    s.run(1, { moveZ: 1 }).run(0.6, { moveZ: -1 }).run(0.2, { moveZ: 0, pitch: -0.72 });
    scoop(s);
    expect(s.state.player.load).toBeGreaterThan(0.01);
    expect(s.state.player.packed).toBe(0);
  });

  it('the next load starts over', () => {
    const s = scoop(pile('fresh'));
    s.run(1.5, { main: false, yaw: 1.4, pitch: -0.4 }).put(1.5, 3, 0, -0.72);
    scoop(s);
    expect(s.state.player.packed).toBeLessThan(0.05);
  });

  it('dug out of where it landed, it comes up packed again', () => {
    const s = onLawn('fresh');
    toss(s, { packed: 0.9 });
    toss(s, { packed: 0.9 });
    const lands = s.state.events.filter((e) => e.type === 'land');
    const mid = (of: 'x' | 'z'): number => lands.reduce((sum, e) => sum + e[of], 0) / lands.length;
    s.put(mid('x'), mid('z') + 1.2).face(mid('x'), 0.1, mid('z'));
    scoop(s);
    const most = s.state.player.packed;
    // Not as packed as it was, since some of the fresh snow it sank into comes up with it.
    expect(most).toBeGreaterThan(0.25);
  });
});
