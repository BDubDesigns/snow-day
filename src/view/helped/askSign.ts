import type { GameData } from '../../data';
import { words } from '../lettering';
import { Pieces, PLANKS } from '../propKit';

// What Mr. Linden puts out by the road once he has a driveway again: a sheet of plywood on two stakes, painted by hand, for the
// whole street to see.

const PLY = 0xc4a878;
const STAKE = 0x6b5138;
const BLUE = 0x1f3f66;
const RED = 0x9c2f24;
/** The board (m), and how high off the ground it starts: well clear of a deep night's snow. */
const [W, H] = [1.34, 0.9];
const UP = 0.62;

/** On the lawn past the driveway, on the side where the mailbox isn't in front of it, and back from the sidewalk. */
export const askSignAt = ({ yard }: GameData): { x: number; z: number } => {
  const { x, w } = yard.driveway;
  return { x: x + w / 2 + 1.35, z: (yard.sidewalk?.z ?? 8.6) - 1.5 };
};

/** The sign, standing on the ground at the origin and facing the road (+z). */
export function askSign(): Pieces {
  const p = new Pieces();
  for (const s of [-1, 1])
    p.box(0.07, UP + H - 0.06, 0.045, {
      colour: STAKE,
      pattern: PLANKS,
      at: [s * (W / 2 - 0.17), (UP + H - 0.06) / 2, -0.032],
      turn: [0, 0, s * 0.02],
    });
  p.box(W, H, 0.018, { colour: PLY, pattern: PLANKS, at: [0, UP + H / 2, 0] });
  const top = UP + H;
  words(p, 'MY DRIVEWAY', [0, top - 0.17], 0.1, 0.011, BLUE, 1);
  words(p, 'IS CLEAR', [0, top - 0.4], 0.17, 0.011, RED, 1);
  words(p, 'ASK ME WHO', [0, top - 0.6], 0.088, 0.011, BLUE, 1);
  words(p, 'DID IT', [0, top - 0.76], 0.088, 0.011, BLUE, 1);
  return p;
}
