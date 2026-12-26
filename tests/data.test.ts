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

  it('fails loudly on a career job nobody could do', () => {
    const job = rawGameData.career.jobs[0];
    const withJob = (change: object): unknown => ({
      ...rawGameData,
      career: { jobs: [{ ...job, ...change }] },
    });
    expect(() => parseGameData(withJob({ house: 'gone' }))).toThrow(/no house with this id/);
    expect(() => parseGameData(withJob({ tools: ['pusher'] }))).toThrow(/a shovel that lifts/);
  });

  it('fails loudly when numbers disagree across files', () => {
    const bad = {
      ...rawGameData,
      yard: { ...rawGameData.yard, snowman: { x: 40, z: 0, yawDeg: 0 } },
    };
    expect(() => parseGameData(bad)).toThrow(/out of the yard/);
  });
});
