import type { GameData } from '../../data';
import { type Device, type Feel, type Moves, type Point, STILL, walk } from './moves';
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
  rebind,
  Stick,
  yesButton,
} from './padLayout';
import { Hold } from './wheel';

/** A step through a menu, made with a controller. `back` and `on` are the shoulder buttons, for turning a page. */
export type Nav = 'up' | 'down' | 'left' | 'right' | 'yes' | 'no' | 'menu' | 'map' | 'back' | 'on';

/** Another shoulder button pressed this soon after the first (s) is the same press. */
const GRIP_S = 0.12;

/** A report's button: it's just gone down, it's been held in long enough, or it was let go too soon. */
export type Asked = 'down' | 'held' | 'dropped';

/**
 * One thumbstick's turn at pointing round the wheel of tools. Whichever stick they were already pushing goes on
 * with what it was doing until it's moved, and one that's been pointing does nothing else till it's let go.
 */
class Pointer {
  /** Where it was when the button went down, if it was busy then. */
  #was: Point | null = null;
  /** How much longer it's no good for anything else (s). */
  #settleS = 0;

  /** The button's just gone down. */
  start(at: Point): void {
    this.#was = Math.hypot(at.x, at.y) > 0.3 ? { ...at } : null;
    this.#settleS = 0;
  }

  /** Whether it's pointing now, and so not walking or looking. */
  points(at: Point): boolean {
    const was = this.#was;
    if (was && (Math.hypot(at.x, at.y) < 0.3 || Math.hypot(at.x - was.x, at.y - was.y) > 0.6))
      this.#was = null;
    return this.#was === null;
  }

  /** The wheel's been put away. */
  stop(at: Point, settleS: number): void {
    this.#settleS = this.points(at) ? settleS : 0;
  }

  /** Whether it's still on its way back from pointing. */
  settling(at: Point, dt: number): boolean {
    this.#settleS = Math.hypot(at.x, at.y) < 0.2 ? 0 : this.#settleS - dt;
    return this.#settleS > 0;
  }
}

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
  /** How far in each button is, and was, for what they do in the yard. */
  #now: number[] = [];
  #before: number[] = [];
  /** The same with nothing left out, for a menu or a card. */
  #all: number[] = [];
  #allBefore: number[] = [];
  /**
   * There's a card up with something to pick, and the yard goes on behind it. The arrows, yes and no are for the card
   * for as long as it's there, whatever else they do. The sticks and the rest still walk, drive and shovel.
   */
  card = false;
  /** The ones the card has. One that's down when it goes isn't the yard's till it's been let go. */
  readonly #lent = new Set<number>();
  readonly #sticks: { left: Stick; right: Stick };
  #left = { x: 0, y: 0 };
  #right = { x: 0, y: 0 };
  /** How long the look stick has been hard over (s). */
  #hardS = 0;
  readonly #hold: Hold;
  readonly #points = { left: new Pointer(), right: new Pointer() };
  readonly #tapped = {
    grab: false,
    swap: false,
    source: false,
    tool: false,
    toolBack: false,
    board: false,
    left: false,
    right: false,
    /** Down on the arrows: at the wheel that's the GPS, and the rest of the time whatever it's been given. */
    gps: false,
    /** The button for tools also tips a load out to the left on this one, and it's been pressed. */
    both: false,
  };
  /** The shoulder button they're shovelling with, and how long it's been down (s). */
  #grip = { button: -1, s: 0 };
  /** The other one, once it's been pressed to tip a load out: it isn't shovelling until it's let go. */
  readonly #aside = new Set<number>();
  readonly #down = { main: false, second: false, jump: false };
  /** After letting go of everything, a button still under the finger counts only once it's pressed again. */
  #deaf = { main: false, second: false, jump: false };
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
    this.#hold = new Hold(data);
    const { reach } = data.controls.pad;
    this.#sticks = { left: new Stick(reach), right: new Stick(reach) };
  }

  get brand(): Brand {
    return brandOf(this.#id);
  }

  binds(id = this.#id): PadBinds {
    return fillBinds(this.changes[id]);
  }

  /** Gives a job to a button on this controller, and whatever had it gets another (padLayout.ts, `rebind`). */
  bind(action: PadAction, button: number): void {
    const id = this.#raw?.id;
    if (id !== undefined) this.changes[id] = rebind(this.binds(id), action, button);
  }

  /** Whether they've changed any on this one. */
  get changed(): boolean {
    return Object.keys(this.changes[this.#id] ?? {}).length > 0;
  }

  /** Every button back to what it did to begin with. */
  putBack(): void {
    // Nothing in it is as good as never having changed one.
    this.changes[this.#id] = {};
  }

  /**
   * Every job and the buttons that do it, for showing. With no putting tools down, the button for it still gets them
   * in and out of what they drive, and steps through the tools as well.
   */
  jobs(): { id: PadAction; name: string; buttons: number[] }[] {
    const binds = this.binds();
    const { putsDown } = this.#data.tools;
    return ACTIONS.map(({ id, name }) => ({
      id,
      name: id === 'grab' && !putsDown ? 'Get in or out, or next tool' : name,
      buttons: binds[id],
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
      this.#before = this.#allBefore = [];
    } else {
      this.#before = this.#now;
      this.#allBefore = this.#all;
    }
    this.#raw = pad;
    this.#id = pad.id;
    this.#all = buttonsOf(pad);
    this.#lend();
    this.#now = this.#all.map((v, b) => (this.#lent.has(b) ? 0 : v));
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
        this.#allBefore = this.#all;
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
    const gps = this.gps(binds);
    if (gps !== null && this.#went(gps)) this.#tapped.gps = true;
    if (binds.source.some((b) => b !== gps && this.#went(b))) this.#tapped.source = true;
    if (binds.board.some((b) => this.#went(b))) this.#tapped.board = true;
    // The left arrow goes back through the tools. Anything else goes on.
    for (const b of binds.tool)
      if (this.#went(b)) this.#tapped[b === AT.dpadLeft ? 'toolBack' : 'tool'] = true;
    const sides = this.sides(binds);
    for (const b of sides.left)
      if (this.#went(b)) this.#tapped[binds.swap.includes(b) ? 'both' : 'left'] = true;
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
      ['jump', binds.jump],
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
    const { grab, menu, map, shovel, second, swap, tool, board, report } = binds;
    const free = (all: number[], ...taken: number[][]): number[] =>
      all.filter(
        (b) =>
          b !== this.#grip.button && ![board, map, report, ...taken].some((t) => t.includes(b)),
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

  /** What lets the back of the car slide: the bottom and right buttons, unless they've a job there too. Jumping isn't one. */
  slides(binds = this.binds()): number[] {
    const { jump, ...jobs } = binds;
    const taken = Object.values(jobs).flat();
    return [...new Set([AT.bottom, AT.right, ...jump])].filter((b) => !taken.includes(b));
  }

  /**
   * What goes through the GPS at the wheel: down on the arrows, unless they've given that a job of its own. On foot it picks
   * where snowballs come from, and by their own garage it's the door.
   */
  gps(binds = this.binds()): number | null {
    const jobs = Object.keys(binds) as PadAction[];
    return jobs.some((j) => j !== 'source' && binds[j].includes(AT.down)) ? null : AT.down;
  }

  /** How far in the furthest of them is, 0 to 1. */
  #squeezed(which: readonly number[]): number {
    const far = Math.max(0, ...which.map((b) => this.#now[b] ?? 0));
    return far < 0.06 ? 0 : far;
  }

  /** Hands the card its buttons, or the yard has them back. Either way, one that's held goes on doing what it was. */
  #lend(): void {
    const up = (b: number): boolean => (this.#all[b] ?? 0) < this.#data.controls.pad.letGoAt;
    if (!this.card) for (const b of this.#lent) if (up(b)) this.#lent.delete(b);
    if (!this.card) return;
    const { brand } = this;
    const { up: north, down, dpadLeft, dpadRight } = AT;
    for (const b of [north, down, dpadLeft, dpadRight, yesButton(brand), noButton(brand)])
      if (up(b)) this.#lent.add(b);
  }

  /** Whether a button has just gone down. */
  #went(b: number, now = this.#now, before = this.#before): boolean {
    const { pressAt } = this.#data.controls.pad;
    return (now[b] ?? 0) >= pressAt && (before[b] ?? 1) < pressAt;
  }

  /** Whether any is held. A trigger lets go a little later than it bites, so it can't flutter. */
  #holds(which: readonly number[], was: boolean): boolean {
    const { pressAt, letGoAt } = this.#data.controls.pad;
    return which.some((b) => (this.#now[b] ?? 0) >= (was ? letGoAt : pressAt));
  }

  #navigate(dt: number, binds: PadBinds): void {
    const { brand } = this;
    if (binds.menu.some((b) => this.#went(b))) this.#navs.push('menu');
    if (binds.map.some((b) => this.#went(b))) this.#navs.push('map');
    if (this.#went(yesButton(brand), this.#all, this.#allBefore)) this.#navs.push('yes');
    if (this.#went(noButton(brand), this.#all, this.#allBefore)) this.#navs.push('no');
    // Either one on a side, since phones disagree on which is which. Some report the one trigger as both, so with one
    // down the other's nothing new.
    for (const [step, pair] of [
      ['back', [AT.l, AT.zl]],
      ['on', [AT.r, AT.zr]],
    ] as const) {
      const { letGoAt } = this.#data.controls.pad;
      const went = pair.some((b) => this.#went(b, this.#all, this.#allBefore));
      if (went && !this.card && pair.every((b) => (this.#allBefore[b] ?? 1) < letGoAt))
        this.#navs.push(step);
    }
    // They may be walking off while there's a card up, and that isn't picking anything.
    const { x, y } = this.card ? { x: 0, y: 0 } : this.#left;
    const on = (b: number): boolean => (this.#all[b] ?? 0) > 0.5;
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

  /** Whether a menu's yes or no is down right now, for something that has to be held. */
  get nodding(): boolean {
    const { brand } = this;
    return [yesButton(brand), noButton(brand)].some((b) => (this.#all[b] ?? 0) > 0.5);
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
    this.#now = this.#before = this.#all = this.#allBefore = [];
    this.#lent.clear();
    this.#left = this.#right = { x: 0, y: 0 };
    this.learn = null;
    this.release();
  }

  release(): void {
    this.#down.main = this.#down.second = this.#down.jump = false;
    this.#deaf = { main: true, second: true, jump: true };
    this.#tapped.tool = this.#tapped.toolBack = this.#tapped.gps = false;
    this.#tapped.grab = this.#tapped.swap = this.#tapped.source = false;
    this.#tapped.left = this.#tapped.right = this.#tapped.board = this.#tapped.both = false;
    this.#hold.drop();
    this.#grip = { button: -1, s: 0 };
    this.#aside.clear();
    this.#hardS = 0;
    if (this.#asking !== null) this.#asked = 'dropped';
    this.#asking = null;
  }

  /**
   * The button for tools: whether it's been tapped, and where a stick points while the wheel's up. The thumb that
   * holds the button has left its own stick, so it's usually the walking one. Whichever is pushed furthest wins.
   */
  #wheel(swap: readonly number[], may: boolean, dt: number): { tap: boolean; wheel: Point | null } {
    const [left, right] = [this.#left, this.#right];
    if (this.#tapped.swap) {
      this.#points.left.start(left);
      this.#points.right.start(right);
    }
    const was = this.#hold.isOpen();
    const tap = this.#hold.step(this.#tapped.swap, this.#holds(swap, true), may, dt);
    if (was && !this.#hold.isOpen()) {
      const { settleS } = this.#data.controls.toolWheel;
      this.#points.left.stop(left, settleS);
      this.#points.right.stop(right, settleS);
    }
    if (!this.#hold.isOpen()) return { tap, wheel: null };
    const middle = { x: 0, y: 0 };
    const l = this.#points.left.points(left) ? left : middle;
    const r = this.#points.right.points(right) ? right : middle;
    return { tap, wheel: Math.hypot(l.x, l.y) >= Math.hypot(r.x, r.y) ? l : r };
  }

  read(dt: number, { picks }: Feel): Moves {
    if (!this.#raw) return STILL;
    const c = this.#data.controls;
    const binds = this.binds();
    const may = picks.length > 0;
    const { tap: swap, wheel } = this.#wheel(binds.swap, may, dt);
    // A stick that's pointing round the wheel isn't walking or looking, from the moment the button's down.
    const busy = (stick: Point, which: 'left' | 'right'): boolean =>
      this.#hold.waiting
        ? this.#points[which].points(stick)
        : this.#points[which].settling(stick, dt);
    const still = { x: 0, y: 0 };
    const step = busy(this.#left, 'left') ? still : this.#left;
    // The view holds still for as long as the wheel's up.
    const { x, y } = busy(this.#right, 'right') || wheel ? still : this.#right;
    const push = Math.min(1, Math.hypot(x, y));
    // Fine near the middle for aiming, and quicker still when it's held hard over to swing round.
    this.#hardS = push > 0.95 ? this.#hardS + dt : 0;
    const swing = 1 + (c.pad.swing - 1) * Math.min(1, this.#hardS / c.pad.swingS);
    const k = push > 0 ? (push ** c.pad.curve / push) * dt : 0;
    const { grab, tool, toolBack, board, right, gps } = this.#tapped;
    const source = this.#tapped.source || (gps && binds.source.includes(AT.down));
    // With nothing else for the garage door it's the same button as the GPS, and the door goes first where there is one.
    const opener = binds.source.length > 1 ? this.#tapped.source : source;
    // The one press never does both: it only tips a load out when there's nothing to pick.
    const left = this.#tapped.left || (this.#tapped.both && !may);
    this.#tapped.left = this.#tapped.right = this.#tapped.board = this.#tapped.both = false;
    this.#tapped.tool = this.#tapped.toolBack = this.#tapped.gps = false;
    this.#tapped.grab = this.#tapped.swap = this.#tapped.source = false;
    return {
      ...walk(step.x, step.y, { ...c, stick: { ...c.stick, dead: 0 } }),
      lookX: x * k * c.pad.turnRadPerS * swing,
      lookY: -y * k * c.pad.tiltRadPerS,
      ...this.#down,
      gas: this.#squeezed(binds.shovel) - this.#squeezed(binds.second),
      slide: this.slides(binds).some((b) => (this.#now[b] ?? 0) > 0.5),
      grab,
      swap,
      wheel,
      source,
      opener,
      gps,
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
