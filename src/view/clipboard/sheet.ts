import type { Job } from '../../core/job';
import type { LineId } from '../../data';
import type { Marks } from '../jobBoard';
import type { NextUp } from '../nextUp';
import { curve, type Pen, pencil, type Stroke } from './pencil';

/** The paper, in its own units. Everything below is measured on it. */
export const PAPER = { w: 800, h: 1030 };

/** The first line's box, how far down each next one is, and how big they are. */
const ROW = { x: 92, y: 352, gap: 138, size: 78 };
/** The line to sign on, and the room over it for a name, and a little under it. */
export const SIGN = { x: 118, y: 812, w: 590, h: 170, under: 30 };

/** One line on the paper as it looks right now. */
export interface Row {
  id: LineId;
  label: string;
  /** How far along it is and what's still wrong with it, in pencil under it. Empty for nothing. */
  note: string;
  /** How much of the check has been drawn (0 to 1). */
  mark: number;
  /** How rubbed out an older one is: 0 for never, up to 1 for a clean smudge. */
  rub: number;
}

export interface Sheet {
  /** Who it's for, and what they asked for. */
  who: string;
  what: string;
  rows: Row[];
  /** How much of the name is written (0 to 1), and their own scrawl if they used a finger. */
  signed: number;
  scrawl: readonly Stroke[] | null;
  /** What the ice melt and gas they've used come to, in pencil by the signature. Empty for none. */
  bill: string;
  /** What's next in Career, across the top in place of the heading. */
  next: NextUp | null;
  /** How the job's marked, in Career: stuck on beside whoever it's for. */
  marks: Marks | null;
  /** Everything's checked, so the bottom of it is waiting. */
  ready: boolean;
}

/** A check in a box at the top left corner of its own. */
const checkIn = (x: number, y: number, s: number): Stroke =>
  curve([
    [x + s * 0.14, y + s * 0.5],
    [x + s * 0.27, y + s * 0.66],
    [x + s * 0.42, y + s * 0.88],
    [x + s * 0.62, y + s * 0.42],
    [x + s * 0.88, y + s * 0.02],
    [x + s * 1.16, y - s * 0.3],
  ]);

const boxAt = (row: number): { x: number; y: number } => ({ x: ROW.x, y: ROW.y + row * ROW.gap });

export const checkOf = (row: number): Stroke => {
  const { x, y } = boxAt(row);
  return checkIn(x, y, ROW.size);
};

/** A quick, practised scrawl: one big loop, a run of humps, and a line back under it. Nobody's real name. */
export const NAME: readonly Stroke[] = ((): Stroke[] => {
  const at = (pts: Stroke): Stroke =>
    curve(pts.map(([x, y]) => [SIGN.x + 60 + x * 4.3, SIGN.y - 22 + y * 1.55] as const));
  return [
    at([
      [6, -12],
      [2, -44],
      [14, -76],
      [26, -60],
      [18, -22],
      [8, 6],
      [16, -10],
      [28, -34],
      [36, -30],
      [33, -8],
      [38, -4],
      [44, -26],
      [49, -25],
      [48, -6],
      [54, -6],
      [59, -22],
      [64, -19],
      [64, -6],
      [70, -8],
      [76, -48],
      [80, -66],
      [80, -34],
      [80, -6],
      [88, -10],
      [94, -16],
      [102, -9],
      [118, -13],
    ]),
    at([
      [112, 4],
      [80, 8],
      [44, 12],
      [22, 13],
    ]),
  ];
})();

type Ink = Pen &
  Pick<
    CanvasRenderingContext2D,
    | 'fillStyle'
    | 'fillRect'
    | 'strokeRect'
    | 'fillText'
    | 'font'
    | 'textAlign'
    | 'textBaseline'
    | 'fill'
    | 'ellipse'
    | 'measureText'
  >;

const PRINT = "Georgia, 'Noto Serif', 'Times New Roman', serif";
const CAPS = "'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', Arial, sans-serif";
const INK = '#2c3a4e';

/** Puts words in, a little smaller if they'd run over. */
function words(
  ink: Ink,
  text: string,
  x: number,
  y: number,
  size: number,
  face: string,
  most: number,
  slant = '',
): void {
  ink.font = `${slant} ${size}px ${face}`.trim();
  const wide = ink.measureText(text).width;
  if (wide > most) ink.font = `${slant} ${(size * most) / wide}px ${face}`.trim();
  ink.fillText(text, x, y);
}

/** Letters set apart, for the printed headings. */
function spaced(ink: Ink, text: string, x: number, y: number, size: number, gap: number): void {
  ink.font = `700 ${size}px ${CAPS}`;
  let at = x;
  for (const c of text) {
    ink.fillText(c, at, y);
    at += ink.measureText(c).width + gap;
  }
}

/** The whole sheet: a printed form, and what's been done to it in pencil. */
export function paint(ink: Ink, sheet: Sheet): void {
  const { w, h } = PAPER;
  ink.globalAlpha = 1;
  ink.fillStyle = '#f3efe4';
  ink.fillRect(0, 0, w, h);
  ink.textAlign = 'left';
  ink.textBaseline = 'alphabetic';

  // The heading, clear of the clip.
  ink.fillStyle = INK;
  if (sheet.next) {
    words(ink, sheet.next.title, 166, 132, 46, PRINT, w - 226, '600');
    words(ink, sheet.next.says, 166, 171, 34, PRINT, w - 226);
    ink.fillStyle = '#5c6878';
    spaced(ink, 'NEXT', 60, 130, 30, 3);
    ink.fillStyle = INK;
  } else spaced(ink, 'SNOW REMOVAL', 60, 146, 54, 7);
  const rule = sheet.next ? 186 : 168;
  ink.fillRect(60, rule, w - 120, 5);
  ink.fillRect(60, rule + 9, w - 120, 1.5);
  ink.fillStyle = '#5c6878';
  spaced(ink, 'FOR', 60, 232, 30, 3);
  ink.fillStyle = INK;
  const { mission = false, double = false } = sheet.marks ?? {};
  let right = w - 60;
  const sticker = (text: string, wide: number, paper: string, pen: string): void => {
    right -= wide;
    ink.fillStyle = paper;
    ink.fillRect(right, 192, wide - 10, 56);
    ink.fillStyle = pen;
    words(ink, text, right + 14, 231, 32, PRINT, wide - 38, '600');
  };
  if (double) sticker('\u2605 DOUBLE PAY', 238, '#f6c445', '#3a2a05');
  if (mission) sticker('MISSION', 162, '#08701f', '#ffffff');
  ink.fillStyle = INK;
  words(ink, sheet.who, 146, 235, 56, PRINT, right - 146 - 10, '600');
  ink.fillStyle = '#5c6878';
  spaced(ink, 'DONE', 60, 318, 30, 3);
  ink.fillStyle = '#a9b2bd';
  ink.fillRect(60, 262, w - 120, 2);

  sheet.rows.forEach((row, i) => {
    const { x, y } = boxAt(i);
    const s = ROW.size;
    ink.strokeStyle = INK;
    ink.lineWidth = 5;
    ink.strokeRect(x, y, s, s);
    ink.fillStyle = INK;
    const low = y + s * 0.76;
    words(ink, row.label, x + s + 46, low + 3, 82, PRINT, 490, '600');
    if (row.note) {
      ink.fillStyle = '#50535c';
      words(ink, row.note, x + s + 48, low + 47, 40, PRINT, 490, 'italic');
    }
    ink.fillStyle = '#c3cad2';
    ink.fillRect(60, y + s + 38, w - 120, 1.5);
    const check = checkOf(i);
    if (row.rub > 0) {
      // An eraser never gets all of it: a grey smear, and the dent where the check was.
      ink.fillStyle = '#6d6f76';
      ink.globalAlpha = 0.032 * row.rub;
      for (let n = 1; n <= 6; n++) {
        const wide = s * (0.2 + 0.11 * n);
        ink.beginPath();
        ink.ellipse(x + s * 0.6, y + s * 0.34, wide, wide * 0.66, -0.55, 0, Math.PI * 2);
        ink.fill();
      }
      ink.globalAlpha = 1;
      pencil(ink, [check], 1, 9, 0.16 * row.rub + (1 - row.rub));
    }
    pencil(ink, [check], row.mark, 11, 1.2);
  });

  ink.fillStyle = sheet.ready ? INK : '#8c95a1';
  ink.font = `56px ${PRINT}`;
  ink.fillText('\u00d7', 66, SIGN.y + 4);
  ink.fillRect(SIGN.x, SIGN.y, SIGN.w, 3);
  spaced(ink, 'SIGNED', SIGN.x, SIGN.y + 40, 30, 3);
  if (sheet.scrawl) pencil(ink, sheet.scrawl, 1, 7.5, 1.2);
  else pencil(ink, NAME, sheet.signed, 7.5, 1.2);

  if (sheet.bill) {
    ink.fillStyle = '#50535c';
    ink.textAlign = 'right';
    words(ink, sheet.bill, w - 60, SIGN.y + 56, 40, PRINT, 470, 'italic');
    ink.textAlign = 'left';
  }
  ink.fillStyle = '#8c95a1';
  words(ink, sheet.what, 60, h - 70, 32, PRINT, w - 120, 'italic');
}

/** How far along a line is, until it gets its check. */
export const percentFor = (line: Job['lines'][number]): string =>
  line.checked ? '' : `${String(line.percent)}%`;

/** What's penciled in under a line: how far along it is, and what else it needs if that isn't just shoveling. */
export const noteFor = (line: Job['lines'][number]): string => {
  if (line.shut) return `${percentFor(line)}, but the car can\u2019t get out yet`;
  if (line.thin && !line.checked) return `${percentFor(line)}. Go wider or dig another`;
  return percentFor(line);
};
