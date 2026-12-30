import * as THREE from 'three';
import { standing } from '../core/drive';
import { newPlow } from '../core/plow';
import type { PlowStand } from '../core/plowSale';
import type { GameData, RideId } from '../data';
import { words } from './lettering';
import { PlowView } from './plowView';
import { BLOCK, Pieces, PLANKS } from './propKit';
import type { Kit } from './yardView';

const [RED, INK, CARD, WOOD] = [0xb3231a, 0x1c1d20, 0xdccfae, 0x8a6a45];

/** The plow somebody's selling: all of it, off the truck and up on blocks, with a sign they've painted themselves. */
export class PlowForSale {
  /** In the town's own metres. */
  readonly group = new THREE.Group();

  constructor(data: GameData, kit: Kit, { x, z, yaw }: PlowStand) {
    const [on, mount] = Object.entries(data.plow.mounts)[0] ?? [];
    if (!on || !mount) throw new Error('There is nothing to put a plow on');
    // The same one they'll have on the front of theirs, with nothing behind it yet.
    const plow = { ...newPlow(data, on as RideId), up: 0, angle: 0 };
    const back = mount.aheadM - FRONT_M;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const view = new PlowView(data, kit.gear, null, plow);
    view.update(plow, standing({ x: x - s * back, z: z + c * back }, yaw, plow.on), () => 0, 0, 0);

    const p = new Pieces();
    const { postM } = mount;
    const [post, low] = [view.backM - FRONT_M, postM * 0.42 - 0.04];
    for (const side of [-1, 1])
      for (let n = 0; n < 2; n++)
        p.box(0.2, low / 2 - 0.01, 0.4, {
          colour: 0x8e9093,
          pattern: BLOCK,
          at: [side * 0.36, (low / 2) * (n + 0.5), post + 0.2],
          turn: [0, (n - 0.5) * side * 0.16, 0],
        });
    // Its front faces the way the plow does.
    p.frame = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(-0.2, Math.PI, 0.02, 'YXZ'))
      .setPosition(0.62, 0.42, -FRONT_M - 0.24);
    p.box(1.1, 0.84, 0.014, { colour: CARD, pattern: PLANKS });
    for (const side of [-1, 1])
      p.box(0.05, 0.8, 0.02, { colour: WOOD, at: [side * 0.42, -0.01, -0.016] });
    const { price } = data.plow.sale;
    const lines: [string, number, number, number][] = [
      ['SNOWPLOW', 0.27, 0.13, INK],
      ['FOR SALE', 0.09, 0.13, RED],
      [`$${String(price)}`, -0.12, 0.17, INK],
      ['ASK INSIDE', -0.31, 0.08, INK],
    ];
    for (const [text, y, tall, colour] of lines) {
      const letters = new Pieces();
      words(letters, text, [0, y], tall, 0.01, colour, 1);
      p.join(letters, p.frame);
    }
    const props = new THREE.Mesh(p.geometry(), kit.prop());
    props.position.set(x, 0, z);
    props.rotation.y = -yaw;
    view.group.traverse((o) => (o.castShadow = true));
    props.castShadow = props.receiveShadow = true;
    this.group.add(view.group, props);
  }
}

/** How far out in front of the middle of where it stands the blade is (m). */
const FRONT_M = 0.45;
