import * as THREE from 'three';
import { CarShape } from '../../core/carShape';
import type { GameData } from '../../data';

/** How the lid of the boot runs along the car, how far to each side, and how far up it goes (radians). */
const LID = { front: -1.53, back: -2.11, halfW: 0.63, up: 1.32 };

/** A sheet lying on the back of the car, a little over its paint. */
function onTheBack(shape: CarShape, by: number, inM: number): THREE.BufferGeometry {
  const [nx, nz] = [10, 6];
  const pos: number[] = [];
  const index: number[] = [];
  const [w, f, b] = [LID.halfW - inM, LID.front - inM, LID.back + inM];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const [x, z] = [((i / nx) * 2 - 1) * w, f + ((b - f) * j) / nz];
      pos.push(x, shape.deck(x, z) + by, z);
      if (i === nx || j === nz) continue;
      const k = j * (nx + 1) + i;
      index.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * The boot with its lid up. The car's body is all one piece, so what's drawn is the dark of the inside, lying where
 * the lid was, with a rubber edge round it, and the lid stood up on its hinges.
 */
export function openBoot(data: GameData): THREE.Group {
  const shape = new CarShape(data);
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({
    color: data.drive.paint,
    roughness: 0.38,
    metalness: 0.2,
  });
  const flat = (colour: number): THREE.MeshBasicMaterial =>
    new THREE.MeshBasicMaterial({ color: colour });
  group.add(
    new THREE.Mesh(onTheBack(shape, 0.012, 0), flat(0x16181b)),
    new THREE.Mesh(onTheBack(shape, 0.016, 0.035), flat(0x050506)),
  );
  const lid = new THREE.Group();
  const y = shape.deck(0, LID.front);
  lid.position.set(0, y + 0.03, LID.front);
  lid.rotation.x = LID.up;
  const under = new THREE.MeshLambertMaterial({ color: 0x4a4d52, side: THREE.BackSide });
  for (const [by, mat] of [
    [0.03, paint],
    [0, under],
  ] as const) {
    const skin = new THREE.Mesh(onTheBack(shape, by, by ? 0 : 0.02), mat);
    skin.position.set(0, -y, -LID.front);
    lid.add(skin);
  }
  // The back edge of it, folded down over the lamps, with the lock in the middle.
  const edge = new THREE.Mesh(new THREE.BoxGeometry(LID.halfW * 2, 0.1, 0.025), paint);
  edge.position.set(0, shape.deck(0, LID.back) - y - 0.02, LID.back - LID.front);
  lid.add(edge);
  group.add(lid);
  // The two arms that hold it up.
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.34, 0.02), flat(0x24272a));
    arm.position.set(s * (LID.halfW - 0.06), y + 0.14, LID.front - 0.13);
    arm.rotation.x = -0.35;
    group.add(arm);
  }
  return group;
}
