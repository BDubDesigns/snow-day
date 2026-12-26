import * as THREE from 'three';
import { softBox } from '../propKit';
import { asGear, joinGear, METAL, PLASTIC, SNOW } from './material';

const YELLOW = 0xe0a21a;
const DARK = 0x17191d;

/** The bar to hold is this far above the bottom of the hopper. */
export const SALT_GRIP_M = 0.27;

/** A hand spreader: a hopper full of salt under a carry handle, with a shaker plate underneath. */
export function saltGeometry(): THREE.BufferGeometry {
  const hopper = softBox(0.23, 0.17, 0.15, 0.02, 7);
  const p = hopper.getAttribute('position');
  // Narrower toward the plate, so the salt slides down to it.
  for (let i = 0; i < p.count; i++) {
    const k = 0.7 + 0.3 * THREE.MathUtils.clamp(p.getY(i) / 0.17 + 0.5, 0, 1);
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  hopper.computeVertexNormals();
  const parts = [
    asGear(hopper.translate(0, 0.115, 0), PLASTIC, YELLOW, 0.16),
    asGear(softBox(0.18, 0.018, 0.12, 0.006, 5).translate(0, 0.024, 0), PLASTIC, DARK),
    asGear(softBox(0.245, 0.014, 0.162, 0.006, 5).translate(0, 0.196, 0), PLASTIC, DARK),
    asGear(softBox(0.2, 0.03, 0.12, 0.014, 6).translate(0, 0.203, 0), SNOW, 0xffffff),
  ];
  // The handle: two posts and a bar to hold.
  for (const s of [-1, 1])
    parts.push(
      asGear(
        new THREE.CylinderGeometry(0.008, 0.009, 0.075, 10).translate(s * 0.085, 0.234, 0),
        METAL,
        0xaeb5bc,
      ),
    );
  parts.push(
    asGear(
      new THREE.CylinderGeometry(0.0145, 0.0145, 0.19, 14)
        .rotateZ(Math.PI / 2)
        .translate(0, SALT_GRIP_M, 0),
      PLASTIC,
      DARK,
    ),
  );
  return joinGear(parts);
}
