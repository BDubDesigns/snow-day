import { inHand } from '../core/belt';
import type { GameState } from '../core/state';
import type { GameData, ToolId } from '../data';
import type { ToolWheel } from './input/wheel';
import { wareName } from './jobBoard';

const PICTURES = import.meta.glob<string>('./toolPictures/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** How far out from the middle each tool sits, as a share of the whole wheel. */
const OUT = 0.355;

/**
 * The wheel of tools, drawn over the yard while its button's held: a ring of packed snow with a picture of each tool
 * in a place of its own, and in the middle the name of whichever they're pointing at. The pictures are taken from the
 * game itself (`npm run wheel`). It's only touched when something about it changes, so it costs a frame nothing.
 */
export class WheelView {
  readonly #data: GameData;
  readonly #el = document.createElement('div');
  readonly #name = document.createElement('b');
  readonly #nib = document.createElement('u');
  readonly #slots = new Map<ToolId, HTMLElement>();
  #up = false;
  #tools: readonly ToolId[] = [];
  #over: ToolId | null = null;

  constructor(root: HTMLElement, data: GameData) {
    this.#data = data;
    const { at } = data.controls.toolWheel;
    this.#el.className = 'wheel';
    this.#el.setAttribute('role', 'status');
    for (const [id, deg] of Object.entries(at) as [ToolId, number][]) {
      const slot = document.createElement('i');
      const turn = (deg * Math.PI) / 180;
      slot.style.left = `${(50 + 100 * OUT * Math.sin(turn)).toFixed(2)}%`;
      slot.style.top = `${(50 - 100 * OUT * Math.cos(turn)).toFixed(2)}%`;
      const img = new Image();
      img.src = PICTURES[`./toolPictures/${id}.webp`] ?? '';
      img.alt = '';
      // Ready before the first time it opens. If one can't be, the name in the middle still says.
      img.decode().catch(() => undefined);
      slot.append(img);
      this.#slots.set(id, slot);
      this.#el.append(slot);
    }
    this.#el.append(this.#nib, this.#name);
    root.append(this.#el);
  }

  /** Brings it up to date. Returns true when they've just pointed at another tool. */
  update(wheel: ToolWheel, state: GameState): boolean {
    const { tools, over } = wheel;
    if (!tools) {
      if (this.#up) {
        this.#up = false;
        this.#el.classList.remove('up');
        delete document.body.dataset['wheel'];
      }
      return false;
    }
    const had = inHand(state);
    if (!this.#up || tools.join() !== this.#tools.join()) {
      for (const [id, slot] of this.#slots) {
        slot.classList.toggle('empty', !tools.includes(id));
        slot.classList.toggle('had', id === had);
      }
      this.#tools = tools;
    }
    const { way } = wheel;
    this.#nib.classList.toggle('on', way !== null);
    if (way !== null) this.#nib.style.transform = `rotate(${way.toFixed(0)}deg)`;
    if (this.#up && over === this.#over) return false;
    for (const [id, slot] of this.#slots) slot.classList.toggle('over', id === over);
    this.#name.textContent = this.#called(over ?? had);
    this.#name.classList.toggle('over', over !== null);
    this.#up = true;
    this.#over = over;
    this.#el.classList.add('up');
    // Test hook: what they're pointing at.
    document.body.dataset['wheel'] = over ?? 'open';
    return over !== null;
  }

  #called(id: ToolId): string {
    return id === 'hands' ? 'Hands' : wareName(this.#data, id);
  }
}
