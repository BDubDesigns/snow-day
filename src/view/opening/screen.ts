import type { GameData } from '../../data';

type Ink = CanvasRenderingContext2D;
type Opening = GameData['opening'];

/** What's different about one morning's phone: the day, and who's sent them what. */
export interface Phone {
  day: string;
  note: { from: string; says: string };
  /** It's still there under the alarm, for one that takes more than a moment to read. */
  stays?: boolean;
}

const FACE = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** A strip with round ends. */
function strip(
  ink: Ink,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
): void {
  ink.fillStyle = fill;
  ink.beginPath();
  ink.roundRect(x, y, w, h, r);
  ink.fill();
}

/** Paints the phone: the time over a dark blue morning in the hills, and either what the town has to say or the alarm. */
export function paintPhone(
  ink: Ink,
  w: number,
  h: number,
  opening: Opening,
  { day, note, stays = false }: Phone,
  rings: boolean,
): void {
  const sky = ink.createLinearGradient(0, 0, 0, h);
  for (const [at, colour] of [
    [0, '#0b1430'],
    [0.5, '#1d3159'],
    [0.72, '#5a5c86'],
    [0.82, '#c98d7c'],
  ] as const)
    sky.addColorStop(at, colour);
  ink.fillStyle = sky;
  ink.fillRect(0, 0, w, h);
  // Hills, one behind another, with snow on them.
  for (const [base, tall, colour, off] of [
    [0.84, 0.1, '#7f8db4', 0.4],
    [0.9, 0.09, '#a9b8d6', 1.9],
    [0.97, 0.06, '#d9e4f4', 3.2],
  ] as const) {
    ink.fillStyle = colour;
    ink.beginPath();
    ink.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) {
      const t = (x / w) * 6 + off;
      ink.lineTo(x, h * (base - tall * (0.5 + 0.32 * Math.sin(t) + 0.18 * Math.sin(t * 2.7))));
    }
    ink.lineTo(w, h);
    ink.fill();
  }
  ink.fillStyle = '#ffffff';
  ink.textAlign = 'center';
  ink.textBaseline = 'alphabetic';
  // Along the top: how much charge it has.
  strip(ink, w * 0.84, h * 0.032, w * 0.085, h * 0.019, 4, 'rgb(255 255 255 / 45%)');
  strip(ink, w * 0.84, h * 0.032, w * 0.06, h * 0.019, 4, '#ffffff');
  ink.fillStyle = '#ffffff';
  ink.font = `500 ${String(Math.round(h * 0.03))}px ${FACE}`;
  ink.fillText(day, w / 2, h * 0.135);
  ink.font = `300 ${String(Math.round(h * 0.145))}px ${FACE}`;
  ink.fillText(rings ? opening.at : opening.before, w / 2, h * 0.265);
  if (rings) {
    ink.font = `600 ${String(Math.round(h * 0.036))}px ${FACE}`;
    ink.fillText('Alarm', w / 2, h * 0.36);
    ink.font = `400 ${String(Math.round(h * 0.032))}px ${FACE}`;
    ink.fillText(opening.alarm, w / 2, h * 0.405);
    strip(ink, w * 0.16, h * 0.53, w * 0.68, h * 0.092, h * 0.046, '#ff9f2e');
    ink.fillStyle = '#17335c';
    ink.font = `700 ${String(Math.round(h * 0.042))}px ${FACE}`;
    ink.fillText('Stop', w / 2, h * 0.591);
    if (!stays) return;
  }
  // What came in overnight.
  const [x, y] = [w * 0.055, h * (rings ? 0.665 : 0.33)];
  ink.font = `400 ${String(Math.round(h * 0.0235))}px ${FACE}`;
  const lines = wrapped(ink, note.says, w * 0.66);
  const lineH = h * 0.031;
  strip(
    ink,
    x,
    y,
    w * 0.89,
    h * 0.112 + (lines.length - 1) * lineH,
    h * 0.026,
    'rgb(240 246 255 / 88%)',
  );
  strip(ink, x + w * 0.04, y + h * 0.026, w * 0.115, w * 0.115, w * 0.03, '#2f6da3');
  ink.fillStyle = '#ffffff';
  ink.font = `700 ${String(Math.round(h * 0.034))}px ${FACE}`;
  ink.fillText(initialOf(note.from), x + w * 0.0975, y + h * 0.026 + w * 0.081);
  ink.textAlign = 'left';
  ink.fillStyle = '#17335c';
  ink.font = `700 ${String(Math.round(h * 0.0235))}px ${FACE}`;
  ink.fillText(note.from, x + w * 0.19, y + h * 0.046, w * 0.66);
  ink.font = `400 ${String(Math.round(h * 0.0235))}px ${FACE}`;
  lines.forEach((line, i) => {
    ink.fillText(line, x + w * 0.19, y + h * 0.08 + i * lineH, w * 0.66);
  });
}

/** The first letter of whatever they go by: "L" for Mr. Linden. */
const initialOf = (name: string): string => name.replace(/^(Mrs?|Miss|Dr)\.? /, '').charAt(0);

/** The words in as many lines as they take, none of them wider than this. */
function wrapped(ink: Ink, text: string, wide: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    const more = last === undefined ? word : `${last} ${word}`;
    if (last === undefined || ink.measureText(more).width > wide) lines.push(word);
    else lines[lines.length - 1] = more;
  }
  return lines;
}
