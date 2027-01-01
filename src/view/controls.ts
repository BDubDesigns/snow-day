import { IDLE, type Input } from '../core/state';
import type { GameData, Goes, ToolId } from '../data';
import { MouseKeys } from './input/mouseKeys';
import type { Device, DeviceKind, Point } from './input/moves';
import { Pad, type PadChanges } from './input/pad';
import { type ControlParts, Touch } from './input/touch';
import { ToolWheel } from './input/wheel';

export type { ControlParts } from './input/touch';

const HALF_TURN = Math.PI / 2 - 0.05;

/** Everything that's tapped and not held, as the rules know it. */
const TAPS = [
  'grab',
  'swap',
  'source',
  'tool',
  'toolBack',
  'dumpLeft',
  'dumpRight',
  'chuteLeft',
  'chuteRight',
  'board',
  'blade',
  'bladeLeft',
  'bladeRight',
  'opener',
  'gps',
] as const;
type Tap = (typeof TAPS)[number] | 'pick' | 'sign' | 'jump';

/**
 * Everything a person can play with, added up into the one input the rules read. The rules never know
 * which device it came from, and any of them can be used at any moment.
 */
export class Controls {
  readonly #data: GameData;
  readonly #devices: readonly Device[];
  readonly pad: Pad;
  readonly #mouse: MouseKeys;
  #yaw: number;
  #pitch: number;
  /** How fast turning is, set by the player. */
  sensitivity: number;
  /** True while digging or winding up, when turning slows for a steadier aim. */
  busy = false;
  /** True with a load up, ready to throw. */
  aiming = false;
  /** There's something in their hands to go on holding up if the button's let go for them. */
  holdsUp = false;
  /** What they could pick off the wheel right now. */
  picks: readonly ToolId[] = [];
  /** The clipboard's up with a line on it to sign, so on glass nobody's walking anywhere. */
  signing = false;
  /** The wheel of tools, and which device has it up. */
  readonly wheel: ToolWheel;
  #wheelOf: DeviceKind | null = null;
  #picked: ToolId | null = null;
  paused = false;
  /** What they used last, so the screen can talk about that. */
  using: DeviceKind;
  /**
   * Seconds a tap stays pressed, so one made mid-swing still counts when the hands are free. A second one before the
   * first is over has to be let go of in between, or it'd only be a longer press: `#gaps` is how long for.
   */
  readonly #gaps: Partial<Record<Tap, number>> = {};
  readonly #taps = {
    grab: 0,
    swap: 0,
    pick: 0,
    source: 0,
    tool: 0,
    toolBack: 0,
    dumpLeft: 0,
    dumpRight: 0,
    chuteLeft: 0,
    chuteRight: 0,
    board: 0,
    blade: 0,
    bladeLeft: 0,
    bladeRight: 0,
    opener: 0,
    gps: 0,
    /** Signed some other way than with the big button. */
    sign: 0,
    /** A jump asked for just before they're down again still counts. */
    jump: 0,
  };
  /** The button for it's down, and it was down already when the yard started up again, so it isn't meant for this. */
  #jump = false;
  #jumpDeaf = false;
  /**
   * Set when the button was let go for them: a menu opened, the page lost focus, or the controller
   * dropped out. The shovel stays up until they press again, so nothing gets thrown by accident. With nothing up
   * it's just let go: ice melt mustn't go on pouring, nor a pusher pushing, with nobody touching anything.
   */
  #kept = false;
  #main = false;
  /** How long since they last looked round by themselves (s). */
  #idleS = 0;
  /** Called when the controller they're playing with goes away. */
  onLost: () => void = () => undefined;

  constructor(
    data: GameData,
    parts: ControlParts,
    start: { yaw: number; pitch: number; using: DeviceKind; pads: PadChanges },
    getPads?: ConstructorParameters<typeof Pad>[3],
  ) {
    this.#data = data;
    this.wheel = new ToolWheel(data);
    this.#yaw = start.yaw;
    this.#pitch = start.pitch;
    this.using = start.using;
    this.sensitivity = data.controls.sensitivity.start;
    const paused = (): boolean => this.paused;
    const used = (kind: DeviceKind) => (): void => {
      this.using = kind;
    };
    this.pad = new Pad(
      data,
      start.pads,
      {
        used: used('pad'),
        lost: () => {
          if (this.using !== 'pad') return;
          this.release();
          this.onLost();
        },
      },
      getPads,
    );
    this.#mouse = new MouseKeys(data, parts.stage, paused, used('keys'));
    this.#devices = [
      new Touch(data, parts, paused, used('touch'), () => {
        // The phone took the finger away, so they haven't picked anything.
        if (this.#wheelOf !== 'touch') return;
        this.#wheelOf = null;
        this.wheel.shut();
      }),
      this.#mouse,
      this.pad,
    ];
    window.addEventListener('blur', () => {
      this.release();
    });
  }

  face(yaw: number, pitch: number): void {
    this.#yaw = yaw;
    this.#pitch = pitch;
  }

  /** Eases the view round to look along with what they're driving, unless they're looking about for themselves. */
  follow(yaw: number, { easePerS, idleS, pitchDeg }: Goes['camera'], dt: number): void {
    if (this.#idleS < idleS) return;
    const ease = 1 - Math.exp(-easePerS * Math.min(1, (this.#idleS - idleS) * 2 + 0.1) * dt);
    this.#yaw += Math.atan2(Math.sin(yaw - this.#yaw), Math.cos(yaw - this.#yaw)) * ease;
    this.#pitch += ((pitchDeg * Math.PI) / 180 - this.#pitch) * ease;
  }

  /** Lets the view follow from now on, as if they hadn't been looking about. */
  settle(): void {
    this.#idleS = Infinity;
  }

  /** Whether the shovel is only up because the button was let go for them. */
  get kept(): boolean {
    return this.#kept;
  }

  /** The button that's down is the click that caught the mouse, and wasn't meant for anything else. */
  get catching(): boolean {
    return this.#mouse.catching;
  }

  /** Lets go of everything, for when the page loses focus or a menu opens. A load stays up. */
  release(): void {
    if (this.#main && this.holdsUp) this.#kept = true;
    for (const d of this.#devices) d.release();
    this.#wheelOf = null;
    this.wheel.shut();
  }

  /** Signs the clipboard, all at once: a finger did it, or a button in a panel. */
  sign(): void {
    this.#taps.sign = this.#data.controls.tapS;
  }

  /** Drops any press still being kept, for starting over. */
  clear(): void {
    this.release();
    this.carryOn();
  }

  /** Drops a press that's being kept for them, and nothing they're really holding, for walking on through a door. */
  carryOn(): void {
    this.#kept = this.#main = false;
  }

  /** One device's go at the wheel. Letting go of the button takes whatever they were pointing at. */
  #turnWheel(kind: DeviceKind, at: Point | null, dt: number): void {
    if (at && (this.#wheelOf ?? kind) === kind) {
      this.#wheelOf = kind;
      this.wheel.point(this.picks, at, dt);
    } else if (!at && this.#wheelOf === kind) {
      this.#wheelOf = null;
      const over = this.wheel.shut();
      // It also goes away by itself when their hands start on something else, and then nothing's been picked.
      if (!over || !this.picks.includes(over)) return;
      this.#picked = over;
      this.#taps.pick = this.#data.controls.tapS;
    }
  }

  /** Somebody's tapped something. */
  #tap(which: Tap, forS: number): void {
    // At least one tick of the rules has to see it up.
    if (this.#taps[which] > 0) this.#gaps[which] = this.#data.timing.tickS;
    this.#taps[which] = forS;
  }

  /** Whether a tap still counts as pressed this frame. */
  #pressed(which: Tap, dt: number): boolean {
    const gap = this.#gaps[which] ?? 0;
    if (gap > 0) {
      this.#gaps[which] = gap - dt;
      return false;
    }
    const on = this.#taps[which] > 0;
    this.#taps[which] -= dt;
    return on;
  }

  /** The input for this frame. */
  read(dt: number): Input {
    this.pad.poll(dt);
    const input: Input = { ...IDLE, yaw: this.#yaw, pitch: this.#pitch };
    if (this.paused) {
      this.#jumpDeaf = true;
      return input;
    }
    const c = this.#data.controls;
    let lookX = 0;
    let lookY = 0;
    let main = false;
    let jump = false;
    for (const d of this.#devices) {
      const m = d.read(dt, this);
      this.#turnWheel(d.kind, m.wheel, dt);
      // The liveliest stick wins, so one lying on the couch can't drag against the one in use.
      if (Math.hypot(m.moveX, m.moveZ) > Math.hypot(input.moveX, input.moveZ)) {
        input.moveX = m.moveX;
        input.moveZ = m.moveZ;
      }
      if (Math.abs(m.gas) > Math.abs(input.gas)) input.gas = m.gas;
      input.slide ||= m.slide;
      input.run ||= m.run;
      lookX += m.lookX;
      lookY += m.lookY;
      main ||= m.main;
      jump ||= m.jump;
      input.second ||= m.second;
      if (m.grab) this.#tap('grab', c.tapS);
      if (m.swap) this.#tap('swap', c.tapS);
      if (m.source) this.#tap('source', c.tapS);
      if (m.tool) this.#tap('tool', c.tapS);
      if (m.toolBack) this.#tap('toolBack', c.tapS);
      if (m.dumpLeft) this.#tap('dumpLeft', c.tapS);
      if (m.dumpRight) this.#tap('dumpRight', c.tapS);
      // A second press soon after is one more step round, so these are let go of quickly.
      if (m.chuteLeft) this.#tap('chuteLeft', c.bladeTapS);
      if (m.chuteRight) this.#tap('chuteRight', c.bladeTapS);
      if (m.board) this.#tap('board', c.tapS);
      if (m.opener) this.#tap('opener', c.tapS);
      if (m.gps) this.#tap('gps', c.bladeTapS);
      if (m.blade) this.#tap('blade', c.bladeTapS);
      if (m.bladeLeft) this.#tap('bladeLeft', c.bladeTapS);
      if (m.bladeRight) this.#tap('bladeRight', c.bladeTapS);
    }
    if (main) this.#kept = false;
    input.main = this.#main = main || this.#kept;
    this.#idleS = lookX || lookY ? 0 : this.#idleS + dt;
    const rate = (this.busy ? c.busySlow : 1) * this.sensitivity;
    this.#yaw += lookX * rate;
    this.#pitch = Math.min(HALF_TURN, Math.max(-HALF_TURN, this.#pitch + lookY * rate));
    input.yaw = this.#yaw;
    input.pitch = this.#pitch;
    for (const t of TAPS) input[t] = this.#pressed(t, dt);
    if (!jump) this.#jumpDeaf = false;
    jump &&= !this.#jumpDeaf;
    if (jump && !this.#jump) this.#tap('jump', c.tapS);
    this.#jump = jump;
    // Let go of in between, or a second one before the first is over would only be one long one.
    const gap = (this.#gaps.jump ?? 0) > 0;
    input.jump = this.#pressed('jump', dt) || (jump && !gap);
    input.sign = this.#pressed('sign', dt);
    input.pick = this.#pressed('pick', dt) ? this.#picked : null;
    return input;
  }
}
