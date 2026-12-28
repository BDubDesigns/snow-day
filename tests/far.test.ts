import * as THREE from 'three';
import { expect, it } from 'vitest';
import { CarSnow } from '../src/core/carSnow';
import { atHouse } from '../src/core/house';
import { newSnowman } from '../src/core/snowman';
import { Solids } from '../src/core/solids';
import { lotAt, toTown } from '../src/core/town';
import { plant } from '../src/core/woods';
import { FarCar } from '../src/view/car/farCar';
import { risen } from '../src/view/haze';
import { FarSnowman } from '../src/view/snowmanView';
import { TreesView } from '../src/view/treesView';
import { buildYard } from '../src/view/yardProps';
import { data } from './play';

const plain = new THREE.MeshLambertMaterial();
const tris = (g: THREE.BufferGeometry): number => (g.index?.count ?? 0) / 3;
const box = (g: THREE.BufferGeometry): THREE.Box3 => {
  g.computeBoundingBox();
  return g.boundingBox as THREE.Box3;
};
/** The meshes for the trees nobody's near. The first one's for the rest. */
const faint = (view: TreesView): THREE.InstancedMesh[] =>
  Array.from(
    { length: view.group.children.length - 1 },
    (_, i) => view.group.children[i + 1] as THREE.InstancedMesh,
  );

it('draws every tree in the town, however few can be cut properly', () => {
  const trees = plant(data.town);
  const { farPines } = data.look.tiers.phone;
  const view = new TreesView(trees, farPines, () => plain);
  const near = view.group.children[0] as THREE.InstancedMesh;
  expect(faint(view).reduce((n, m) => n + m.count, 0)).toBe(trees.length);
  for (const at of [
    { x: 0, z: -100 },
    { x: 0, z: 80 },
  ]) {
    view.pick(at, 215);
    expect(near.count).toBeGreaterThan(5);
    expect(near.count).toBeLessThanOrEqual(farPines);
  }
  expect(tris(faint(view)[0]?.geometry as THREE.BufferGeometry)).toBeLessThan(80);
});

it('leaves out the trees beyond the haze', () => {
  const view = new TreesView(plant(data.town), 46, () => plain);
  const shown = (seenM: number): number => {
    view.setEye({ x: 0, z: 0 }, seenM);
    return faint(view).filter((m) => m.visible).length;
  };
  expect(shown(74)).toBeLessThan(shown(215));
});

it('lets things rise out of the haze instead of popping up', () => {
  expect(risen(100, 215)).toBe(1);
  expect(risen(215, 215)).toBe(0);
  for (let m = 160; m < 215; m += 0.5)
    expect(Math.abs(risen(m, 215) - risen(m + 0.5, 215))).toBeLessThan(0.03);
  // Whatever fell, it's thick by then.
  for (const { look } of data.storms) {
    const { nearM, farM } = look.fog ?? data.look.fog;
    const t = (Math.min(data.town.seenM, farM) * 0.9 - nearM) / (farM - nearM);
    expect(t * t * (3 - 2 * t)).toBeGreaterThan(0.85);
  }
});

it('keeps a yard the same size and shape from over the road, for a lot less', () => {
  for (const { house } of data.town.homes) {
    const at = atHouse(data, house);
    const [near, far] = [buildYard(at), buildYard(at, true)];
    const [a, b] = [box(near.solid), box(far.solid)];
    expect(a.min.distanceTo(b.min), house).toBeLessThan(0.25);
    expect(a.max.distanceTo(b.max), house).toBeLessThan(0.25);
    expect(tris(far.solid), house).toBeLessThan(tris(near.solid) * 0.55);
  }
});

it('shows the snowman and the car from over the road as they were left', () => {
  const at = atHouse(data, 'drive');
  const man = newSnowman(at);
  const far = new FarSnowman(at, plain);
  const tall = box(far.mesh.geometry).max.y;
  expect(tall).toBeGreaterThan(1.6);
  expect(tris(far.mesh.geometry)).toBeLessThan(2500);
  far.update({ ...man, headHp: 0, hatOn: false });
  expect(box(far.mesh.geometry).max.y).toBeLessThan(tall - 0.4);

  const snow = new CarSnow(at);
  const car = new FarCar(snow, 0x1d4a4f, plain);
  expect(tris(car.mesh.geometry)).toBeLessThan(1200);
  const deep = box(car.mesh.geometry).max.y;
  snow.amount.fill(0);
  car.update();
  expect(box(car.mesh.geometry).max.y).toBeLessThan(deep - 0.05);
});

it('has cars by the bar that nobody can walk or drive through, well off the road', () => {
  const bar = data.town.landmarks.find((l) => l.id === 'bar');
  if (!bar) throw new Error('no bar');
  expect(bar.posts).toHaveLength(6);
  const solids = new Solids(data);
  const main = data.town.streets.find((s) => s.id === bar.street);
  bar.posts.forEach((post, i) => {
    const { x, z } = toTown(lotAt(data.town, bar), post);
    expect(Math.abs(x)).toBeGreaterThan((main?.halfM ?? 0) + 5);
    // Coming at the nose of it from the street.
    if (i % 2) expect(solids.keepOut(x + 1.2, z, 0.3).x - x).toBeCloseTo(1.8);
  });
});
