import type { GameData } from '../../data';
import { Pieces } from '../propKit';

// What Mrs. Alder's been waiting for: the mail gets up her walk again, so there's a parcel or two by the door, and the letters on
// top tied up with string.

const CARD = 0xa97f52;
const TAPE = 0xcbb284;
const STRING = 0xe8dcc0;

/** One parcel with its bottom in the middle of the floor: a cardboard box, taped along the top, with a label on it. */
function parcel(p: Pieces, at: readonly number[], size: readonly number[], turn: number): void {
  const [x = 0, y = 0, z = 0] = at;
  const [w = 0, h = 0, d = 0] = size;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const put = (ox: number, oy: number, oz: number): [number, number, number] => [
    x + ox * c + oz * s,
    y + oy,
    z - ox * s + oz * c,
  ];
  const way: [number, number, number] = [0, turn, 0];
  p.soft(w, h, d, 0.008, { colour: CARD, at: put(0, h / 2, 0), turn: way }, 2);
  p.box(w + 0.003, 0.003, 0.05, { colour: TAPE, at: put(0, h + 0.001, 0), turn: way });
  for (const side of [-1, 1])
    p.box(0.003, 0.07, 0.05, {
      colour: TAPE,
      at: put((side * w) / 2 + side * 0.001, h - 0.036, 0),
      turn: way,
    });
  p.box(0.12, 0.08, 0.003, {
    ...{ colour: 0xf1f1ec, turn: way },
    at: put(w * 0.12, h * 0.55, d / 2 + 0.001),
  });
  for (let i = 0; i < 3; i++)
    p.box(0.07 - i * 0.012, 0.006, 0.003, {
      ...{ colour: 0x3a3f47, turn: way },
      at: put(w * 0.12 - 0.008, h * 0.55 + 0.018 - i * 0.016, d / 2 + 0.002),
    });
}

/** Up by the door, on the side nobody steps. */
export function mail({ yard }: GameData): Pieces {
  const p = new Pieces();
  const { porch } = yard.boxes;
  if (!porch) return p;
  const [x, z] = [porch.x + porch.w / 2 - 0.3, porch.z - porch.d / 2 + 0.34];
  parcel(p, [x, porch.h, z], [0.42, 0.27, 0.32], 0.16);
  parcel(p, [x - 0.03, porch.h + 0.27, z - 0.02], [0.27, 0.15, 0.22], -0.22);
  const top = porch.h + 0.42;
  for (const [i, colour] of [0xf3efe4, 0xdfe7ef, 0xf3efe4, 0xe9d6c2, 0xf6f3ea].entries())
    p.box(0.2, 0.007, 0.125, {
      colour,
      at: [x - 0.03 + (i % 2) * 0.006, top + 0.005 + i * 0.008, z - 0.02],
      turn: [0, 0.3 + (i % 3) * 0.05, 0],
    });
  p.box(0.008, 0.045, 0.132, {
    colour: STRING,
    at: [x - 0.03, top + 0.022, z - 0.02],
    turn: [0, 0.34, 0],
  });
  return p;
}
