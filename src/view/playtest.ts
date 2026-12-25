import { buildLabel, type EventLogger, type Log, type LogEvent } from '@qcfailed/kit/logs';
import { logFile, saveFile, type SaveResult, startLogger } from '@qcfailed/kit/logs/browser';
import { FrameRecorder } from '@qcfailed/kit/perf';
import type { GameEvent } from '../core/events';
import type { GameState } from '../core/state';
import type { GameData } from '../data';
import { PlayLog, type Scene } from './playLog';

const SAID: Record<SaveResult, string> = {
  shared: 'Shared',
  downloaded: 'Saved to Downloads',
  cancelled: 'Not saved',
};

/**
 * The playtest log (qc-kit's logs and perf): kept on this device, and it only leaves in a file the
 * player saves from Settings. Nothing is sent anywhere.
 */
export class Playtest implements Log {
  readonly #build = buildLabel(import.meta.env.VITE_BRANCH, import.meta.env.VITE_COMMIT);
  readonly #prefix: string;
  readonly #opening: Promise<EventLogger>;
  /** What's logged before the device's storage opens, so the yard never waits for it. */
  #early: Parameters<Log['log']>[] | null = [];
  #logger: EventLogger | null = null;
  readonly #play: PlayLog;
  readonly #frames: FrameRecorder;
  #events: Promise<LogEvent[]> | null = null;
  #screen = 'loading';

  constructor(data: GameData, start: Record<string, unknown>) {
    const { dbName, keepEvents, filePrefix, frames } = data.logs;
    this.#prefix = filePrefix;
    this.#play = new PlayLog(this, data);
    this.#frames = new FrameRecorder(this, frames);
    this.#opening = startLogger({
      dbName,
      keepEvents,
      build: this.#build,
      start,
      screen: () => this.#screen,
    }).then((logger) => {
      this.#logger = logger;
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

  /** Reads the log ahead of the tap that saves it: a phone only shares straight after a tap. */
  ready(): void {
    this.#frames.flush();
    this.#events = this.#opening.then((logger) => logger.readAll());
    this.#events.catch(() => undefined);
  }

  /** Saves every line kept on this device, and says how it went. */
  async save(): Promise<string> {
    if (!this.#events) this.ready();
    try {
      const events = (await this.#events) ?? [];
      return SAID[await saveFile(logFile(events, this.#build, this.#prefix))];
    } catch {
      return "Couldn't read the log";
    }
  }
}
