import * as THREE from 'three';
import { type Motor, rideOf, standing } from '../core/drive';
import { newPlow } from '../core/plow';
import { newThrower } from '../core/thrower';
import type { GearStand } from '../core/gearSale';
import type { Fitted, GameData, RideId } from '../data';
import { words } from './lettering';
import { PlowView } from './plowView';
import { ThrowerView } from './throwerView';
import { BLOCK, Pieces, PLANKS } from './propKit';
import type { Kit } from './yardView';

const [RED, INK, CARD, WOOD] = [0xb3231a, 0x1c1d20, 0xdccfae, 0x8a6a45];

/** Up on what, from the front back (m), and what the sign says it is. */
const STANDS: Record<Fitted, { sign: string; tall: number; blocks: (back: number) => number[] }> = {
  plow: { sign: 'SNOWPLOW', tall: 0.13, blocks: (back) => [back + 0.2] },
  thrower: { sign: 'SNOWBLOWER', tall: 0.115, blocks: (back) => [back + 0.5, back + 0.15] },
};

/** What somebody's selling for the front of a truck: all of it, off the truck, with a sign they've painted themselves. */
export class GearForSale {
  /** In the town's own metres. */
  readonly group = new THREE.Group();
  readonly what: Fitted;

  constructor(data: GameData, kit: Kit, { what, x, z, yaw }: GearStand) {
    this.what = what;
    const { mounts, sale } = data[what];
    const [on, mount] = Object.entries(mounts)[0] ?? [];
    if (!on || !mount) throw new Error('There is nothing to put this on');
    // The same one they'll have on the front of theirs, with nothing behind it yet.
    const back = mount.aheadM - FRONT_M;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const at = standing({ x: x - s * back, z: z + c * back }, yaw, on as RideId);
    const view = this.#shown(data, kit, what, at);

    const p = new Pieces();
    const [post, low] = [
      what === 'plow' ? mount.aheadM - rideOf(data, on as RideId).d / 2 - 0.02 - FRONT_M : 0.75,
      mount.postM * 0.42 - 0.04,
    ];
    const { sign, tall, blocks } = STANDS[what];
    for (const under of blocks(post))
      for (const side of [-1, 1])
        for (let n = 0; n < 2; n++)
          p.box(0.2, low / 2 - 0.01, 0.4, {
            colour: 0x8e9093,
            pattern: BLOCK,
            at: [side * 0.36, (low / 2) * (n + 0.5), under],
            turn: [0, (n - 0.5) * side * 0.16, 0],
          });
    // Its front faces the way the plow does.
    p.frame = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(-0.2, Math.PI, 0.02, 'YXZ'))
      .setPosition(0.62, 0.42, -FRONT_M - 0.24);
    p.box(1.1, 0.84, 0.014, { colour: CARD, pattern: PLANKS });
    for (const side of [-1, 1])
      p.box(0.05, 0.8, 0.02, { colour: WOOD, at: [side * 0.42, -0.01, -0.016] });
    const lines: [string, number, number, number][] = [
      [sign, 0.27, tall, INK],
      ['FOR SALE', 0.09, 0.13, RED],
      [`$${String(sale.price)}`, -0.12, 0.17, INK],
      ['ASK INSIDE', -0.31, 0.08, INK],
    ];
    for (const [text, y, high, colour] of lines) {
      const letters = new Pieces();
      words(letters, text, [0, y], high, 0.01, colour, 1);
      p.join(letters, p.frame);
    }
    const props = new THREE.Mesh(p.geometry(), kit.prop());
    props.position.set(x, 0, z);
    props.rotation.y = -yaw;
    view.traverse((o) => (o.castShadow = true));
    props.castShadow = props.receiveShadow = true;
    this.group.add(view, props);
  }

  #shown(data: GameData, kit: Kit, what: Fitted, at: Motor): THREE.Group {
    if (what === 'plow') {
      const plow = { ...newPlow(data, at.is), up: 0, angle: 0 };
      const view = new PlowView(data, kit.gear, null, plow);
      view.update(plow, at, () => 0, 0, 0);
      return view.group;
    }
    const thrower = { ...newThrower(data, at.is), up: 0, chute: 0.7 };
    const view = new ThrowerView(data, kit.gear, thrower);
    view.update(thrower, at, 0, 0);
    return view.group;
  }
}

/** How far out in front of the middle of where it stands the blade is (m). */
const FRONT_M = 0.45;
