import { describe, expect, it } from 'vitest';
import { CarSnow } from '../src/core/carSnow';
import { atHouse, houseOf } from '../src/core/house';
import { newGame, restart } from '../src/core/state';
import { belt, inHand } from '../src/core/belt';
import { arcadeJob } from '../src/core/recipe';
import { stormOf } from '../src/core/storm';
import { distToBox, SnowField } from '../src/core/snowField';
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

  it('is one to pick in Arcade too, with every storm, its own ice and every tool', () => {
    expect(houseOf(data, 'drive').arcade).toBe(true);
    for (const storm of data.storms)
      for (const icy of [false, true]) {
        const s = new Script('snow-day', here);
        const { tools } = arcadeJob(here, { house: 'drive', storm: storm.id, icy });
        restart(s.state, here, 'test', storm, icy, tools);
        s.run(0.3);
        const { job, snow } = s.state;
        expect(job.lines.map((l) => l.label)).toEqual(['Car', 'Driveway']);
        expect(job.ready).toBe(false);
        for (const tool of belt(s.state)) {
          expect(inHand(s.state), `${storm.id} ${tool}`).toBe(tool);
          s.tap('tool').run(0.4);
        }
        // All of its ice is on the asphalt, out where they can get at it.
        let ice = 0;
        snow.ice.forEach((m, k) => {
          if (!m) return;
          ice++;
          const [x, z] = [snow.xOf(k % snow.cols), snow.zOf(Math.floor(k / snow.cols))];
          expect(distToBox(driveway, x, z)).toBeLessThan(0.03);
          expect(s.state.car.shape.outside(x - 7.3, z + 2.5)).toBeGreaterThan(0.5);
        });
        expect(ice > 500, storm.id).toBe(icy);
      }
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
    expect(s.sign().state.job.done).toBe(true);
    expect(s.state.carDone).toBe(false);
  });

  // The whole point of buying one. Simulated players, two minutes in.
  // Wet snow gives it the least: behind the car it's all shovel work, and they start there.
  it.each([
    ['powder', 1.4],
    ['fresh', 1.4],
    ['wet', 1.15],
  ] as const)('goes far quicker with the pusher, in %s', (storm, times) => {
    const [wide, red] = [true, false].map((pusher) => {
      const s = out(pusher ? ['pusher', 'red'] : ['red'], storm);
      clearDrive(s, { pusher }, 120);
      return s.state.job.share;
    }) as [number, number];
    expect(red).toBeGreaterThan(0.1);
    expect(wide).toBeGreaterThan(red * times);
  });
});
