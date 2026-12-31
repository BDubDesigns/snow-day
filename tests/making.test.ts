import { describe, expect, it } from 'vitest';
import { atOnce } from '../src/core/atOnce';
import { CarSnow } from '../src/core/carSnow';
import { atHouse } from '../src/core/house';
import { SnowField } from '../src/core/snowField';
import { stormOf } from '../src/core/storm';
import { buildingYard, buildYard } from '../src/view/yardProps';
import { game } from './play';

// Yards are got ready while somebody's looking round the garage, so it's done in slivers. What comes out has to be the
// very same thing as when it's all done at once.
describe.each(game.houses.map((h) => h.id))('getting %s ready a little at a time', (id) => {
  const data = atHouse(game, id);
  const storm = stormOf(data, 'wet');

  it('lays the same snow, on the ground and on the car', () => {
    const [now, slowly] = [new SnowField(data, storm), atOnce(SnowField.making(data, storm))];
    expect(slowly.amount.some((m) => m > 0)).toBe(false);
    slowly.fall();
    // Compared by hand, since there's a quarter of a million of them.
    for (const what of ['amount', 'pack', 'churn', 'ground', 'solid'] as const)
      expect(
        now[what].every((v, k) => v === slowly[what][k]),
        what,
      ).toBe(true);
    const cars = [new CarSnow(data, storm), new CarSnow(data, storm, undefined, { later: true })];
    const [a, b] = cars as [CarSnow, CarSnow];
    expect(b.amount.some((m) => m > 0)).toBe(false);
    b.fall();
    for (const what of ['amount', 'base', 'holds', 'cling'] as const)
      expect(
        a[what].every((v, k) => v === b[what][k]),
        what,
      ).toBe(true);
  });

  it('builds the same house, in enough steps that no one of them is long', () => {
    const steps = buildingYard(data);
    let n = 0;
    for (; !steps.next().done; n++);
    expect(n).toBeGreaterThan(8);
    const [now, slowly] = [buildYard(data), atOnce(buildingYard(data))];
    expect(slowly.glows).toEqual(now.glows);
    expect(slowly.chimney).toEqual(now.chimney);
    const [p, q] = [now, slowly].map((y) => y.solid.getAttribute('position'));
    expect(p?.count).toBe(q?.count);
  });
});
