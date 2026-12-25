import { createSnowRing } from './snowRing.js';

/**
 * The progress ring in the corner: packed with snow, and shoveled clear as the walk is. The HUD
 * decides when it shows; this only draws how far along the job is.
 */
export class Ring {
  readonly el = document.createElement('div');
  #what = '';
  readonly #snow = createSnowRing({
    size: 60,
    fontFamily: "Fredoka, 'Arial Rounded MT Bold', system-ui, sans-serif",
  });

  constructor() {
    this.el.className = 'ring';
    this.el.append(this.#snow.el);
  }

  /** How much of something is clear, 0 to 1. For something else, it goes straight there. */
  set(what: string, share: number): void {
    const immediate = what !== this.#what;
    if (immediate) {
      this.#what = what;
      this.#snow.el.setAttribute('aria-label', what);
    }
    this.#snow.set(share, { immediate });
  }
}
