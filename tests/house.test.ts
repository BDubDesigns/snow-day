import { describe, expect, it } from 'vitest';
import { walkLegs } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import { data, Script } from './play';
import { stormOf } from '../src/core/storm';
import { restart } from '../src/core/state';
import { clearLegs, clearWalk } from './walker';

const next = atHouse(data, 'steps');
const { steps } = next.yard;
if (!steps) throw new Error('no steps');
/** The middle of a step, counting from the bottom. */
const midOf = (n: number): number =>
  steps.z - n * steps.treadM - (n === steps.rises - 1 ? steps.topM : steps.treadM) / 2;

describe('houses', () => {
  it('leaves the first one just as it was', () => {
    expect(atHouse(data)).toBe(data);
    expect(atHouse(data, 'gone')).toBe(data);
    expect(new Script().state.snow.stepped).toBe(false);
  });

  it('has a longer walk at the second', () => {
    const long = (at: typeof data): number =>
      walkLegs(at.yard).reduce((sum, l) => sum + Math.max(l.w, l.d), 0);
    expect(long(next)).toBeGreaterThan(long(data) * 1.4);
  });
});

it('every mailbox stands out by the street, where a person walking the yard never bumps it', () => {
  for (const { id } of data.houses) {
    const { posts, walk } = atHouse(data, id).yard;
    const boxes = posts.filter((p) => p.kind === 'mailbox');
    expect(boxes).toHaveLength(1);
    for (const b of boxes) expect(b.z).toBeGreaterThan(walk.maxZ + b.r + data.player.radiusM);
  }
});

describe('porch steps', () => {
  it('have snow lying on every one, and hold it there', () => {
    const { snow } = new Script('steps', next).state;
    for (let n = 0; n < steps.rises; n++) {
      const z = midOf(n);
      expect(snow.heightAt(steps.x, z)).toBeCloseTo(
        (n + 1) * steps.riseM + snow.depthAt(steps.x, z),
        1,
      );
      expect(snow.depthAt(steps.x, z)).toBeGreaterThan(0.1);
    }
  });

  it('can be walked up, and the rail stops you going off the side', () => {
    const s = new Script('steps', next).put(steps.x, steps.z + 1);
    s.run(4, { moveZ: 1 });
    const top = steps.rises * steps.riseM;
    expect(s.state.player.y).toBeGreaterThan(top);
    s.run(3, { moveZ: 0, moveX: -1 });
    expect(s.state.player.x).toBeGreaterThan(steps.x - steps.w / 2);
    expect(s.state.player.y).toBeGreaterThan(top);
  });

  it('get scraped bare one at a time, and the next one up stops the blade', () => {
    const s = new Script('steps', next).put(steps.x, steps.z + 0.75);
    const { snow, player: p } = s.state;
    const all = snow.total();
    const up = snow.depthAt(steps.x, midOf(1));
    for (let i = 0; i < 2; i++) {
      s.face(steps.x, steps.riseM + 0.1, steps.z - 0.18).run(1.6, { main: true });
      expect(p.load).toBeLessThan(0.06);
      expect(p.digAt.z).toBeGreaterThan(steps.z - steps.treadM - 0.05);
      s.face(steps.x + 3, 0, steps.z + 1)
        .run(0.1, { main: false })
        .run(1.2);
    }
    expect(s.saw('bump')).toBeGreaterThan(0);
    expect(snow.depthAt(steps.x, midOf(0))).toBeLessThan(0.02);
    // What's on the next one is still there, but for what slid off its edge.
    expect(snow.depthAt(steps.x, midOf(1) - 0.08)).toBeGreaterThan(up * 0.6);
    // Nothing's lost: it's all out on the lawn.
    expect(snow.total()).toBeCloseTo(all, 2);
  });

  it('are no place for the pusher, which stops at the bottom one', () => {
    const s = new Script('steps', next).give('pusher');
    const { snow, player: p } = s.state;
    s.put(steps.x, steps.z + 1.3, 0, -0.7).run(1.2, { main: true, moveZ: 1 });
    expect(p.digAt.z).toBeGreaterThan(steps.z - 0.11);
    expect(p.y).toBeLessThan(steps.riseM);
    expect(snow.depthAt(steps.x, midOf(1))).toBeGreaterThan(0.1);
  });

  it('come clear along with the rest of the walk', { timeout: 60_000 }, () => {
    const s = new Script('steps', next);
    const { seconds } = clearLegs(s);
    expect(s.sign().state.job.done).toBe(true);
    expect(seconds).toBeLessThan(900);
    s.run(2);
    expect(s.state.job.share).toBeGreaterThan(0.98);
  });
});

describe('the single wide', () => {
  const single = atHouse(data, 'single');
  const { path, sidewalk, boxes } = single.yard;
  if (!sidewalk) throw new Error('no sidewalk');

  it('has one small walk, from the steps to the sidewalk', () => {
    expect(walkLegs(single.yard)).toEqual([path]);
    expect(path.w * path.d).toBeLessThan((data.yard.path.w * data.yard.path.d) / 2);
    expect(path.z - path.d / 2).toBeCloseTo(boxes.porch.z + boxes.porch.d / 2, 5);
    expect(path.z + path.d / 2).toBeCloseTo(sidewalk.z - sidewalk.d / 2, 5);
  });

  it('starts you on a sidewalk that is clear already, whatever fell, at 0 percent', () => {
    for (const storm of data.storms) {
      const s = new Script('single', single);
      restart(s.state, single, 'single', stormOf(single, storm.id));
      const { snow, player } = s.state;
      expect(Math.abs(player.z - sidewalk.z)).toBeLessThan(sidewalk.d / 2);
      for (let x = -12; x <= 12; x += 0.5) {
        expect(snow.heightAt(x, sidewalk.z)).toBeLessThan(0.03);
        // The plough's bank isn't here, so the driveway's end is no deeper than the lawn.
        expect(snow.heightAt(x, sidewalk.z - 1.2)).toBeGreaterThan(0.05);
      }
      s.run(0.5);
      expect(s.state.job.share).toBeLessThan(0.01);
    }
  });

  it('keeps you out of the house and the steps', () => {
    const s = new Script('single', single).put(path.x, 3);
    s.run(4, { moveZ: 1 });
    expect(s.state.player.z).toBeGreaterThan(boxes.porch.z + boxes.porch.d / 2);
    s.put(-5, 3).run(4, { moveZ: 1 });
    expect(s.state.player.z).toBeGreaterThan(boxes.house.z + boxes.house.d / 2);
  });

  it.each(data.storms.map((s) => s.id))('is a quick job with the red shovel after %s', (id) => {
    const s = new Script('single', single);
    restart(s.state, single, 'single', stormOf(single, id));
    expect(s.state.player.shovel).toBe('red');
    const { seconds } = clearWalk(s, { turnS: 0.55, thinkS: 0.5, slopM: 0.12, early: 0.15 }, 400);
    expect(s.sign().state.job.done).toBe(true);
    expect(seconds).toBeGreaterThan(60);
    expect(seconds).toBeLessThan(id === 'deep' ? 300 : 180);
  });

  it('can have a small icy patch of its own, all on the walk', () => {
    const { snow } = new Script('single', single).state;
    snow.fall(undefined, true);
    let icy = 0;
    snow.ice.forEach((m, k) => {
      if (!m) return;
      icy++;
      expect(Math.abs(snow.xOf(k % snow.cols) - path.x)).toBeLessThan(path.w / 2 + 0.02);
    });
    const usual = new Script().state.snow;
    usual.fall(undefined, true);
    expect(icy).toBeGreaterThan(100);
    expect(icy).toBeLessThan(usual.ice.filter((m) => m > 0).length * 0.7);
  });
});
