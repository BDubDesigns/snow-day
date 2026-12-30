import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { CarSnow } from '../src/core/carSnow';
import { atHouse } from '../src/core/house';
import { SnowField } from '../src/core/snowField';
import { newGame } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import type { ToolId } from '../src/data';
import { blowDrive } from './blowing';
import { data, game, Script } from './play';

const { bladeW, blow } = data.tools.shovels.blower;
if (!blow) throw new Error('no snowblower');
const { clearM } = data.jobs[0];

function at(house = 'drive', stormId = 'fresh', tools: ToolId[] = ['blower', 'red']): Script {
  const here = atHouse(house === 'drive' ? data : game, house);
  const s = new Script('blower', here);
  const storm = stormOf(here, stormId);
  const snow = new SnowField(here, storm);
  Object.assign(s.state, newGame(here, 'blower', snow, new CarSnow(here, storm), tools));
  s.input = { ...s.state.last };
  return s;
}
/** Everything lying in the yard (m³), or on part of it. */
const lying = ({ state: { snow } }: Script, on: (x: number, z: number) => boolean = () => true) =>
  snow.amount.reduce(
    (sum, m, k) =>
      on(snow.xOf(k % snow.cols), snow.zOf(Math.floor(k / snow.cols))) ? sum + m : sum,
    0,
  ) *
  snow.cell ** 2;
/** Down the lawn west of the driveway, well clear of everything, heading for the house. */
const LAWN = { x: 2.6, z: 6 };
const speeds = (id: string): number => {
  const s = at('drive', id);
  s.put(LAWN.x, LAWN.z).run(2.5, { main: true });
  const from = s.state.player.z;
  return (from - s.run(2).state.player.z) / 2;
};

describe('the snowblower', () => {
  it('pulls itself along, slower the heavier the snow is', () => {
    const [powder, fresh, deep, wet] = ['powder', 'fresh', 'deep', 'wet'].map(speeds) as [
      number,
      number,
      number,
      number,
    ];
    expect(powder).toBeGreaterThan(fresh);
    expect(fresh).toBeGreaterThan(deep);
    expect(fresh).toBeGreaterThan(wet);
    for (const mps of [powder, fresh, deep, wet]) {
      expect(mps).toBeGreaterThan(0.25);
      expect(mps).toBeLessThan(blow.paceMps);
    }
  });

  it.each(['fresh', 'powder', 'deep', 'wet'])('leaves a clean lane in %s snow', (id) => {
    const s = at('drive', id);
    s.put(LAWN.x, LAWN.z).run(8, { main: true }).run(1, { main: false });
    const { player: p, snow } = s.state;
    for (let z = LAWN.z - blow.nearM - 0.3; z > p.digAt.z + 0.2; z -= 0.1)
      for (const u of [-0.35, 0, 0.35])
        expect(snow.depthAt(LAWN.x + u * bladeW, z)).toBeLessThan(clearM);
  });

  it('throws to the side the chute points, and swings a step a press', () => {
    const s = at();
    s.put(LAWN.x, LAWN.z);
    expect(s.state.player.blow.way).toBe(1);
    expect(buttonsFor(s.state, s.data).sides).toEqual({ left: true, right: false });
    const right = lying(s, (x) => x > LAWN.x + 1.5);
    s.run(6, { main: true }).run(1.5, { main: false });
    expect(lying(s, (x) => x > LAWN.x + 1.5) - right).toBeGreaterThan(0.12);
    // Held down, it's still one press.
    s.run(0.5, { chuteLeft: true });
    expect(s.state.player.blow.way).toBe(0);
    s.run(0.05, { chuteLeft: false }).run(0.5, { chuteLeft: true }).run(0.05, { chuteLeft: false });
    expect(s.state.player.blow.way).toBe(-1);
    expect(buttonsFor(s.state, s.data).sides).toEqual({ left: false, right: true });
    const left = lying(s, (x) => x < LAWN.x - 1.5);
    s.run(5, { main: true }).run(1.5, { main: false });
    expect(lying(s, (x) => x < LAWN.x - 1.5) - left).toBeGreaterThan(0.12);
  });

  it('loses no snow at a fence: it piles up on this side of it', () => {
    const s = at('drive', 'deep');
    const { fenceEast } = s.data.yard.boxes;
    if (!fenceEast) throw new Error('no fence');
    s.put(fenceEast.x - 1.3, 6.5);
    const before = lying(s);
    s.run(9, { main: true }).run(2, { main: false });
    expect(s.state.player.blow.moved).toBeGreaterThan(0.6);
    expect(Math.abs(lying(s) - before)).toBeLessThan(0.01);
  });

  it('loses none against a house or over a hedge, either', () => {
    // Straight at the front of the house, and then at the hedge beside the walk.
    const house = at('side');
    house.put(3.6, 5).run(0.1, { chuteLeft: true }).run(0.5, { chuteLeft: false });
    const hedge = at('short', 'deep');
    hedge.state.player.blow.way = -1;
    hedge.put(-3, 7);
    const behind = lying(hedge, (x) => x < -4.6);
    for (const s of [house, hedge]) {
      const before = lying(s);
      s.run(9, { main: true }).run(2, { main: false });
      expect(s.state.player.blow.moved).toBeGreaterThan(0.2);
      expect(Math.abs(lying(s) - before)).toBeLessThan(0.01);
    }
    expect(lying(hedge, (x) => x < -4.6) - behind).toBeLessThan(0.05);
  });

  it('eats its way through a pile that no pusher would budge', () => {
    const s = at('drive', 'wet');
    for (let i = 0; i < 40; i++) s.state.snow.add(LAWN.x, LAWN.z - 2.5, 0.5, 0.03);
    s.put(LAWN.x, LAWN.z).run(22, { main: true });
    expect(s.state.player.digAt.z).toBeLessThan(LAWN.z - 3.4);
  });

  it('takes a moment to come round, and steers by where they look', () => {
    const s = at();
    s.put(LAWN.x, LAWN.z).run(1, { main: true }).run(0.1, { yaw: 1.2 });
    expect(s.state.player.blow.yaw).toBeLessThan(0.3);
    s.run(1.6);
    expect(s.state.player.blow.yaw).toBeGreaterThan(1.1);
  });

  it('stops at a wall and at the car, without going into either', () => {
    const s = at('drive', 'powder');
    const { shape } = s.state.car;
    s.put(shape.x, shape.z + shape.halfD + 3).run(8, { main: true });
    const { player: p } = s.state;
    expect(p.act.done).toBe(true);
    expect(shape.outside(p.digAt.x - shape.x, p.digAt.z - shape.z)).toBeGreaterThanOrEqual(0);
    expect(p.digAt.z - shape.z - shape.halfD).toBeLessThan(0.25);
    expect(buttonsFor(s.state, s.data).main.label).toBe('Too tight');
  });

  it("won't take a step, up or down", () => {
    const house = data.houses.find((h) => h.yard?.steps)?.id as string;
    const s = at(house);
    const { steps } = s.data.yard;
    if (!steps) throw new Error('no steps');
    s.put(steps.x, steps.z + 2.4).run(9, { main: true });
    expect(s.state.player.act.done).toBe(true);
    expect(buttonsFor(s.state, s.data).main.label).toBe('No steps');
    expect(s.state.player.digAt.z).toBeGreaterThan(steps.z - 0.1);
    // Nor will it be wheeled up them.
    s.run(0.2, { main: false }).run(2, { moveZ: 1 });
    expect(s.state.player.z).toBeGreaterThan(steps.z);
  });

  it('never lifts a load, chops or runs', () => {
    const s = at();
    s.put(LAWN.x, LAWN.z).run(3, { main: true, second: true, moveZ: 1, run: true });
    const { player: p } = s.state;
    expect(p.load).toBe(0);
    expect(p.act.kind).toBe('blow');
    expect(p.stamina).toBe(1);
    s.run(0.3, { main: false, second: false }).run(1, { moveZ: 1, run: true });
    expect(p.act.kind).toBe('none');
    expect(p.stamina).toBe(1);
  });

  it('does the most of a deep driveway in under five minutes', () => {
    const s = at('drive', 'deep');
    const { seconds } = blowDrive(s);
    expect(s.state.job.share).toBeGreaterThan(0.75);
    expect(seconds).toBeLessThan(300);
  }, 30_000);
});
