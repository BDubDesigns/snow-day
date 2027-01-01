import type { GameData, ToolId } from '../../data';

/** A push on something, from the middle: right and down, up to 1 long. */
export interface Point {
  x: number;
  y: number;
}

/** What a player wants this frame, whatever they're holding. Every device fills in one of these. */
export interface Moves {
  /** Walking, relative to the view: right and forward, up to 1 long. */
  moveX: number;
  moveZ: number;
  run: boolean;
  /** Held: off the ground, and up again off anything that springs. */
  jump: boolean;
  /** How far to turn this frame (radians): right and up. */
  lookX: number;
  lookY: number;
  /** Held: shovel, and the second button. */
  main: boolean;
  second: boolean;
  /** Tapped since last frame. */
  grab: boolean;
  swap: boolean;
  /** The button for tools is being held, and this is where they're pointing on the wheel. */
  wheel: Point | null;
  /** Snowballs from near them, or from their pockets. */
  source: boolean;
  /** On to the next tool, or back to the one before. */
  tool: boolean;
  toolBack: boolean;
  /** Tip a load out to that side. The same press may do another job when there's no load to tip. */
  dumpLeft: boolean;
  dumpRight: boolean;
  /** Swing the snowblower's chute round to that side. */
  chuteLeft: boolean;
  chuteRight: boolean;
  /** The clipboard, up or away. */
  board: boolean;
  /** In the car: go or stop (-1 to 1), and let the back of it slide. */
  gas: number;
  slide: boolean;
  /** Tapped, with a plow on it: the blade up or down, or round to one side. */
  blade: boolean;
  bladeLeft: boolean;
  bladeRight: boolean;
  /** Tapped at the wheel: the garage door at home, up or down. */
  opener: boolean;
  /** Tapped at the wheel: the GPS, on to the next of what it can show. */
  gps: boolean;
}

export const STILL: Moves = {
  moveX: 0,
  moveZ: 0,
  run: false,
  jump: false,
  lookX: 0,
  lookY: 0,
  main: false,
  second: false,
  grab: false,
  swap: false,
  wheel: null,
  source: false,
  tool: false,
  toolBack: false,
  dumpLeft: false,
  dumpRight: false,
  chuteLeft: false,
  chuteRight: false,
  board: false,
  gas: 0,
  slide: false,
  blade: false,
  bladeLeft: false,
  bladeRight: false,
  opener: false,
  gps: false,
};

export type DeviceKind = 'touch' | 'keys' | 'pad';

/** What a device may need to know about the moment to feel right. */
export interface Feel {
  /** A load is up and ready to throw. */
  aiming: boolean;
  /** What there is to pick from. Empty while the button for it has something else to do. */
  picks: readonly ToolId[];
  /** The clipboard's up with a line on it to sign. */
  signing: boolean;
}

/** Anything a person can play with. Adding one means writing one of these and listing it in Controls. */
export interface Device {
  readonly kind: DeviceKind;
  /** What it asks for this frame. Look and taps are used up by reading them. */
  read(dt: number, feel: Feel): Moves;
  /** Lets go of everything, for a menu opening or the page losing focus. */
  release(): void;
}

/**
 * A stick, on glass or in the hand, turned into walking. Small pushes are gentle, and a push that's
 * nearly straight ahead goes straight ahead, so a scrape up the walk comes out as a clean strip.
 */
export function walk(
  x: number,
  y: number,
  c: GameData['controls'],
): Pick<Moves, 'moveX' | 'moveZ' | 'run'> {
  const push = Math.min(1, Math.hypot(x, y));
  const { dead, curve, snapDeg, runAt } = c.stick;
  if (push <= dead) return { moveX: 0, moveZ: 0, run: false };
  const speed = ((push - dead) / (1 - dead)) ** curve;
  const quarter = Math.PI / 2;
  const angle = Math.atan2(x, -y);
  const near = Math.round(angle / quarter) * quarter;
  const off = angle - near;
  const snap = (snapDeg * Math.PI) / 180;
  // Inside the snap it's dead straight, and the rest of the way round eases out to meet it.
  const eased =
    Math.sign(off) * Math.max(0, ((Math.abs(off) - snap) / (quarter / 2 - snap)) * (quarter / 2));
  const way = near + eased;
  return { moveX: Math.sin(way) * speed, moveZ: Math.cos(way) * speed, run: push > runAt };
}

/**
 * One thumb on a stick drives too: how far it's pushed is the gas, most of the way round, so a hard turn
 * keeps the wheels pulling. Only pulled back does it stop, and then back up.
 */
export function gasOf({ moveX, moveZ }: Pick<Moves, 'moveX' | 'moveZ'>): number {
  const push = Math.hypot(moveX, moveZ);
  if (push === 0) return 0;
  return push * Math.max(-1, Math.min(1, (moveZ / push + 0.42) * 5));
}

/** How hard a spot near the edge of the screen pushes past it, from -1 to 1. */
export const pastEdge = (v: number, end: number, px: number): number =>
  v < px ? Math.max(-1, v / px - 1) : v > end - px ? Math.min(1, (v - end) / px + 1) : 0;
