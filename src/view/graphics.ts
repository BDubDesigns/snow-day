import type { Log } from '@qcfailed/kit/logs';
import type { GameData, Tier } from '../data';
import { Ladder } from '../quality/ladder';
import type { Second } from '../quality/pace';
import { Sharpness } from '../quality/sharpness';
import type { storage } from './app';
import type { GameView } from './gameView';

const KEPT_AS = 'snow-day-graphics';

/** A level's id, or this for whatever the game finds the device can do. */
export const AUTO = 'auto';

/**
 * How much is drawn on this device: the level they've picked in Settings, or the one the game picks for them, and how
 * sharp that is from one second to the next. It remembers both.
 */
export class Graphics {
  readonly #data: GameData['graphics'];
  readonly #log: Log;
  readonly #store: typeof storage;
  readonly #ladder: Ladder;
  readonly #sharpness: Sharpness;
  #pick: string = AUTO;
  /** Picked by the link the page was opened with, for this visit and no longer. */
  #lent = false;
  #view: GameView | null = null;
  #at: number;
  #kept = '';
  /** What's changed, for Settings. */
  onChange: () => void = () => undefined;

  /** `px` is how many dots the screen has. */
  constructor(data: GameData, store: typeof storage, log: Log, touch: boolean, px: number) {
    this.#data = data.graphics;
    this.#store = store;
    this.#log = log;
    const { start, top, ladder } = data.graphics;
    const by = touch ? 'touch' : 'desk';
    let old: { pick?: unknown; found?: unknown } = {};
    try {
      old = (JSON.parse(store.getItem(KEPT_AS) ?? '{}') ?? {}) as typeof old;
    } catch {
      // No storage here, or it's garbled. It finds out again.
    }
    const from = { start: this.#index(start[by]), top: this.#index(top[by]), touch, px };
    this.#ladder = new Ladder(ladder, from, old.found, Date.now());
    if (typeof old.pick === 'string' && this.#index(old.pick) >= 0) this.#pick = old.pick;
    const link = new URLSearchParams(location.search).get('graphics');
    if (link && (link === AUTO || this.#index(link) >= 0)) {
      this.#pick = link;
      this.#lent = true;
    }
    this.#sharpness = new Sharpness(data.look.sharp, touch);
    this.#at = this.#wanted;
    this.#note('start');
  }

  get tier(): Tier {
    return this.#level.tier;
  }

  /** What they've picked: a level, or for the game to. */
  get pick(): string {
    return this.#pick;
  }

  set pick(pick: string) {
    this.#pick = pick;
    this.#lent = false;
    this.#go('picked');
    this.#keep();
  }

  /** The level they have, in words. One that's only being tried out behind their back isn't it yet. */
  get name(): string {
    const at = this.#pick === AUTO ? this.#ladder.kept.level : this.#at;
    return (this.#data.levels[at] as GameData['graphics']['levels'][number]).name;
  }
  #told = '';

  #tell(): void {
    if (this.name === this.#told) return;
    this.#told = this.name;
    this.onChange();
  }

  /** It's timing how long frames take, so what's drawn had better not change all of a sudden. */
  get busy(): boolean {
    return this.#pick === AUTO && this.#ladder.busy;
  }

  meet(view: GameView): void {
    this.#view = view;
    this.#tellTests();
  }

  /** Test hook, like the one for the view. */
  #tellTests(): void {
    document.body.dataset['graphics'] = this.#level.id;
  }

  /** Before each frame's drawn. `idle` is whether nobody's playing, and `gapMs` how long it's been since the last. */
  before(idle: boolean, gapMs: number): void {
    const view = this.#view;
    if (!view || this.#pick !== AUTO) return;
    this.#timing = this.#ladder.frame(idle, gapMs);
    // Somebody may have started to play in the middle of it.
    if (this.#at !== this.#ladder.level) this.#go('playing');
    view.hidden = this.#ladder.trying;
    if (this.#timing) view.time();
  }
  #timing = false;

  /** And after it. */
  after(): void {
    const view = this.#view;
    if (!view || !this.#timing) return;
    this.#timing = false;
    this.#ladder.timed(view.tookMs);
    this.#go('timed', view.tookMs);
    view.hidden = this.#ladder.trying;
    if (!this.#ladder.trying) this.#keep();
    this.#tell();
  }

  /** Once a second. */
  second(how: Second, idle: boolean): void {
    const view = this.#view;
    // One that's being tried out has its own way of looking at it.
    if (!view || this.#ladder.trying) return;
    const { softest } = this.tier;
    const full = view.fullRatio;
    const ratio = view.pixelRatio;
    const next = this.#sharpness.next(how, ratio, full, Math.min(full, softest));
    if (this.#pick === AUTO && !idle) {
      if (this.#ladder.second(this.#sharpness.strained, next >= ratio)) {
        this.#go('slow');
        this.#keep();
        return;
      }
    }
    if (next !== ratio) view.pixelRatio = next;
  }

  get #level(): GameData['graphics']['levels'][number] {
    return this.#data.levels[this.#at] as GameData['graphics']['levels'][number];
  }

  get #wanted(): number {
    return this.#pick === AUTO ? this.#ladder.level : this.#index(this.#pick);
  }

  #index(id: string): number {
    return this.#data.levels.findIndex((l) => l.id === id);
  }

  #go(why: string, tookMs?: number): void {
    if (this.#at === this.#wanted) return;
    this.#at = this.#wanted;
    this.#sharpness.afresh();
    if (this.#view) this.#view.tier = this.tier;
    this.#tellTests();
    this.#note(why, tookMs);
    this.#tell();
  }

  #note(why: string, tookMs?: number): void {
    this.#log.log('graphics.level', {
      level: this.#level.id,
      why,
      auto: this.#pick === AUTO,
      ...(tookMs !== undefined && { tookMs: Math.round(tookMs * 10) / 10 }),
    });
  }

  #keep(): void {
    const old = this.#lent ? {} : { pick: this.#pick };
    const now = JSON.stringify({ ...old, found: this.#ladder.kept });
    if (now === this.#kept) return;
    this.#kept = now;
    try {
      this.#store.setItem(KEPT_AS, now);
    } catch {
      // No storage here. It'll find out again.
    }
  }
}
