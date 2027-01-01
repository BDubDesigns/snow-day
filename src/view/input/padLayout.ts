/**
 * Making sense of a game controller. Browsers number the buttons by where they sit, not by what's
 * printed on them, so this keeps the two apart: positions decide what a button does, and the brand
 * decides what the screen calls it.
 */

/** Button numbers in the browsers' standard layout. */
export const AT = {
  bottom: 0,
  right: 1,
  left: 2,
  top: 3,
  l: 4,
  r: 5,
  zl: 6,
  zr: 7,
  minus: 8,
  plus: 9,
  stickL: 10,
  stickR: 11,
  up: 12,
  down: 13,
  dpadLeft: 14,
  dpadRight: 15,
  home: 16,
} as const;

/** The things a controller button can do in the yard. */
export type PadAction =
  | 'shovel'
  | 'second'
  | 'jump'
  | 'grab'
  | 'swap'
  | 'tool'
  | 'source'
  | 'board'
  | 'map'
  | 'report'
  | 'menu';

export const ACTIONS: readonly { id: PadAction; name: string }[] = [
  { id: 'shovel', name: 'Shovel or brush' },
  { id: 'jump', name: 'Jump, or drift at the wheel' },
  { id: 'grab', name: 'Put down or pick up' },
  { id: 'second', name: 'Scoop by hand, or chop ice' },
  { id: 'swap', name: 'Last tool, or hold for all of them' },
  { id: 'tool', name: 'Step through the tools' },
  { id: 'source', name: 'Snow from near you or pockets' },
  { id: 'board', name: 'Clipboard' },
  { id: 'map', name: 'Map' },
  { id: 'report', name: 'Report a problem' },
  { id: 'menu', name: 'Settings' },
];

export type PadBinds = Record<PadAction, number[]>;

/**
 * Both right-hand shoulder buttons shovel. Some Android phones report a Switch Pro's ZR as the button
 * above it, so either one has to work.
 */
export const DEFAULT_BINDS: PadBinds = {
  shovel: [AT.zr, AT.r],
  second: [AT.zl, AT.l],
  jump: [AT.bottom],
  grab: [AT.left],
  swap: [AT.top],
  tool: [AT.dpadLeft, AT.dpadRight],
  // On foot. At the wheel it's the GPS, and by their own garage it's the door.
  source: [AT.down],
  board: [AT.up],
  // Across from the one for the menu.
  map: [AT.minus],
  // Held in for a moment, so leaning on the stick never does it.
  report: [AT.stickR],
  menu: [AT.plus],
};

/** A player's own buttons, with the usual ones for anything they haven't chosen and haven't used up. */
export function fillBinds(mine: Partial<PadBinds> = {}): PadBinds {
  const taken = new Set(Object.values(mine).flat());
  const out = { ...DEFAULT_BINDS };
  for (const key of Object.keys(out) as PadAction[])
    // Older saves could leave a job with no button at all, so that one gets its usual ones back if they're free.
    out[key] = mine[key]?.length ? mine[key] : out[key].filter((b) => !taken.has(b));
  // Anybody who'd given that button something else to do before there was any jumping gets the one beside it.
  if (!out.jump.length && !Object.values(out).flat().includes(AT.right)) out.jump = [AT.right];
  // Two of the arrows did the one thing once, and somebody with their own buttons from then can spare the first of them.
  if (!out.board.length && out.source.length > 1)
    [out.board, out.source] = [out.source.slice(0, 1), out.source.slice(1)];
  return out;
}

/**
 * The same with a job given to another button, taken off whatever else had it. If that was all the other one had, it gets
 * the button this one did, so there's always a way to do everything.
 */
export function rebind(binds: PadBinds, action: PadAction, button: number): PadBinds {
  const next = { ...binds };
  const had = next[action].filter((b) => b !== button);
  for (const key of Object.keys(next) as PadAction[]) {
    if (key === action || !next[key].includes(button)) continue;
    next[key] = next[key].filter((b) => b !== button);
    if (!next[key].length) next[key] = had.splice(0, 1);
  }
  next[action] = [button];
  return next;
}

/** What a button does already, apart from this. Null when it's free. */
export const jobOf = (binds: PadBinds, button: number, but: PadAction): PadAction | null =>
  (Object.keys(binds) as PadAction[]).find((a) => a !== but && binds[a].includes(button)) ?? null;

export type Brand = 'nintendo' | 'xbox' | 'playstation';

export function brandOf(id: string): Brand {
  if (/057e|nintendo|switch|joy-?con|^pro controller/i.test(id)) return 'nintendo';
  if (/054c|playstation|dualshock|dualsense|^wireless controller/i.test(id)) return 'playstation';
  return 'xbox';
}

const NAMES: Record<Brand, readonly string[]> = {
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'Minus', 'Plus'],
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu'],
  playstation: [
    'Cross',
    'Circle',
    'Square',
    'Triangle',
    'L1',
    'R1',
    'L2',
    'R2',
    'Create',
    'Options',
  ],
};
const SHARED = ['Left stick press', 'Right stick press', 'Up', 'Down', 'Left', 'Right', 'Home'];

/** What's printed on a button, or its number when there's no telling. */
export function buttonName(brand: Brand, button: number): string {
  return NAMES[brand][button] ?? SHARED[button - AT.stickL] ?? `Button ${button}`;
}

/** What a drawing of some of those has on it, since that's all that's on the button itself. */
const MARKS: Record<string, string> = {
  Minus: '\u2212',
  Plus: '+',
  Up: '\u25b2',
  Down: '\u25bc',
  Left: '\u25c0',
  Right: '\u25b6',
  Cross: '\u2715',
  Circle: '\u25cb',
  Square: '\u25a1',
  Triangle: '\u25b3',
};

/** A button or a key by its name, as it's drawn on a cap. */
export const capFor = (name: string): string => MARKS[name] ?? name;

/** Some of those as HTML, each on a cap of its own. `named` says what the ones with only a drawing on are called as well. */
export const capsHtml = (names: readonly string[], named = false): string =>
  names.map((n) => `<kbd>${capFor(n)}</kbd>${named && n in MARKS ? ` ${n}` : ''}`).join(' or ');

/** The button that says yes in a menu. Nintendo's is on the right, everyone else's at the bottom. */
export const yesButton = (brand: Brand): number => (brand === 'nintendo' ? AT.right : AT.bottom);
export const noButton = (brand: Brand): number => (brand === 'nintendo' ? AT.bottom : AT.right);

/** The parts of the browser's Gamepad this game reads, so a pretend one is easy to make. */
export interface RawPad {
  id: string;
  index: number;
  connected: boolean;
  mapping: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

/** How far each button is in, 0 to 1, in the standard order, whichever way the browser gave them. */
export function buttonsOf(pad: RawPad): number[] {
  const out = pad.buttons.map((b) => Math.max(b.value, b.pressed ? 1 : 0));
  if (pad.mapping === 'standard' || out.length > AT.dpadRight) return out;
  // Without the browser's own mapping, the face buttons, shoulders and small buttons still tend to
  // come in the usual order, but the arrows can hide among the axes: as a pair, or packed into one.
  while (out.length <= AT.dpadRight) out.push(0);
  let x = 0;
  let y = 0;
  // Packed, it steps round the compass from -1 (up), and sits past 1 when nobody's touching it.
  const step = ((pad.axes[9] ?? 9) + 1) * 3.5;
  if (step > -0.1 && step < 7.1 && Math.abs(step - Math.round(step)) < 0.1) {
    const turn = (Math.round(step) * Math.PI) / 4;
    x = Math.sin(turn);
    y = -Math.cos(turn);
  } else if (pad.axes.length === 6) {
    x = pad.axes[4] ?? 0;
    y = pad.axes[5] ?? 0;
  }
  out[AT.up] = y < -0.5 ? 1 : 0;
  out[AT.down] = y > 0.5 ? 1 : 0;
  out[AT.dpadLeft] = x < -0.5 ? 1 : 0;
  out[AT.dpadRight] = x > 0.5 ? 1 : 0;
  return out;
}

/**
 * Whether someone is really using it, and not just leaving it on the table. `was` is its last axes: a
 * trigger that rests at one end isn't a push, and neither is a motion sensor posing as a controller.
 */
export const inUse = (pad: RawPad, was: readonly number[]): boolean =>
  pad.buttons.some((b) => b.pressed || b.value > 0.5) ||
  (pad.buttons.length >= 8 &&
    pad.axes.slice(0, 4).some((v, i) => Math.abs(v) > 0.4 && Math.abs(v - (was[i] ?? v)) > 0.004));

/**
 * One thumbstick. Real ones rest a little off centre and don't quite reach the rim, more so where the
 * phone skips the controller's own calibration, so this learns both as it goes.
 */
export class Stick {
  #rest = { x: 0, y: 0 };
  #still = { x: 0, y: 0, s: 0 };
  #reach: number;

  constructor(reach: number) {
    this.#reach = reach;
  }

  /** The push, from the middle to the rim as 0 to 1, with the resting wobble taken out. */
  read(x: number, y: number, dt: number, dead: number): { x: number; y: number } {
    const s = this.#still;
    if (Math.hypot(x - s.x, y - s.y) > 0.012) Object.assign(s, { x, y, s: 0 });
    else s.s += dt;
    // Left alone near the middle for a while: that's where it rests.
    if (s.s > 0.6 && Math.hypot(x, y) < 0.2) this.#rest = { x: s.x, y: s.y };
    const dx = x - this.#rest.x;
    const dy = y - this.#rest.y;
    const push = Math.hypot(dx, dy);
    if (push > this.#reach) this.#reach = Math.min(1, push);
    if (push <= dead) return { x: 0, y: 0 };
    const k = Math.min(1, (push - dead) / (this.#reach * 0.97 - dead)) / push;
    return { x: dx * k, y: dy * k };
  }
}
