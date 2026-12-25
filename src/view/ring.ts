import { createSnowRing } from './snowRing.js';

/**
 * The progress ring in the corner: packed with snow, and shoveled clear as the walk is. The HUD
 * decides when it shows; this only draws how far along the job is.
 */
export class Ring {
  readonly el = document.createElement('div');
  readonly #snow = createSnowRing({
    size: 60,
    fontFamily: "Fredoka, 'Arial Rounded MT Bold', system-ui, sans-serif",
    label: 'Front walk cleared',
  });

  constructor() {
    this.el.className = 'ring';
    this.el.append(this.#snow.el);
  }

  /** How much is clear, 0 to 1. */
  set(share: number): void {
    this.#snow.set(share);
  }
}
