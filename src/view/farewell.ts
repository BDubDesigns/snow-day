// What plays as a chapter ends and they drive off: somebody on an old guitar, a piano that comes in over it, and a long last
// chord. It's all made here, so there's no file to load and nobody else's tune in it.

const BEAT_S = 60 / 96;

/** Semitones over the A below middle C. */
const hz = (semis: number): number => 220 * 2 ** (semis / 12);

/** A bar to a line: the bass, what the guitar picks over it, and what the piano plays on which beat (and for how many). */
interface Bar {
  bass: number;
  picks: readonly number[];
  tune: readonly (readonly [beat: number, semis: number, beats: number])[];
}
const [C, G, AM, F] = [
  [-9, [-2, 3, 7, 10, 7, 3]],
  [-14, [-2, 2, 5, 10, 5, 2]],
  [-12, [-5, 0, 3, 7, 3, 0]],
  [-16, [-4, 0, 3, 8, 3, 0]],
] as const;
const bar = (
  [bass, picks]: readonly [number, readonly number[]],
  ...tune: Bar['tune'][number][]
): Bar => ({ bass, picks, tune });
const TUNE: readonly Bar[] = [
  bar(C),
  bar(F, [2, 15, 1]),
  bar(C, [0, 19, 1.5], [1.5, 17, 0.5], [2, 15, 1]),
  bar(G, [0, 17, 2], [2, 10, 1]),
  bar(AM, [0, 15, 1.5], [1.5, 17, 0.5], [2, 19, 1]),
  bar(F, [0, 20, 1.5], [1.5, 19, 0.5], [2, 15, 1]),
  bar(G, [0, 17, 1], [1, 14, 1], [2, 17, 1]),
  bar(C, [0, 15, 3]),
];
/** How long it goes on for, with the last chord left to ring (s). */
export const FAREWELL_S = TUNE.length * 3 * BEAT_S + 2.5;

/** Sets all of it out, to start right away. */
export function farewell(ctx: AudioContext, out: AudioNode): void {
  const all = ctx.createGain();
  all.gain.value = 0.9;
  // Wood and felt, with nothing sharp in it.
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 2100;
  soft.connect(all).connect(out);
  const note = (
    type: OscillatorType,
    semis: number,
    at: number,
    long: number,
    vol: number,
  ): void => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz(semis);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(g).connect(soft);
    o.start(at);
    o.stop(at + long + 0.02);
  };
  const from = ctx.currentTime + 0.1;
  TUNE.forEach(({ bass, picks, tune }, n) => {
    const at = from + n * 3 * BEAT_S;
    const last = n === TUNE.length - 1;
    note('triangle', bass, at, last ? 4.5 : BEAT_S * 3, 0.2);
    note('sine', bass - 12, at, last ? 4.5 : BEAT_S * 3, 0.16);
    picks.forEach((semis, i) => {
      const when = at + (last ? i * 0.07 : (i * BEAT_S) / 2);
      note('triangle', semis, when, last ? 4 : 1.3, 0.085);
      note('sawtooth', semis + 12, when, 0.16, 0.012);
    });
    for (const [beat, semis, beats] of tune) {
      const long = last ? 4.2 : beats * BEAT_S + 0.5;
      note('sine', semis, at + beat * BEAT_S, long, 0.15);
      note('triangle', semis + 12, at + beat * BEAT_S, long * 0.5, 0.026);
    }
  });
  setTimeout(
    () => {
      all.disconnect();
    },
    (FAREWELL_S + 3) * 1000,
  );
}
