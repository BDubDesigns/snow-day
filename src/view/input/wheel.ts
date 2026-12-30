import type { GameData, ToolId } from '../../data';
import type { Point } from './moves';

/**
 * One button with two jobs: a quick press is a tap, and held it opens the wheel of tools. Every device has one of
 * these for its own button, and says each frame whether it has just gone down and whether it's still down.
 */
export class Hold {
  readonly #holdS: number;
  /** How long it's been down (s). Null when it's up, or that press has had its turn. */
  #s: number | null = null;
  #open = false;

  constructor(data: GameData) {
    this.#holdS = data.controls.toolWheel.holdS;
  }

  /** The wheel's open. */
  isOpen(): boolean {
    return this.#open;
  }

  /** It's down, and hasn't turned out to be a tap yet. */
  get waiting(): boolean {
    return this.#s !== null;
  }

  /**
   * Returns true for a tap. With nothing to pick from it's one the moment it goes down, since the button is
   * doing something else then. `now` opens the wheel without waiting.
   */
  step(went: boolean, held: boolean, may: boolean, dt: number, now = false): boolean {
    if (went && !may) {
      this.drop();
      return true;
    }
    if (went) this.#s = 0;
    if (this.#s === null) return false;
    if (!may) this.drop();
    else if (!held) {
      const tap = !this.#open;
      this.drop();
      return tap;
    } else {
      if (!went) this.#s += dt;
      this.#open ||= now || this.#s >= this.#holdS;
    }
    return false;
  }

  /** Lets go of it with nothing picked. */
  drop(): void {
    this.#s = null;
    this.#open = false;
  }
}

/** How far apart two ways round are (degrees). */
const apart = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

/** The wheel of tools itself: whether it's up, and which one they're pointing at. No drawing in here. */
export class ToolWheel {
  readonly #t: GameData['controls']['toolWheel'];
  /** What's on it. Null while it's away. */
  #tools: readonly ToolId[] | null = null;
  #over: ToolId | null = null;
  /** How long since they pointed at anything (s). */
  #restS = 0;
  #way: number | null = null;

  constructor(data: GameData) {
    this.#t = data.controls.toolWheel;
  }

  get tools(): readonly ToolId[] | null {
    return this.#tools;
  }

  get over(): ToolId | null {
    return this.#over;
  }

  /** Which way they're pushing: degrees round from the top. Null when they aren't. */
  get way(): number | null {
    return this.#way;
  }

  /** One frame of it, up, with a push from the middle: right and down, up to 1 long. */
  point(tools: readonly ToolId[], { x, y }: Point, dt: number): void {
    if (!this.#tools) this.#restS = Infinity;
    this.#tools = tools;
    if (this.#over && !tools.includes(this.#over)) this.#over = null;
    const push = Math.hypot(x, y);
    const way = (Math.atan2(x, -y) * 180) / Math.PI;
    this.#way = push > 0.15 ? way : null;
    if (push < this.#t.pushAt) {
      // A stick that's flicked is back in the middle before the button's up, so what it hit stays for a moment.
      this.#restS += dt;
      if (this.#restS > this.#t.lingerS) this.#over = null;
      return;
    }
    this.#restS = 0;
    this.#over = this.#nearest(tools, way);
  }

  #nearest(tools: readonly ToolId[], way: number): ToolId | null {
    const { at, withinDeg, stickyDeg } = this.#t;
    let best: ToolId | null = null;
    let least = withinDeg;
    for (const t of tools) {
      const off = apart(at[t], way) - (t === this.#over ? stickyDeg : 0);
      if (off >= least) continue;
      least = off;
      best = t;
    }
    return best;
  }

  /** Puts it away, and says what they were pointing at. */
  shut(): ToolId | null {
    const over = this.#over;
    this.#tools = this.#over = null;
    return over;
  }
}
