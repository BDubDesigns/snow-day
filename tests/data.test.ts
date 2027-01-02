import { describe, expect, it } from 'vitest';
import { GameDataError, loadGameData, parseGameData, rawGameData } from '../src/data';

describe('game data', () => {
  it('is valid as shipped', () => {
    expect(() => loadGameData()).not.toThrow();
  });

  it('fails loudly on a bad field', () => {
    const bad = { ...rawGameData, snow: { ...rawGameData.snow, depthM: -1 } };
    expect(() => parseGameData(bad)).toThrow(GameDataError);
    expect(() => parseGameData(bad)).toThrow(/snow\.depthM/);
  });

  it('fails loudly on a career nobody could play', () => {
    const { career } = rawGameData;
    const [first, ...rest] = career.neighbors;
    const withCareer = (change: object): unknown => ({
      ...rawGameData,
      career: { ...career, ...change },
    });
    const says = (change: object, what: RegExp): void => {
      expect(() => parseGameData(withCareer(change))).toThrow(what);
    };
    says({ neighbors: [{ ...first, house: 'gone' }, ...rest] }, /no house with this id/);
    says({ neighbors: [first, first, ...rest] }, /share this id/);
    says({ neighbors: career.neighbors.slice(0, 3) }, /Too few of them can call/);
    says({ missions: { ...career.missions, list: ['gone'] } }, /no neighbor with this id/);
    says(
      { missions: { ...career.missions, list: ['alder', 'sorrel', 'linden'] } },
      /the rest wait for it/,
    );
    says(
      { urgent: { ...career.urgent, who: [{ id: 'mill', says: 'Quick', by: ['morning'] }] } },
      /only ever call the once/,
    );
    says({ urgent: { ...career.urgent, everyDays: [5, 2] } }, /more than the most/);
    says({ spare: 5 }, /than there is room for/);
    const { waits } = career.weather;
    says(
      { weather: { ...career.weather, waits: { ...waits, meanwhile: ['deep', 'wet'] } } },
      /falls while it is meant to wait/,
    );
    says({ neighbors: [{ ...first, needs: 'hands' }, ...rest] }, /no way to get this tool/i);
    says({ tools: ['pusher'] }, /a shovel that lifts/);
    const [ware] = career.shop;
    says({ shop: [ware, ware] }, /sells this twice/);
    says({ shop: [{ ...ware, tool: 'red' }] }, /something they start with/);
    says({ shop: [{ ...ware, needs: 'steel' }] }, /waits for something/);
  });

  it('fails loudly over somebody who could never turn up, and what nobody could ever buy', () => {
    const says = (change: object, what: RegExp): void => {
      expect(() => parseGameData({ ...rawGameData, ...change })).toThrow(what);
    };
    const { leavers, people, thrower } = rawGameData;
    const doctor = leavers.who.find((w) => w.id === 'doctor');
    says({ leavers: { ...leavers, who: [{ ...doctor, only: 'hall' }] } }, /ever calls about/);
    const [, rowan, larch] = people.onPorch;
    const out = (who: object): object => ({ people: { ...people, onPorch: [who] } });
    says(out({ ...rowan, since: 'halloran' }), /might never come out/);
    says(out({ ...larch, house: 'barn' }), /nothing for sale here/);
    says(out({ ...larch, sells: false }), /no porch/);
    const { sale } = thrower;
    says({ thrower: { ...thrower, sale: { ...sale, after: 'drift' } } }, /ever do this first/);
  });

  it('fails loudly when numbers disagree across files', () => {
    const bad = {
      ...rawGameData,
      yard: { ...rawGameData.yard, snowman: { x: 40, z: 0, yawDeg: 0, kind: 'tall' } },
    };
    expect(() => parseGameData(bad)).toThrow(/out of the yard/);
  });
});
