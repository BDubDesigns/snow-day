import { describe, expect, it } from 'vitest';
import { walkLegs } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import { data, Script } from './play';
import { clearLegs } from './walker';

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
    expect(s.state.job.done).toBe(true);
    expect(seconds).toBeLessThan(900);
    s.run(2);
    expect(s.state.job.share).toBeGreaterThan(0.98);
  });
});
