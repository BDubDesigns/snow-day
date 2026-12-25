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

  it('fails loudly when numbers disagree across files', () => {
    const bad = {
      ...rawGameData,
      yard: { ...rawGameData.yard, snowman: { x: 40, z: 0, yawDeg: 0 } },
    };
    expect(() => parseGameData(bad)).toThrow(/out of the yard/);
  });
});
