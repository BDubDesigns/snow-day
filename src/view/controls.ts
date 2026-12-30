import { IDLE, type Input } from '../core/state';
import type { GameData, Goes, ToolId } from '../data';
import { MouseKeys } from './input/mouseKeys';
import type { Device, DeviceKind, Point } from './input/moves';
import { Pad, type PadChanges } from './input/pad';
import { type ControlParts, Touch } from './input/touch';
import { ToolWheel } from './input/wheel';

export type { ControlParts } from './input/touch';

const HALF_TURN = Math.PI / 2 - 0.05;

/**
 * Everything a person can play with, added up into the one input the rules read. The rules never know
 * which device it came from, and any of them can be used at any moment.
 */
export class Controls {
  readonly #data: GameData;
  readonly #devices: readonly Device[];
  readonly pad: Pad;
  #yaw: number;
  #pitch: number;
  /** How fast turning is, set by the player. */
  sensitivity: number;
  /** True while digging or winding up, when turning slows for a steadier aim. */
  busy = false;
  /** True with a load up, ready to throw. */
  aiming = false;
  /** What they could pick off the wheel right now. */
  picks: readonly ToolId[] = [];
  /** The wheel of tools, and which device has it up. */
  readonly wheel: ToolWheel;
  #wheelOf: DeviceKind | null = null;
  #picked: ToolId | null = null;
  paused = false;
  /** What they used last, so the screen can talk about that. */
  using: DeviceKind;
  /** Seconds a tap stays pressed, so one made mid-swing still counts when the hands are free. */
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
    /** Signed some other way than with the big button. */
    sign: 0,
  };
  /**
   * Set when the button was let go for them: a menu opened, the page lost focus, or the controller
   * dropped out. The shovel stays up until they press again, so nothing gets thrown by accident.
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
    this.#devices = [
      new Touch(data, parts, paused, used('touch')),
      new MouseKeys(data, parts.stage, paused, used('keys')),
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

  /** Lets go of everything, for when the page loses focus or a menu opens. A load stays up. */
  release(): void {
    if (this.#main) this.#kept = true;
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

  /** The input for this frame. */
  read(dt: number): Input {
    this.pad.poll(dt);
    const input: Input = { ...IDLE, yaw: this.#yaw, pitch: this.#pitch };
    if (this.paused) return input;
    const c = this.#data.controls;
    let lookX = 0;
    let lookY = 0;
    let main = false;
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
      input.second ||= m.second;
      if (m.grab) this.#taps.grab = c.tapS;
      if (m.swap) this.#taps.swap = c.tapS;
      if (m.source) this.#taps.source = c.tapS;
      if (m.tool) this.#taps.tool = c.tapS;
      if (m.toolBack) this.#taps.toolBack = c.tapS;
      if (m.dumpLeft) this.#taps.dumpLeft = c.tapS;
      if (m.dumpRight) this.#taps.dumpRight = c.tapS;
      // A second press soon after is one more step round, so these are let go of quickly.
      if (m.chuteLeft) this.#taps.chuteLeft = c.bladeTapS;
      if (m.chuteRight) this.#taps.chuteRight = c.bladeTapS;
      if (m.board) this.#taps.board = c.tapS;
      if (m.blade) this.#taps.blade = c.bladeTapS;
      if (m.bladeLeft) this.#taps.bladeLeft = c.bladeTapS;
      if (m.bladeRight) this.#taps.bladeRight = c.bladeTapS;
    }
    if (main) this.#kept = false;
    input.main = this.#main = main || this.#kept;
    this.#idleS = lookX || lookY ? 0 : this.#idleS + dt;
    const rate = (this.busy ? c.busySlow : 1) * this.sensitivity;
    this.#yaw += lookX * rate;
    this.#pitch = Math.min(HALF_TURN, Math.max(-HALF_TURN, this.#pitch + lookY * rate));
    input.yaw = this.#yaw;
    input.pitch = this.#pitch;
    input.grab = this.#taps.grab > 0;
    input.swap = this.#taps.swap > 0;
    input.pick = this.#taps.pick > 0 ? this.#picked : null;
    input.source = this.#taps.source > 0;
    input.tool = this.#taps.tool > 0;
    input.toolBack = this.#taps.toolBack > 0;
    input.dumpLeft = this.#taps.dumpLeft > 0;
    input.dumpRight = this.#taps.dumpRight > 0;
    input.chuteLeft = this.#taps.chuteLeft > 0;
    input.chuteRight = this.#taps.chuteRight > 0;
    this.#taps.chuteLeft -= dt;
    this.#taps.chuteRight -= dt;
    input.board = this.#taps.board > 0;
    input.blade = this.#taps.blade > 0;
    input.bladeLeft = this.#taps.bladeLeft > 0;
    input.bladeRight = this.#taps.bladeRight > 0;
    this.#taps.blade -= dt;
    this.#taps.bladeLeft -= dt;
    this.#taps.bladeRight -= dt;
    input.sign = this.#taps.sign > 0;
    this.#taps.sign -= dt;
    this.#taps.board -= dt;
    this.#taps.grab -= dt;
    this.#taps.swap -= dt;
    this.#taps.pick -= dt;
    this.#taps.source -= dt;
    this.#taps.tool -= dt;
    this.#taps.toolBack -= dt;
    this.#taps.dumpLeft -= dt;
    this.#taps.dumpRight -= dt;
    return input;
  }
}
