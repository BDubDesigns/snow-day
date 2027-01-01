import { buildLabel, type EventLogger, type Log, type LogEvent } from '@qcfailed/kit/logs';
import {
  logFile,
  saveFile,
  type SaveResult,
  sendLogs,
  startLogger,
} from '@qcfailed/kit/logs/browser';
import { FrameRecorder } from '@qcfailed/kit/perf';
import type { GameEvent } from '../core/events';
import type { GameState } from '../core/state';
import type { GameData } from '../data';
import { HitchLog, type Went } from './hitchLog';
import { PlayLog, type Scene } from './playLog';
import { SoundLog } from './soundLog';

/** How many of the newest lines are kept at hand. */
const FRESH = 1500;

const SAID: Record<SaveResult, string> = {
  shared: 'Shared.',
  downloaded: 'Saved to Downloads.',
  cancelled: 'Not saved.',
};

/** Why a log didn't go, in words for the screen. `error` is qc-kit's. */
export function whyNot(error: string): string {
  const why = error.includes('KV binding')
    ? "Sending isn't set up yet."
    : error.includes('429')
      ? 'Too many logs came in. Try again later.'
      : error.startsWith('no connection')
        ? 'No connection.'
        : "It didn't send.";
  return `${why} You can still save it to a file.`;
}

/**
 * The playtest log (qc-kit's logs and perf): kept on this device. It only leaves when the player taps
 * Send it or Save to a file in Settings, or in a report (src/view/reports.ts).
 */
export class Playtest implements Log {
  readonly build = buildLabel(import.meta.env.VITE_BRANCH, import.meta.env.VITE_COMMIT);
  readonly #prefix: string;
  readonly #upload: GameData['logs']['upload'];
  readonly #opening: Promise<EventLogger>;
  /** What's logged before the device's storage opens, so the yard never waits for it. */
  #early: Parameters<Log['log']>[] | null = [];
  #logger: EventLogger | null = null;
  readonly #play: PlayLog;
  readonly #frames: FrameRecorder;
  readonly #hitches: HitchLog;
  readonly #sound: SoundLog;
  #events: Promise<LogEvent[]> | null = null;
  #screen = 'loading';
  /** This session's newest lines, for a report made in the middle of play, when reading them all back would show. */
  #fresh: LogEvent[] = [];

  constructor(data: GameData, start: Record<string, unknown>) {
    const { dbName, keepEvents, filePrefix, frames, upload, hitch, sound } = data.logs;
    this.#prefix = filePrefix;
    this.#upload = upload;
    this.#play = new PlayLog(this, data);
    this.#frames = new FrameRecorder(this, frames);
    this.#hitches = new HitchLog(this, hitch);
    this.#sound = new SoundLog(this, sound);
    this.#opening = startLogger({
      dbName,
      keepEvents,
      build: this.build,
      start,
      screen: () => this.#screen,
    }).then((logger) => {
      this.#logger = logger;
      logger.onLog((event) => {
        if (this.#fresh.push(event) > FRESH * 2) this.#fresh = this.#fresh.slice(-FRESH);
      });
      for (const line of this.#early ?? []) logger.log(...line);
      this.#early = null;
      return logger;
    });
    // A phone can close a page in the background without a word, so it's written up on the way out.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.#frames.flush();
      this.log(document.hidden ? 'page.hidden' : 'page.shown');
    });
  }

  log(...line: Parameters<Log['log']>): void {
    if (this.#logger) this.#logger.log(...line);
    else this.#early?.push(line);
  }

  /** Every frame: how long it took, and what happened in it. `dt` is 0 while the yard waits. */
  frame(
    state: GameState,
    events: readonly GameEvent[],
    scene: Scene,
    dt: number,
    drawn: { ms: number; pixelRatio: number },
  ): void {
    this.#screen = scene.screen;
    this.#play.frame(state, events, scene, dt);
    this.#frames.frame(drawn.ms, scene.screen, drawn.pixelRatio);
  }

  /** At the very end of every frame: how long since the last one, what went into it, and what the sound's playing on. */
  ran(ms: number, playing: boolean, went: Went, heard: AudioContext | null): void {
    this.#hitches.frame(ms, playing, went);
    this.#sound.frame(heard, performance.now());
  }

  /** Reads the log ahead of the tap that saves it: a phone only shares straight after a tap. */
  ready(): void {
    this.#frames.flush();
    this.#events = this.#opening.then((logger) => logger.readAll());
    this.#events.catch(() => undefined);
  }

  /** Every line kept on this device, with the frame rate up to now. */
  all(): Promise<LogEvent[]> {
    this.ready();
    return this.#events ?? Promise.resolve([]);
  }

  /** The newest lines from this session, without reading anything back. */
  async fresh(): Promise<LogEvent[]> {
    await this.#opening;
    return this.#fresh.slice(-FRESH);
  }

  /** Saves every line kept on this device, and says how it went. */
  async save(): Promise<string> {
    if (!this.#events) this.ready();
    try {
      const events = (await this.#events) ?? [];
      return SAID[await saveFile(logFile(events, this.build, this.#prefix))];
    } catch {
      return "Couldn't read the log.";
    }
  }

  /** Sends the log to the game's own site, and says what code to quote, or why it didn't go. */
  async send(): Promise<string> {
    this.ready();
    try {
      const events = (await this.#events) ?? [];
      const sent = await sendLogs(events, this.build, this.#upload);
      this.log('log.send', { ...sent, events: events.length });
      return sent.ok ? `Sent! Your code is ${sent.code}` : whyNot(sent.error);
    } catch {
      return "Couldn't read the log.";
    }
  }
}
