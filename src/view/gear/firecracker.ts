import * as THREE from 'three';
import { softBox } from '../propKit';
import { asGear, joinGear, KNIT, METAL, PLASTIC } from './material';

const RED = 0xb01818;
const PAPER = 0xd8b44a;
const FUSE = 0x6d7a55;
const LIGHTER = 0x1f5f9e;

/** Half of how long one is, how thick, and how far its fuse sticks out of the end (m). */
const HALF_M = 0.046;
const R = 0.0125;
const FUSE_M = 0.042;

/** The end of the fuse, in a firecracker's own space. It lies along x, with the fuse at the high end. */
export const FUSE_TIP = new THREE.Vector3(HALF_M + FUSE_M * 0.86, 0.014, 0.006);

/** One fat red firecracker: a paper tube with its ends crimped, two gold bands, and a twist of fuse. */
export function firecrackerGeometry(): THREE.BufferGeometry {
  const tube = new THREE.LatheGeometry(
    [
      [0, -HALF_M + 0.004],
      [R * 0.55, -HALF_M + 0.002],
      [R * 0.94, -HALF_M],
      [R, -HALF_M + 0.003],
      [R, HALF_M - 0.003],
      [R * 0.94, HALF_M],
      [R * 0.55, HALF_M - 0.002],
      [0, HALF_M - 0.004],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    18,
  );
  const band = (at: number, w: number): THREE.BufferGeometry =>
    asGear(
      new THREE.CylinderGeometry(R * 1.025, R * 1.025, w, 18, 1, true).translate(0, at, 0),
      PLASTIC,
      PAPER,
    );
  const fuse = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, HALF_M - 0.006, 0),
      new THREE.Vector3(0, HALF_M + FUSE_M * 0.35, 0.002),
      new THREE.Vector3(-0.006, HALF_M + FUSE_M * 0.65, 0.006),
      new THREE.Vector3(-0.014, HALF_M + FUSE_M * 0.86, 0.006),
    ]),
    10,
    0.0022,
    6,
  );
  const g = joinGear([
    asGear(tube, PLASTIC, RED),
    band(HALF_M * 0.62, 0.006),
    band(-HALF_M * 0.62, 0.006),
    asGear(fuse, KNIT, FUSE),
  ]);
  // Built standing up, and it lies along x.
  return g.rotateZ(-Math.PI / 2);
}

/** A bunch of them tied up to hang from a peg, with the top of the string at nought. */
export function bunchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const one = firecrackerGeometry();
  for (let row = 0; row < 4; row++)
    for (const side of [-1, 1]) {
      const g = one.clone();
      g.scale(1.7, 1.7, 1.7);
      if (side > 0) g.rotateY(Math.PI);
      g.rotateZ(side * 0.42);
      parts.push(g.translate(side * 0.105, -0.16 - row * 0.062, (row % 2) * 0.012));
    }
  const string = new THREE.CylinderGeometry(0.004, 0.004, 0.36, 8).translate(0, -0.18, 0.006);
  const ring = new THREE.TorusGeometry(0.018, 0.004, 6, 18).translate(0, -0.012, 0.006);
  return joinGear([...parts, asGear(string, KNIT, FUSE), asGear(ring, KNIT, FUSE)]);
}

/** Where the flame sits on the lighter. */
export const WICK = new THREE.Vector3(0, 0.052, 0);

/** A cheap lighter, standing up, its middle at nought. */
export function lighterGeometry(): THREE.BufferGeometry {
  return joinGear([
    asGear(softBox(0.024, 0.056, 0.013, 0.005, 5), PLASTIC, LIGHTER),
    asGear(softBox(0.02, 0.014, 0.012, 0.003, 4).translate(-0.001, 0.035, 0), METAL, 0xb4bac2),
    asGear(
      new THREE.CylinderGeometry(0.005, 0.005, 0.009, 12)
        .rotateX(Math.PI / 2)
        .translate(0.008, 0.041, 0),
      METAL,
      0x54585e,
    ),
  ]);
}
