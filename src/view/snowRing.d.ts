/** Draws the snow ring. Plain JavaScript, so a new version of the drawing can be dropped in whole. */
export function createSnowRing(options?: {
  /** Across the ring (CSS px). The snow hangs a little outside it. */
  size?: number;
  ink?: string;
  fontFamily?: string;
  label?: string;
  seed?: number;
  maxDpr?: number;
  showPercent?: boolean;
}): {
  el: HTMLElement;
  /** How much is clear, 0 to 1. It eases there, knocking snow off as it goes. */
  set: (share: number, opts?: { immediate?: boolean }) => void;
  destroy: () => void;
};
