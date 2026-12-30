import type { GameData } from '../../data';
import { type Device, type Moves, STILL, walk } from './moves';
import {
  ACTIONS,
  AT,
  type Brand,
  brandOf,
  buttonsOf,
  fillBinds,
  inUse,
  noButton,
  type PadAction,
  type PadBinds,
  type RawPad,
  Stick,
  yesButton,
} from './padLayout';

/** A step through a menu, made with a controller. */
export type Nav = 'up' | 'down' | 'left' | 'right' | 'yes' | 'no' | 'menu';

/** Another shoulder button pressed this soon after the first (s) is the same press. */
const GRIP_S = 0.12;

/** A report's button: it's just gone down, it's been held in long enough, or it was let go too soon. */
export type Asked = 'down' | 'held' | 'dropped';

/** What the button test shows. */
export interface PadReport {
  /** `blocked`: this page may not read controllers. `none`: nothing has been pressed yet. */
  status: 'blocked' | 'none' | 'on';
  id: string;
  mapping: string;
  brand: Brand;
  buttons: number[];
  axes: readonly number[];
}

type Getter = () => readonly (RawPad | null)[];

const browserPads: Getter = () => navigator.getGamepads();

/** Changes a player made to what the buttons do, by controller. */
export type PadChanges = Record<string, Partial<PadBinds>>;

/**
 * A game controller. Browsers don't say when a button goes down, so it's looked at every frame, menus
 * included. It wakes up on the first press, because browsers hide a controller until then.
 */
export class Pad implements Device {
  readonly kind = 'pad';
  readonly #data: GameData;
  readonly #get: Getter;
  readonly #used: () => void;
  readonly #lost: () => void;
  #index = -1;
  #blocked = false;
  #raw: RawPad | null = null;
  /** Which one it is, or was: its buttons keep their names while it's gone. */
  #id = '';
  /** Every controller's axes as last seen, by its number. */
  readonly #axes = new Map<number, number[]>();
  #now: number[] = [];
  #before: number[] = [];
  readonly #sticks: { left: Stick; right: Stick };
  #left = { x: 0, y: 0 };
  #right = { x: 0, y: 0 };
  /** How long the look stick has been hard over (s). */
  #hardS = 0;
  readonly #tapped = {
    grab: false,
    swap: false,
    source: false,
    tool: false,
    toolBack: false,
    board: false,
    left: false,
    right: false,
  };
  /** The shoulder button they're shovelling with, and how long it's been down (s). */
  #grip = { button: -1, s: 0 };
  /** The other one, once it's been pressed to tip a load out: it isn't shovelling until it's let go. */
  readonly #aside = new Set<number>();
  readonly #down = { main: false, second: false };
  /** After letting go of everything, a button still under the finger counts only once it's pressed again. */
  #deaf = { main: false, second: false };
  #navs: Nav[] = [];
  /** Both sticks have just been pressed in together. */
  #pinched = false;
  /** How long the button for a report's been held in (s). Null when it isn't, or once it's counted. */
  #asking: number | null = null;
  #asked: Asked | null = null;
  /** The menu step being held, and how long until it repeats (s). */
  #repeat: { nav: Nav; s: number } | null = null;
  readonly changes: PadChanges;
  /** Set while the button test waits for a press to use for something. */
  learn: ((button: number) => void) | null = null;

  constructor(
    data: GameData,
    changes: PadChanges,
    hooks: { used: () => void; lost: () => void },
    get: Getter = browserPads,
  ) {
    this.#data = data;
    this.#get = get;
    this.#used = hooks.used;
    this.#lost = hooks.lost;
    this.changes = changes;
    const { reach } = data.controls.pad;
    this.#sticks = { left: new Stick(reach), right: new Stick(reach) };
  }

  get brand(): Brand {
    return brandOf(this.#id);
  }

  binds(id = this.#id): PadBinds {
    return fillBinds(this.changes[id]);
  }

  /** Gives a job to a button on this controller, taking it off whatever else had it. */
  bind(action: PadAction, button: number): void {
    const id = this.#raw?.id;
    if (id === undefined) return;
    const next = this.binds(id);
    for (const key of Object.keys(next) as PadAction[])
      next[key] = next[key].filter((b) => b !== button);
    next[action] = [button];
    if (action === 'swap' && !this.#data.tools.putsDown) next.grab = [];
    this.changes[id] = next;
  }

  /**
   * Every job and the buttons that do it, for showing. With no putting tools down, the button for it
   * changes tools too, so it's listed there.
   */
  jobs(): { id: PadAction; name: string; buttons: number[] }[] {
    const binds = this.binds();
    const { putsDown } = this.#data.tools;
    return ACTIONS.filter((a) => putsDown || a.id !== 'grab').map(({ id, name }) => ({
      id,
      name,
      buttons: id === 'swap' && !putsDown ? [...binds.swap, ...binds.grab] : binds[id],
    }));
  }

  report(): PadReport {
    const pad = this.#raw;
    return {
      status: this.#blocked ? 'blocked' : pad ? 'on' : 'none',
      id: pad?.id ?? '',
      mapping: pad?.mapping ?? '',
      brand: this.brand,
      buttons: this.#now,
      axes: pad?.axes ?? [],
    };
  }

  #pads(): readonly (RawPad | null)[] {
    try {
      const pads = this.#get();
      this.#blocked = false;
      return pads;
    } catch {
      // The page it's embedded in doesn't allow it.
      this.#blocked = true;
      return [];
    }
  }

  /** Looks at the controller. Call once a frame, paused or not. */
  poll(dt: number): void {
    // Browsers hand out holes for controllers that have gone.
    const pads = [...this.#pads()].filter((p): p is RawPad => p?.connected === true);
    let pad = pads.find((p) => p.index === this.#index);
    if (this.#index >= 0 && !pad) {
      this.#forget();
      this.#lost();
    }
    // Whichever one is being used, if there are two.
    const lively = (p: RawPad): boolean => inUse(p, this.#axes.get(p.index) ?? []);
    if (!pad || !lively(pad)) pad = pads.find(lively) ?? pad;
    const active = pad && lively(pad);
    for (const p of pads) this.#axes.set(p.index, [...p.axes]);
    if (!pad) return;
    if (pad.index !== this.#index) {
      this.#index = pad.index;
      this.#before = [];
    } else this.#before = this.#now;
    this.#raw = pad;
    this.#id = pad.id;
    this.#now = buttonsOf(pad);
    if (active) this.#used();
    const { dead } = this.#data.controls.pad;
    const axis = (i: number): number => Math.max(-1, Math.min(1, pad.axes[i] ?? 0));
    this.#left = this.#sticks.left.read(axis(0), axis(1), dt, dead);
    this.#right = this.#sticks.right.read(axis(2), axis(3), dt, dead);

    if (this.learn) {
      const button = this.#now.findIndex((_, i) => this.#went(i));
      if (button >= 0) {
        const learn = this.learn;
        this.learn = null;
        learn(button);
        // It was pressed to be learned, not to do its job.
        this.#before = this.#now;
      }
      return;
    }
    // Nothing in the yard or the car uses either, and no thumb has to leave its stick.
    if (this.#holds([AT.stickL], false) && this.#holds([AT.stickR], false))
      this.#pinched ||= this.#went(AT.stickL) || this.#went(AT.stickR);
    const binds = this.binds();
    this.#report(binds.report, dt);
    if (binds.grab.some((b) => this.#went(b))) this.#tapped.grab = true;
    if (binds.swap.some((b) => this.#went(b))) this.#tapped.swap = true;
    if (binds.source.some((b) => this.#went(b))) this.#tapped.source = true;
    if (binds.board.some((b) => this.#went(b))) this.#tapped.board = true;
    // The left arrow goes back through the tools. Anything else goes on.
    for (const b of binds.tool)
      if (this.#went(b)) this.#tapped[b === AT.dpadLeft ? 'toolBack' : 'tool'] = true;
    const sides = this.sides(binds);
    if (sides.left.some((b) => this.#went(b))) this.#tapped.left = true;
    // Both going down as one is a trigger that's reported twice, not two buttons.
    for (const b of sides.right) {
      if (this.#grip.s <= GRIP_S || !this.#went(b)) continue;
      this.#tapped.right = true;
      this.#aside.add(b);
    }
    for (const b of this.#aside) if (!this.#holds([b], true)) this.#aside.delete(b);
    const shovel = binds.shovel.filter((b) => !this.#aside.has(b));
    if (!this.#holds([this.#grip.button], true))
      this.#grip = { button: shovel.find((b) => this.#holds([b], false)) ?? -1, s: 0 };
    else this.#grip.s += dt;
    for (const [which, job] of [
      ['main', shovel],
      ['second', binds.second],
    ] as const) {
      const held = this.#holds(job, this.#down[which]);
      if (!held) this.#deaf[which] = false;
      this.#down[which] = held && !this.#deaf[which];
    }
    this.#navigate(dt, binds);
  }

  /**
   * What tips a load out to each side. Phones disagree on which right shoulder button is ZR, so it's
   * whichever one isn't holding the shovel. The arrows work too, for a phone that never mentions the other.
   */
  sides(binds = this.binds()): { left: number[]; right: number[] } {
    const { grab, menu, shovel, second, swap, tool, board, report } = binds;
    const free = (all: number[], ...taken: number[][]): number[] =>
      all.filter(
        (b) => b !== this.#grip.button && ![board, report, ...taken].some((t) => t.includes(b)),
      );
    return {
      left: [
        ...free([AT.l, AT.zl], grab, menu, shovel, swap, tool),
        ...free([AT.dpadLeft], grab, menu, shovel, second, swap),
        // On some phones a Switch Pro's L arrives as the top button.
        ...(this.brand === 'nintendo' ? free([AT.top], grab, menu, shovel, second, tool) : []),
      ],
      right: [
        ...free([AT.r, AT.zr], grab, menu, second, swap, tool),
        ...free([AT.dpadRight], grab, menu, shovel, second, swap),
      ],
    };
  }

  /** What lets the back of the car slide: the bottom and right buttons, unless they've been given another job. */
  slides(binds = this.binds()): number[] {
    const taken = Object.values(binds).flat();
    return [AT.bottom, AT.right].filter((b) => !taken.includes(b));
  }

  /** How far in the furthest of them is, 0 to 1. */
  #squeezed(which: readonly number[]): number {
    const far = Math.max(0, ...which.map((b) => this.#now[b] ?? 0));
    return far < 0.06 ? 0 : far;
  }

  /** Whether a button has just gone down. */
  #went(b: number): boolean {
    const { pressAt } = this.#data.controls.pad;
    return (this.#now[b] ?? 0) >= pressAt && (this.#before[b] ?? 1) < pressAt;
  }

  /** Whether any is held. A trigger lets go a little later than it bites, so it can't flutter. */
  #holds(which: readonly number[], was: boolean): boolean {
    const { pressAt, letGoAt } = this.#data.controls.pad;
    return which.some((b) => (this.#now[b] ?? 0) >= (was ? letGoAt : pressAt));
  }

  #navigate(dt: number, binds: PadBinds): void {
    const { brand } = this;
    if (binds.menu.some((b) => this.#went(b))) this.#navs.push('menu');
    if (this.#went(yesButton(brand))) this.#navs.push('yes');
    if (this.#went(noButton(brand))) this.#navs.push('no');
    const { x, y } = this.#left;
    const on = (b: number): boolean => (this.#now[b] ?? 0) > 0.5;
    const way: Nav | null =
      on(AT.up) || y < -0.6
        ? 'up'
        : on(AT.down) || y > 0.6
          ? 'down'
          : on(AT.dpadLeft) || x < -0.6
            ? 'left'
            : on(AT.dpadRight) || x > 0.6
              ? 'right'
              : null;
    if (!way) this.#repeat = null;
    else if (this.#repeat?.nav !== way) {
      this.#repeat = { nav: way, s: 0.42 };
      this.#navs.push(way);
      // However long a slow frame took, it was one look at the stick and not a long hold.
    } else if ((this.#repeat.s -= Math.min(dt, this.#data.timing.maxStepS)) <= 0) {
      this.#repeat.s = 0.13;
      this.#navs.push(way);
    }
  }

  /** Whether both sticks have been pressed in together since last asked. */
  pinched(): boolean {
    const was = this.#pinched;
    this.#pinched = false;
    return was;
  }

  /**
   * The button for a report, which has to be held in. Both sticks at once is for something else, whichever goes
   * down first.
   */
  #report(buttons: readonly number[], dt: number): void {
    const both = this.#holds([AT.stickL], false) && this.#holds([AT.stickR], false);
    if (this.#asking === null) {
      if (both || !buttons.some((b) => this.#went(b))) return;
      this.#asking = 0;
      this.#asked = 'down';
    } else if (both || !this.#holds(buttons, true)) {
      this.#asking = null;
      this.#asked = 'dropped';
    } else if (
      (this.#asking += Math.min(dt, this.#data.timing.maxStepS)) >= this.#data.logs.report.holdS
    ) {
      this.#asking = null;
      this.#asked = 'held';
    }
  }

  /** What's happened to the button for a report since last asked. */
  asked(): Asked | null {
    const was = this.#asked;
    this.#asked = null;
    return was;
  }

  /** The menu steps made since last asked. */
  navs(): Nav[] {
    const out = this.#navs;
    this.#navs = [];
    return out;
  }

  #forget(): void {
    this.#index = -1;
    this.#raw = null;
    this.#now = this.#before = [];
    this.#left = this.#right = { x: 0, y: 0 };
    this.learn = null;
    this.release();
  }

  release(): void {
    this.#down.main = this.#down.second = false;
    this.#deaf = { main: true, second: true };
    this.#tapped.tool = this.#tapped.toolBack = false;
    this.#tapped.grab = this.#tapped.swap = this.#tapped.source = false;
    this.#tapped.left = this.#tapped.right = this.#tapped.board = false;
    this.#grip = { button: -1, s: 0 };
    this.#aside.clear();
    this.#hardS = 0;
    if (this.#asking !== null) this.#asked = 'dropped';
    this.#asking = null;
  }

  read(dt: number): Moves {
    if (!this.#raw) return STILL;
    const c = this.#data.controls;
    const { x, y } = this.#right;
    const push = Math.min(1, Math.hypot(x, y));
    // Fine near the middle for aiming, and quicker still when it's held hard over to swing round.
    this.#hardS = push > 0.95 ? this.#hardS + dt : 0;
    const swing = 1 + (c.pad.swing - 1) * Math.min(1, this.#hardS / c.pad.swingS);
    const k = push > 0 ? (push ** c.pad.curve / push) * dt : 0;
    const binds = this.binds();
    const { grab, swap, source, tool, toolBack, board, left, right } = this.#tapped;
    this.#tapped.left = this.#tapped.right = this.#tapped.board = false;
    this.#tapped.tool = this.#tapped.toolBack = false;
    this.#tapped.grab = this.#tapped.swap = this.#tapped.source = false;
    return {
      ...walk(this.#left.x, this.#left.y, { ...c, stick: { ...c.stick, dead: 0 } }),
      lookX: x * k * c.pad.turnRadPerS * swing,
      lookY: -y * k * c.pad.tiltRadPerS,
      ...this.#down,
      gas: this.#squeezed(binds.shovel) - this.#squeezed(binds.second),
      slide: this.slides(binds).some((b) => (this.#now[b] ?? 0) > 0.5),
      grab,
      swap,
      source,
      tool,
      toolBack,
      dumpLeft: left,
      dumpRight: right,
      chuteLeft: left,
      chuteRight: right,
      blade: swap,
      bladeLeft: toolBack,
      bladeRight: tool,
      board,
    };
  }
}
