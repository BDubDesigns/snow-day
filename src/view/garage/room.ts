import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { GameData } from '../../data';
import { Pieces } from '../propKit';
import type { Hanging } from '../store/signs';
import {
  CLOTH,
  CONCRETE,
  IRON,
  LABEL,
  PAINT,
  PEGS,
  WOOD_X,
  WOOD_Y,
  WOOD_Z,
} from '../store/surface';
import { callsSheet, stencil } from './signs';

// The inside of the garage at home: painted walls, a poured floor, a board of tools down one side, and a bench
// across the back with a lamp left on over it. It's the sort that's had somebody's whole life put away in it.

const WALL = 0xd3cfc3;
const CEILING = 0xdad7ce;
const TRIM = 0xe9e6dc;
const PINE = 0xc79b62;
const OAK = 0x9a6f42;
const PLY = 0xb88f5c;
const STEEL = 0x8d9499;
const BLACK = 0x1b1d20;
const RED = 0x9c2f27;
const BRASS = 0xc79a4a;

export interface Room {
  /** Everything the light falls on, in a draw for each part of the garage. */
  solid: THREE.BufferGeometry[];
  /** Tubes and bulbs, which make their own. */
  bright: THREE.BufferGeometry;
  signs: Hanging[];
}

type At = [number, number, number];

/** Builds it from the data's sizes, a piece at a time. Everything lines up with what they bump into (core/garage.ts). */
export function* buildGarage({ garage }: GameData): Generator<undefined, Room> {
  const { room, opening, way, wall, solids, calls, parks, start } = garage;
  const [X, Z, H] = [room.w / 2, room.d / 2, room.h];
  let p = new Pieces();
  const bright = new Pieces();
  const parts: THREE.BufferGeometry[] = [];
  const signs: Hanging[] = [];
  const rng = new Rng('garage');
  const done = (): void => {
    parts.push(p.geometry());
    p = new Pieces();
  };
  const plane = (w: number, h: number, at: At, turn: At, colour: number, pattern: number): void => {
    p.add(new THREE.PlaneGeometry(w, h), { colour, pattern, at, turn });
  };
  const box = (size: At, at: At, colour: number, pattern = PAINT, turn?: At): void => {
    p.box(...size, { colour, pattern, at, ...(turn ? { turn } : {}) });
  };

  // Floor, walls and ceiling. The floor runs on out under the door to where the driveway starts.
  plane(room.w, room.d + 0.25, [0, 0, 0.125], [-Math.PI / 2, 0, 0], 0x8e8b84, CONCRETE);
  plane(room.w, room.d, [0, H, 0], [Math.PI / 2, 0, 0], CEILING, PAINT);
  plane(room.w, H, [0, H / 2, -Z], [0, 0, 0], WALL, PAINT);
  plane(room.d, H, [-X, H / 2, 0], [0, Math.PI / 2, 0], WALL, PAINT);
  plane(room.d, H, [X, H / 2, 0], [0, -Math.PI / 2, 0], WALL, PAINT);
  const [o0, o1] = [opening.x - opening.w / 2, opening.x + opening.w / 2];
  for (const [a, b] of [
    [-X, o0],
    [o1, X],
  ] as const)
    plane(b - a, H, [(a + b) / 2, H / 2, Z], [0, Math.PI, 0], WALL, PAINT);
  plane(o1 - o0, H - way.h, [opening.x, (H + way.h) / 2, Z], [0, Math.PI, 0], WALL, PAINT);
  // The sides of the opening, as deep as the wall is, and a rubber strip on the floor for the door to sit on.
  for (const [x, s] of [
    [o0, 1],
    [o1, -1],
  ] as const)
    box([0.04, way.h, 0.27], [x - s * 0.02, way.h / 2, Z + 0.13], TRIM);
  box([o1 - o0, 0.04, 0.27], [opening.x, way.h + 0.02, Z + 0.13], TRIM);
  box([o1 - o0, 0.018, 0.07], [opening.x, 0.009, Z - 0.05], BLACK, CLOTH);
  // Boards along the bottom of the walls, scuffed by everything.
  const skirt = 0.14;
  box([0.018, skirt, room.d], [X - 0.009, skirt / 2, 0], 0xb9b4a6);
  box([0.018, skirt, room.d], [-X + 0.009, skirt / 2, 0], 0xb9b4a6);
  box([room.w, skirt, 0.018], [0, skirt / 2, -Z + 0.009], 0xb9b4a6);
  done();
  yield;

  // The tracks the door runs in, and the opener that hangs off the ceiling with its light on.
  const rail = { colour: 0xaab0b4, pattern: IRON };
  for (const x of [o0 - 0.07, o1 + 0.07]) {
    p.box(0.05, way.h - 0.1, 0.05, { ...rail, at: [x, (way.h - 0.1) / 2, Z - 0.06] });
    p.box(0.05, 0.05, way.h + 0.25, {
      ...rail,
      at: [x, way.h + 0.2, Z - 0.32 - (way.h + 0.25) / 2],
    });
    p.add(new THREE.TorusGeometry(0.24, 0.026, 6, 8, Math.PI / 2), {
      ...rail,
      at: [x, way.h - 0.05, Z - 0.3],
      turn: [0, -Math.PI / 2, 0],
    });
    p.box(0.03, H - way.h - 0.2, 0.03, { ...rail, at: [x, (H + way.h + 0.2) / 2, Z - 2.4] });
  }
  p.post(0.03, 0.03, o1 - o0 + 0.1, {
    colour: 0x5e6468,
    pattern: IRON,
    at: [opening.x, way.h + 0.4, Z - 0.09],
    turn: [0, 0, Math.PI / 2],
  });
  p.box(0.05, 0.05, 2.9, { ...rail, at: [opening.x, H - 0.16, Z - 1.6] });
  p.soft(0.34, 0.2, 0.46, 0.04, {
    colour: 0x4d5257,
    pattern: PAINT,
    at: [opening.x, H - 0.2, 0.3],
  });
  bright.box(0.2, 0.035, 0.2, { colour: 0xfff3d6, at: [opening.x, H - 0.31, 0.3] });

  // Two long lights on the ceiling, a bit off straight.
  for (const [x, z] of LIGHTS) {
    p.box(0.3, 0.05, 1.28, { colour: 0xeceae2, pattern: PAINT, at: [x, H - 0.035, z] });
    for (const s of [-1, 1])
      bright.box(0.045, 0.03, 1.2, { colour: 0xfffaf0, at: [x + s * 0.075, H - 0.07, z] });
  }

  // The board of tools: wood round the edge of it, a strip along the top, and a peg for each.
  const mid = (wall.from + wall.to) / 2;
  const long = wall.to - wall.from;
  const high = wall.high - wall.low;
  box([0.02, high, long], [-X + 0.012, wall.low + high / 2, mid], PLY, PEGS);
  for (const z of [wall.from, wall.to])
    box([0.035, high + 0.07, 0.045], [-X + 0.018, wall.low + high / 2, z], PINE, WOOD_Y);
  for (const y of [wall.low, wall.high])
    box([0.035, 0.045, long + 0.045], [-X + 0.018, y, mid], PINE, WOOD_Z);
  for (const { z, y } of Object.values(garage.slots))
    for (const s of [-1, 1])
      p.post(0.007, 0.007, 0.13, {
        colour: 0x565c60,
        pattern: IRON,
        at: [-X + 0.075, y - 0.02, z + s * 0.035],
        turn: [0, 0, Math.PI / 2],
      });
  done();
  yield;

  bench();
  done();
  yield;
  backDoor();
  phoneAndBoard();
  done();
  yield;
  yield* shelves();
  done();
  yield;
  yield* odds();
  done();

  return { solid: parts, bright: bright.geometry(), signs };

  /** The bench across the back: a thick top gone dark with use, a vise, and everything that never gets put away. */
  function bench(): void {
    const { x, z, w, d } = solids.bench;
    const top = 0.9;
    const at = (a: number, y: number, b: number): At => [x + a, y, z + b];
    box([w, 0.065, d], at(0, top - 0.032, 0), OAK, WOOD_X);
    box([w, 0.11, 0.03], at(0, top + 0.05, -d / 2 + 0.02), OAK, WOOD_X);
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        box(
          [0.09, top - 0.06, 0.09],
          at(a * (w / 2 - 0.07), (top - 0.06) / 2, b * (d / 2 - 0.07)),
          PINE,
          WOOD_Y,
        );
    box([w - 0.1, 0.09, 0.035], at(0, top - 0.12, d / 2 - 0.05), PINE, WOOD_X);
    box([w - 0.06, 0.03, d - 0.1], at(0, 0.24, 0), PLY, WOOD_X);
    // Two drawers, one of them never quite shut.
    for (const [a, out] of [
      [-0.32, 0],
      [0.32, 0.035],
    ] as const) {
      box([0.56, 0.13, 0.03], at(a, top - 0.145, d / 2 - 0.02 + out), 0xb58a54, WOOD_X);
      p.ball(
        0.018,
        { colour: BRASS, pattern: IRON, at: at(a, top - 0.145, d / 2 + 0.012 + out) },
        8,
      );
    }
    // Under it: paint, a toolbox, and a heater for the bad mornings.
    for (const [a, r, tall, colour] of [
      [-0.68, 0.085, 0.2, 0xb9bdc0],
      [-0.48, 0.085, 0.2, 0xb9bdc0],
      [-0.58, 0.075, 0.17, 0x5f7f9a],
    ] as const) {
      const y = 0.255 + (r < 0.08 ? 0.2 : 0);
      p.post(r, r, tall, { colour, pattern: IRON, at: at(a, y + tall / 2, 0.08) }, 16);
      p.post(
        r * 1.03,
        r * 1.03,
        0.012,
        { colour: STEEL, pattern: IRON, at: at(a, y + tall, 0.08) },
        16,
      );
    }
    p.soft(0.5, 0.24, 0.26, 0.02, { colour: RED, pattern: PAINT, at: at(0.02, 0.38, 0.1) }, 3);
    box([0.3, 0.025, 0.03], at(0.02, 0.535, 0.1), BLACK, IRON);
    p.soft(0.4, 0.42, 0.24, 0.05, { colour: 0x3c4247, pattern: PAINT, at: at(0.6, 0.47, 0.12) }, 3);
    for (let i = 0; i < 5; i++)
      bright.box(0.3, 0.012, 0.01, { colour: 0xff7a33, at: at(0.6, 0.36 + i * 0.055, 0.244) });

    // On top: a vise, coffee cans of screws, a mug, a radio, and a thermos ready to go.
    const y = top;
    vise(at(-0.66, y, 0.14));
    for (const [a, b, colour] of [
      [-0.33, -0.22, 0x9c2f27],
      [-0.18, -0.24, 0x2c5f86],
    ] as const) {
      p.post(0.052, 0.052, 0.15, { colour, pattern: LABEL, at: at(a, y + 0.075, b) }, 16);
      p.post(0.053, 0.053, 0.02, { colour: STEEL, pattern: IRON, at: at(a, y + 0.13, b) }, 16);
    }
    p.post(
      0.042,
      0.038,
      0.09,
      { colour: 0xe5dfcf, pattern: PAINT, at: at(0.33, y + 0.045, 0.12) },
      14,
    );
    p.post(
      0.036,
      0.036,
      0.004,
      { colour: 0x2e1c12, pattern: PAINT, at: at(0.33, y + 0.09, 0.12) },
      14,
    );
    p.add(new THREE.TorusGeometry(0.026, 0.007, 6, 12), {
      colour: 0xe5dfcf,
      pattern: PAINT,
      at: at(0.383, y + 0.047, 0.12),
    });
    p.post(
      0.047,
      0.047,
      0.25,
      { colour: 0x2f5a44, pattern: PAINT, at: at(0.55, y + 0.125, 0.05) },
      16,
    );
    p.post(
      0.04,
      0.046,
      0.07,
      { colour: 0xb9bec2, pattern: IRON, at: at(0.55, y + 0.285, 0.05) },
      16,
    );
    p.soft(
      0.34,
      0.19,
      0.12,
      0.025,
      { colour: 0x8a3a2c, pattern: PAINT, at: at(0.12, y + 0.095, -0.24) },
      3,
    );
    p.box(0.15, 0.12, 0.01, { colour: 0x2a2320, pattern: CLOTH, at: at(0.04, y + 0.1, -0.178) });
    p.post(
      0.022,
      0.022,
      0.014,
      {
        colour: 0xe4ddc9,
        pattern: PAINT,
        at: at(0.22, y + 0.075, -0.176),
        turn: [Math.PI / 2, 0, 0],
      },
      14,
    );
    bright.box(0.1, 0.022, 0.006, { colour: 0xffc36b, at: at(0.21, y + 0.135, -0.178) });
    p.twig(
      0.004,
      0.002,
      0.42,
      { colour: STEEL, pattern: IRON, at: at(0.25, y + 0.36, -0.26), turn: [0, 0, -0.4] },
      5,
    );
    // Gloves, side by side where they were dropped last night, and a tape measure.
    glove(at(-0.07, y, 0.16), 0.28, 1);
    glove(at(0.12, y, 0.19), -0.42, -1);
    p.soft(
      0.07,
      0.065,
      0.035,
      0.012,
      { colour: 0xd9a92c, pattern: PAINT, at: at(-0.3, y + 0.033, 0.12), turn: [0, 0.5, 0] },
      3,
    );
    // The lamp over it, on a bent arm.
    const lamp = { colour: 0x2f6350, pattern: PAINT };
    p.post(0.07, 0.07, 0.02, { ...lamp, at: at(0.76, y + 0.01, -0.2) }, 16);
    p.post(0.011, 0.011, 0.42, { ...lamp, at: at(0.7, y + 0.2, -0.2), turn: [0, 0, 0.3] }, 8);
    p.post(0.011, 0.011, 0.36, { ...lamp, at: at(0.5, y + 0.47, -0.19), turn: [0, 0, 1.15] }, 8);
    p.add(new THREE.CylinderGeometry(0.035, 0.095, 0.12, 16, 1, true), {
      ...lamp,
      at: at(0.33, y + 0.5, -0.17),
      turn: [0, 0, -0.2],
    });
    p.add(new THREE.CylinderGeometry(0.03, 0.09, 0.115, 16, 1, true), {
      colour: 0xffeccb,
      pattern: PAINT,
      at: at(0.33, y + 0.5, -0.17),
      turn: [0, 0, -0.2],
      scale: [-1, 1, 1],
    });
    bright.ball(0.036, { colour: 0xffe2a8, at: at(0.335, y + 0.475, -0.17) }, 10);

    // Hand tools over the bench, on a rail of their own.
    const back = -d / 2 - 0.0;
    box([w - 0.55, 0.62, 0.018], at(-0.2, 1.62, back + 0.01), PLY, PEGS);
    const hangs = (a: number, draw: (x0: number, y0: number, z0: number) => void): void => {
      const [x0, , z0] = at(a, 0, back + 0.045);
      p.box(0.012, 0.012, 0.05, { colour: STEEL, pattern: IRON, at: [x0, 1.85, z0 - 0.01] });
      draw(x0, 1.84, z0);
    };
    hangs(-0.68, (x0, y0, z0) => {
      // A hammer.
      p.box(0.026, 0.3, 0.02, { colour: PINE, pattern: WOOD_Y, at: [x0, y0 - 0.17, z0] });
      p.box(0.12, 0.034, 0.03, { colour: 0x6c7276, pattern: IRON, at: [x0, y0 - 0.02, z0] });
    });
    hangs(-0.42, (x0, y0, z0) => {
      // A handsaw, by its handle.
      const blade = new THREE.Shape([
        new THREE.Vector2(-0.06, 0),
        new THREE.Vector2(0.06, 0),
        new THREE.Vector2(0.03, -0.42),
        new THREE.Vector2(-0.02, -0.42),
      ]);
      p.add(new THREE.ShapeGeometry(blade), {
        colour: 0xb6bcc0,
        pattern: IRON,
        at: [x0, y0 - 0.09, z0],
      });
      p.add(new THREE.TorusGeometry(0.045, 0.016, 6, 14), {
        colour: OAK,
        pattern: WOOD_X,
        at: [x0, y0 - 0.055, z0],
      });
    });
    for (let i = 0; i < 5; i++)
      hangs(-0.18 + i * 0.055, (x0, y0, z0) => {
        // Spanners, longest first.
        const tall = 0.26 - i * 0.032;
        p.box(0.016, tall, 0.008, { colour: 0xa6acb0, pattern: IRON, at: [x0, y0 - tall / 2, z0] });
        for (const e of [0, tall])
          p.post(
            0.019,
            0.019,
            0.01,
            { colour: 0xa6acb0, pattern: IRON, at: [x0, y0 - e, z0], turn: [Math.PI / 2, 0, 0] },
            8,
          );
      });
    hangs(0.24, (x0, y0, z0) => {
      // A level, on its end.
      p.box(0.055, 0.5, 0.022, { colour: 0xc9a227, pattern: PAINT, at: [x0, y0 - 0.24, z0] });
      bright.box(0.02, 0.05, 0.024, { colour: 0xa9d94b, at: [x0, y0 - 0.24, z0] });
    });
  }

  /** A bench vise, cast and painted blue: the jaw that stays put, the one that slides, and the screw that shuts it. */
  function vise(at: At): void {
    p.frame = new THREE.Matrix4().makeTranslation(...at);
    const iron = { colour: 0x3d5a78, pattern: PAINT };
    const steel = { colour: STEEL, pattern: IRON };
    const ahead: At = [Math.PI / 2, 0, 0];
    // What it turns on, bolted down.
    p.post(0.078, 0.072, 0.022, { ...iron, at: [0, 0.011, 0.01] }, 18);
    p.post(0.05, 0.056, 0.03, { ...iron, at: [0, 0.036, 0.01] }, 16);
    for (const s of [-1, 1])
      p.post(0.011, 0.011, 0.012, { ...steel, at: [s * 0.06, 0.026, 0.01] }, 6);
    // The body, with a flat on the back of it for hammering on, and the bar that slides through.
    p.soft(0.092, 0.08, 0.17, 0.034, { ...iron, at: [0, 0.086, -0.005] }, 4);
    p.soft(0.062, 0.026, 0.07, 0.01, { ...steel, at: [0, 0.121, -0.048] }, 3);
    p.box(0.044, 0.04, 0.15, { ...steel, at: [0, 0.084, 0.1] });
    p.soft(0.082, 0.082, 0.062, 0.028, { ...iron, at: [0, 0.09, 0.142] }, 4);
    // Both jaws, with a steel face on each.
    for (const [z, face] of [
      [0.032, 0.0265],
      [0.122, -0.0265],
    ] as const) {
      p.soft(0.15, 0.058, 0.048, 0.017, { ...iron, at: [0, 0.137, z] }, 4);
      p.box(0.138, 0.03, 0.008, { ...steel, at: [0, 0.146, z + face] });
    }
    // The screw, and the bar that turns it, left wherever it stopped.
    p.post(0.021, 0.021, 0.03, { ...steel, at: [0, 0.086, 0.187], turn: ahead }, 14);
    p.post(0.014, 0.014, 0.04, { ...steel, at: [0, 0.086, 0.215], turn: ahead }, 12);
    p.post(0.0065, 0.0065, 0.18, { ...steel, at: [0, 0.086, 0.218], turn: [0, 0, 0.5] }, 8);
    for (const s of [-1, 1])
      p.ball(
        0.0125,
        { ...steel, at: [-s * Math.sin(0.5) * 0.09, 0.086 + s * Math.cos(0.5) * 0.09, 0.218] },
        8,
      );
    p.frame = new THREE.Matrix4();
  }

  /** One leather work glove, laid flat. Its thumb's on the side they say. */
  function glove(at: At, turn: number, thumb: 1 | -1): void {
    p.frame = new THREE.Matrix4().makeRotationY(turn).setPosition(...at);
    const hide = { colour: 0xb98a4a, pattern: CLOTH };
    p.soft(0.084, 0.026, 0.088, 0.012, { ...hide, at: [0, 0.014, 0] }, 3);
    for (const [i, long] of [0.062, 0.074, 0.07, 0.054].entries())
      p.soft(
        0.02,
        0.021,
        long,
        0.0095,
        {
          ...hide,
          at: [thumb * (0.0325 - i * 0.0215), 0.0125, -0.036 - long / 2],
          turn: [0, thumb * (i - 1.5) * 0.07, 0],
        },
        3,
      );
    p.soft(
      0.022,
      0.022,
      0.064,
      0.01,
      { ...hide, at: [thumb * 0.05, 0.013, -0.012], turn: [0, thumb * -0.6, 0] },
      3,
    );
    // The cuff, in three bands so the red one never has to lie on top of the others.
    for (const [z, long, colour] of [
      [0.052, 0.034, 0xd8cdb2],
      [0.074, 0.015, RED],
      [0.0905, 0.022, 0xd8cdb2],
    ] as const)
      p.soft(0.096, 0.03, long, 0.0075, { colour, pattern: CLOTH, at: [0, 0.016, z] }, 3);
    p.frame = new THREE.Matrix4();
  }

  /** The door from the kitchen: its step, its frame, and a mat, with their coat and boots beside it. */
  function backDoor(): void {
    const { step } = solids;
    const x = start.x;
    const rise = 0.17;
    box([step.w, 0.035, step.d], [step.x, rise - 0.018, step.z], PLY, WOOD_X);
    box(
      [step.w - 0.04, rise - 0.035, step.d - 0.04],
      [step.x, (rise - 0.035) / 2, step.z],
      PINE,
      WOOD_X,
    );
    p.soft(
      0.7,
      0.022,
      0.36,
      0.01,
      { colour: 0x4f5a4c, pattern: CLOTH, at: [x + 0.12, rise + 0.012, step.z + 0.02] },
      3,
    );
    const [w, h] = [0.86, 2.03];
    const y0 = rise;
    for (const s of [-1, 1])
      box([0.09, h + 0.09, 0.05], [x + s * (w / 2 + 0.045), y0 + (h + 0.09) / 2, -Z + 0.025], TRIM);
    box([w + 0.18, 0.09, 0.05], [x, y0 + h + 0.045, -Z + 0.025], TRIM);
    box([w, h, 0.03], [x, y0 + h / 2, -Z + 0.014], 0x5d7787);
    for (const [y, tall] of [
      [0.5, 0.72],
      [1.12, 0.3],
    ] as const)
      for (const s of [-1, 1])
        p.soft(
          0.28,
          tall,
          0.014,
          0.006,
          { colour: 0x55707f, pattern: PAINT, at: [x + s * 0.18, y0 + y, -Z + 0.032] },
          2,
        );
    // The top of it's glass, with the kitchen light on behind.
    bright.box(0.62, 0.5, 0.01, { colour: 0xffcf8c, at: [x, y0 + 1.64, -Z + 0.028] });
    for (const s of [-1, 0, 1])
      box([0.02, 0.506, 0.012], [x + s * 0.31, y0 + 1.64, -Z + 0.036], TRIM);
    box([0.64, 0.02, 0.012], [x, y0 + 1.64, -Z + 0.037], TRIM);
    p.ball(0.03, { colour: BRASS, pattern: IRON, at: [x - 0.36, y0 + 0.98, -Z + 0.075] }, 12);
    // Hooks by it: a coat, and a hat on the next one along.
    const hx = x + w / 2 + 0.34;
    box([0.5, 0.09, 0.022], [hx, 1.78, -Z + 0.012], PINE, WOOD_X);
    p.soft(
      0.4,
      0.62,
      0.13,
      0.06,
      { colour: 0x7b3a2c, pattern: CLOTH, at: [hx - 0.04, 1.42, -Z + 0.09] },
      6,
    );
    p.soft(
      0.12,
      0.5,
      0.1,
      0.045,
      { colour: 0x6f3427, pattern: CLOTH, at: [hx - 0.24, 1.4, -Z + 0.1], turn: [0, 0, -0.1] },
      4,
    );
    p.soft(
      0.12,
      0.5,
      0.1,
      0.045,
      { colour: 0x6f3427, pattern: CLOTH, at: [hx + 0.16, 1.4, -Z + 0.1], turn: [0, 0, 0.1] },
      4,
    );
    // Boots on a tray, still wet.
    p.soft(
      0.62,
      0.025,
      0.34,
      0.01,
      { colour: 0x2b2e31, pattern: PAINT, at: [2.75, 0.014, -2.75] },
      2,
    );
    for (const s of [-1, 1]) {
      const bx = 2.75 + s * 0.1;
      p.soft(0.1, 0.1, 0.28, 0.04, { colour: 0x5a4028, pattern: CLOTH, at: [bx, 0.075, -2.73] }, 4);
      p.soft(0.1, 0.24, 0.13, 0.04, { colour: 0x4a3522, pattern: CLOTH, at: [bx, 0.19, -2.81] }, 4);
      p.box(0.105, 0.025, 0.29, { colour: BLACK, pattern: CLOTH, at: [bx, 0.036, -2.73] });
    }
  }

  /** The board that says who's called, with a phone on the wall beside it. */
  function phoneAndBoard(): void {
    const { x, y, w, h } = calls;
    box([w, h, 0.02], [x, y, -Z + 0.012], 0xb98d5b, CLOTH);
    for (const s of [-1, 1]) {
      box([0.035, h + 0.07, 0.035], [x + s * (w / 2 + 0.01), y, -Z + 0.018], OAK, WOOD_Y);
      box([w + 0.05, 0.035, 0.035], [x, y + s * (h / 2 + 0.01), -Z + 0.018], OAK, WOOD_X);
    }
    // A slip for everybody who's ever called, more or less straight.
    const slips = 7;
    for (let i = 0; i < slips; i++) {
      const [a, b] = [(i % 4) * 0.23 - 0.35, i < 4 ? 0.16 : -0.17];
      const turn = rng.range(-0.09, 0.09);
      const at: At = [x + a + (i < 4 ? 0 : 0.1), y + b, -Z + 0.026 + i * 0.0006];
      const colour = [0xf6efc9, 0xf4f2ea, 0xf3d9d2, 0xdfe9ef][i % 4] as number;
      box([0.19, 0.24, 0.002], at, colour, LABEL, [0, 0, turn]);
      for (let l = 0; l < 4; l++)
        box(
          [0.12 - (l % 2) * 0.03, 0.006, 0.001],
          [at[0], at[1] + 0.05 - l * 0.035, at[2] + 0.0018],
          0x5d6a78,
          LABEL,
          [0, 0, turn],
        );
      p.ball(
        0.011,
        {
          colour: [RED, 0x2f6da3, 0xd9a92c][i % 3] as number,
          pattern: PAINT,
          at: [at[0], at[1] + 0.1, at[2] + 0.008],
        },
        8,
      );
    }
    signs.push({
      w: 0.92,
      h: 0.12,
      px: 420,
      at: [x, y + h / 2 + 0.1, -Z + 0.002],
      paint: callsSheet,
    });
    // An old phone, its cord hanging down, and the light on the answering machine.
    const px = x + w / 2 + 0.2;
    p.soft(
      0.17,
      0.25,
      0.06,
      0.02,
      { colour: 0xd8c79c, pattern: PAINT, at: [px, y - 0.04, -Z + 0.035] },
      4,
    );
    p.soft(
      0.052,
      0.26,
      0.05,
      0.022,
      { colour: 0xcdbb8d, pattern: PAINT, at: [px - 0.05, y - 0.03, -Z + 0.09] },
      5,
    );
    for (const s of [-1, 1])
      p.soft(
        0.062,
        0.062,
        0.06,
        0.024,
        { colour: 0xcdbb8d, pattern: PAINT, at: [px - 0.05, y - 0.03 + s * 0.1, -Z + 0.08] },
        4,
      );
    for (let i = 0; i < 12; i++)
      p.box(0.017, 0.013, 0.008, {
        colour: 0xf4efe0,
        pattern: PAINT,
        at: [px + 0.017 + (i % 3) * 0.022, y + 0.02 - Math.floor(i / 3) * 0.02, -Z + 0.068],
      });
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const drop = Math.sin(t * Math.PI) * 0.26;
      p.add(new THREE.TorusGeometry(0.013, 0.0035, 4, 7), {
        colour: 0xc4b184,
        pattern: PAINT,
        at: [px - 0.05 + t * 0.07, y - 0.16 - drop, -Z + 0.06],
        turn: [0.5, 0.4, 0],
      });
    }
    bright.ball(0.008, { colour: 0xff4433, at: [px + 0.055, y + 0.055, -Z + 0.068] }, 6);
  }

  /** Steel shelves down the right side: totes, the Christmas box, and everything for the summer. */
  function* shelves(): Generator<undefined, void> {
    const { x, z, w, d } = solids.shelves;
    const post = { colour: 0x6d7377, pattern: IRON };
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        p.box(0.035, 1.95, 0.035, {
          ...post,
          at: [x + a * (w / 2 - 0.02), 0.975, z + b * (d / 2 - 0.02)],
        });
    const levels = [0.16, 0.78, 1.36, 1.93];
    for (const y of levels) {
      // The boards lie down inside the steel, a hair lower than the edge of it, so the two never share a face.
      box([w - 0.034, 0.022, d - 0.034], [x, y, z], PLY, WOOD_Z);
      for (const a of [-1, 1]) {
        p.box(0.02, 0.05, d, { ...post, at: [x + a * (w / 2 - 0.01), y - 0.0115, z] });
        p.box(w - 0.04, 0.05, 0.02, { ...post, at: [x, y - 0.0115, z + a * (d / 2 - 0.01)] });
      }
    }
    yield;
    const tote = (
      y: number,
      at: number,
      wide: number,
      tall: number,
      colour: number,
      lid: number,
      says?: string,
    ): void => {
      p.soft(
        w - 0.08,
        tall,
        wide - 0.03,
        0.03,
        { colour, pattern: PAINT, at: [x, y + tall / 2 + 0.012, z + at] },
        4,
      );
      p.soft(
        w - 0.03,
        0.05,
        wide + 0.01,
        0.018,
        { colour: lid, pattern: PAINT, at: [x, y + tall + 0.02, z + at] },
        3,
      );
      if (says)
        signs.push({
          ...{ w: 0.34, h: 0.1, px: 420, turn: -Math.PI / 2, paint: stencil(says) },
          at: [x - (w - 0.08) / 2, y + tall * 0.55, z + at],
        });
    };
    const [l0, l1, l2, l3] = levels as [number, number, number, number];
    tote(l0, -0.6, 0.62, 0.36, 0x49545c, 0x2c3338, 'CAMPING');
    tote(l0, 0.12, 0.62, 0.36, 0x49545c, 0x2c3338, 'HALLOWEEN');
    tote(l1, -0.58, 0.64, 0.36, 0xa93329, 0x2f6b41, 'CHRISTMAS');
    tote(l1, 0.12, 0.62, 0.34, 0x4d7898, 0x35566e, 'SUMMER');
    tote(l2, 0.42, 0.64, 0.34, 0xc9c4b4, 0x8c8778, 'TAXES');
    // A cooler, a football, jugs for the washers, and a boxed-up train set.
    p.soft(
      w - 0.1,
      0.32,
      0.42,
      0.04,
      { colour: 0x2f63a0, pattern: PAINT, at: [x, l0 + 0.18, z + 0.7] },
      4,
    );
    p.soft(
      w - 0.08,
      0.07,
      0.44,
      0.03,
      { colour: 0xe9e9e4, pattern: PAINT, at: [x, l0 + 0.37, z + 0.7] },
      4,
    );
    yield;
    for (const at of [0.58, 0.76]) {
      p.soft(
        0.2,
        0.28,
        0.14,
        0.04,
        { colour: 0x4d8fd0, pattern: PAINT, at: [x - 0.08, l1 + 0.15, z + at] },
        4,
      );
      p.post(
        0.02,
        0.02,
        0.04,
        { colour: 0xe9e9e4, pattern: PAINT, at: [x - 0.08, l1 + 0.31, z + at] },
        8,
      );
    }
    box([0.36, 0.2, 0.5], [x, l2 + 0.11, z - 0.6], 0x9b7a52, CLOTH);
    box([0.34, 0.16, 0.36], [x, l2 + 0.29, z - 0.62], 0xa98659, CLOTH);
    p.ball(
      0.1,
      {
        colour: 0x7a4326,
        pattern: CLOTH,
        at: [x - 0.05, l2 + 0.11, z - 0.12],
        scale: [0.85, 0.85, 1.35],
      },
      14,
    );
    // On the top: a rolled up sleeping bag, and skates by their laces.
    p.post(
      0.13,
      0.13,
      0.6,
      { colour: 0x3f6b4c, pattern: CLOTH, at: [x, l3 + 0.14, z + 0.45], turn: [Math.PI / 2, 0, 0] },
      16,
    );
    for (const at of [0.28, 0.62])
      p.post(
        0.133,
        0.133,
        0.025,
        { colour: BLACK, pattern: CLOTH, at: [x, l3 + 0.14, z + at], turn: [Math.PI / 2, 0, 0] },
        16,
      );
    box([0.38, 0.24, 0.52], [x, l3 + 0.13, z - 0.5], 0x94744d, CLOTH);
  }

  /** What hangs and leans round the rest of it: a sled, a ladder, a hockey stick and a broom. */
  function* odds(): Generator<undefined, void> {
    // A red plastic sled up on the right wall, the kind with a rope.
    const sx = X - 0.05;
    const sled = new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(sx, 1.42, 0.55);
    p.frame = sled;
    p.soft(0.46, 1.05, 0.05, 0.024, { colour: 0xb32a22, pattern: PAINT }, 6);
    for (const s of [-1, 1]) {
      p.soft(
        0.05,
        1.03,
        0.1,
        0.022,
        { colour: 0xa5261f, pattern: PAINT, at: [s * 0.215, 0, 0.035] },
        4,
      );
      p.soft(
        0.03,
        0.8,
        0.02,
        0.008,
        { colour: 0x9b231c, pattern: PAINT, at: [s * 0.09, -0.02, 0.03] },
        3,
      );
    }
    p.soft(0.46, 0.05, 0.12, 0.022, { colour: 0xa5261f, pattern: PAINT, at: [0, 0.51, 0.04] }, 4);
    p.add(new THREE.TorusGeometry(0.15, 0.006, 5, 18, Math.PI), {
      colour: 0xe5dcc0,
      pattern: CLOTH,
      at: [0, 0.5, 0.03],
    });
    p.frame = new THREE.Matrix4();
    // A ladder on its side along the wall over it, on two hooks.
    for (const y of [2.12, 2.44]) box([0.035, 0.07, 2.6], [X - 0.12, y, 1.55], 0xc0b8a2, IRON);
    for (let i = 0; i < 8; i++)
      box([0.03, 0.3, 0.03], [X - 0.12, 2.28, 0.4 + i * 0.32], 0xb8b09a, IRON);
    for (const z of [0.7, 2.4]) {
      box([0.13, 0.03, 0.03], [X - 0.065, 2.07, z], 0x4c5256, IRON);
      box([0.02, 0.1, 0.03], [X - 0.15, 2.1, z], 0x4c5256, IRON);
    }
    yield;
    // A broom and a hockey stick stood in the corner by the door.
    const lean = (at: At, turn: At, draw: () => void): void => {
      p.frame = new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ'))
        .setPosition(...at);
      draw();
      p.frame = new THREE.Matrix4();
    };
    lean([X - 0.2, 0, 3.2], [0.06, 0, -0.07], () => {
      p.post(0.013, 0.013, 1.3, { colour: PINE, pattern: WOOD_Y, at: [0, 0.86, 0] }, 8);
      p.add(new THREE.CylinderGeometry(0.05, 0.15, 0.3, 8, 1), {
        colour: 0xc9a24d,
        pattern: CLOTH,
        at: [0, 0.15, 0],
        scale: [1, 1, 0.34],
      });
    });
    lean([X - 0.16, 0, 2.86], [0.04, 0.3, -0.06], () => {
      p.box(0.03, 1.42, 0.02, { colour: 0xd6b57c, pattern: WOOD_Y, at: [0, 0.74, 0] });
      p.box(0.036, 0.075, 0.32, {
        colour: 0x24282b,
        pattern: CLOTH,
        at: [0, 0.045, 0.14],
        turn: [0.06, 0, 0],
      });
    });
    // A cord, coiled on a hook past the end of the tools.
    for (let i = 0; i < 4; i++)
      p.add(new THREE.TorusGeometry(0.15 + i * 0.006, 0.0085, 6, 26), {
        colour: 0xd9742a,
        pattern: PAINT,
        at: [-X + 0.05 + i * 0.013, 1.72, 2.86],
        turn: [0, Math.PI / 2, 0],
        scale: [1, 1.25, 1],
      });
    box([0.1, 0.02, 0.03], [-X + 0.05, 1.9, 2.86], STEEL, IRON);
    // Tape on the floor, for something that isn't here yet.
    const { x, z, w, d } = parks;
    const tape = { colour: 0xd8b13a, pattern: PAINT };
    for (const s of [-1, 1]) {
      p.box(0.05, 0.003, d, { ...tape, at: [x + (s * w) / 2, 0.0025, z] });
      p.box(w + 0.05, 0.003, 0.05, { ...tape, at: [x, 0.0027, z + (s * d) / 2] });
    }
  }
}

/** Where the long lights are on the ceiling. */
export const LIGHTS = [
  [-1.35, -1.1],
  [1.35, -0.9],
] as const;
