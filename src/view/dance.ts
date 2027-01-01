// The band at the Grange: a waltz with a fiddle, a piano and somebody on an upright bass, as it sounds from out in the snow
// with the doors shut. It's all made here, so there's no file to load and nobody else's tune in it.

const BEAT_S = 60 / 138;
/** How far ahead its notes are set out (s), so a slow frame isn't a gap in the music. */
const AHEAD_S = 0.35;

/** Semitones over the A below middle C, by what a fiddler would call them. */
const NOTE: Readonly<Record<string, number>> = {
  ...{ D: 5, E: 7, 'F#': 9, G: 10, A: 12, B: 14, c: 15, d: 17, e: 19, 'f#': 21, g: 22 },
};
const hz = (semis: number): number => 220 * 2 ** (semis / 12);

/** A bar to a line: what the fiddle plays on each beat (`-` holds on), and the chord under it. The first half goes round twice. */
type Bar = readonly [tune: readonly [string, string, string], chord: keyof typeof CHORDS];
const CHORDS = {
  G: [-2, [10, 14, 17]],
  D: [-7, [9, 12, 17]],
  C: [-9, [10, 15, 19]],
  Am: [-12, [12, 15, 19]],
  Em: [-5, [10, 14, 19]],
} as const;
const FIRST: readonly Bar[] = [
  [['G', 'B', 'd'], 'G'],
  [['e', 'd', 'B'], 'Em'],
  [['c', 'B', 'A'], 'Am'],
  [['B', '-', 'G'], 'G'],
  [['E', 'G', 'c'], 'C'],
  [['B', 'd', 'B'], 'G'],
  [['A', 'F#', 'A'], 'D'],
  [['G', '-', '-'], 'G'],
];
const SECOND: readonly Bar[] = [
  [['d', '-', 'g'], 'G'],
  [['f#', 'e', 'd'], 'D'],
  [['e', '-', 'c'], 'C'],
  [['d', 'B', 'G'], 'G'],
  [['c', 'e', 'c'], 'Am'],
  [['B', '-', 'd'], 'G'],
  [['A', 'B', 'F#'], 'D'],
  [['G', '-', '-'], 'G'],
];
const TUNE: readonly Bar[] = [...FIRST, ...FIRST, ...SECOND, ...SECOND];

export class Dance {
  readonly #ctx: AudioContext;
  readonly #out: AudioNode;
  readonly #wall: BiquadFilterNode;
  readonly #gain: GainNode;
  /** The next beat to set out, and when that falls. Null while nobody's near enough to hear any. */
  #next: { beat: number; at: number } | null = null;
  #beat = 0;

  constructor(ctx: AudioContext, out: AudioNode) {
    this.#ctx = ctx;
    this.#out = out;
    // Not much gets through a wall but the low end of it.
    this.#wall = ctx.createBiquadFilter();
    this.#wall.type = 'lowpass';
    this.#wall.frequency.value = 760;
    this.#wall.Q.value = 0.4;
    this.#gain = ctx.createGain();
    this.#gain.gain.value = 0;
    this.#wall.connect(this.#gain);
  }

  /** `near` is how loud it is from where they are (0 to 1). Once a frame. */
  play(near: number): void {
    const t = this.#ctx.currentTime;
    if (near <= 0) {
      if (!this.#next) return;
      // Out of earshot it's unplugged, and it's somewhere else in the tune when they're back.
      this.#next = null;
      this.#gain.gain.setTargetAtTime(0, t, 0.1);
      this.#gain.disconnect();
      return;
    }
    if (!this.#next) {
      this.#gain.connect(this.#out);
      this.#next = { beat: this.#beat, at: t + 0.06 };
    }
    this.#gain.gain.setTargetAtTime(near * 0.62, t, 0.15);
    const next = this.#next;
    // They've been away with the page asleep: carry on from now, and don't play all that at once.
    if (next.at < t) next.at = t + 0.02;
    while (next.at < t + AHEAD_S) {
      this.#play(next.beat, next.at);
      next.beat = (next.beat + 1) % (TUNE.length * 3);
      next.at += BEAT_S;
      this.#beat = next.beat;
    }
  }

  #play(beat: number, at: number): void {
    const [tune, name] = TUNE[Math.floor(beat / 3)] as Bar;
    const [bass, chord] = CHORDS[name];
    const on = beat % 3;
    if (on === 0) {
      this.#note('triangle', hz(bass - 12), at, BEAT_S * 1.5, 0.3);
      // Everybody's boots come down together.
      this.#note('sine', 62, at, 0.13, 0.34, 38);
    } else for (const s of chord) this.#note('triangle', hz(s), at, BEAT_S * 0.42, 0.055);
    const note = tune[on] as string;
    if (note === '-') return;
    let beats = 1;
    while (on + beats < 3 && tune[on + beats] === '-') beats++;
    const semis = NOTE[note] ?? 0;
    // Two strings, near enough in tune.
    this.#note('sawtooth', hz(semis), at, BEAT_S * beats * 0.94, 0.085);
    this.#note('sawtooth', hz(semis) * 1.004, at + 0.012, BEAT_S * beats * 0.92, 0.05);
  }

  #note(
    type: OscillatorType,
    freq: number,
    at: number,
    long: number,
    vol: number,
    to = freq,
  ): void {
    const o = this.#ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, at + long);
    const g = this.#ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + Math.min(0.03, long * 0.3));
    g.gain.setValueAtTime(vol * 0.8, at + long * 0.6);
    g.gain.linearRampToValueAtTime(0.0001, at + long);
    o.connect(g).connect(this.#wall);
    o.start(at);
    o.stop(at + long + 0.02);
  }
}
