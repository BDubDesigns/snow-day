import type { GameData } from '../data';

type Rules = GameData['logs']['report']['stutter'];

const middle = (all: readonly number[]): number =>
  [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;
const tenth = (n: number): number => Math.round(n * 10) / 10;

/**
 * How the frames are coming, a second at a time, and whether that's a stutter: late frames that keep coming,
 * measured against what this device usually does, so a phone that's always a bit slow isn't one.
 */
export class Pace {
  readonly #r: Rules;
  readonly #pauseMs: number;
  #frames: number[] = [];
  #ms = 0;
  /** Seconds of play that count towards what's usual, and the last few before now, whatever they were. */
  #usual: number[] = [];
  #last: { fps: number; worstMs: number }[] = [];
  /** Good and bad seconds, newest last, since play last settled. */
  #run: boolean[] = [];
  #settled = 0;
  #calm = 0;
  /** In the middle of one that's been told already. */
  #inOne = false;

  constructor(rules: Rules, pauseMs: number) {
    this.#r = rules;
    this.#pauseMs = pauseMs;
  }

  /** Every frame: how long it took, and whether they're playing. True once, when a stutter's gone on long enough. */
  frame(ms: number, playing: boolean): boolean {
    // A page that was away, or a menu: it starts settling all over again.
    if (!playing || ms > this.#pauseMs) {
      this.#frames = [];
      this.#ms = this.#settled = 0;
      this.#run = [];
      return false;
    }
    if (ms <= 0) return false;
    this.#frames.push(ms);
    this.#ms += ms;
    return this.#ms >= 1000 && this.#second();
  }

  #second(): boolean {
    const r = this.#r;
    const frames = this.#frames;
    const fps = (frames.length * 1000) / this.#ms;
    this.#frames = [];
    this.#ms = 0;
    this.#last = [...this.#last, { fps: tenth(fps), worstMs: tenth(Math.max(...frames)) }].slice(
      -10,
    );
    if (++this.#settled <= r.settleS) return false;
    const usual = this.usual;
    this.#usual = [...this.#usual, fps].slice(-r.usualS);
    const late = Math.max(r.lateMs, usual ? (r.lateBy * 1000) / usual : 0);
    const bad = frames.filter((ms) => ms > late).length >= r.lateFrames || fps < r.leastFps;
    this.#calm = bad ? 0 : this.#calm + 1;
    if (this.#calm >= r.calmS) this.#inOne = false;
    this.#run = [...this.#run, bad].slice(-r.ofS);
    if (this.#inOne || this.#run.filter(Boolean).length < r.badS) return false;
    this.#inOne = true;
    return true;
  }

  /** What this device usually manages (frames a second), or 0 before there's any telling. */
  get usual(): number {
    return middle(this.#usual);
  }

  /** The last ten seconds, oldest first, for a report. */
  recent(): { fps: number[]; worstMs: number[]; usual: number } {
    return {
      fps: this.#last.map((s) => s.fps),
      worstMs: this.#last.map((s) => s.worstMs),
      usual: tenth(this.usual),
    };
  }
}
