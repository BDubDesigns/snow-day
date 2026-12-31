// What's written on things in the garage: over the board, and on the boxes.

type Ink = CanvasRenderingContext2D;

const SANS = 'Arial, Helvetica, sans-serif';

function middle(ink: Ink, text: string, w: number, h: number, px: number, font: string): void {
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.font = font.replace('#', String(Math.round(px)));
  const wide = ink.measureText(text).width;
  if (wide > w * 0.92) ink.font = font.replace('#', String(Math.floor((px * w * 0.92) / wide)));
  ink.fillText(text, w / 2, h * 0.54);
}

/** A strip of tape over the board, written on with a marker. */
export function callsSheet(ink: Ink, w: number, h: number): void {
  ink.fillStyle = '#e8dcb4';
  ink.fillRect(0, 0, w, h);
  ink.fillStyle = '#26303a';
  middle(ink, 'WHO CALLED', w, h, h * 0.74, `700 #px "Comic Sans MS", "Marker Felt", ${SANS}`);
}

/** What's in a box, on a strip of tape. */
export const stencil =
  (text: string) =>
  (ink: Ink, w: number, h: number): void => {
    ink.fillStyle = '#efe9d6';
    ink.fillRect(0, 0, w, h);
    ink.fillStyle = '#25292d';
    middle(ink, text, w, h, h * 0.68, `700 #px "Comic Sans MS", "Marker Felt", ${SANS}`);
  };
