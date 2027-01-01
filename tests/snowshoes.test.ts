import { describe, expect, it } from 'vitest';
import {
  affordable,
  buy,
  type Career,
  fromSave,
  newCareer,
  toSave,
  wares,
} from '../src/core/career';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import type { ShovelId } from '../src/data';
import { data, Script } from './play';

const storms = ['powder', 'fresh', 'wet', 'deep'] as const;
type Night = (typeof storms)[number];

/** Out on the lawn after a night of it, with nothing near them. */
function out(id: Night, snowshoes: boolean, tool: ShovelId = 'red'): Script {
  const s = new Script('lawn');
  restart(s.state, data, 'lawn', stormOf(data, id), false, [tool, 'hands']);
  s.state.snowshoes = snowshoes;
  return s.put(4, 6);
}

/** How fast they get along (m/s), once they're going. */
function pace(s: Script, run = false): number {
  s.run(0.6, { moveZ: 1, run });
  const { x, z } = s.state.player;
  s.run(1);
  return Math.hypot(s.state.player.x - x, s.state.player.z - z);
}

describe('walking through snow', () => {
  it.each(storms)(
    'takes what the data says off their speed in %s, and nothing in snowshoes',
    (id) => {
      const { slow } = stormOf(data, id).wade;
      for (const run of [false, true]) {
        const full = run ? data.player.runMps : data.player.walkMps;
        const lost = 1 - pace(out(id, false), run) / full;
        expect(Math.abs(lost - slow)).toBeLessThan(0.06);
        expect(pace(out(id, true), run)).toBeGreaterThan(full * 0.96);
      }
    },
  );

  it('is next to nothing on the first day, a little on the second, and a lot in heavy or deep snow', () => {
    const [powder, fresh, wet, deep] = storms.map((id) => pace(out(id, false))) as [
      number,
      number,
      number,
      number,
    ];
    const { walkMps } = data.player;
    expect(powder).toBeGreaterThan(walkMps * 0.92);
    expect(fresh).toBeLessThan(powder * 0.94);
    expect(fresh).toBeGreaterThan(walkMps * 0.8);
    expect(wet).toBeLessThan(fresh * 0.85);
    expect(deep).toBeLessThan(wet * 0.85);
    // Never a crawl.
    expect(deep).toBeGreaterThan(1);
  });

  it('is full speed on cleared ground, whatever fell and whatever they have on', () => {
    for (const id of storms)
      for (const shoes of [false, true]) {
        const s = out(id, shoes);
        s.state.snow.amount.fill(0);
        expect(pace(s)).toBeGreaterThan(data.player.walkMps * 0.97);
      }
  });

  it.each(storms)('leaves the pusher and the shovels just as they were in %s', (id) => {
    for (const tool of ['pusher', 'red', 'steel'] as const) {
      const work = tool === 'pusher' ? 'shove' : 'dig';
      const [without, with_] = [false, true].map((shoes) => {
        const s = out(id, shoes, tool).run(0.05, { main: true, pitch: -0.5 });
        const { state } = s;
        const went = [];
        // For as long as the blade's at work. Walking off with what's on it is only walking.
        for (let i = 0; i < 70 && state.player.act.kind === work; i++) {
          s.run(1 / 60, { moveZ: 1 });
          const { x, z, load, shove } = state.player;
          went.push([x, z, load, shove.kg, shove.strain, state.snow.total()]);
        }
        return went;
      }) as [number[][], number[][]];
      expect(without.length, tool).toBeGreaterThan(5);
      expect(with_, tool).toEqual(without);
    }
  });
});

describe('snowshoes at the store', () => {
  const start = newCareer(data);
  const rich: Career = { ...start, money: 200 };

  it('cost $50, go on their feet, and take no room in the back', () => {
    const c = buy(data, rich, 'snowshoes') as Career;
    expect(c).toMatchObject({ money: 150, snowshoes: true, tools: rich.tools, load: rich.load });
    expect(wares(data, c).map((w) => w.tool)).not.toContain('snowshoes');
    expect(buy(data, c, 'snowshoes')).toBeNull();
    expect(buy(data, { ...rich, money: 49 }, 'snowshoes')).toBeNull();
  });

  it('are never what somebody is sent to the store for before the pusher', () => {
    expect(affordable(data, rich)?.tool).toBe('pusher');
  });

  it('are kept with the save, and one from before there were any has none', () => {
    const c = buy(data, rich, 'snowshoes') as Career;
    expect(fromSave(data, toSave(c))).toEqual(c);
    const old = '{"version":1,"day":3,"money":120,"tools":["red","pusher"],"worked":[]}';
    expect(fromSave(data, old)).toMatchObject({ snowshoes: false, tools: ['red', 'pusher'] });
  });
});
