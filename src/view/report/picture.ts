import type { GameData } from '../../data';

type Rules = GameData['logs']['report']['picture'];

const readUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("The picture couldn't be read"));
    };
    reader.readAsDataURL(blob);
  });

/** The same picture no longer than `longPx` either way, on a canvas of its own if that takes shrinking it. */
export function scaled(from: HTMLCanvasElement, longPx: number): HTMLCanvasElement {
  const by = longPx / Math.max(from.width, from.height);
  const to = document.createElement('canvas');
  const flat = by < 1 && to.getContext('2d');
  if (!flat) return from;
  to.width = Math.round(from.width * by);
  to.height = Math.round(from.height * by);
  flat.imageSmoothingQuality = 'high';
  flat.drawImage(from, 0, 0, to.width, to.height);
  return to;
}

/**
 * A picture small enough to send, as a data URL: squeezed harder until it fits, and left out if it never does.
 * The browser does the squeezing off to the side, so the game carries on meanwhile.
 */
export async function squeeze(
  canvas: HTMLCanvasElement,
  { longPx, qualities, maxBytes }: Rules,
): Promise<string | undefined> {
  const from = scaled(canvas, longPx);
  // WebP says far more in the same room. A browser that can't write it hands back something else.
  for (const type of ['image/webp', 'image/jpeg'])
    for (const quality of qualities) {
      const blob = await new Promise<Blob | null>((done) => {
        from.toBlob(done, type, quality);
      });
      if (blob?.type !== type) break;
      if (blob.size <= maxBytes) return readUrl(blob);
    }
  return undefined;
}
