import type { Log } from '@qcfailed/kit/logs';
import type { GameData } from '../data';

/** What went into one frame, so that if the next is late there's something to go by. */
export interface Went {
  /** How long the page itself worked on it (ms). The rest of a late one is the graphics chip, or the device. */
  pageMs: number;
  /** How much of that went on getting the next yards ready, what it was busy with, and its longest single step (ms). */
  readyMs: number;
  readying: string;
  stepMs: number;
  /** What the graphics chip holds by the end of it: ways of drawing, shapes and pictures. */
  has: { programs: number; shapes: number; pictures: number };
  /** One of the pictures that shiny things reflect was being taken. */
  reflecting: boolean;
  /** The houses near enough to be drawn closely. */
  close: string;
}

const tenth = (n: number): number => Math.round(n * 10) / 10;

/** Writes up each frame that comes badly late, with all that went on in it. */
export class HitchLog {
  readonly #log: Log;
  readonly #rules: GameData['logs']['hitch'];
  #last: Went | null = null;
  #had: Went['has'] = { programs: 0, shapes: 0, pictures: 0 };
  #sinceS = Infinity;
  #told = 0;

  constructor(log: Log, rules: GameData['logs']['hitch']) {
    this.#log = log;
    this.#rules = rules;
  }

  /** Every frame: how long it's been since the one before, whether they're playing, and what went into this one. */
  frame(ms: number, playing: boolean, went: Went): void {
    const last = this.#last;
    const had = this.#had;
    this.#sinceS += ms / 1000;
    const { lateMs, goneMs, everyS, most } = this.#rules;
    // What made this one late is whatever the one before it did.
    if (last && playing && ms >= lateMs && ms < goneMs && this.#sinceS >= everyS)
      if (this.#told++ < most) {
        this.#sinceS = 0;
        const { programs, shapes, pictures } = last.has;
        this.#log.log('perf.hitch', {
          ms: tenth(ms),
          pageMs: tenth(last.pageMs),
          readyMs: tenth(last.readyMs),
          stepMs: tenth(last.stepMs),
          readying: last.readying,
          newPrograms: programs - had.programs,
          newShapes: shapes - had.shapes,
          newPictures: pictures - had.pictures,
          reflecting: last.reflecting,
          close: last.close,
        });
      }
    if (last) this.#had = last.has;
    this.#last = went;
  }
}
