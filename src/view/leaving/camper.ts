import * as THREE from 'three';
import { type Pieces, WHITE } from '../propKit';
import { cut } from '../houseKit';

// Somebody's old motor home, all packed for the winter. It faces +z, with the middle of it at the origin.

const CREAM = 0xe9e2cf;
const STRIPES = [0x8a4b2a, 0xc9762f, 0xe3ac4a];
const GLASS = 0x2a343d;
const CHROME = 0xb9bec2;
const BLACK = 0x1e2023;
/** How big its wheels are, where they are along it, and how far out (m). */
export const WHEELS = { r: 0.34, w: 0.22, z: [1.62, -1.45], x: 0.9 };

const HALF = 0.98;
const [NOSE, TAIL] = [2.5, -2.52];

/** All of it but the wheels. */
export function camper(p: Pieces): void {
  // The box they live in, which goes on over the cab, and the hood out in front of that.
  const side: [number, number][] = [
    [TAIL, 0.5],
    [TAIL + 0.05, 2.5],
    [TAIL + 0.22, 2.66],
    [1.95, 2.66],
    [2.28, 2.5],
    [2.3, 2.02],
    [1.72, 1.82],
    [2.02, 1.2],
    [NOSE - 0.1, 1.1],
    [NOSE, 0.95],
    [NOSE, 0.5],
  ];
  const sheet = (points: [number, number][], deep: number): THREE.BufferGeometry =>
    // Drawn from the side, and then turned to face along it.
    cut(points, deep)
      .translate(0, 0, -deep / 2)
      .rotateY(-Math.PI / 2);
  p.add(sheet(side, HALF * 2), { colour: CREAM, keep: true });
  // Three stripes along each side, and up over the back of it.
  for (const s of [-1, 1]) {
    STRIPES.forEach((colour, i) => {
      p.box(0.012, 0.085, 4.1, { colour, at: [s * (HALF + 0.004), 1.24 - i * 0.1, -0.42] });
      p.box(0.012, 0.085, 1.5, {
        ...{ colour, at: [s * (HALF + 0.005), 1.7 - i * 0.1, 1.5] },
        turn: [-0.62, 0, 0],
      });
    });
    // Windows with curtains, a door on the one side, and the one in the cab.
    for (const [z, w] of s < 0
      ? ([
          [-1.45, 1.1],
          [0.35, 0.8],
        ] as const)
      : ([[-1.55, 0.9]] as const)) {
      p.box(0.03, 0.62, w + 0.08, { colour: CHROME, at: [s * HALF, 1.83, z] });
      p.box(0.035, 0.54, w, { colour: GLASS, at: [s * (HALF + 0.002), 1.83, z] });
      for (const e of [-1, 1])
        p.box(0.037, 0.52, w * 0.2, {
          ...{ colour: 0xb7693c, at: [s * (HALF + 0.003), 1.83, z + e * w * 0.38] },
        });
    }
    p.box(0.03, 0.5, 0.72, { colour: GLASS, at: [s * (HALF + 0.001), 1.49, 1.42] });
    p.box(0.018, 1.02, 0.02, { colour: 0xa9a493, at: [s * (HALF + 0.004), 1.25, 1.02] });
    p.box(0.022, 0.03, 0.13, { colour: CHROME, at: [s * (HALF + 0.012), 1.12, 1.16] });
    p.box(0.16, 0.2, 0.05, { colour: BLACK, at: [s * (HALF + 0.14), 1.42, 1.78] });
    p.box(0.14, 0.02, 0.03, { colour: BLACK, at: [s * (HALF + 0.05), 1.36, 1.78] });
    // Where the wheels go.
    for (const z of WHEELS.z)
      p.post(
        ...([0.43, 0.43, 0.1] as const),
        { colour: BLACK, at: [s * (HALF - 0.045), 0.42, z], turn: [0, 0, Math.PI / 2] },
        24,
      );
  }
  p.box(0.03, 1.62, 0.66, { colour: 0xdcd4bf, at: [HALF + 0.002, 1.42, -0.42] });
  p.box(0.035, 0.44, 0.44, { colour: GLASS, at: [HALF + 0.004, 1.9, -0.42] });
  p.box(0.04, 0.05, 0.12, { colour: CHROME, at: [HALF + 0.02, 1.35, -0.18] });
  p.box(0.3, 0.04, 0.6, { colour: BLACK, at: [HALF + 0.08, 0.42, -0.42] });
  // The windscreen, leaning back, in two halves.
  const lean = -Math.atan2(0.3, 0.62);
  for (const s of [-1, 1])
    p.box(0.86, 0.6, 0.02, { colour: GLASS, at: [s * 0.45, 1.53, 1.885], turn: [lean, 0, 0] });
  // The window up over the cab, and the one at the back.
  p.box(1.3, 0.3, 0.02, { colour: GLASS, at: [0, 2.26, 2.3] });
  p.box(1.2, 0.56, 0.02, { colour: GLASS, at: [0, 1.95, TAIL + 0.02], turn: [-0.025, 0, 0] });
  // Its face: a grille, two round lamps and a bumper with a plate on it.
  p.box(1.1, 0.26, 0.03, { colour: BLACK, at: [0, 0.8, NOSE + 0.005] });
  for (let i = 0; i < 4; i++)
    p.box(1.1, 0.018, 0.02, { colour: CHROME, at: [0, 0.71 + i * 0.06, NOSE + 0.025] });
  for (const s of [-1, 1]) {
    p.post(0.125, 0.125, 0.05, {
      ...{ colour: CHROME, at: [s * 0.72, 0.8, NOSE + 0.01], turn: [Math.PI / 2, 0, 0] },
    });
    p.box(0.14, 0.24, 0.03, { colour: 0x8f2a22, at: [s * 0.84, 0.86, TAIL - 0.005] });
  }
  for (const [z, out] of [
    [NOSE, 1],
    [TAIL, -1],
  ] as const)
    p.soft(2, 0.17, 0.14, 0.05, { colour: CHROME, at: [0, 0.5, z + out * 0.07] }, 2);
  p.box(0.32, 0.16, 0.015, { colour: 0xf0eee6, at: [0, 0.5, TAIL - 0.15] });
  // A spare wheel on the back with a cover on it, and a ladder up to the roof.
  p.post(0.31, 0.31, 0.16, {
    ...{ colour: 0x7c3f27, at: [-0.28, 1.2, TAIL - 0.09], turn: [Math.PI / 2, 0, 0] },
  });
  for (const x of [0.5, 0.78])
    p.box(0.028, 1.75, 0.028, { colour: CHROME, at: [x, 1.72, TAIL - 0.07] });
  for (let i = 0; i < 6; i++)
    p.box(0.28, 0.024, 0.024, { colour: CHROME, at: [0.64, 0.98 + i * 0.3, TAIL - 0.07] });
  // What's on the roof: a hatch, a rack, and a surfboard. They did say somewhere warm.
  p.soft(0.62, 0.2, 0.7, 0.07, { colour: 0xd8d4c8, at: [0, 2.75, 0.9] }, 3);
  for (const z of [-0.5, -1.7]) p.box(1.5, 0.04, 0.05, { colour: CHROME, at: [0, 2.74, z] });
  p.ball(0.5, { colour: 0x5fb4b0, at: [-0.34, 2.8, -1.1], scale: [0.55, 0.07, 2], keep: true }, 16);
  p.ball(
    0.5,
    { colour: 0xf1c75b, at: [0.34, 2.8, -1.05], scale: [0.5, 0.07, 1.8], keep: true },
    16,
  );
}

/** One wheel, round its own middle. */
export function wheelOf(p: Pieces): void {
  const turn: [number, number, number] = [0, 0, Math.PI / 2];
  p.post(WHEELS.r, WHEELS.r, WHEELS.w, { colour: BLACK, turn }, 20);
  p.post(0.19, 0.19, WHEELS.w + 0.02, { colour: 0xd9d6cc, turn }, 14);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    p.box(WHEELS.w + 0.03, 0.05, 0.05, {
      ...{ colour: 0x6c6f70, at: [0, Math.cos(a) * 0.11, Math.sin(a) * 0.11] },
    });
  }
  p.ball(0.06, { colour: WHITE, at: [0, 0, 0], scale: [2.1, 1, 1] }, 8);
}
