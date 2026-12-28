import { expect, it } from 'vitest';
import { atHouse } from '../src/core/house';
import { SnowField } from '../src/core/snowField';
import { stormOf } from '../src/core/storm';
import { TILE, Tiles } from '../src/view/tiles';
import { data } from './play';

const here = atHouse(data, 'drive');
const nowhere = (): boolean => false;

function yard(): { field: SnowField; tiles: Tiles; at: number; on: () => number } {
  const field = new SnowField(here, stormOf(here, 'fresh'));
  field.takeChanged();
  const tiles = new Tiles(field, 3);
  // On the driveway, clear of any wall.
  const [a, b] = [6.6, 4].map((v, n) =>
    Math.floor((v - (n ? field.zOf(0) : field.xOf(0))) / field.cell / TILE),
  ) as [number, number];
  const at = b * tiles.cols + a;
  return { field, tiles, at, on: () => tiles.on.filter(Boolean).length };
}

/** Heaps snow in the middle of that tile, as steep as a pusher leaves it. */
function heap(field: SnowField, tiles: Tiles, at: number, m: number): void {
  const [a, b] = [at % tiles.cols, Math.floor(at / tiles.cols)];
  const [i, j] = [a * TILE + TILE / 2, b * TILE + TILE / 2];
  for (let v = -2; v <= 2; v++)
    for (let u = -2; u <= 2; u++) {
      const k = (j + v) * field.cols + i + u;
      const more = m * (1 - Math.max(Math.abs(u), Math.abs(v)) / 3);
      field.amount[k] = (field.amount[k] as number) + more;
    }
  tiles.changed([{ i0: i - 2, i1: i + 2, j0: j - 2, j1: j + 2 }]);
}

it('draws a pile finely wherever it is, and flat snow never', () => {
  const { field, tiles, at, on } = yard();
  tiles.changed([{ i0: 380, i1: 400, j0: 260, j1: 290 }]);
  tiles.look(nowhere);
  expect(tiles.on[at]).toBe(0);
  heap(field, tiles, at, 0.3);
  expect(tiles.look(nowhere)).toBe(true);
  expect(tiles.on[at]).toBe(255);
  // Nothing more to do till the snow changes again.
  const many = on();
  expect(tiles.look(nowhere)).toBe(false);
  expect(on()).toBe(many);
});

it('waits for the player to move off a pile, then draws it the same as if they had never been there', () => {
  const near = yard();
  const far = yard();
  for (const { field, tiles, at } of [near, far]) heap(field, tiles, at, 0.3);
  expect(near.tiles.look(() => true)).toBe(false);
  expect(near.on()).toBe(0);
  near.tiles.look(nowhere);
  far.tiles.look(nowhere);
  expect(near.tiles.on).toEqual(far.tiles.on);
});

it('goes back to the plain sheet once the pile is gone, or new snow falls', () => {
  const { field, tiles, at, on } = yard();
  heap(field, tiles, at, 0.3);
  tiles.look(nowhere);
  heap(field, tiles, at, -0.3);
  tiles.look(nowhere);
  expect(tiles.on[at]).toBe(0);
  heap(field, tiles, at, 0.3);
  tiles.look(nowhere);
  tiles.changed([{ i0: 0, i1: field.cols - 1, j0: 0, j1: field.rows - 1 }]);
  expect(on()).toBe(0);
  // Whoever draws them has to hear of it, or the holes they covered stay sunk with nothing over them.
  expect(tiles.look(nowhere)).toBe(true);
  expect(tiles.look(nowhere)).toBe(false);
});
