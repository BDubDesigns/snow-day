import type { Log } from '@qcfailed/kit/logs';
import type { Motor } from '../core/drive';
import type { GameData, RideId } from '../data';

const MPH = 2.23694;
const whole = (n: number): number => Math.round(n);
const tenth = (n: number): number => Math.round(n * 10) / 10;

const NOTHING = { s: 0, movingS: 0, metres: 0, top: 0, roadS: 0, snowS: 0, slidS: 0 };

/**
 * One drive in the playtest log: a line on getting in, one every so often on how it's gone so far, and one
 * on getting out. Speeds are mph, the way they're talked about.
 */
export class DriveLog {
  readonly #log: Log;
  readonly #rules: GameData['logs']['drive'];
  #sums = { ...NOTHING };
  /** The slides so far, the longest of them, and the most it's been turned from the way it was going. */
  #slides = { n: 0, longestS: 0, mostDeg: 0 };
  /** The one it's in: how long it's been going, and how long since it was really sliding. */
  #slide = { s: 0, offS: 0 };
  #on = false;
  #nextS = 0;

  constructor(log: Log, rules: GameData['logs']['drive']) {
    this.#log = log;
    this.#rules = rules;
  }

  /** Every frame. `dt` is 0 while the yard waits. */
  frame(m: Motor | null, dt: number): void {
    const on = m?.on === true;
    if (on !== this.#on) {
      this.#on = on;
      if (on) this.#begin(m.is);
      else this.#end();
    }
    if (!m || !on || dt <= 0) return;
    const speed = Math.hypot(m.vx, m.vz);
    const s = this.#sums;
    s.s += dt;
    s.metres += speed * dt;
    s.top = Math.max(s.top, speed);
    if (speed > 1) {
      s.movingS += dt;
      if (m.road > 0.5 && m.deep <= 0) s.roadS += dt;
      else s.snowS += dt;
    }
    this.#sliding(m, speed, dt);
    if (s.s < this.#nextS) return;
    // After a long time away from the page, one line covers all of it.
    const { everyS } = this.#rules;
    this.#nextS = (Math.floor(s.s / everyS) + 1) * everyS;
    this.#log.log('drive.progress', this.#line());
  }

  #begin(is: RideId): void {
    this.#sums = { ...NOTHING };
    this.#slides = { n: 0, longestS: 0, mostDeg: 0 };
    this.#slide = { s: 0, offS: 0 };
    this.#nextS = this.#rules.everyS;
    this.#log.log('drive.in', { ride: is });
  }

  #end(): void {
    this.#over();
    this.#log.log('drive.out', this.#line());
  }

  /** A slide is the back end out for a moment or more. Swinging through straight to the other side is still one. */
  #sliding(m: Motor, speed: number, dt: number): void {
    const { slideDeg, slideMps, slideS } = this.#rules;
    const ahead = m.vx * Math.sin(m.yaw) - m.vz * Math.cos(m.yaw);
    const deg = (Math.abs(Math.atan2(m.aside, ahead)) * 180) / Math.PI;
    // Backing up isn't one.
    const out = speed > slideMps && deg > slideDeg && (ahead > 0 || this.#slide.s > 0);
    const now = this.#slide;
    if (out) {
      now.s += dt + now.offS;
      now.offS = 0;
      this.#slides.mostDeg = Math.max(this.#slides.mostDeg, deg);
    } else if (now.s > 0 && (now.offS += dt) > slideS) this.#over();
  }

  #over(): void {
    const { s } = this.#slide;
    if (s >= this.#rules.slideS) {
      this.#slides.n++;
      this.#slides.longestS = Math.max(this.#slides.longestS, s);
      this.#sums.slidS += s;
    }
    this.#slide = { s: 0, offS: 0 };
  }

  #line(): Record<string, unknown> {
    const { s, movingS, metres, top, roadS, snowS, slidS } = this.#sums;
    const { n, longestS, mostDeg } = this.#slides;
    return {
      s: whole(s),
      metres: whole(metres),
      topMph: whole(top * MPH),
      averageMph: whole(movingS > 0 ? (metres / movingS) * MPH : 0),
      roadS: whole(roadS),
      snowS: whole(snowS),
      slides: n,
      longestSlideS: tenth(longestS),
      slidS: tenth(slidS),
      ...(n > 0 && { mostDeg: whole(mostDeg) }),
    };
  }
}
