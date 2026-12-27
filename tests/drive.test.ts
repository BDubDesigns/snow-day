import { describe, expect, it } from 'vitest';
import { CarSnow } from '../src/core/carSnow';
import { atHouse } from '../src/core/house';
import { newGame } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { SnowField } from '../src/core/snowField';
import type { ToolId } from '../src/data';
import { clearDrive } from './driver';
import { data, Script } from './play';

const here = atHouse(data, 'drive');
const { driveway, path } = here.yard;

/** Out at the driveway house, the morning after. */
function out(tools: ToolId[] = ['pusher', 'red'], stormId = 'powder'): Script {
  const s = new Script('snow-day', here);
  const storm = stormOf(here, stormId);
  const snow = new SnowField(here, storm);
  Object.assign(s.state, newGame(here, 'snow-day', snow, new CarSnow(here, storm), tools));
  s.input = { ...s.state.last };
  return s;
}

describe('the driveway', () => {
  it('is a job of its own, and the other houses keep theirs', () => {
    expect(out().state.job.name).toBe('Driveway');
    for (const { id, arcade } of data.houses.filter((h) => h.id !== 'drive')) {
      expect(arcade, id).toBe(true);
      expect(atHouse(data, id).jobs, id).toEqual(data.jobs);
    }
  });

  it("is only in Career, and isn't on Arcade's list", () => {
    expect(data.houses.filter((h) => h.arcade).map((h) => h.id)).toEqual([
      'short',
      'steps',
      'single',
      'hall',
    ]);
  });

  it('counts the driveway, all of it, and nothing else', () => {
    const s = out();
    s.run(0.5);
    expect(s.state.job.share).toBeLessThan(0.01);
    s.state.snow.wipe(path);
    s.run(0.5);
    expect(s.state.job.share).toBeLessThan(0.01);
    s.state.snow.wipe({ ...driveway, d: driveway.d / 2, z: driveway.z + driveway.d / 4 });
    s.run(0.5);
    expect(s.state.job.share).toBeGreaterThan(0.45);
    expect(s.state.job.share).toBeLessThan(0.7);
    expect(s.state.job.done).toBe(false);
  });

  it('finishes with the car still parked on it', () => {
    const s = out();
    s.state.snow.wipe(driveway);
    s.run(1);
    expect(s.state.job.done).toBe(true);
    expect(s.state.carDone).toBe(false);
  });

  // The whole point of buying one. Simulated players, two minutes in.
  it.each(['powder', 'fresh', 'wet'])('goes far quicker with the pusher, in %s', (storm) => {
    const [wide, red] = [true, false].map((pusher) => {
      const s = out(pusher ? ['pusher', 'red'] : ['red'], storm);
      clearDrive(s, { pusher }, 120);
      return s.state.job.share;
    }) as [number, number];
    expect(red).toBeGreaterThan(0.1);
    expect(wide).toBeGreaterThan(red * 1.4);
  });
});
