import * as THREE from 'three';
import type { CarShape } from '../../core/carShape';
import { softBox } from '../propKit';
import { BODY, CABIN, METAL, type Shell, TRIM, TYRE } from './body';

const lathe = (rows: readonly (readonly [number, number])[], steps: number): THREE.BufferGeometry =>
  new THREE.LatheGeometry(
    rows.map(([r, y]) => new THREE.Vector2(r, y)),
    steps,
  );

/** The middles of its four wheels, the nose's two first. */
export function hubs({
  data: { tyre, axles },
  halfW,
}: CarShape): { at: [number, number, number]; side: number }[] {
  return [...axles]
    .sort((a, b) => b - a)
    .flatMap((z) =>
      [1, -1].map((side) => ({
        at: [side * (halfW - tyre.inM - tyre.w / 2), tyre.r, z] as [number, number, number],
        side,
      })),
    );
}

/** A winter wheel: a fat tyre on a dished steel rim. Its outer face looks along +y. */
export function wheel(
  shell: Shell,
  r: number,
  w: number,
  at: [number, number, number],
  side: number,
): void {
  const turn: [number, number, number] = [0, 0, (-side * Math.PI) / 2];
  const h = w / 2;
  shell.add(
    lathe(
      [
        [r * 0.62, -h * 0.9],
        [r * 0.86, -h],
        [r * 0.97, -h * 0.84],
        [r, -h * 0.55],
        [r, h * 0.55],
        [r * 0.97, h * 0.84],
        [r * 0.87, h],
        [r * 0.7, h * 0.98],
        [r * 0.655, h * 0.86],
      ],
      40,
    ),
    TYRE,
    0x17181a,
    at,
    turn,
  );
  shell.add(
    lathe(
      [
        [r * 0.655, h * 0.86],
        [r * 0.645, h * 0.94],
        [r * 0.615, h * 0.92],
        [r * 0.595, h * 0.62],
        [r * 0.53, h * 0.5],
        [r * 0.4, h * 0.66],
        [r * 0.25, h * 0.72],
        [r * 0.2, h * 0.86],
        [r * 0.08, h * 0.92],
        [0, h * 0.92],
      ],
      40,
    ),
    METAL,
    0xb4bac0,
    at,
    turn,
  );
  // Vent holes round the rim, and the nuts that hold it on.
  const up = new THREE.Vector3(side, 0, 0);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const out = new THREE.Vector3(0, Math.cos(a), Math.sin(a));
    const p = new THREE.Vector3(...at)
      .addScaledVector(out, r * 0.475)
      .addScaledVector(up, h * 0.575);
    shell.add(
      new THREE.SphereGeometry(1, 8, 5).scale(0.006, 0.026, 0.019),
      TRIM,
      0x050506,
      p.toArray(),
      [-a, 0, 0],
    );
    if (i % 2) continue;
    const q = new THREE.Vector3(...at).addScaledVector(out, r * 0.29).addScaledVector(up, h * 0.72);
    shell.add(
      new THREE.CylinderGeometry(0.009, 0.009, 0.014, 6),
      METAL,
      0x6d7278,
      q.toArray(),
      turn,
    );
  }
}

/** Everything bolted on to the body, and the dim cabin behind the glass. Wheels that turn are made on their own. */
export function fittings(shape: CarShape, shell: Shell, paint: number, wheels = true): void {
  const { tyre, axles, archM, clearM, mirror } = shape.data;
  const { halfW: hw, halfD: hd } = shape;
  for (const s of [1, -1]) {
    for (const z of axles) {
      if (wheels) wheel(shell, tyre.r, tyre.w, [s * (hw - tyre.inM - tyre.w / 2), tyre.r, z], s);
      // The well it turns in.
      const well = new THREE.CylinderGeometry(
        archM - 0.004,
        archM - 0.004,
        0.3,
        26,
        1,
        true,
        -Math.PI / 2 - 0.35,
        Math.PI + 0.7,
      );
      well.rotateZ(Math.PI / 2);
      shell.add(well, TRIM, 0x08090a, [s * (hw - 0.2), tyre.r, z]);
      shell.add(
        new THREE.CircleGeometry(archM, 24),
        TRIM,
        0x08090a,
        [s * (hw - 0.34), tyre.r, z],
        [0, (s * Math.PI) / 2, 0],
      );
    }
    // A mirror on a stubby arm.
    const mx = hw + mirror.outM * 0.5 - 0.005;
    shell.add(
      softBox(mirror.outM * 0.92, mirror.h, mirror.w, 0.036, 8),
      BODY + 0.4,
      paint,
      [s * mx, mirror.y, mirror.z],
      [0, s * 0.16, 0],
    );
    shell.add(
      softBox(mirror.outM * 0.76, mirror.h * 0.76, 0.012, 0.005, 4),
      METAL,
      0x9fb4c8,
      [s * mx, mirror.y, mirror.z - mirror.w / 2 - 0.001],
      [0, s * 0.16, 0],
    );
    shell.add(
      softBox(0.13, 0.05, 0.06, 0.02, 5),
      TRIM,
      0x121315,
      [s * (hw - 0.055), mirror.y - 0.062, mirror.z + 0.01],
      [0, 0, s * 0.5],
    );
    // Door handles, set in a shallow cup.
    for (const z of [-0.09, -0.86]) {
      shell.add(softBox(0.02, 0.026, 0.125, 0.009, 6), BODY + 0.4, paint, [
        s * (hw + 0.006),
        0.775,
        z,
      ]);
    }
  }
  // Floor, so there's no daylight under it.
  shell.add(new THREE.BoxGeometry(hw * 2 - 0.42, 0.1, hd * 2 - 0.3), TRIM, 0x0a0b0c, [
    0,
    clearM + 0.06,
    0,
  ]);
  for (const z of axles) {
    shell.add(
      new THREE.CylinderGeometry(0.03, 0.03, hw * 2 - 0.3, 8),
      TRIM,
      0x141516,
      [0, tyre.r, z],
      [0, 0, Math.PI / 2],
    );
  }
  shell.add(
    new THREE.CylinderGeometry(0.024, 0.024, 0.16, 12, 1, true),
    METAL,
    0x73777c,
    [-0.5, 0.235, -hd + 0.06],
    [Math.PI / 2, 0, 0],
  );
  // Wipers, parked along the foot of the front glass.
  for (const x of [0.36, -0.2]) {
    const rest = (u: number, z: number): THREE.Vector3 =>
      new THREE.Vector3(u, shape.top(u, z) + 0.012, z);
    const ends = [rest(x + 0.07, 0.925), rest(x - 0.4, 0.84)] as const;
    const mid = ends[0].clone().lerp(ends[1], 0.5);
    mid.y = shape.top(mid.x, mid.z) + 0.014;
    for (const [a, b, t] of [
      [ends[0], mid, 0.0065],
      [mid, ends[1], 0.005],
    ] as const) {
      const way = b.clone().sub(a);
      const g = new THREE.CylinderGeometry(t, t, way.length(), 6);
      g.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()),
      );
      shell.add(g, TRIM, 0x0d0e0f, a.clone().lerp(b, 0.5).toArray());
    }
  }
  // Number plates, with nothing on them to read.
  shell.add(softBox(0.31, 0.15, 0.012, 0.005, 4), METAL + 0.4, 0xe9ecef, [0, 0.735, -hd + 0.036]);

  // The cabin: seats, a dash and a wheel, only ever seen through glass.
  const cloth = 0x3a3d43;
  for (const x of [0.36, -0.36]) {
    shell.add(softBox(0.46, 0.14, 0.48, 0.05, 5), CABIN, cloth, [x, 0.5, 0.02]);
    shell.add(softBox(0.44, 0.56, 0.13, 0.055, 6), CABIN, cloth, [x, 0.8, -0.26], [-0.22, 0, 0]);
    shell.add(softBox(0.23, 0.15, 0.09, 0.04, 6), CABIN, cloth, [x, 1.135, -0.35], [-0.12, 0, 0]);
  }
  shell.add(softBox(1.26, 0.14, 0.46, 0.05, 5), CABIN, cloth, [0, 0.52, -0.82]);
  shell.add(softBox(1.24, 0.5, 0.13, 0.05, 6), CABIN, cloth, [0, 0.8, -1.12], [-0.32, 0, 0]);
  shell.add(softBox(1.4, 0.24, 0.42, 0.07, 6), CABIN, 0x202226, [0, 0.8, 0.72]);
  shell.add(softBox(1.36, 0.05, 0.42, 0.02, 3), CABIN, 0x24262a, [0, 0.905, -1.28]);
  shell.add(
    new THREE.TorusGeometry(0.175, 0.014, 8, 28),
    CABIN,
    0x101113,
    [0.36, 0.9, 0.42],
    [0.42, 0, 0],
  );
  shell.add(
    new THREE.BoxGeometry(0.3, 0.035, 0.02),
    CABIN,
    0x15161a,
    [0.36, 0.9, 0.42],
    [0.42, 0, 0],
  );
  shell.add(new THREE.BoxGeometry(1.44, 0.02, 2.4), CABIN, 0x17181b, [0, 0.36, -0.3]);
  shell.add(softBox(0.2, 0.055, 0.02, 0.009, 3), CABIN, 0x0f1012, [0, 1.235, 0.27]);
}
