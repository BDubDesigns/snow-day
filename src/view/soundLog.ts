import type { Log } from '@qcfailed/kit/logs';
import type { GameData } from '../data';

/** What newer browsers count for themselves. */
interface Counted {
  playbackStats?: { toJSON?: () => unknown };
}

const ms = (s: number): number => Math.round(s * 1000);

/**
 * Listens for gaps in the sound. Its clock only runs while sound's being made, so whenever it falls behind the page's,
 * there was a hole in it. Says so, and whenever the device stops the sound or starts it again, a phone call say.
 */
export class SoundLog {
  readonly #log: Log;
  readonly #rules: GameData['logs']['sound'];
  #state = '';
  #from: { page: number; sound: number } | null = null;
  #told = 0;

  constructor(log: Log, rules: GameData['logs']['sound']) {
    this.#log = log;
    this.#rules = rules;
  }

  /** Every frame. `now` is the page's own clock (ms). */
  frame(ctx: AudioContext | null, now: number): void {
    if (!ctx) return;
    if (ctx.state !== this.#state) {
      this.#state = ctx.state;
      this.#from = null;
      this.#log.log('sound.state', { state: ctx.state, hz: ctx.sampleRate, ...this.#behind(ctx) });
    }
    if (ctx.state !== 'running') return;
    const from = this.#from;
    if (!from) {
      this.#from = { page: now, sound: ctx.currentTime };
      return;
    }
    const { everyS, gapMs, goneS, most } = this.#rules;
    const page = (now - from.page) / 1000;
    if (page < everyS) return;
    this.#from = { page: now, sound: ctx.currentTime };
    // The page was away.
    if (page > goneS) return;
    const lostMs = ms(page - (ctx.currentTime - from.sound));
    if (lostMs < gapMs || this.#told++ >= most) return;
    this.#log.log('sound.gap', { lostMs, overS: Math.round(page * 10) / 10, ...this.#behind(ctx) });
  }

  /** How far ahead the sound's made, and how far behind it's heard. */
  #behind(ctx: AudioContext & Counted): Record<string, unknown> {
    const stats = ctx.playbackStats?.toJSON?.();
    return {
      aheadMs: ms(ctx.baseLatency),
      heardAfterMs: ms(ctx.outputLatency || 0),
      ...(stats !== undefined && { stats }),
    };
  }
}
