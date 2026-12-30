import type { Player } from '../core/state';
import { between, type Row } from './moves';

/**
 * The other player, as they were a moment ago. Their rows come unevenly, so they're drawn a little
 * behind the newest: that way there's nearly always one on either side of the moment to go between.
 */
export class Friend {
  readonly player: Player;
  readonly #behindS: number;
  readonly #rows: { at: number; row: Row }[] = [];
  /** What to take off the clock here to get theirs (s): the least anything has taken to get here. */
  #behind = Infinity;

  constructor(like: Player, behindS: number) {
    this.player = structuredClone(like);
    this.#behindS = behindS;
  }

  /** There's been word of where they are. */
  get here(): boolean {
    return this.#rows.length > 0;
  }

  /** A row sent `at` by their clock (s), and got here `now` by this one. */
  heard(at: number, row: Row, now: number): void {
    const last = this.#rows.at(-1);
    // Rows can overtake each other on the way. An old one's no use.
    if (last && at <= last.at) return;
    // It creeps up, so one quick row long ago doesn't count for ever.
    this.#behind = Math.min(now - at, this.#behind + 0.002);
    this.#rows.push({ at, row });
    if (this.#rows.length > 40) this.#rows.shift();
  }

  /** Moves them to where they were by then. */
  move(now: number): void {
    const rows = this.#rows;
    const at = now - this.#behind - this.#behindS;
    while (rows.length > 2 && (rows[1] as { at: number }).at <= at) rows.shift();
    const [a, b] = rows;
    if (!a) return;
    if (!b || at <= a.at) {
      between(this.player, a.row, a.row, 0, 0);
      return;
    }
    const apart = b.at - a.at;
    between(this.player, a.row, b.row, Math.min(1, (at - a.at) / apart), apart);
  }
}
