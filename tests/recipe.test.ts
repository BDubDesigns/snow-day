import { describe, expect, it } from 'vitest';
import { belt, inHand } from '../src/core/belt';
import { buttonsFor } from '../src/core/buttons';
import { careerJob, newCareer, offers } from '../src/core/career';
import { houseOf } from '../src/core/house';
import { allTools, arcadeJob } from '../src/core/recipe';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import type { Recipe } from '../src/data';
import { Hints, hintsWith } from '../src/view/quiet';
import { data, Script } from './play';

/** Someone in the yard with a job laid out, the way the page does it. */
function at(job: Recipe): Script {
  const s = new Script();
  restart(s.state, data, 'test', stormOf(data, job.storm), job.icy, job.tools);
  return s;
}

describe('Arcade', () => {
  it('has every tool, and what goes with ice only when there is some', () => {
    const picked = { house: 'short', storm: 'wet' } as const;
    const dry = at(arcadeJob(data, { ...picked, icy: false })).state;
    expect(belt(dry)).toEqual(['red', 'pusher', 'blower', 'hands', 'brush']);
    const icy = at(arcadeJob(data, { ...picked, icy: true })).state;
    expect(belt(icy)).toEqual(['red', 'pusher', 'blower', 'steel', 'salt', 'hands', 'brush']);
    expect(icy.snow.storm.id).toBe('wet');
  });

  it('has the car out front, and in front of it whatever they drove last', () => {
    const picked = { house: 'short', storm: 'wet', icy: false } as const;
    expect(arcadeJob(data, picked).rides).toEqual(['car']);
    expect(arcadeJob(data, picked, ['truck']).rides).toEqual(['truck', 'car']);
    expect(arcadeJob(data, picked, ['car', 'truck']).rides).toEqual(['car', 'truck']);
  });

  it('is what the yard lays out by itself', () => {
    expect(new Script().state.tools).toEqual(allTools(data, false));
  });
});

describe('Career', () => {
  const first = newCareer(data);
  const [offer] = offers(data, first);
  if (!offer) throw new Error('Nobody called');
  const job = careerJob(data, first, offer.neighbor);

  it('starts on a real house, with no ice and only the red shovel', () => {
    expect(houseOf(data, job.house).id).toBe(job.house);
    expect(job.icy).toBe(false);
    expect(belt(at(job).state)).toEqual(['red']);
  });

  it('has nothing to switch to, on the screen or on any button', () => {
    const s = at(job);
    expect(buttonsFor(s.state, data).tool).toBeNull();
    for (const button of ['tool', 'toolBack', 'swap', 'grab'] as const) s.tap(button).run(0.3);
    expect(inHand(s.state)).toBe('red');
    expect(s.saw('tool')).toBe(0);
  });

  it("keeps a load on the shovel when they press a button that would've switched", () => {
    const s = at(job).run(2, { main: true, pitch: -0.86 });
    const { load } = s.state.player;
    expect(load).toBeGreaterThan(0);
    s.tap('swap');
    expect(s.state.player.load).toBeCloseTo(load, 5);
  });

  it('shovels just as Arcade does', () => {
    const { house, storm, icy } = job;
    const [career, arcade] = [job, arcadeJob(data, { house, storm, icy })].map((j) => {
      const s = at(j);
      for (let i = 0; i < 4; i++) s.run(1.5, { main: true, pitch: -0.86 }).run(1, { main: false });
      return [s.state.job.liftedM3, s.state.job.share, s.state.snow.total()];
    });
    expect(career).toEqual(arcade);
  });
});

describe('hints', () => {
  it('leave out tools they have not got', () => {
    const ids = hintsWith(['red']).map((h) => h.id);
    expect(ids).toContain('fill');
    for (const id of ['brush', 'sweep', 'lane', 'ice', 'salted']) expect(ids).not.toContain(id);

    const hints = new Hints(data.look.screen, ['fill'], () => undefined);
    hints.tools = ['red'];
    hints.react({ type: 'byCar' });
    expect(hints.update(false, true, 0.1)).toBeNull();
    hints.tools = allTools(data, false);
    hints.react({ type: 'byCar' });
    expect(hints.update(false, true, 0.1)).not.toBeNull();
  });

  it('are about whatever a job puts in their hands to start with', () => {
    const hints = new Hints(data.look.screen, [], () => undefined);
    hints.tools = ['pusher', 'red'];
    hints.holding('pusher');
    const say = hints.update(false, true, 0.1);
    expect(typeof say === 'string' ? say : say?.touch).toContain('Push');
    hints.holding('red');
    expect(hints.update(false, true, 0.1)).toContain('push in and fill up');
  });
});
