import { describe, expect, it } from 'vitest';
import { parkedAt } from '../src/core/drive';
import { atHouse } from '../src/core/house';
import { goalsIn, goTo, reached, stopAt, whoseIs } from '../src/core/places';
import { letOut, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { newGame } from '../src/core/state';
import { toTown } from '../src/core/town';
import { game as data } from './play';

const town = townOf(data);
const goals = goalsIn(data);

describe('the map', () => {
  it('has every house and the store on it, each inside the picture', () => {
    for (const { house } of data.town.homes) expect(goals.map((g) => g.id)).toContain(house);
    expect(goals.map((g) => g.id)).toContain('store');
    const { minX, minZ, sideM } = data.town.map;
    for (const { x, z, name } of goals) {
      expect(name.length).toBeGreaterThan(2);
      expect(Math.min(x - minX, z - minZ)).toBeGreaterThan(0);
      expect(Math.max(x - minX, z - minZ)).toBeLessThan(sideM);
    }
  });

  it('calls each house by who lives there, whatever else is done from out front of it', () => {
    const whose = Object.fromEntries(goals.map((g) => [g.id, whoseIs(data, g.id)]));
    expect(whose).toMatchObject({
      ...{ single: "Mrs. Alder's", short: "The Birches'", drive: "Mr. Linden's" },
      ...{ hall: 'Town hall', grange: 'The Grange', store: null, home: null },
    });
  });

  it('stops the car clear of everything, and knows it has got there', () => {
    for (const { id } of goals) {
      const m = stopAt(data, id);
      for (const along of [-1.4, 0, 1.4]) {
        const [x, z] = [m.x + Math.sin(m.yaw) * along, m.z - Math.cos(m.yaw) * along];
        const kept = town.solids.keepOut(x, z, 0.85);
        expect(Math.hypot(kept.x - x, kept.z - z), id).toBeLessThan(0.01);
      }
      expect(reached(data, m)).toBe(id);
    }
    expect(reached(data, { ...stopAt(data, 'hall'), x: 60, z: -400 })).toBeNull();
  });

  it('parks along from whatever else of theirs is there already', () => {
    const at = atHouse(data, 'hall');
    const s = newGame(at, 'map', new SnowField(at));
    letOut(s, at, town);
    s.motor = parkedAt(data, 'hall');
    s.others = [parkedAt(data, 'drive', 'truck')];
    goTo(s, data, 'drive');
    const [truck] = s.others;
    if (!truck) throw new Error('No truck');
    expect(Math.hypot(s.motor.x - truck.x, s.motor.z - truck.z)).toBeGreaterThan(5);
    expect(reached(data, s.motor) ?? 'drive').toBe('drive');
  });

  it('takes them there in the car, with their hands free', () => {
    const at = atHouse(data, 'hall');
    const s = newGame(at, 'map', new SnowField(at));
    letOut(s, at, town);
    // Nowhere to go without one.
    goTo(s, data, 'store');
    expect(s.motor).toBeNull();
    s.motor = stopAt(data, 'hall');
    s.player.load = 0.02;
    goTo(s, data, 'store');
    const place = s.town?.place;
    if (!place) throw new Error('No town');
    const here = toTown(place, s.player);
    const stop = stopAt(data, 'store');
    expect(Math.hypot(here.x - stop.x, here.z - stop.z)).toBeLessThan(0.01);
    expect(s.motor.on).toBe(true);
    expect(s.player.load).toBe(0);
  });
});
