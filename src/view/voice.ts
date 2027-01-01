/** How long something's been silent before it's unplugged (s). */
const REST_S = 1;
/** A change smaller than this share of what it was isn't worth sending. */
const SAME = 0.002;

/** One number in a sound, which glides to wherever it's sent. Asked for what it's already on its way to, it does nothing. */
class Dial {
  readonly #param: AudioParam;
  #to = NaN;

  /** `often`: it's worked out afresh for every sample, which only loudness needs. */
  constructor(param: AudioParam, often: boolean) {
    this.#param = param;
    if (!often) param.automationRate = 'k-rate';
  }

  to(v: number, t: number, over: number): void {
    if (Math.abs(v - this.#to) <= Math.abs(this.#to) * SAME) return;
    this.#to = v;
    this.#param.setTargetAtTime(v, t, over);
  }

  /** Only remembers it, for when it's next plugged in. */
  later(v: number): void {
    this.#to = v;
  }

  /** There at once, with no glide. */
  jump(t: number, v = this.#to): void {
    this.#to = v;
    if (Number.isNaN(v)) return;
    this.#param.cancelScheduledValues(0);
    this.#param.setValueAtTime(v, t);
  }
}

/**
 * A sound that's always there to be turned up: what makes it, through a filter, as loud as it's asked to be. While it's
 * silent it's unplugged, since a phone works out every sample of it whether anybody hears it or not.
 */
export class Voice {
  readonly #gain: GainNode;
  readonly #out: AudioNode;
  readonly #loud: Dial;
  readonly #hz: Dial;
  readonly #q: Dial;
  #on = false;
  /** When it was last asked for anything but silence. */
  #heard = 0;

  constructor(ctx: AudioContext, out: AudioNode, filter: BiquadFilterNode) {
    this.#gain = ctx.createGain();
    this.#gain.gain.value = 0;
    filter.connect(this.#gain);
    this.#out = out;
    this.#loud = new Dial(this.#gain.gain, true);
    this.#hz = new Dial(filter.frequency, false);
    this.#q = new Dial(filter.Q, false);
  }

  /** How loud it's to be, and how quickly it gets there (s). */
  loud(v: number, t: number, over: number): void {
    if (v > 0) {
      this.#heard = t;
      if (!this.#on) {
        this.#on = true;
        this.#loud.jump(t, 0);
        this.#hz.jump(t);
        this.#q.jump(t);
        this.#gain.connect(this.#out);
      }
    } else if (!this.#on) return;
    else if (t - this.#heard > REST_S) {
      this.#on = false;
      this.#gain.disconnect();
      return;
    }
    this.#loud.to(v, t, over);
  }

  /** Where its filter sits (Hz). */
  hz(v: number, t: number, over: number): void {
    if (this.#on) this.#hz.to(v, t, over);
    else this.#hz.later(v);
  }

  /** And how narrow that is. */
  q(v: number, t: number, over: number): void {
    if (this.#on) this.#q.to(v, t, over);
    else this.#q.later(v);
  }
}

/** What a hum's pitch is turned with. */
export const pitchOf = (o: OscillatorNode): Dial => new Dial(o.frequency, false);
export type Pitch = Dial;
