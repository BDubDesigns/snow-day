import * as THREE from 'three';
import type { Vehicle } from '../../data';
import { words } from '../lettering';
import { Pieces } from '../propKit';
import { MATTE, Panels } from './panels';

// What says it's for sale: a board somebody's painted by hand, propped on the bumper, another along the side,
// and the kind you get at a hardware store in each window. Their front faces +z before they're put anywhere.

interface Line {
  text: string;
  /** How far up the board, and how tall (m). */
  y: number;
  tall: number;
  colour: number;
}

function board(
  p: Panels,
  m: THREE.Matrix4,
  [w, h]: readonly [number, number],
  back: number,
  lines: readonly Line[],
  /** How unsteady the hand was: 0 is printed. */
  loose: number,
): void {
  p.place(new THREE.BoxGeometry(w, h, 0.012), m, MATTE, back);
  for (const { text, y, tall, colour } of lines) {
    const letters = new Pieces();
    words(letters, text, [0, y], tall, 0.009, colour, loose);
    p.place(letters.geometry(), m, MATTE, colour);
  }
}

/** With `now`, it's been painted over with what it's come down to. */
export function saleSigns({ price, size, body }: Vehicle, now = price): THREE.BufferGeometry {
  const p = new Panels();
  const [red, ink] = [0xb3231a, 0x1c1d20];
  const cost = `$${String(now)}`;
  const at = (
    x: number,
    y: number,
    z: number,
    turn: number,
    lean: number,
    roll = 0,
  ): THREE.Matrix4 =>
    new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(lean, turn, roll, 'YXZ'))
      .setPosition(x, y, z);
  // Out in front, standing on the ground and leaning back on the bumper.
  board(
    p,
    at(-0.12, 0.44, size.d / 2 + 0.16, 0, -0.2, 0.012),
    [1.16, 0.9],
    0xdccfae,
    [
      { text: 'FOR SALE', y: 0.28, tall: 0.158, colour: red },
      { text: 'BY OWNER', y: 0.07, tall: 0.115, colour: ink },
      { text: cost, y: -0.165, tall: 0.2, colour: ink },
      {
        text: now < price ? `WAS $${String(price)}` : 'RUNS GOOD',
        y: -0.36,
        tall: 0.085,
        colour: ink,
      },
    ],
    1,
  );
  // Along the side by the road.
  board(
    p,
    at(size.w / 2 + 0.2, 0.46, -1.86, Math.PI / 2, -0.17, -0.015),
    [1.3, 0.92],
    0xdccfae,
    [
      { text: 'FOR SALE', y: 0.26, tall: 0.178, colour: red },
      { text: 'BY OWNER', y: -0.03, tall: 0.14, colour: ink },
      { text: cost, y: -0.27, tall: 0.21, colour: ink },
    ],
    1,
  );
  const lean = 0.135 / (body.roofM - 0.055 - body.beltM);
  for (const way of [1, -1]) {
    const [w, h, y] = [0.46, 0.27, body.beltM + 0.2];
    const x = size.w / 2 - 0.1 - lean * (y - body.beltM) + 0.012;
    board(
      p,
      at(way * x, y, -0.02, (way * Math.PI) / 2, -Math.atan(lean)),
      [w, h],
      0x17181a,
      [{ text: 'FOR SALE', y: 0.066, tall: 0.062, colour: 0xff5a1f }],
      0,
    );
    const m = at(
      way * (x + 0.007 + lean * 0.062),
      y - 0.062,
      -0.02,
      (way * Math.PI) / 2,
      -Math.atan(lean),
    );
    board(p, m, [w - 0.05, 0.1], 0xf1efe8, [{ text: cost, y: 0, tall: 0.062, colour: ink }], 0.6);
  }
  return p.geometry();
}
