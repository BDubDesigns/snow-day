import * as THREE from 'three';
import type { Trunk } from '../../core/trunk';
import type { GameData } from '../../data';
import { bunchGeometry } from '../gear/firecracker';
import { words } from '../lettering';
import { Pieces, PLANKS } from '../propKit';
import { softShade } from '../softShade';
import type { Kit } from '../yardView';

const [RED, INK, CARD, WOOD, TIN] = [0xb3231a, 0x1c1d20, 0xdccfae, 0x8a6a45, 0x3a3f45];

/** What's out behind his car at night: a crate of them under a lantern, and a bit of cardboard that says how much. */
export class TrunkView {
  /** In the town's own metres. */
  readonly group = new THREE.Group();

  constructor(data: GameData, kit: Kit, { x, z, yaw, sells }: Trunk) {
    const price = data.career.shop.find((w) => w.tool === sells)?.price ?? 0;
    const p = new Pieces();
    // The bumper's toward -z from where they stand. All of it is off to one side, so there's room to stand there.
    const [cx, cz] = [0.62, -0.5];
    for (const side of [-1, 1]) {
      p.box(0.56, 0.3, 0.025, { colour: WOOD, pattern: PLANKS, at: [cx, 0.15, cz + side * 0.19] });
      p.box(0.025, 0.3, 0.38, { colour: WOOD, pattern: PLANKS, at: [cx + side * 0.27, 0.15, cz] });
    }
    p.box(0.52, 0.02, 0.36, { colour: TIN, at: [cx, 0.17, cz] });
    // The lantern stands on the snow on the other side.
    const [lx, lz] = [-0.68, -0.48];
    p.box(0.15, 0.05, 0.15, { colour: TIN, at: [lx, 0.025, lz] });
    p.box(0.13, 0.05, 0.13, { colour: TIN, at: [lx, 0.25, lz] });
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        p.box(0.012, 0.2, 0.012, { colour: TIN, at: [lx + a * 0.055, 0.14, lz + b * 0.055] });
    // And the sign leans on the front of the crate, to be read from where they'd stand.
    p.frame = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(-0.22, -0.3, 0.03, 'YXZ'))
      .setPosition(cx + 0.02, 0.2, cz + 0.27);
    p.box(0.58, 0.38, 0.01, { colour: CARD });
    const lines: [string, number, number, number][] = [
      ['BANG!', 0.07, 0.12, RED],
      [`$${String(price)} EACH`, -0.09, 0.085, INK],
    ];
    for (const [text, y, high, colour] of lines) {
      const letters = new Pieces();
      words(letters, text, [0, y], high, 0.007, colour, 1);
      p.join(letters, p.frame);
    }
    const props = new THREE.Mesh(p.geometry(), kit.prop());
    props.castShadow = props.receiveShadow = true;

    // Heaped on their backs, each on the last.
    const bunch = bunchGeometry();
    HEAP.forEach(([bx, bz, turn], i) => {
      const one = new THREE.Mesh(bunch, kit.gear);
      one.rotation.set(-Math.PI / 2, 0, turn);
      one.position.set(cx + bx, 0.24 + i * 0.022, cz + bz - Math.cos(turn) * 0.17);
      one.castShadow = true;
      this.group.add(one);
    });
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), FLAME);
    flame.scale.y = 1.35;
    flame.position.set(lx, 0.135, lz);
    const under = softShade(0.7, 0.55, 0.4, 0.5);
    under.position.set(cx, 0.03, cz);
    this.group.add(props, flame, under);
    this.group.position.set(x, 0, z);
    this.group.rotation.y = -yaw;
  }
}

/** Where each bunch lies in the crate (m), and which way it's turned. */
const HEAP: readonly [number, number, number][] = [
  [-0.14, -0.07, 0.3],
  [0.1, -0.08, -0.4],
  [-0.1, 0.07, 2.8],
  [0.14, 0.08, 3.5],
];
const FLAME = new THREE.MeshBasicMaterial({ color: 0xffd489, toneMapped: false });
