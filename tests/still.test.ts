import * as THREE from 'three';
import { expect, test } from 'vitest';
import { leaveStill } from '../src/quality/still';

const theirs: unknown = Reflect.get(THREE.Object3D.prototype, 'updateMatrixWorld');

/** A little town: some things that stay put, some that move, one placed by hand, and all of it turned now and then. */
function town(): { root: THREE.Scene; all: THREE.Object3D[]; step: (i: number) => void } {
  const root = new THREE.Scene();
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  root.add(group);
  const [house, car, wheel, hand, head] = Array.from({ length: 5 }, () => new THREE.Object3D()) as [
    THREE.Object3D,
    THREE.Object3D,
    THREE.Object3D,
    THREE.Object3D,
    THREE.Object3D,
  ];
  house.position.set(4, 0, 2);
  wheel.position.set(0.7, 0.3, 1);
  hand.matrixAutoUpdate = false;
  group.add(house, car);
  car.add(wheel);
  root.add(head);
  head.add(hand);
  const step = (i: number): void => {
    if (i % 3 === 1) car.position.x += 0.4;
    if (i % 4 === 2) wheel.rotation.x += 0.2;
    // Whoever sets this one never says so.
    if (i % 2) hand.matrix.makeRotationY(i).setPosition(i, 0, 1);
    if (i === 5) group.matrix.makeRotationY(1).setPosition(3, 0, -2);
    if (i === 7) house.add(wheel);
    if (i === 9) house.scale.setScalar(2);
    if (i === 11) head.quaternion.set(0, 1, 0, 0);
  };
  return { root, all: [group, house, car, wheel, hand, head], step };
}

test('what stands still is left alone, and everything still ends up where three.js would have it', () => {
  const [a, b] = [town(), town()];
  for (let i = 0; i < 24; i++) {
    a.step(i);
    b.step(i);
    // three.js itself only hears about one that's set by hand if it's told.
    a.root.traverse((o) => (o.matrixWorldNeedsUpdate = true));
    Reflect.set(THREE.Object3D.prototype, 'updateMatrixWorld', theirs);
    a.root.updateMatrixWorld();
    leaveStill();
    b.root.updateMatrixWorld();
    b.all.forEach((o, n) => {
      expect(o.matrixWorld.elements).toEqual(a.all[n]?.matrixWorld.elements);
    });
  }
});

test('nothing is worked out for a town where nothing moves', () => {
  leaveStill();
  const { root, all } = town();
  root.updateMatrixWorld();
  let n = 0;
  for (const o of all) {
    const { matrixWorld } = o;
    const own = matrixWorld.multiplyMatrices.bind(matrixWorld);
    matrixWorld.multiplyMatrices = (x, y) => (n++, own(x, y));
  }
  root.updateMatrixWorld();
  expect(n).toBe(0);
});
