import { describe, expect, it } from 'vitest';
import { belt, inHand } from '../src/core/belt';
import { buttonsFor } from '../src/core/buttons';
import { CarSnow } from '../src/core/carSnow';
import { type Career, careerJob, justBought, offers } from '../src/core/career';
import { walkLegs } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import { type Line, leftAreas } from '../src/core/job';
import { distToBox, SnowField } from '../src/core/snowField';
import { newGame } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { wayOut } from '../src/core/wayOut';
import type { ToolId } from '../src/data';
import { noteFor } from '../src/view/clipboard/sheet';
import { Lit } from '../src/view/leftover';
import { clearDrive } from './driver';
import { data, Script } from './play';
import { brushCar, clearWalk } from './walker';

const { doneShare, eraseShare, signS, awayS } = data.jobs[0];

function at(house: string, tools: ToolId[] = ['red'], stormId = 'fresh'): Script {
  const here = atHouse(data, house);
  const s = new Script('snow-day', here);
  const storm = stormOf(here, stormId);
  const snow = new SnowField(here, storm);
  Object.assign(s.state, newGame(here, 'snow-day', snow, new CarSnow(here, storm), tools));
  s.input = { ...s.state.last };
  return s;
}
const line = (s: Script, id = 'path'): Line => {
  const found = s.state.job.lines.find((l) => l.id === id);
  if (!found) throw new Error(`No line for the ${id}`);
  return found;
};
/** Leaves just this share of the short walk clear, from the street end up. */
const clearTo = (s: Script, share: number): Script => {
  const { path } = s.data.yard;
  const { snow } = s.state;
  const legs = walkLegs(s.data.yard);
  for (const leg of legs) snow.wipe({ ...leg, w: leg.w + 0.5, d: leg.d + 0.3 });
  const d = ((1 - share) * legs.reduce((sum, l) => sum + l.w * l.d, 0)) / path.w;
  const z = path.z - path.d / 2 + d / 2;
  snow.amount.forEach((_, k) => {
    const [x, at] = [snow.xOf(k % snow.cols), snow.zOf(Math.floor(k / snow.cols))];
    if (distToBox({ x: path.x, z, w: path.w, d }, x, at) === 0) snow.amount[k] = 0.2;
  });
  return s.run(0.15);
};
const toggle = (s: Script): Script => s.run(0.05, { board: true }).run(0.05, { board: false });

describe('the checks on the clipboard', () => {
  it('say how far along each thing is until it gets one, and never more than it is', () => {
    const s = at('short');
    s.run(0.2);
    expect(noteFor(line(s))).toBe('0%');
    clearTo(s, 0.4);
    const part = line(s).percent;
    expect(part).toBeGreaterThan(10);
    expect(part).toBeLessThan(60);
    // It mustn't read as 95 with no check beside it.
    clearTo(s, 0.953);
    expect(line(s).checked).toBe(false);
    expect(noteFor(line(s))).toBe('94%');
    clearTo(s, 0.98);
    expect(noteFor(line(s))).toBe('');
    // Once it's lost, it's back to saying.
    clearTo(s, 0.9);
    expect(line(s).percent).toBe(Math.round(line(s).share * 100));
    expect(noteFor(line(s))).toMatch(/^(89|90|91)%$/);
  });

  it('count up on the car as the snow comes off it', () => {
    const s = at('drive', ['red', 'brush']);
    const seen: number[] = [];
    s.tap('toolBack');
    brushCar(s, 60);
    for (const id of ['car', 'driveway']) expect(noteFor(line(s, id))).toMatch(/^\d+%$/);
    seen.push(line(s, 'car').percent);
    expect(seen[0]).toBeGreaterThan(10);
  });

  it('come at 95 and go under 93, and take 95 again to come back', () => {
    const s = at('short');
    clearTo(s, 0.94);
    expect(line(s).checked).toBe(false);
    clearTo(s, 0.955);
    expect(line(s)).toMatchObject({ checked: true, before: true });
    expect(s.saw('checked')).toBe(1);
    clearTo(s, 0.94);
    expect(line(s).share).toBeLessThan(doneShare);
    expect(line(s).checked).toBe(true);
    clearTo(s, 0.92);
    expect(line(s).share).toBeLessThan(eraseShare);
    expect(line(s).checked).toBe(false);
    expect(s.saw('erased')).toBe(1);
    clearTo(s, 0.94);
    expect(line(s).checked).toBe(false);
    clearTo(s, 0.955);
    expect(line(s).checked).toBe(true);
    expect(s.saw('checked')).toBe(2);
  });

  it.each(['single', 'short'])('never flicker while somebody works, at %s', (house) => {
    const s = at(house, ['red'], 'powder');
    clearWalk(s, { turnS: 0.5, thinkS: 0.3, slopM: 0.08 }, 600);
    expect(s.saw('checked')).toBe(1);
    expect(s.saw('erased')).toBe(0);
  });

  it('never clear any snow by themselves', () => {
    const s = clearTo(at('short'), 0.96);
    const was = s.state.snow.amount.reduce((a, b) => a + b, 0);
    s.run(1);
    expect(s.state.snow.amount.reduce((a, b) => a + b, 0)).toBeCloseTo(was, 1);
  });
});

describe('signing for it', () => {
  it('takes every check, one button to bring it up, and a hold of another', () => {
    const s = clearTo(at('short'), 0.92);
    toggle(s).run(0.4);
    expect(s.state.player.board).toBe(true);
    // Nothing to sign yet, so the big button puts it away.
    expect(buttonsFor(s.state, s.data).main.label).toBe('Put away');
    s.tap('main');
    expect(s.state.player.board).toBe(false);
    expect(s.state.player.act.kind).toBe('none');
    clearTo(s, 0.97);
    toggle(s).run(0.4);
    expect(buttonsFor(s.state, s.data).main.label).toBe('Sign');
    s.run(signS * 0.6, { main: true }).run(0.2, { main: false });
    expect(s.state.job.done).toBe(false);
    expect(s.state.job.signed).toBeCloseTo(0.6, 1);
    s.run(signS * 0.5, { main: true });
    expect(s.state.job.done).toBe(true);
    expect(s.saw('cleared')).toBe(1);
    s.run(awayS + 0.1, { main: false });
    expect(s.state.player.board).toBe(false);
  });

  it('works from the same button that brought it up, for one that puts it away again', () => {
    const s = at('short');
    toggle(s).run(0.3);
    toggle(s);
    expect(s.state.player.board).toBe(false);
    expect(s.saw('board')).toBe(2);
  });

  it('waits for a load to be thrown before it comes up', () => {
    const s = at('short').run(1.5, { main: true, pitch: -0.86 });
    expect(s.state.player.load).toBeGreaterThan(0);
    toggle(s).run(0.5);
    expect(s.state.player.board).toBe(false);
    s.run(1.2, { main: false });
    expect(s.state.player.board).toBe(true);
  });

  it("can be done with a finger instead, and not before it's ready", () => {
    const s = clearTo(at('short'), 0.9);
    s.run(1 / 60, { sign: true });
    expect(s.state.job.done).toBe(false);
    clearTo(s.run(1 / 60, { sign: false }), 0.97);
    s.run(1 / 60, { sign: true });
    expect(s.state.job.done).toBe(true);
  });

  it('comes off with the check if the snow comes back first', () => {
    const s = clearTo(at('short'), 0.97);
    toggle(s)
      .run(0.3)
      .run(signS / 2, { main: true })
      .run(0.1, { main: false });
    expect(s.state.job.signed).toBeGreaterThan(0.3);
    clearTo(s, 0.9);
    expect(s.state.job).toMatchObject({ ready: false, signed: 0 });
  });
});

describe('a car on the job', () => {
  it("is on the list only once they've a brush, and first", () => {
    expect(at('drive', ['pusher', 'red']).state.job.lines.map((l) => l.id)).toEqual(['driveway']);
    const ids = at('drive', ['brush', 'red']).state.job.lines.map((l) => l.id);
    expect(ids).toEqual(['car', 'driveway']);
  });

  it('costs them the driveway if they leave it till last, since its snow has to land somewhere', () => {
    const s = at('drive', ['brush', 'red']);
    const { driveway, apron } = s.data.yard;
    s.state.snow.wipe(driveway);
    if (apron) s.state.snow.wipe({ ...apron, d: apron.d + 2.6, z: apron.z - 1.3 });
    s.run(0.3);
    expect(line(s, 'driveway').checked).toBe(true);
    while (inHand(s.state) !== 'brush') s.tap('tool').run(0.4);
    s.put(5.6, -2.5);
    brushCar(s, 150);
    // The clipboard only looks every few ticks.
    s.run(0.3);
    expect(line(s, 'car').checked).toBe(true);
    expect(line(s, 'driveway').checked).toBe(false);
  }, 20000);

  it('pays more in Career, starting the day they buy the brush', () => {
    const bought = justBought(data, 'brush');
    if (!bought) throw new Error('No brush for sale');
    expect(bought.tools).toContain('brush');
    const career: Career = { ...bought, everybody: 0, calls: ['lindenWalk'] };
    const all = offers(data, career);
    const drive = all.find((o) => o.neighbor.house === 'drive');
    const without = offers(data, { ...career, tools: ['red', 'pusher'] });
    const was = without.find((o) => o.neighbor.id === drive?.neighbor.id);
    expect(drive?.car).toBe(true);
    expect((drive?.pays ?? 0) - (was?.pays ?? 0)).toBe(data.career.carPays);
    // They still turn up with a shovel in hand, and the brush put by.
    if (!drive) throw new Error('Nobody with a driveway called');
    const s = at('drive', [...careerJob(data, career, drive.neighbor).tools]);
    expect(belt(s.state)).toContain('brush');
    expect(inHand(s.state)).toBe('pusher');
  });
});

describe("the car's way out", () => {
  const { driveway, apron, boxes, sidewalk } = atHouse(data, 'drive').yard;
  if (!apron || !sidewalk) throw new Error('The driveway house has lost its street');
  const { car } = boxes;
  /** The driveway cleared to the road, and then a bank of snow across this much of its mouth. */
  const banked = (from: number, to: number, deep = 0.3): Script => {
    const s = at('drive', ['pusher', 'red']);
    const { snow } = s.state;
    snow.wipe({ x: driveway.x, z: 3.5, w: driveway.w, d: 18 });
    const box = { x: (from + to) / 2, z: sidewalk.z, w: to - from, d: 0.6 };
    snow.amount.forEach((_, k) => {
      if (distToBox(box, snow.xOf(k % snow.cols), snow.zOf(Math.floor(k / snow.cols))) === 0)
        snow.amount[k] = deep;
    });
    return s.run(0.3);
  };
  const west = driveway.x - driveway.w / 2;
  const east = driveway.x + driveway.w / 2;

  it('has to be open before the driveway is done, over the sidewalk and out to the road', () => {
    const s = banked(west, east);
    expect(line(s, 'driveway')).toMatchObject({ checked: false, shut: true });
    expect(line(s, 'driveway').share).toBeGreaterThan(doneShare);
    expect(s.saw('shut')).toBe(1);
    s.state.snow.wipe({ x: car.x, z: sidewalk.z, w: car.w + 0.3, d: 1.5 });
    s.run(0.2);
    expect(line(s, 'driveway')).toMatchObject({ checked: true, shut: false });
  });

  it("doesn't mind snow beside it, a crumb in it, or a gap over to one side", () => {
    expect(line(banked(west, car.x - car.w / 2 - 0.1), 'driveway').checked).toBe(true);
    expect(line(banked(car.x, car.x + 0.1), 'driveway').checked).toBe(true);
    expect(line(banked(east - 1.4, east), 'driveway').checked).toBe(true);
    expect(line(banked(east - 1.8, east), 'driveway').checked).toBe(false);
    expect(line(banked(west, east, 0.05), 'driveway').checked).toBe(true);
  });

  it('takes more to shut again once it has had its check', () => {
    const s = banked(west, east, 0.12);
    const { openM, shutM } = data.jobs[0].out;
    expect(wayOut(s.state.snow, s.data, openM)).toBe(false);
    expect(wayOut(s.state.snow, s.data, shutM)).toBe(true);
  });

  it('goes on over the road, through anything piled up out there', () => {
    const { street } = atHouse(data, 'drive');
    const s = banked(east - 0.2, east);
    const { snow } = s.state;
    expect(line(s, 'driveway').checked).toBe(true);
    const pile = (x: number, z: number, deep: number): void => {
      snow.amount.forEach((_, k) => {
        const at = [snow.xOf(k % snow.cols), snow.zOf(Math.floor(k / snow.cols))] as const;
        if (distToBox({ x, z, w: driveway.w, d: 1 }, ...at) === 0) snow.amount[k] = deep;
      });
    };
    // Where cars park, and out in the middle, right behind it.
    for (const z of [street.z - 2, street.z]) {
      pile(driveway.x, z, 0.4);
      s.run(0.2);
      expect(line(s, 'driveway'), `${z}`).toMatchObject({ checked: false, shut: true });
      // Moved over along the curb it's nobody's trouble.
      pile(driveway.x, z, 0);
      pile(driveway.x - driveway.w - 0.2, z, 0.4);
      s.run(0.2);
      expect(line(s, 'driveway'), `${z}`).toMatchObject({ checked: true, shut: false });
    }
  });

  it('gets lit up along with the rest of the job, and a walk has nothing extra to light', () => {
    const lane = leftAreas(at('drive').state, atHouse(data, 'drive')).at(-1);
    expect(lane?.x).toBe(car.x);
    expect((lane?.z ?? 0) + (lane?.d ?? 0) / 2).toBeGreaterThan(sidewalk.z + sidewalk.d / 2);
    // No gap between the two for a last ridge of snow to hide in.
    const drive = leftAreas(at('drive').state, atHouse(data, 'drive'))[0];
    expect((lane?.z ?? 0) - (lane?.d ?? 0) / 2).toBeCloseTo((drive?.z ?? 0) + (drive?.d ?? 0) / 2);
    expect(leftAreas(at('short').state, data)).toHaveLength(walkLegs(data.yard).length);
  });

  it('gets opened even by somebody who shoves the lot out onto the road first', () => {
    const s = at('drive', ['pusher', 'red'], 'powder');
    clearDrive(s, { pusher: true, toRoad: true }, 800);
    expect(s.saw('shut')).toBeGreaterThan(0);
    expect(s.state.job.ready).toBe(true);
  }, 40000);

  it.each(['fresh', 'powder', 'wet'])(
    'gets opened by somebody clearing a driveway, in %s',
    (storm) => {
      const s = at('drive', ['pusher', 'red'], storm);
      clearDrive(s, { pusher: true }, 700);
      expect(s.state.job.ready).toBe(true);
      expect(s.sign().state.job.done).toBe(true);
    },
    // Ten minutes of play. The check's own machine takes most of 40 s over a wet one.
    90000,
  );
});

describe("the light on what's left", () => {
  const run = (lit: Lit, seconds: number, up: boolean, over = false): number => {
    for (let t = 0; t < seconds; t += 1 / 60) lit.update(up, over, 1 / 60);
    return lit.on;
  };
  it('comes up with the clipboard, stays a few seconds after it, and goes', () => {
    const lit = new Lit(data.look.left);
    expect(run(lit, 1, false)).toBe(0);
    expect(run(lit, 0.5, true)).toBe(1);
    expect(run(lit, data.look.left.lingerS - 0.2, false)).toBe(1);
    expect(run(lit, data.look.left.fadeS + 0.5, false)).toBe(0);
    lit.show();
    expect(run(lit, 0.5, false)).toBe(1);
  });
  it("is off the moment it's signed", () => {
    const lit = new Lit(data.look.left);
    run(lit, 1, true);
    expect(run(lit, data.look.left.fadeS + 0.1, true, true)).toBe(0);
  });
});
