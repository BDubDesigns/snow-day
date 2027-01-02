import { atOnce } from './atOnce';
import type { GameData } from '../data';
import type { Box, Storm } from '../data/schema';
import { Blocks } from './blocks';
import { CarShape } from './carShape';
import { Bumps, decksOf, fallenDepth, fencesOf, ragged, roadside, stepAt } from './ground';
import { houseIn } from './house';
import { shapeOf } from './snowman';
import { lotAt, type Place, placeOf, toTown, toYard } from './town';
import { Rng } from './rng';
import { snowUnder, stormOf } from './storm';
import { type Lies, TownSnow } from './townSnow';
import { between, grazes, nearWall, type Wall } from './walls';

/** A block of grid squares, inclusive: what has changed or may still slide. */
export interface Patch {
  i0: number;
  i1: number;
  j0: number;
  j1: number;
}

/**
 * The middle of a blade's edge. Turned to one side it doesn't go the way it faces, so the snow that it's about to get to lies
 * `skew` further over along it for every metre ahead.
 */
export interface Edge {
  x: number;
  z: number;
  skew?: number;
}

/** Where a blade meets the snow: its middle, which way it faces, and its size. */
export interface Blade {
  x: number;
  z: number;
  yaw: number;
  w: number;
  l: number;
}

/** A blade can't get at anything on ground this much higher than its edge (m). */
const STEP_UP_M = 0.05;

/** The furthest a pile's front gets ahead of the blade that pushes it (m). */
const TUMBLE_M = 2.5;

/** A pile this many times as high as a blade can push one is jammed, and nothing more goes on it. */
const JAMMED = 1.5;

/** What goes off a step comes down in bits no deeper than this, square by square (m). */
const PART_M = 0.08;

/** Snow looser than this has been dug, pushed or thrown there, and didn't just fall or drift. */
const DUG = 0.1;

/** Where enough packed snow has landed that what's there holds together (0 to 1). */
const PACKED = 0.4;
/** What `#pressed` says of packed snow that was thrown there. A blade pressing it together says 1. */
export const TOSSED = 2;

/** Snow that slides less than this, square to square, isn't worth drawing again until it has gone further or stopped (m). */
const SEEN_M = 0.001;

/** How far past a change the picture of the snow has to be redrawn, in squares. */
export const REDRAW = 8;

/** How far out the snow beside a cleared sidewalk takes to reach its full depth (m). */
const SWEPT_EDGE_M = 0.2;

/** How far inside the edge of the grid a throw at the road comes down (m). */
const ROAD_EDGE_M = 0.7;

/** What a square that takes no snow is: under a wall or a tyre, or inside something the snow lies round. */
const WALL = 1;
const BURIED = 2;

/** A tree is drawn a little thinner than what a body bumps into, and so is the foot of a snowman's ball. */
const TRUNK = 0.75;

/** Which side of a blade a square is on. No two of the same side add up to one of each. */
const BEHIND = 1;
const IN_FRONT = 2;

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Distance from a point to a box's edge, 0 inside it. */
export function distToBox(box: Omit<Box, 'h'>, x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - box.x) - box.w / 2);
  const dz = Math.max(0, Math.abs(z - box.z) - box.d / 2);
  // Asked a few million times a morning, and `Math.hypot` takes several times as long.
  return Math.sqrt(dx * dx + dz * dz);
}

/** Where the wind left the side of a trampoline showing: which way that is (radians), and how low the snow is there. */
const LEE = { turn: -1.35, low: 0.42 };

/** How much of the edge of a trampoline is over its frame, and how far out from there snow lies up against it (m). */
const RIM_M = 0.16;
/** As far as its mat ever gives, in the middle (m). */
const GIVES_M = 0.45;

/** How deep the snow lies round a trampoline that's been drifted in, and on it (m). */
function drifted(
  mat: NonNullable<GameData['yard']['trampoline']>,
  x: number,
  z: number,
  depth: number,
  bumps: Bumps,
): number {
  const [dx, dz] = [x - mat.x, z - mat.z];
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d > mat.r + mat.driftM) return depth;
  const on = Math.min(mat.mostM, depth * mat.share);
  if (d < mat.r) {
    // It lies in a low dome, and thins out toward the edge.
    const thin = 0.45 + 0.55 * smooth((mat.r - d) / 0.45);
    return on * thin * (1 + 0.12 * bumps.at(x * 2.2, z * 2.2));
  }
  const away = 1 - smooth((d - mat.r) / mat.driftM);
  const lee = smooth((Math.cos(Math.atan2(dx, dz) - LEE.turn) - 0.45) / 0.45);
  const up = mat.h + on * 0.45 - depth;
  const high = up * away * (1 - (1 - LEE.low) * lee) * (1 + 0.1 * bumps.at(x * 1.6, z * 1.6));
  return depth + Math.max(0, high);
}

/** A road ploughed further than this to each side is wide enough to have a side each (m). */
export const WIDE_M = 4;
/** How far in from its edge a yard's snow starts to lie as the rest of the town's does (m). */
const JOIN_M = 2;
/** This many rows of it fall at a time, when there's no hurry. */
const ROWS = 2;

interface NoIce {
  of: Float32Array;
  is: Uint8Array;
  plate: Int16Array;
}
const without = new Map<number, NoIce>();

/** What a yard with this many squares goes by until it has any ice, and anybody's been at it. Nobody writes in these. */
function noIce(n: number): NoIce {
  const none = without.get(n) ?? {
    of: new Float32Array(n),
    is: new Uint8Array(n),
    plate: new Int16Array(n).fill(-1),
  };
  without.set(n, none);
  return none;
}

/** A block of a packed pile that's about to let go, and the hole it's going into. */
interface Loosened {
  ticks: number;
  squares: Set<number>;
  hole: { x: number; z: number };
}

/** One that just did: where it was, which way it's going, and all the snow in it down to the ground (m³). */
export interface Crumble {
  x: number;
  y: number;
  z: number;
  dir: { x: number; z: number };
  volume: number;
}

/** A patch with no end to it. */
const ALL: Patch = { i0: -Infinity, i1: Infinity, j0: -Infinity, j1: Infinity };

/**
 * The yard's snow: an amount for every grid square, sitting on the ground. Digging takes some,
 * dumping adds some, and dug snow slides until it's gentle enough to hold. Nothing here draws.
 */
export class SnowField {
  readonly cols: number;
  readonly rows: number;
  readonly cell: number;
  /** How high the ground is in each square (m): 0, but for any steps. */
  readonly ground: Float32Array;
  /** Some of it is above 0. */
  readonly stepped: boolean;
  /** There's a trampoline in it, holding some of that up. */
  readonly mat: boolean;
  /** Snow in each square as a height of loose snow (m). Never below zero, so digging stops at the ground. */
  readonly amount: Float32Array;
  /** How packed down each square is (0 to 1). Packing lowers the surface, not the amount. */
  readonly pack: Float32Array;
  /** How dug-up each square is (0 fresh, 1 loose). Loose snow slides more easily. */
  readonly churn: Float32Array;
  /** The middle of the grid, south of the yard's own (m). */
  readonly midZ: number;
  /** Squares under a building or a tyre, or inside a fence, a tree or the snowman: no snow goes in or out. */
  readonly solid: Uint8Array;
  /** The thin things among those, which snow is drawn right up to: the open squares beside each one. */
  readonly #beside = new Map<number, readonly number[]>();
  /** Everything standing in it that no blade goes into, but the car. The buildings and hedges among them come first. */
  walls: readonly Wall[] = [];
  #thick: readonly Wall[] = [];
  /** Boxes round the thin ones, for telling when snow might be about to go through one. */
  readonly #thin: { x0: number; x1: number; z0: number; z1: number }[] = [];
  /** How much fell on each square, which is what lies on past the edge of the grid. */
  readonly #fell: Float32Array;
  /** Squares under the car, where nothing falls. */
  readonly roofed: Uint8Array;
  /** The ice stuck to the ground under the snow (m), and how much salt is on it. */
  ice: Float32Array;
  salt: Float32Array;
  /** How much of what lies in a square is slush, and how much is broken ice (0 to 1). */
  wet: Float32Array;
  broken: Float32Array;
  /**
   * There's an icy patch this morning. Without one, none of the four above are ever touched. Until they are, they're
   * the same empty ones in every yard (`noIce`).
   */
  icy = false;
  /** Nobody has plowed the road since it snowed. It counts from the next time it falls. */
  snowedIn = false;
  /** How high the snow is past the edge of the grid, if anybody can go there. Without it, the edge just carries on. */
  beyond: ((x: number, z: number, packed: boolean) => number) | null = null;
  /** Where the grid's own snow stops, to the south: the middle of a wide road, since the far side is somebody else's (m). */
  readonly endZ: number;
  /** The last row of squares before there, and whether the ones past it show another yard's snow (seam.ts). */
  readonly lastRow: number;
  meets = false;
  /** A plow's blade has been through here since it snowed. */
  plowed = false;
  /** How many times it has snowed here. */
  mornings = 0;
  /** How far ahead of its blade the last push set any snow down (m). */
  shovedM = 0;
  /**
   * What the last bit of snow a blade took was like, which side of it that was on (-1 to 1), how much of
   * it a pusher had packed. `packed` is how hard it had, which lasts after a pile's been broken up.
   */
  took = { wet: 0, broken: 0, side: 0, firm: 0, packed: 0 };
  /** Which plate of ice each square belongs to, and the middle of every plate. */
  #plate: Int16Array;
  readonly plates: { x: number; z: number }[] = [];
  /** The squares of each plate that had ice, and how loose it has come (0 to 1, where it breaks free). */
  #cells: number[][] = [];
  loose = new Float32Array(0);
  /** Squares that had ice to begin with, and how far a blade has lifted any that's there now (m). */
  iced: Uint8Array;
  lift: Float32Array;
  #lifted: number[] = [];
  /** The squares round the icy patch, and every square with salt on it. */
  #cold: number[] = [];
  #salted: number[] = [];
  #isSalted: Uint8Array;
  /** Somebody's been at the ice, so there's salt, slush and broken ice to keep track of. */
  #worked = false;
  /** How many of them had ice to begin with. */
  #began = 0;
  /** How well each square holds its slope (-1 to 1), so piles come out craggy. */
  readonly #grip: Float32Array;
  readonly #bumps: Bumps;
  /** The lie of the snow all over town, so it carries straight on from one yard to the next. */
  readonly #swells: Bumps;
  readonly #data: GameData;
  /** What fell last, and the snow's numbers under it. */
  #storm: Storm;
  #snow: GameData['snow'];
  /** Squares just behind and just in front of a blade that's holding a pile back, for this tick. */
  readonly #held: Uint8Array;
  #holding: number[] = [];
  /** Snow a blade has pushed and packed. It holds together, where snow a boot trod on just crumbles. */
  readonly #pressed: Uint8Array;
  /**
   * How packed what's in each square was when a pusher last had it (0 to 1). Once a pile has been dug into,
   * bits of it lie loose, but they're still dense lumps, and that's what comes up on a shovel.
   */
  readonly #lumpy: Float32Array;
  /** Blocks of a packed pile that a scoop has left standing over its hole, and what each is waiting for. */
  readonly #loosened = new Map<number, Loosened>();
  /** The blocks that let go this tick, for the view to break up. */
  crumbled: Crumble[] = [];
  /** Squares of the pile being pushed, while it's worked out. */
  readonly #inPile: Uint8Array;
  /** Which stuck pile each square belongs to, or 0. */
  readonly #claim: Uint16Array;
  /** Where the snow has changed for a second player's game to hear about, once there is one (src/coop). */
  heard: Patch[] | null = null;
  /** Whether salt works here. In a yard two games share, it only does in one of them. */
  melts = true;
  /** Where the snow has changed, and where it may still slide. The other two are for working out the second. */
  readonly #changed: Blocks;
  #sliding: Blocks;
  #after: Blocks;
  readonly #spare: Blocks;
  /** The most that has slid from square to square in each block this tick, and in all since anybody was told (m). */
  readonly #slides: Float32Array;
  readonly #slid: Float32Array;

  /** With `later`, there's nothing on it until `falling` has been through. */
  constructor(data: GameData, storm = stormOf(data), later: boolean | 'all' = false) {
    const { cols, rows, cellM, midZM } = data.snow;
    this.#data = data;
    // Somebody who's only there when they've called isn't, till it's said that they are.
    const { id } = houseIn(data);
    const theirs = data.leavers.who.filter((w) => w.house === id);
    this.#left = theirs.length > 0 && theirs.every((w) => w.only !== undefined);
    this.#storm = storm;
    this.#snow = snowUnder(data, storm);
    this.cols = cols;
    this.rows = rows;
    this.cell = cellM;
    this.midZ = midZM;
    const { street } = data;
    this.endZ = Math.min(this.zOf(rows - 1), street.halfM > WIDE_M ? street.z : Infinity);
    const last = Math.floor((this.endZ - midZM) / cellM + (rows - 1) / 2 + 1e-6);
    this.lastRow = Math.min(rows - 1, last);
    this.#fell = new Float32Array(cols * rows);
    this.amount = new Float32Array(cols * rows);
    this.pack = new Float32Array(cols * rows);
    this.churn = new Float32Array(cols * rows);
    this.solid = new Uint8Array(cols * rows);
    const none = noIce(cols * rows);
    this.ice = this.salt = this.wet = this.broken = this.lift = none.of;
    this.iced = this.#isSalted = none.is;
    this.#plate = none.plate;
    this.#bumps = new Bumps(data.yard.seed);
    this.#swells = new Bumps(data.town.seed);
    this.roofed = new Uint8Array(cols * rows);
    this.ground = new Float32Array(cols * rows);
    this.#held = new Uint8Array(cols * rows);
    this.#changed = new Blocks(cols, rows);
    this.#sliding = new Blocks(cols, rows);
    this.#after = new Blocks(cols, rows);
    this.#spare = new Blocks(cols, rows);
    this.#slides = new Float32Array(this.#changed.on.length);
    this.#slid = new Float32Array(this.#changed.on.length);
    this.#claim = new Uint16Array(cols * rows);
    this.#inPile = new Uint8Array(cols * rows);
    this.#pressed = new Uint8Array(cols * rows);
    this.#lumpy = new Float32Array(cols * rows);
    const { steps, trampoline } = data.yard;
    const decks = decksOf(data.yard);
    this.mat = trampoline !== undefined;
    this.stepped = steps !== undefined || decks.length > 0 || trampoline !== undefined;
    this.#grip = new Float32Array(cols * rows);
    this.#wall();
    if (later === 'all') return;
    atOnce(this.#parts());
    if (!later) this.fall();
  }

  /** What a blade doesn't go into: all that's built there, and any cars that are still stuck. */
  #wall(): void {
    this.#thick = this.#built();
    this.walls = [...this.#thick, ...this.#rows(), ...this.#rounds()];
  }

  #built(): Box[] {
    const { boxes, blocks } = this.#data.yard;
    const stand = blocks.filter((b) => b.is !== 'stuck' || !this.#left);
    const shut = boxes.porch?.open ? undefined : boxes.porch;
    return [boxes.house, shut, boxes.garage, ...stand].filter((b) => b !== undefined);
  }

  /**
   * Whether the cars that were snowed in here have driven off. Where they stood there's only bare ground, till it snows again. The
   * plow goes straight by from then on.
   */
  get left(): boolean {
    return this.#left;
  }
  set left(on: boolean) {
    if (on === this.#left) return;
    this.#left = on;
    this.#wall();
    for (const b of this.#data.yard.blocks) {
      if (b.is !== 'stuck') continue;
      this.#within({ ...b, w: b.w + this.cell * 2, d: b.d + this.cell * 2 }, (k) => {
        if (this.solid[k] !== WALL) return;
        this.solid[k] = 0;
        this.amount[k] = 0;
        this.churn[k] = 1;
      });
      const r = Math.max(b.w, b.d) / 2 + 0.3;
      const p = this.#patch(b.x, b.z, r);
      this.#changed.mark(p);
      this.#sliding.mark(p);
    }
  }
  #left: boolean;

  /** One with no snow in it yet, a little at a time. */
  static *making(data: GameData, storm: Storm): Generator<void, SnowField> {
    const made = new SnowField(data, storm, 'all');
    yield;
    yield* made.#parts();
    return made;
  }

  /** What's the same about it every morning. */
  *#parts(): Generator<void> {
    yield* this.#build();
    yield;
    this.#stand();
    yield;
    const rng = new Rng(this.#data.yard.seed);
    for (let k = 0; k < this.#grip.length; k++) this.#grip[k] = rng.range(-1, 1);
  }

  /** Sets out the steps and any raised floors, and carries on under the porch they lead to. */
  *#build(): Generator<void> {
    const { steps, boxes, trampoline: mat } = this.#data.yard;
    const decks = decksOf(this.#data.yard);
    if (!this.stepped) return;
    const { porch } = boxes;
    for (let j = 0; j < this.rows; j++) {
      if (j % ROWS === ROWS - 1) yield;
      for (let i = 0; i < this.cols; i++) {
        const x = this.xOf(i);
        const z = this.zOf(j);
        let high = steps ? stepAt(steps, x, z, this.cell) : 0;
        if (
          steps &&
          porch &&
          !porch.open &&
          distToBox({ ...porch, w: steps.w - this.cell * 2 }, x, z) < 1e-6
        )
          high = porch.h;
        for (const deck of decks) if (this.#onDeck(deck, x, z)) high = Math.max(high, deck.h);
        if (mat && Math.hypot(x - mat.x, z - mat.z) < mat.r) high = mat.h;
        this.ground[j * this.cols + i] = high;
      }
    }
  }

  /** Stands the fences, the trees and the snowman in it, so snow piles up against them. */
  #stand(): void {
    const { yard } = this.#data;
    const { cols, cell } = this;
    const half = cell / 2;
    // A fence is one square thick, and the snow on both sides of it shows.
    for (const f of fencesOf(yard)) {
      const along = f.d > f.w;
      const [long, wide] = along ? [f.w, f.d] : [f.d, f.w];
      this.#thin.push(around(f.x, f.z, (along ? long : wide) / 2, (along ? wide : long) / 2));
      const p = this.#patch(f.x, f.z, wide / 2 + cell);
      for (let j = p.j0; j <= p.j1; j++)
        for (let i = p.i0; i <= p.i1; i++) {
          const dx = this.xOf(i) - f.x;
          const dz = this.zOf(j) - f.z;
          const [over, on] = along ? [dx, dz] : [dz, dx];
          if (over <= -half - 1e-6 || over > half - 1e-6 || Math.abs(on) > wide / 2) continue;
          const k = j * cols + i;
          const by = along ? 1 : cols;
          this.solid[k] = BURIED;
          this.#beside.set(k, [k - by, k + by]);
        }
    }
    for (const { x, z, r } of this.#rounds()) {
      this.#thin.push(around(x, z, r, r));
      const p = this.#patch(x, z, r + cell);
      const inside = (i: number, j: number): boolean =>
        Math.hypot(this.xOf(i) - x, this.zOf(j) - z) < r;
      for (let j = p.j0; j <= p.j1; j++)
        for (let i = p.i0; i <= p.i1; i++) {
          if (!inside(i, j)) continue;
          // The nearest square out from the middle that isn't in it.
          const [dx, dz] = [this.xOf(i) - x, this.zOf(j) - z];
          const d = Math.hypot(dx, dz) || 1;
          let out = 1;
          const step = (n: number): [number, number] => [
            Math.round(i + (dx / d) * n),
            Math.round(j + (dz / d) * n),
          ];
          while (inside(...step(out)) && out < 40) out++;
          const [oi, oj] = step(out);
          this.solid[j * cols + i] = BURIED;
          this.#beside.set(j * cols + i, [oj * cols + oi]);
        }
    }
  }

  /** The trees and the like, and the snowman, as far out as no snow goes. */
  #rounds(): { x: number; z: number; r: number }[] {
    const { yard } = this.#data;
    const man = shapeOf(this.#data);
    return [
      ...yard.posts.map(({ x, z, r }) => ({ x, z, r: r * TRUNK })),
      ...(man && yard.snowman
        ? [{ x: yard.snowman.x, z: yard.snowman.z, r: man.base.r * TRUNK }]
        : []),
    ];
  }

  /** The fences, as thick as the row of squares each takes up. A blade gets at the snow right up to that on both sides. */
  #rows(): Wall[] {
    const { cell } = this;
    return fencesOf(this.#data.yard).map(({ x, z, w, d }) => {
      // The one square whose middle is nearest the line, as `#stand` has it.
      const on = (v: number, first: number): number =>
        first + Math.ceil((v - cell / 2 - 1e-6 - first) / cell) * cell;
      return d > w
        ? { x: on(x, this.xOf(0)), z, w: cell, d }
        : { x, z: on(z, this.zOf(0)), w, d: cell };
    });
  }

  /** Whether anything a blade would have to reach round or through is near a patch. */
  #byWall(p: Patch): boolean {
    const [x0, x1, z0, z1] = [this.xOf(p.i0), this.xOf(p.i1), this.zOf(p.j0), this.zOf(p.j1)];
    const [at, r] = [{ x: (x0 + x1) / 2, z: (z0 + z1) / 2 }, Math.max(x1 - x0, z1 - z0) / 2];
    return this.#byThin(p) || this.#thick.some((w) => nearWall(w, at, r));
  }

  /** Whether snow at one spot can be got at from another, with nothing that stands in the yard between the two. */
  sees(x0: number, z0: number, x1: number, z1: number): boolean {
    return !between(this.#thick, x0, z0, x1, z1) && this.#clear(x0, z0, x1, z1);
  }

  /** Whether a patch reaches anything thin enough for snow to skip through. */
  #byThin(p: Patch): boolean {
    const [x0, x1] = [this.xOf(p.i0), this.xOf(p.i1)];
    const [z0, z1] = [this.zOf(p.j0), this.zOf(p.j1)];
    return this.#thin.some((b) => b.x0 < x1 && b.x1 > x0 && b.z0 < z1 && b.z1 > z0);
  }

  /** Whether snow can go straight from one spot to another, with no fence, tree or snowman between. */
  #clear(x0: number, z0: number, x1: number, z1: number): boolean {
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (this.cell * 0.7));
    for (let i = 1; i <= n; i++) {
      const k = this.#at(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n);
      if (k >= 0 && this.solid[k] === BURIED) return false;
    }
    return true;
  }

  /** On a raised floor, but for the last square before its edge, so the snow drawn there starts inside it. */
  #onDeck(deck: Box, x: number, z: number): boolean {
    const { w, d } = deck;
    return distToBox({ ...deck, w: w - this.cell * 2, d: d - this.cell * 2 }, x, z) < 1e-6;
  }

  /** The snow's numbers under that storm. */
  get under(): GameData['snow'] {
    return this.#snow;
  }

  /** Whether a spot is on the grid, and so can be dug. */
  holds(x: number, z: number): boolean {
    return Math.abs(x) <= -this.xOf(0) && z >= this.zOf(0) && z <= this.endZ;
  }

  /** The storm this snow came from. */
  get storm(): Storm {
    return this.#storm;
  }

  /** Lays down the morning's untouched snow, over whatever was there. Where it froze depends on which `job` of the yard's it is. */
  fall(storm = this.#storm, icy = this.icy, job = 0): void {
    const rows = this.falling(storm, icy, job);
    while (!rows.next().done);
  }

  /** The same a few rows at a time, for a yard that's got ready while they're busy in another. */
  *falling(storm = this.#storm, icy = this.icy, job = 0): Generator<void> {
    this.#storm = storm;
    this.icy = icy;
    this.#claim.fill(0);
    this.#pressed.fill(0);
    this.#lumpy.fill(0);
    this.#loosened.clear();
    this.crumbled = [];
    this.#snow = snowUnder(this.#data, storm);
    const { yard } = this.#data;
    const snow = this.#snow;
    const bumps = this.#bumps;
    const halfX = this.xOf(this.cols - 1);
    const place = placeOf(this.#data, houseIn(this.#data).id);
    const { plowBank, sidewalk, apron, trampoline } = yard;
    const decks = decksOf(yard);
    const solids = this.#built();
    const asTown = yard.asTown ? this.#asTown(place) : null;
    const car = new CarShape(this.#data);
    const { under } = this.#data.car;
    const walls = [...solids, ...fencesOf(yard)];
    const inside = (p: { x: number; z: number; w: number; d: number }, x: number, z: number) =>
      smooth((p.w / 2 - Math.abs(x - p.x)) / 0.5) * smooth((p.d / 2 - Math.abs(z - p.z)) / 0.5);
    for (let j = 0; j < this.rows; j++) {
      if (j % ROWS === ROWS - 1) yield;
      for (let i = 0; i < this.cols; i++) {
        const k = j * this.cols + i;
        const x = this.xOf(i);
        const z = this.zOf(j);
        this.pack[k] = 0;
        if (this.solid[k] === BURIED) continue;
        if (solids.some((b) => distToBox(b, x, z) < this.cell * 0.4)) {
          this.solid[k] = WALL;
          continue;
        }
        // There's a roof over it, so it's as dry as it was yesterday.
        if (decks.some((b) => distToBox(b, x, z) < 1e-6)) {
          this.amount[k] = this.churn[k] = 0;
          continue;
        }
        if (asTown) {
          const { deep, road, swept } = asTown(x, z);
          this.pack[k] = road;
          this.#fell[k] = this.amount[k] = deep;
          const thrown = Math.max(0, deep - snow.depthM - snow.varyM);
          this.churn[k] = swept ? 0.7 : Math.max(Math.min(0.8, thrown * 2.4), road * 0.6);
          continue;
        }
        let depth = fallenDepth(snow, bumps, x, z);
        // Near the edge it eases into how the rest of the town's lies, so it carries straight on.
        const edge = smooth(1 - Math.min(halfX - Math.abs(x), z - this.zOf(0)) / JOIN_M);
        const at = edge > 0 ? toTown(place, { x, z }) : null;
        if (at) depth += (fallenDepth(snow, this.#swells, at.x, at.z) - depth) * edge;
        const byCar = car.outside(x - car.x, z - car.z);
        let near = Infinity;
        for (const wall of walls) near = Math.min(near, distToBox(wall, x, z));
        depth += snow.drift.extraM * Math.exp(-near / snow.drift.reachM) * 0.8;
        depth += under.driftM * Math.exp(-Math.max(0, byCar) / snow.drift.reachM);
        depth -= yard.driveway.lessM * inside(yard.driveway, x, z);
        const bank = plowBank ? inside(plowBank, x, z) : 0;
        if (plowBank) depth += plowBank.extraM * bank * (0.85 + 0.3 * bumps.at(x * 1.9, z * 1.9));
        const side = roadside(this.#data, bumps, x, z);
        const road = this.snowedIn ? 0 : side.road;
        let thrown = side.bank * (0.9 + 0.2 * bumps.at(x * 2.1, z * 2.1));
        if (at) {
          const there = (side.bank / ragged(bumps, x, z)) * ragged(this.#swells, at.x, at.z);
          thrown += (there - thrown) * edge;
        }
        depth += thrown;
        // Somebody's been along the sidewalk already, and left a clean edge and a few scraps. The end of
        // a driveway that's been opened up is the same.
        let swept = 0;
        for (const box of [sidewalk, apron]) {
          if (!box) continue;
          const on = 1 - smooth(distToBox(box, x, z) / SWEPT_EDGE_M);
          if (on <= 0) continue;
          const scraps = box.leftM * Math.max(0, bumps.at(x * 2.3, z * 2.3));
          depth += (scraps - depth) * on;
          swept = Math.max(swept, on);
        }
        if (trampoline) depth = drifted(trampoline, x, z, depth, bumps);
        // The road's been ploughed, and what's left is driven flat.
        depth += (this.#data.street.leftM - depth) * road;
        this.pack[k] = road;
        // The car was here before the snow, so the ground under it is bare but for what blew in at the
        // edges, further in some places than others.
        if (byCar < 0) {
          this.roofed[k] = 1;
          const inM = under.blownM * (1 + 0.6 * bumps.at(x * 2.7, z * 2.7));
          depth *= smooth(1 + byCar / inM);
          if (car.under(x - car.x, z - car.z) < 0.02) this.solid[k] = WALL;
        }
        this.amount[k] = this.solid[k] ? 0 : Math.max(0, depth);
        this.#fell[k] = this.amount[k];
        const dug = Math.max(bank * 0.8, Math.min(0.8, thrown * 2.4), road * 0.6);
        this.churn[k] = Math.max(dug * (1 - swept), swept * 0.7);
      }
    }
    yield;
    this.#freeze(job);
    this.#glaze(job);
    this.#sliding.clear();
    this.#slid.fill(0);
    this.meets = this.plowed = false;
    this.mornings++;
    this.#changed.mark({ i0: 0, i1: this.cols - 1, j0: 0, j1: this.rows - 1 });
  }

  /** How it lies at a spot in a yard that has nothing of its own but what the town has there. */
  #asTown(place: Place): (x: number, z: number) => Lies {
    const { town } = this.#data;
    // With the cars gone there's nothing out there for the plow to go round.
    const parked = this.#left ? town.parked.filter((p) => !this.#along(p, place)) : town.parked;
    const all = new TownSnow({ ...this.#data, town: { ...town, parked } }, this.snowedIn);
    const size = Math.max(this.cols, this.rows) * this.cell * 1.5;
    const lies = all.within(place.x - size / 2, place.z - size / 2, size);
    return (x, z) => {
      const at = toTown(place, { x, z });
      return lies(this.#snow, at.x, at.z);
    };
  }

  /** Whether that row of cars is the one in front of here. */
  #along(row: GameData['town']['parked'][number], place: Place): boolean {
    const { halfM = 0 } = this.#data.town.streets.find((s) => s.id === row.street) ?? {};
    return row.at.some((at) => {
      const { x, z } = toYard(
        place,
        lotAt(this.#data.town, { ...row, at, frontM: halfM - row.inM }),
      );
      return this.holds(x, z);
    });
  }

  /** Somewhere to keep what becomes of ice, from the first time anybody's at work on some. */
  #work(): void {
    if (this.#worked) return;
    this.#worked = true;
    const n = this.salt.length;
    this.salt = new Float32Array(n);
    this.wet = new Float32Array(n);
    this.broken = new Float32Array(n);
    this.lift = new Float32Array(n);
    this.#isSalted = new Uint8Array(n);
  }

  /**
   * They've been asked to do this one of the yard's jobs, so that's where it froze, if it did. The snow over it stays just
   * as it lies.
   */
  freezeFor(job: number, icy = this.icy): void {
    if (icy === this.icy && (!icy || job === this.#frozeFor)) return;
    this.icy = icy;
    this.#freeze(job);
    this.#glaze(job);
    this.#changed.mark({ i0: 0, i1: this.cols - 1, j0: 0, j1: this.rows - 1 });
  }
  #frozeFor = 0;

  /** Where the whole walk's run with water and then frozen, there's only a dusting lying on that, in patches. */
  #glaze(job: number): void {
    const { iceAt } = this.#data.jobs[job] ?? this.#data.jobs[0];
    if (!this.icy || iceAt?.dustM === undefined) return;
    const { dustM } = iceAt;
    const { path } = this.#data.yard;
    this.#within({ ...path, w: path.w + 1, d: path.d + 1 }, (k) => {
      const [x, z] = [this.xOf(k % this.cols), this.zOf(Math.floor(k / this.cols))];
      const on = 1 - smooth(distToBox(path, x, z) / SWEPT_EDGE_M);
      const dust = dustM * Math.max(0, this.#bumps.at(x * 2.3, z * 2.3));
      const was = this.amount[k] as number;
      if (on <= 0 || was <= dust) return;
      this.amount[k] = was + (dust - was) * on;
      this.#fell[k] = this.amount[k];
    });
  }

  /** Lays the ice down, or takes it all away. */
  #freeze(job: number): void {
    this.#frozeFor = job;
    const n = this.ice.length;
    if (this.#worked)
      for (const a of [this.salt, this.wet, this.broken, this.lift, this.#isSalted]) a.fill(0);
    if (this.ice !== noIce(n).of) for (const a of [this.ice, this.iced]) a.fill(0);
    else if (this.icy) {
      this.ice = new Float32Array(n);
      this.iced = new Uint8Array(n);
      this.#plate = new Int16Array(n).fill(-1);
    }
    this.#cold = [];
    this.#salted = [];
    this.#lifted = [];
    this.#cells = [];
    this.loose = new Float32Array(0);
    this.#began = 0;
    this.plates.length = 0;
    if (!this.icy) return;
    const { plateM } = this.#data.ice;
    const { area, iceAt } = this.#data.jobs[job] ?? this.#data.jobs[0];
    const usual = this.#data.ice.patch;
    const patch = { ...usual, ...iceAt, w: iceAt?.w ?? usual.w, d: iceAt?.d ?? usual.d };
    const path = this.#data.yard[area === 'driveway' ? 'driveway' : 'path'];
    // Plates: one middle in each square of a coarse grid, nudged about so no two are the same shape.
    const rng = new Rng('ice');
    const across = Math.ceil(patch.w / plateM) + 2;
    const down = Math.ceil(patch.d / plateM) + 2;
    for (let j = 0; j < down; j++)
      for (let i = 0; i < across; i++)
        this.plates.push({
          x: patch.x + (i - (across - 1) / 2 + rng.range(-0.42, 0.42)) * plateM,
          z: patch.z + (j - (down - 1) / 2 + rng.range(-0.42, 0.42)) * plateM,
        });
    this.#cells = this.plates.map(() => []);
    this.loose = new Float32Array(this.plates.length);
    const box = { ...patch, w: patch.w + 1.2, d: patch.d + 1.2 };
    this.#within(box, (k) => {
      this.#cold.push(k);
      const x = this.xOf(k % this.cols);
      const z = this.zOf(Math.floor(k / this.cols));
      const out = Math.hypot(((x - patch.x) * 2) / patch.w, ((z - patch.z) * 2) / patch.d);
      const rough = this.#bumps.at(x * 1.7 + 9, z * 1.7) * patch.ragged;
      const on = smooth((1 - out + rough * 0.5) * 4);
      // It froze on the concrete, or the asphalt. On the lawn it would have soaked away.
      const onWalk =
        Math.abs(x - path.x) < path.w / 2 + 0.01 && Math.abs(z - path.z) < path.d / 2 + 0.01;
      this.ice[k] = on > 0.12 && onWalk ? patch.thickM * (0.45 + 0.55 * on) : 0;
      // None further than two squares of the grid away can be the nearest.
      const a = Math.round((x - patch.x) / plateM + (across - 1) / 2);
      const b = Math.round((z - patch.z) / plateM + (down - 1) / 2);
      let near = Infinity;
      for (let j = Math.max(0, b - 2); j <= Math.min(down - 1, b + 2); j++)
        for (let i = Math.max(0, a - 2); i <= Math.min(across - 1, a + 2); i++) {
          const n = j * across + i;
          const p = this.plates[n] as { x: number; z: number };
          const d = Math.hypot(p.x - x, p.z - z);
          if (d >= near) continue;
          near = d;
          this.#plate[k] = n;
        }
      if (!this.ice[k]) return;
      this.#began++;
      this.iced[k] = 1;
      this.#cells[this.#plate[k] as number]?.push(k);
    });
  }

  xOf(i: number): number {
    return (i - (this.cols - 1) / 2) * this.cell;
  }

  zOf(j: number): number {
    return (j - (this.rows - 1) / 2) * this.cell + this.midZ;
  }

  #at(x: number, z: number): number {
    const i = Math.round(x / this.cell + (this.cols - 1) / 2);
    const j = Math.round((z - this.midZ) / this.cell + (this.rows - 1) / 2);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return -1;
    return j * this.cols + i;
  }

  /** How deep the snow lies in one square, after packing (m). */
  depth(k: number): number {
    return (this.amount[k] as number) * (1 - this.#snow.packSquash * (this.pack[k] as number));
  }

  /** How high the top of the snow is in one square (m), steps and all. Inside a fence, it's as high as beside it. */
  surface(k: number): number {
    if (this.solid[k] === BURIED) return this.#rim(k, (n) => this.#top(n));
    return this.#top(k);
  }

  /** One of the numbers above as it should look in a square. A fence hasn't any of its own, so it's what's beside it. */
  shown(a: Float32Array, k: number): number {
    if (this.solid[k] === BURIED) return this.#rim(k, (n) => a[n] as number);
    return a[k] as number;
  }

  /** Whether a square is under a building or a tyre. */
  walled(k: number): boolean {
    return this.solid[k] === WALL;
  }

  #rim(k: number, of: (n: number) => number): number {
    let most = 0;
    for (const n of this.#beside.get(k) ?? []) if (!this.solid[n]) most = Math.max(most, of(n));
    return most;
  }

  #top(k: number): number {
    return (this.ground[k] as number) + this.depth(k);
  }

  /** How deep the snow is at a spot (m). */
  depthAt(x: number, z: number): number {
    if (!this.stepped || (this.beyond && !this.holds(x, z))) return this.heightAt(x, z);
    const k = this.#at(x, z);
    return k < 0 ? 0 : this.depth(k);
  }

  /** The highest ground under a blade's edge: how low it can go there (m). */
  footing(x: number, z: number, yaw: number, w: number): number {
    if (!this.stepped) return 0;
    let high = 0;
    for (const u of [-0.45, -0.22, 0, 0.22, 0.45]) {
      const k = this.#at(x + Math.cos(yaw) * w * u, z + Math.sin(yaw) * w * u);
      if (k >= 0 && !this.solid[k]) high = Math.max(high, this.ground[k] as number);
    }
    return high;
  }

  /** The surface at any spot, smoothed between squares. `packed` asks how high it would hold you. */
  heightAt(x: number, z: number, packed = false): number {
    if (this.beyond && !this.holds(x, z)) return this.beyond(x, z, packed);
    const fi = Math.min(this.cols - 1.001, Math.max(0, x / this.cell + (this.cols - 1) / 2));
    const fj = Math.min(
      this.rows - 1.001,
      Math.max(0, (z - this.midZ) / this.cell + (this.rows - 1) / 2),
    );
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const u = fi - i;
    const v = fj - j;
    const k = j * this.cols + i;
    const squash = 1 - this.#snow.packSquash;
    const h = (n: number): number =>
      packed ? (this.ground[n] as number) + (this.amount[n] as number) * squash : this.surface(n);
    return (
      (h(k) * (1 - u) + h(k + 1) * u) * (1 - v) +
      (h(k + this.cols) * (1 - u) + h(k + this.cols + 1) * u) * v
    );
  }

  /** How dug-up the snow is at a spot. */
  churnAt(x: number, z: number): number {
    const k = this.#at(x, z);
    return k < 0 ? 0 : (this.churn[k] as number);
  }

  /** All the snow in the yard (cubic metres). */
  total(): number {
    let sum = 0;
    for (const a of this.amount) sum += a;
    return sum * this.cell * this.cell;
  }

  #patch(x: number, z: number, reach: number): Patch {
    const ci = x / this.cell + (this.cols - 1) / 2;
    const cj = (z - this.midZ) / this.cell + (this.rows - 1) / 2;
    const r = reach / this.cell;
    return {
      i0: Math.max(0, Math.floor(ci - r)),
      i1: Math.min(this.cols - 1, Math.ceil(ci + r)),
      j0: Math.max(0, Math.floor(cj - r)),
      j1: Math.min(this.rows - 1, Math.ceil(cj + r)),
    };
  }

  #touch(p: Patch, slides: boolean): void {
    this.#changed.mark(p);
    if (this.heard) note(this.heard, p, 1);
    if (slides) this.#sliding.mark(p, 1);
  }

  /** Takes up to `depth` off the snow under a blade, and no more than `most`. Returns the snow taken (m³). */
  cut(blade: Blade, depth: number, most: number): number {
    const edge = this.#data.tools.edgeM;
    const p = this.#patch(blade.x, blade.z, Math.hypot(blade.w, blade.l) / 2 + edge);
    const sin = Math.sin(blade.yaw);
    const cos = Math.cos(blade.yaw);
    const squash = this.#snow.packSquash;
    const area = this.cell * this.cell;
    const walled = this.#byWall(p);
    const take = (k: number, i: number, j: number): number => {
      if (this.solid[k]) return 0;
      const dx = this.xOf(i) - blade.x;
      const dz = this.zOf(j) - blade.z;
      const side = Math.abs(dx * cos - dz * sin);
      const along = Math.abs(dx * sin + dz * cos);
      const cover =
        smooth((blade.w / 2 + edge - side) / (2 * edge)) *
        smooth((blade.l / 2 + edge - along) / (2 * edge));
      if (cover <= 0) return 0;
      if (walled && !this.sees(blade.x, blade.z, this.xOf(i), this.zOf(j))) return 0;
      return Math.min(
        this.amount[k] as number,
        (depth * cover) / (1 - squash * (this.pack[k] as number)),
      );
    };
    let want = 0;
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) want += take(j * this.cols + i, i, j);
    }
    want *= area;
    if (want <= 0) return 0;
    const share = Math.min(1, most / want);
    const { byCut } = this.#snow.churn;
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) {
        const k = j * this.cols + i;
        const t = take(k, i, j) * share;
        if (t <= 0) continue;
        this.amount[k] = (this.amount[k] as number) - t;
        this.churn[k] = Math.max(this.churn[k] as number, byCut * Math.min(1, t * 60));
      }
    }
    this.#touch(p, true);
    return want * share;
  }

  /**
   * How far below the top of its snow a square on the trampoline, or right up against it, should be drawn (m), or null
   * for any other. Bare, it goes down out of the way, since the mat gives. Out over the frame it's no higher than the
   * snow a little way off, so there's no wall of it hanging down the side, and what's slid off it lies smooth.
   */
  underMat(k: number): number | null {
    const { trampoline: t } = this.#data.yard;
    if (!t) return null;
    const dx = this.xOf(k % this.cols) - t.x;
    const dz = this.zOf(Math.floor(k / this.cols)) - t.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= (t.r + RIM_M) ** 2) return null;
    const d = Math.sqrt(d2);
    const top = this.#top(k);
    const out = (t.r + RIM_M + this.cell * 1.5) / Math.max(d, 1e-6);
    const beside = this.heightAt(t.x + dx * out, t.z + dz * out);
    if (d >= t.r) return Math.max(0, top - beside);
    const bare = 1 - Math.min(1, (this.amount[k] as number) / 0.02);
    if (d >= t.r - RIM_M) return Math.max(bare * 0.05, top - beside);
    // No lower than it has to be: the mat hardly gives at all by its edge.
    const gives = Math.max(0, 1 - d2 / (t.matR * t.matR)) * GIVES_M;
    return bare * (top - Math.min(beside, t.h - 0.05 - gives));
  }

  /** How much of a round patch has less snow on it than `under` (0 to 1). */
  clearRound(x: number, z: number, r: number, under: number): number {
    let [all, clear] = [0, 0];
    this.#round(x, z, r, (k) => {
      all++;
      if (this.depth(k) < under) clear++;
    });
    return all ? clear / all : 0;
  }

  /** Takes a share of what's on a round patch. Returns the snow taken (m³). */
  liftRound(x: number, z: number, r: number, share: number): number {
    let sum = 0;
    this.#round(x, z, r, (k) => {
      const has = this.amount[k] as number;
      // The last dusting goes all at once.
      const takes = has < 0.004 ? has : has * share;
      this.amount[k] = has - takes;
      sum += takes;
    });
    if (sum > 0) this.#touch(this.#patch(x, z, r), true);
    return sum * this.cell * this.cell;
  }

  /**
   * Blows a hole in the snow: a bowl `r` across from the middle, with a ragged edge, and no more than `deep` down. `turn`
   * is which way round its lobes lie. It dusts off what's round that as well: the top `m` of it, out to `by` times as
   * far. Ice stays stuck where it is. Returns the snow that was in all of it (m³).
   */
  blast(
    x: number,
    z: number,
    r: number,
    deep: number,
    turn: number,
    dusts = { by: 1, m: 0 },
  ): number {
    const { packSquash, churn } = this.#snow;
    let [sum, wet, broken, packed] = [0, 0, 0, 0];
    const most = r * 1.25 * dusts.by;
    this.#round(x, z, most, (k) => {
      const dx = this.xOf(k % this.cols) - x;
      const dz = this.zOf(Math.floor(k / this.cols)) - z;
      const way = Math.atan2(dz, dx) + turn;
      const edge = r * (1 + 0.1 * Math.sin(way * 3) + 0.07 * Math.sin(way * 7 + turn * 5));
      const out = Math.sqrt(dx * dx + dz * dz) / edge;
      const has = this.amount[k] as number;
      if (out >= dusts.by || has <= 0) return;
      // Steep at the rim and flat in the middle.
      const hole = out < 1 ? deep * smooth((1 - out) * 1.7) : 0;
      const down = Math.max(hole, dusts.m * smooth((dusts.by - out) * 4));
      const takes = Math.min(has, down / (1 - packSquash * (this.pack[k] as number)));
      this.amount[k] = has - takes;
      this.churn[k] = Math.max(this.churn[k] as number, churn.byCut);
      sum += takes;
      wet += takes * (this.wet[k] as number);
      broken += takes * (this.broken[k] as number);
      packed += takes * (this.#lumpy[k] as number);
    });
    if (sum <= 0) return 0;
    this.took = { wet: wet / sum, broken: broken / sum, side: 0, firm: 0, packed: packed / sum };
    this.#touch(this.#patch(x, z, most), true);
    return sum * this.cell * this.cell;
  }

  #round(x: number, z: number, r: number, each: (k: number) => void): void {
    this.#within({ x, z, w: r * 2, d: r * 2 }, (k) => {
      const [dx, dz] = [this.xOf(k % this.cols) - x, this.zOf(Math.floor(k / this.cols)) - z];
      if (dx * dx + dz * dz < r * r) each(k);
    });
  }

  /** The squares a strip lies over, with one to spare all round, and none past a patch. */
  #over(
    at: { x: number; z: number },
    sin: number,
    cos: number,
    half: number,
    from: number,
    to: number,
    { i0, i1, j0, j1 }: Patch,
  ): Patch {
    const [mid, long] = [(from + to) / 2, (to - from) / 2];
    const [w, d] = [
      Math.abs(cos) * half + Math.abs(sin) * long,
      Math.abs(sin) * half + Math.abs(cos) * long,
    ];
    const ci = (at.x + sin * mid) / this.cell + (this.cols - 1) / 2;
    const cj = (at.z - cos * mid - this.midZ) / this.cell + (this.rows - 1) / 2;
    return {
      i0: Math.max(i0, Math.floor(ci - w / this.cell) - 1),
      i1: Math.min(i1, Math.ceil(ci + w / this.cell) + 1),
      j0: Math.max(j0, Math.floor(cj - d / this.cell) - 1),
      j1: Math.min(j1, Math.ceil(cj + d / this.cell) + 1),
    };
  }

  /**
   * What could be in the way anywhere in a strip: the houses and hedges near enough, or null for none, and whether
   * there's a fence, a tree or the snowman. Mostly it's neither, even right along a wall, and then nothing needs checking.
   */
  #inWay(
    at: { x: number; z: number },
    sin: number,
    cos: number,
    half: number,
    from: number,
    to: number,
    p: Patch,
  ): [thick: readonly Wall[] | null, thin: boolean] {
    if (!this.#byWall(p)) return [null, false];
    const [mid, long] = [(from + to) / 2, (to - from) / 2];
    const [x, z] = [at.x + sin * mid, at.z - cos * mid];
    const [w, d] = [
      Math.abs(cos) * half + Math.abs(sin) * long,
      Math.abs(sin) * half + Math.abs(cos) * long,
    ];
    const thick = this.#thick.filter((wall) => grazes(wall, x, z, w, d));
    const q = this.#over(at, sin, cos, half, from, to, ALL);
    let thin = false;
    for (let j = Math.max(0, q.j0); j <= Math.min(this.rows - 1, q.j1) && !thin; j++)
      for (let i = Math.max(0, q.i0); i <= Math.min(this.cols - 1, q.i1) && !thin; i++)
        thin = this.solid[j * this.cols + i] === BURIED;
    return [thick.length ? thick : null, thin];
  }

  /**
   * Goes over the squares ahead of a blade's edge (or behind it, below 0), as wide as the blade. Nothing on the far side
   * of a wall counts, or of a hedge or a fence. `side` is how far along the edge it is that gets to a square.
   */
  #ahead(
    at: Edge,
    yaw: number,
    w: number,
    from: number,
    to: number,
    each: (k: number, side: number, ahead: number) => void,
  ): Patch {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const { skew = 0 } = at;
    const long = Math.max(-from, to);
    // A turned one runs off to one side as it goes.
    const half = w / 2 + long * Math.abs(skew);
    const p = this.#patch(at.x, at.z, Math.hypot(half, long) + this.cell);
    // It's a long, thin strip, and they ask about dozens of them a tick, so only the squares it lies over are looked at.
    const [near, far] = [Math.min(from, 0), Math.max(to, 0)];
    const { i0, i1, j0, j1 } = this.#over(at, sin, cos, half, from, to, p);
    const [thick, thin] = this.#inWay(at, sin, cos, half, near, far, p);
    const open = (x0: number, z0: number, x1: number, z1: number): boolean =>
      !(thick && between(thick, x0, z0, x1, z1)) && (!thin || this.#clear(x0, z0, x1, z1));
    const walled = thick !== null || thin;
    for (let j = j0; j <= j1; j++) {
      const z = this.zOf(j);
      const dz = z - at.z;
      for (let i = i0; i <= i1; i++) {
        const k = j * this.cols + i;
        if (this.solid[k]) continue;
        const x = this.xOf(i);
        const dx = x - at.x;
        const ahead = dx * sin - dz * cos;
        const side = dx * cos + dz * sin + ahead * skew;
        if (Math.abs(side) > w / 2 || ahead <= from || ahead > to) continue;
        if (walled) {
          // Out along the blade, and then on from there the way it goes.
          const [bx, bz] = [at.x + cos * side, at.z + sin * side];
          if (!open(at.x, at.z, bx, bz) || !open(bx, bz, x, z)) continue;
        }
        each(k, side, ahead);
      }
    }
    return p;
  }

  /**
   * An upright blade shoves everything just behind its edge out in front of it, where it piles up and
   * slumps by itself, but not back through the blade. `lean` is how far ahead it comes to rest, `roll`
   * how much a tall pile works its way out to the sides, and `crest` how high it stands before what's
   * on top tumbles down the front. The pile gets squeezed as it's shoved `went` further (m): `firm` says
   * how fast, how far that reaches ahead of the blade, and how packed it can get. Returns how much it
   * moved (m³). Turned to one side, the pile slides along the blade that way and off the end: all of it that isn't held
   * there (`slides`, 0 to 1) goes straight out from the blade, and the rest goes on with it.
   */
  doze(
    at: Edge,
    yaw: number,
    w: number,
    thick: number,
    lean: number,
    roll: number,
    crest: number,
    wall: { wide: number; pack: number; churn: number },
    went: number,
    firm: { perM: number; reachM: number; most: number; evens: number },
    next: () => number,
    slides = 0,
  ): number {
    const over = (at.skew ?? 0) * (1 - slides);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const { byAdd } = this.#snow.churn;
    const load: [number, number, number, number, number, number, number][] = [];
    let moved = 0;
    let furthest = lean;
    this.#ahead(at, yaw, w, -thick, 0, (k, side) => {
      this.#hold(k, BEHIND);
      const has = this.amount[k] as number;
      if (has <= 0) return;
      this.amount[k] = 0;
      moved += has;
      let ahead = this.cell + lean * next();
      const top = crest * (0.85 + 0.3 * next());
      const { x, z } = at;
      const deep = (on: number): number => {
        const to = side - on * over;
        return this.depthAt(x + cos * to + sin * on, z + sin * to - cos * on);
      };
      while (ahead < TUMBLE_M && deep(ahead) > top) ahead += this.cell;
      furthest = Math.max(furthest, ahead);
      const packed = this.pack[k] as number;
      load.push([k, side, ahead, has, this.wet[k] as number, this.broken[k] as number, packed]);
      this.pack[k] = 0;
    });
    this.#ahead(at, yaw, w, 0, this.cell * 1.5, (k) => {
      this.#hold(k, IN_FRONT);
    });
    this.shovedM = moved > 0 ? furthest : 0;
    if (moved <= 0) return 0;
    const thin = this.#byThin(this.#patch(at.x, at.z, furthest + w));
    for (const [k, side, ahead, has, wet, broken, packed] of load) {
      const on = side - ahead * over;
      const x = at.x + cos * on + sin * ahead;
      const z = at.z + sin * on - cos * ahead;
      // Against a tall pile, more of it squeezes out toward the ends of the blade.
      const high = Math.min(1, this.depthAt(x, z) / 0.45);
      const out = on + (side / (w / 2)) * roll * high * (1 - packed) * next();
      const to = { x: at.x + cos * out + sin * ahead, z: at.z + sin * out - cos * ahead };
      const by = { x: at.x + cos * side, z: at.z + sin * side };
      // Jammed into a corner there's nowhere for it to spread to, and it doesn't go up the wall like a curtain.
      const most = crest * JAMMED;
      const open = !thin || this.#clear(by.x, by.z, to.x, to.z);
      if (open && this.#drop(to.x, to.z, has, byAdd, wet, broken, packed, packed, most)) continue;
      // Nowhere for it to go, up against a wall: it stays where it was.
      this.amount[k] = (this.amount[k] as number) + has;
      this.pack[k] = packed;
      moved -= has;
    }
    if (went > 0) this.#squeeze(at, yaw, w, went, firm);
    // The ends of the blade smooth the walls on either side as they go by, so the lane stays open.
    this.#ahead(at, yaw, w + wall.wide * 2, -thick - this.cell, this.cell, (k, side) => {
      if (Math.abs(side) <= w / 2) return;
      this.pack[k] = Math.max(this.pack[k] as number, wall.pack);
      this.churn[k] = Math.min(this.churn[k] as number, wall.churn);
    });
    // Only the strip from behind the blade to as far as any of it tumbled needs to settle.
    const by = w / 2 + roll + this.cell * 2;
    const off = -furthest * over;
    const tip = {
      x: at.x + cos * off + sin * furthest,
      z: at.z + sin * off - cos * furthest,
    };
    this.#touch(
      join(this.#patch(at.x, at.z, Math.max(by, thick)), this.#patch(tip.x, tip.z, by)),
      true,
    );
    // It squeezes the pile a good way further on than that, a hair at a time, which only somebody else's copy of the
    // yard needs to hear about.
    if (went > 0 && this.heard) note(this.heard, this.#patch(at.x, at.z, TUMBLE_M + w), 1);
    return moved * this.cell * this.cell;
  }

  /**
   * A blade pushes everything just behind its edge on along one step. Some of it bunches up ahead of the blade there, and the rest goes off the
   * front, `aheadM` ahead, and comes down on the steps below, or out on the ground past them. Right under a step it lies no higher than
   * that step, so it never slides back up onto one that's clear. Further out it can stand `risesPerM` higher, up to `crestM` deep.
   * Returns how much moved, and how much of that went over the front (m³).
   */
  pushOff(
    at: { x: number; z: number },
    yaw: number,
    w: number,
    thick: number,
    step: { y: number; aheadM: number },
    pile: GameData['tools']['steps']['pile'],
    next: () => number,
  ): { moved: number; over: number } {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const spot = (side: number, ahead: number): { x: number; z: number } => ({
      x: at.x + cos * side + sin * ahead,
      z: at.z + sin * side - cos * ahead,
    });
    const load: [number, number, number][] = [];
    this.#ahead(at, yaw, w + pile.ridgeM * 2, -thick, 0, (k, side) => {
      // Only what's on that step: the one behind it is higher, and off the end of it there's the lawn.
      if (Math.abs((this.ground[k] as number) - step.y) > STEP_UP_M) return;
      const has = this.amount[k] as number;
      // The low ridge a push leaves beside it goes along with the next one, and never has to be gone back for.
      if (
        Math.abs(side) > w / 2 &&
        ((this.churn[k] as number) <= DUG || this.depth(k) > pile.ridgeHighM)
      )
        return;
      this.#hold(k, BEHIND);
      if (has > 0) load.push([k, Math.max(-w / 2, Math.min(w / 2, side)), has]);
    });
    this.#ahead(at, yaw, w, 0, this.cell * 1.5, (k) => {
      this.#hold(k, IN_FRONT);
    });
    if (!load.length) return { moved: 0, over: 0 };
    for (const [k] of load) this.amount[k] = 0;
    // Dry snow runs out flatter, so it can't be heaped up as steeply.
    const rises = pile.risesPerM * Math.min(1, this.#snow.slopeLoose / 0.78);
    let [moved, over, furthest] = [0, 0, 0];
    for (const [k, side, has] of load) {
      const [wet, broken, packed, lumpy] = [this.wet, this.broken, this.pack, this.#lumpy].map(
        (of) => of[k] as number,
      ) as [number, number, number, number];
      this.pack[k] = 0;
      // A tall heap goes over a bit at a time, so it runs out below and doesn't land as a tower.
      const parts = Math.ceil(has / PART_M);
      const each = has / parts;
      for (let n = 0; n < parts; n++) {
        const ahead = this.#restsAt(
          spot(side, 0),
          { x: sin, z: -cos },
          this.cell + pile.leanM * next(),
          {
            ...step,
            ...pile,
            risesPerM: rises,
            ragged: 0.8 + 0.4 * next(),
            more: each / 2,
          },
        );
        // Into one square, and not shared out with the ones beside it, which can be a step lower.
        const at1 = spot(side, ahead);
        const n1 = this.#at(at1.x, at1.z);
        const to =
          n1 < 0 ? at1 : { x: this.xOf(n1 % this.cols), z: this.zOf(Math.floor(n1 / this.cols)) };
        const churn = this.#snow.churn.byAdd;
        if (!this.#drop(to.x, to.z, each, churn, wet, broken, packed * 0.5, lumpy)) {
          this.amount[k] = (this.amount[k] as number) + each;
          this.pack[k] = packed;
          continue;
        }
        moved += each;
        if (ahead > step.aheadM) over += each;
        furthest = Math.max(furthest, ahead);
      }
    }
    const by = w / 2 + this.cell * 2;
    const tip = spot(0, furthest);
    this.#touch(
      join(this.#patch(at.x, at.z, Math.max(by, thick)), this.#patch(tip.x, tip.z, by)),
      true,
    );
    const area = this.cell * this.cell;
    return { moved: moved * area, over: over * area };
  }

  /** How far ahead of a blade some more snow comes to rest, on its way off a step and down the ones below (pushOff). */
  #restsAt(
    edge: { x: number; z: number },
    dir: { x: number; z: number },
    from: number,
    how: GameData['tools']['steps']['pile'] & {
      y: number;
      aheadM: number;
      ragged: number;
      more: number;
    },
  ): number {
    const { cell } = this;
    const { y, aheadM, bunchM, crestM, risesPerM, farM, ragged, more } = how;
    // The front of the last step it has gone over, how high that one is, and how high it is where it has got to.
    let [lip, high, ground] = [aheadM, y, y];
    let ahead = from;
    for (; ahead < aheadM + farM; ahead += cell) {
      const k = this.#at(edge.x + dir.x * ahead, edge.z + dir.z * ahead);
      if (k < 0) break;
      const deep = this.depth(k) + more;
      if (ahead < aheadM + cell * 1.2) {
        if (ahead < aheadM - cell && deep < bunchM * ragged) break;
        continue;
      }
      const now = this.ground[k] as number;
      if (now < ground - STEP_UP_M) [lip, high, ground] = [ahead - cell / 2, ground, now];
      const under = high - now - cell / 2 + (ahead - lip) * risesPerM * ragged;
      if (deep < Math.min(crestM * ragged, under)) break;
    }
    return ahead;
  }

  /**
   * A scoop that's reached the back of a step takes along the low ridges beside it, `back` behind its edge, so there's no
   * going back for them. Returns how much that was (m³).
   */
  scraps(at: { x: number; z: number }, yaw: number, w: number, back: number, y: number): number {
    const { ridgeM, ridgeHighM } = this.#data.tools.steps.pile;
    let sum = 0;
    const p = this.#ahead(at, yaw, w + ridgeM * 2, -back, this.cell * 1.5, (k) => {
      if (Math.abs((this.ground[k] as number) - y) > STEP_UP_M || (this.churn[k] as number) <= DUG)
        return;
      if (this.depth(k) > ridgeHighM) return;
      sum += this.amount[k] as number;
      this.amount[k] = 0;
    });
    if (sum > 0) this.#touch(p, true);
    return sum * this.cell * this.cell;
  }

  /**
   * The squares of the pile a blade is pushing on, row by row, and how far ahead of it each one is (m). The
   * scraps and ridges further up a cleared walk aren't part of it, and smoothing those out from here
   * would lay a film of snow down ahead of it.
   */
  #pileAhead(at: Edge, yaw: number, w: number, far: number): [number, number][] {
    const thinM = this.#data.tools.shovels.pusher.push?.firm.thinM ?? 0;
    const near = new Map<number, number>();
    const next: number[] = [];
    this.#ahead(at, yaw, w, 0, far, (k, _, ahead) => {
      if ((this.churn[k] as number) <= DUG || (this.amount[k] as number) < thinM) return;
      near.set(k, ahead);
      if (ahead <= this.cell * 1.5) next.push(k);
    });
    const pile: [number, number][] = [];
    for (let k = next.pop(); k !== undefined; k = next.pop()) {
      const ahead = near.get(k);
      if (ahead === undefined) continue;
      near.delete(k);
      pile.push([k, ahead]);
      next.push(k - 1, k + 1, k - this.cols, k + this.cols);
    }
    return pile.sort((a, b) => a[0] - b[0]);
  }

  /** Whether a square is part of a pile that's stuck, so nothing moves it along. */
  stuckAt(k: number): boolean {
    return this.#claim[k] !== 0;
  }

  /** The squares of the pile ahead of a blade, up to `far` from it, for the view to move along. */
  pile(at: Edge, yaw: number, w: number, far: number): number[] {
    return this.#pileAhead(at, yaw, w + this.cell * 2, far).map(([k]) => k);
  }

  /** The square of a pile that a blade has come up against, or -1 for none. */
  pileAt(at: Edge, yaw: number, w: number): number {
    const [nearest] = this.#pileAhead(at, yaw, w, 0.5).sort((a, b) => a[1] - b[1]);
    return nearest ? nearest[0] : -1;
  }

  /**
   * Squeezed between the blade and the snow ahead, a pile gets denser, most of all by the blade. It
   * rolls over itself as it goes, so whatever sticks up gets rounded off.
   */
  #squeeze(
    at: Edge,
    yaw: number,
    w: number,
    went: number,
    firm: { perM: number; reachM: number; most: number; evens: number },
  ): void {
    const pile = this.#pileAhead(at, yaw, w, TUMBLE_M);
    for (const [k, ahead] of pile) {
      const was = this.pack[k] as number;
      const by = 1 - Math.exp(-went * firm.perM * Math.max(0, 1 - ahead / firm.reachM));
      if (was < firm.most) this.pack[k] = was + (firm.most - was) * by;
      this.#inPile[k] = this.#pressed[k] = 1;
      this.#lumpy[k] = this.pack[k] as number;
    }
    const { packSquash } = this.#snow;
    const share = 0.22 * (1 - Math.exp(-went * firm.evens));
    for (const [k] of pile)
      for (const n of [k + 1, k + this.cols]) {
        if (!this.#inPile[n]) continue;
        const diff = this.#top(k) - this.#top(n);
        const [high, low] = diff > 0 ? [k, n] : [n, k];
        const packed = this.pack[high] as number;
        const has = this.amount[high] as number;
        this.#shift(high, low, Math.min(has, (Math.abs(diff) * share) / (1 - packSquash * packed)));
      }
    for (const [k] of pile) this.#inPile[k] = 0;
  }

  /** Some of one square's snow goes over to the next, as packed, wet and icy as it was. */
  #shift(from: number, to: number, move: number): void {
    const before = this.amount[to] as number;
    this.amount[from] = (this.amount[from] as number) - move;
    this.amount[to] = before + move;
    if (move > 0) this.#mixIn(to, before, move, this.#lumpy[from] as number);
    // Lumps of a packed pile stay packed as they roll down onto looser snow.
    const packed = (this.pack[from] as number) - (this.pack[to] as number);
    if (this.#pressed[from] && packed > 0 && move > 0) {
      this.pack[to] = (this.pack[to] as number) + (packed * move) / (before + move);
      this.#pressed[to] = this.#pressed[to] || this.#pressed[from];
    }
    if (this.icy && move > 0)
      this.#stirIn(to, before, move, this.wet[from] as number, this.broken[from] as number);
  }

  /** What lies in a square is lumpier or looser for some more going in. */
  #mixIn(k: number, before: number, add: number, lumpy: number): void {
    const was = this.#lumpy[k] as number;
    if (was !== lumpy) this.#lumpy[k] = was + ((lumpy - was) * add) / (before + add);
  }

  /** How much of its hold packed snow has: all of it in a pile that was pushed together, and less in a heap of lumps. */
  #stands(pressed: number): number {
    return pressed === TOSSED ? this.#snow.sinks.holds : pressed;
  }

  /** How high the snow lies over an area, on the whole and at the most (m). */
  #lie({ i0, i1, j0, j1 }: Patch): { level: number; high: number } {
    let sum = 0;
    let high = 0;
    let n = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * this.cols + i;
        if (this.solid[k]) continue;
        const top = this.#top(k);
        sum += top;
        high = Math.max(high, top);
        n++;
      }
    return { level: n ? sum / n : 0, high };
  }

  #hold(k: number, where: number): void {
    this.#held[k] = where;
    this.#holding.push(k);
  }

  /**
   * Heaps snow (m³) up just in front of a blade, all along it, up to `lean` ahead of the edge. Returns
   * any there was no room for.
   */
  bunch(
    at: { x: number; z: number },
    yaw: number,
    w: number,
    volume: number,
    lean: number,
    next: () => number,
  ): number {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const { wet, broken, packed } = this.took;
    const n = Math.max(1, Math.round((w * 1.5) / this.cell));
    const each = volume / (this.cell * this.cell) / n;
    const thin = this.#byThin(this.#patch(at.x, at.z, w / 2 + lean + this.cell));
    let left = 0;
    for (let i = 0; i < n; i++) {
      // Thickest in the middle, since the ends spill first.
      const side = (((i + next()) / n - 0.5) * 0.7 + (next() - 0.5) * 0.2) * w;
      const ahead = this.cell * 0.8 + lean * next();
      const x = at.x + cos * side + sin * ahead;
      const z = at.z + sin * side - cos * ahead;
      // Pressed together, it stands steeper than snow that was thrown there.
      const churn = this.#snow.churn.byAdd * 0.4;
      const open = !thin || this.#clear(at.x + cos * side, at.z + sin * side, x, z);
      if (!open || !this.#drop(x, z, each, churn, wet, broken, 0, packed)) left += each;
    }
    this.#touch(this.#patch(at.x, at.z, w / 2 + lean + this.cell * 3), true);
    return left * this.cell * this.cell;
  }

  /** Whether a spot is out by the road, where snow stays on the grid whatever happens to it. */
  #byRoad(z: number): boolean {
    const { z: road, halfM, bank } = this.#data.street;
    return z > road - halfM - bank.offM;
  }

  /** How far a throw can go that way (m), if it's thrown at the road: always somewhere it'll still be seen. */
  reachOver(from: { x: number; z: number }, yaw: number, far: number): number {
    if (!this.#byRoad(from.z - Math.cos(yaw) * far)) return far;
    const [x, z] = [-this.xOf(0) - ROAD_EDGE_M, this.endZ - ROAD_EDGE_M];
    const along = Math.sin(yaw);
    const over = -Math.cos(yaw);
    const side = Math.abs(along) > 1e-6 ? (x - Math.sign(along) * from.x) / Math.abs(along) : far;
    return Math.max(0, Math.min(far, side, over > 1e-6 ? (z - from.z) / over : far));
  }

  /** Whether a spot is off the edge of the grid. */
  #off(x: number, z: number): boolean {
    const half = this.cell / 2;
    return Math.abs(x) > -this.xOf(0) + half || z < this.zOf(0) - half || z > this.endZ + half;
  }

  /**
   * Lays a square's worth of loose snow (m) down between the squares nearest a spot, if any are open.
   * Past the edge of the grid it's off onto the lawns beyond, and gone. On the road it stops at the edge.
   */
  #drop(
    x: number,
    z: number,
    depth: number,
    churn: number,
    wet = 0,
    broken = 0,
    packed = 0,
    lumpy = packed,
    most = Infinity,
  ): boolean {
    if (this.#off(x, z) && !this.#byRoad(z)) return true;
    const fi = Math.min(this.cols - 1.001, Math.max(0, x / this.cell + (this.cols - 1) / 2));
    const fj = Math.min(
      (this.endZ - this.zOf(0)) / this.cell - 0.001,
      Math.max(0, (z - this.midZ) / this.cell + (this.rows - 1) / 2),
    );
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const u = fi - i;
    const v = fj - j;
    const k = j * this.cols + i;
    const into: [number, number][] = [
      [k, (1 - u) * (1 - v)],
      [k + 1, u * (1 - v)],
      [k + this.cols, (1 - u) * v],
      [k + this.cols + 1, u * v],
    ];
    const open = into.filter(([n]) => !this.solid[n] && this.depth(n) <= most);
    const all = open.reduce((sum, [, share]) => sum + share, 0);
    if (all < 1e-6) return false;
    for (const [n, share] of open) {
      const add = (depth * share) / all;
      const before = this.amount[n] as number;
      if (add <= 0) continue;
      this.amount[n] = before + add;
      this.pack[n] = ((this.pack[n] as number) * before + packed * add) / (before + add);
      this.churn[n] = Math.max(this.churn[n] as number, churn);
      this.#mixIn(n, before, add, lumpy);
      if (this.icy) this.#stirIn(n, before, add, wet, broken);
    }
    return true;
  }

  /** Some more goes into a square, and what's there is that much wetter, drier or lumpier for it. */
  #stirIn(k: number, before: number, add: number, wet: number, broken: number): void {
    this.#work();
    const share = add / (before + add);
    this.wet[k] = (this.wet[k] as number) * (1 - share) + wet * share;
    this.broken[k] = (this.broken[k] as number) * (1 - share) + broken * share;
  }

  /**
   * How much snow lies in the space just ahead of a blade (m³), how deep it is where there's room for
   * it, how deep if only what's been moved there counts (m), the same without what the town's plow had left there by this
   * morning (m), and how much of that space there is room in (0 to 1).
   */
  ahead(
    at: Edge,
    yaw: number,
    w: number,
    far: number,
  ): { m3: number; deepM: number; dugM: number; theirsM: number; room: number } {
    let sum = 0;
    let dug = 0;
    let theirs = 0;
    let open = 0;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const near = this.#patch(at.x, at.z, Math.hypot(w / 2, far) + this.cell);
    // What's on the other side of a fence isn't in the way, and there's no room there either.
    this.#ahead(at, yaw, w, 0, far, (k) => {
      const lies = this.amount[k] as number;
      sum += lies;
      if ((this.churn[k] as number) > DUG) {
        dug += lies;
        if (lies > (this.#fell[k] as number) + 0.02) theirs += lies;
      }
      open++;
    });
    const area = this.cell * this.cell;
    // Past the edge of the grid there's always room.
    if (near.i0 === 0 || near.j0 === 0 || near.i1 === this.cols - 1 || near.j1 === this.rows - 1) {
      const off = this.#off(at.x + sin * far, at.z - cos * far);
      if (off) open = Math.max(open, (w * far) / area);
    }
    return {
      m3: sum * area,
      deepM: sum / Math.max(1, open),
      dugM: dug / Math.max(1, open),
      theirsM: theirs / Math.max(1, open),
      room: (open * area) / (w * far),
    };
  }

  /** A blade standing still holds back what's in front of it. */
  brace(at: Edge, yaw: number, w: number, thick: number): void {
    this.#ahead(at, yaw, w, -thick, 0, (k) => {
      this.#hold(k, BEHIND);
    });
    this.#ahead(at, yaw, w, 0, this.cell * 1.5, (k) => {
      this.#hold(k, IN_FRONT);
    });
  }

  /** Marks the pile ahead of a blade, wherever over `overM` of moved snow lies, and returns its squares. */
  claim(at: Edge, yaw: number, w: number, far: number, overM: number, id: number): number[] {
    const cells: number[] = [];
    this.#ahead(at, yaw, w, 0, far, (k) => {
      if ((this.churn[k] as number) <= DUG || (this.amount[k] as number) < overM) return;
      this.#claim[k] = id;
      cells.push(k);
    });
    return cells;
  }

  /** How much of the strip just ahead of a blade belongs to a marked pile (0 to 1). */
  claimed(at: Edge, yaw: number, w: number, far: number): number {
    let all = 0;
    let mine = 0;
    this.#ahead(at, yaw, w, -this.cell, far, (k) => {
      all++;
      if (this.#claim[k]) mine++;
    });
    return all ? mine / all : 0;
  }

  /**
   * The part of a stuck pile that's right in front of a blade, up to `far` ahead of it: its `piece`, all of
   * what stands `tall` or more that hangs together with that, and `all`, that and the low snow round it that
   * is nearer to it than to the rest of the pile. `whole` is when there is no rest.
   */
  pieceAhead(
    at: Edge,
    yaw: number,
    w: number,
    far: number,
    tall: number,
    id: number,
    cells: readonly number[],
  ): { piece: number[]; all: number[]; whole: boolean } {
    const stands = (k: number): boolean => (this.amount[k] as number) >= tall;
    const near: number[] = [];
    const front: [number, number][] = [];
    this.#ahead(at, yaw, w, -this.cell, far, (k, _, ahead) => {
      if (this.#claim[k] !== id) return;
      near.push(k);
      if (stands(k)) front.push([k, ahead]);
    });
    // Only as far as the first gap right across the blade.
    front.sort((a, b) => a[1] - b[1]);
    const gap = front.findIndex(
      ([, ahead], n) => n > 0 && ahead - (front[n - 1] as [number, number])[1] > this.cell * 1.6,
    );
    const first = (gap < 0 ? front : front.slice(0, gap)).map(([k]) => k);
    /** Every square that's been reached, and whether it goes with the piece in front. */
    const mine = new Map<number, boolean>();
    const spread = (
      from: readonly number[],
      ours: boolean,
      over: (k: number) => boolean,
    ): number[] => {
      const got: number[] = [];
      const next = [...from];
      for (const k of from) mine.set(k, ours);
      for (let k = next.pop(); k !== undefined; k = next.pop()) {
        got.push(k);
        for (const n of [k - 1, k + 1, k - this.cols, k + this.cols]) {
          if (this.#claim[n] !== id || mine.has(n) || !over(n)) continue;
          mine.set(n, ours);
          next.push(n);
        }
      }
      return got;
    };
    const piece = spread(first, true, stands);
    // Out from everything that stands, a square at a time, the low snow goes with whichever gets there first.
    let edge = cells.filter((k) => {
      if (this.#claim[k] === id && stands(k) && !mine.has(k)) mine.set(k, false);
      return mine.has(k);
    });
    const whole = edge.length === piece.length;
    while (edge.length) {
      const next: number[] = [];
      for (const k of edge)
        for (const n of [k - 1, k + 1, k - this.cols, k + this.cols]) {
          if (this.#claim[n] !== id || mine.has(n)) continue;
          mine.set(n, mine.get(k) as boolean);
          next.push(n);
        }
      edge = next;
    }
    for (const k of near) if (!mine.has(k)) mine.set(k, true);
    return { piece, all: [...mine].flatMap(([k, ours]) => (ours ? [k] : [])), whole };
  }

  /** Takes a pile's marks off again. */
  unclaim(cells: readonly number[], id: number): void {
    for (const k of cells) if (this.#claim[k] === id) this.#claim[k] = 0;
  }

  /** Pats down the face of a pile, so it holds where a blade left it. */
  pat(at: Edge, yaw: number, w: number, far: number, pack: number, churn: number): void {
    const p = this.#ahead(at, yaw, w * 1.15, -0.05, far, (k) => {
      this.pack[k] = Math.max(this.pack[k] as number, pack);
      this.churn[k] = Math.min(this.churn[k] as number, churn);
    });
    this.#touch(p, true);
  }

  /** How much of some boxes is clear: less snow than `under` metres on them (0 to 1). */
  clearShare(boxes: readonly Omit<Box, 'h'>[], under: number): number {
    return this.measure(boxes, under).clear;
  }

  /**
   * How much of some boxes is clear (0 to 1), and all the snow on the rest of them (m³), piles
   * included. Ice counts as `iceAs` times as much snow. The ground under a parked car isn't counted: it
   * was bare before anyone started, and no shovel fits.
   */
  measure(
    boxes: readonly Omit<Box, 'h'>[],
    under: number,
    iceAs = 0,
  ): { clear: number; left: number } {
    let all = 0;
    let clear = 0;
    let left = 0;
    boxes.forEach((box, n) => {
      const before = boxes.slice(0, n);
      this.#within(box, (k) => {
        if (this.roofed[k]) return;
        // Where two of them meet, a square counts once.
        if (before.length) {
          const x = this.xOf(k % this.cols);
          const z = this.zOf(Math.floor(k / this.cols));
          if (before.some((b) => distToBox(b, x, z) === 0)) return;
        }
        all++;
        if (this.depth(k) < (this.#cool(k) ? this.#data.ice.clearM : under) && !this.ice[k])
          clear++;
        else left += (this.amount[k] as number) + (this.ice[k] as number) * iceAs;
      });
    });
    return { clear: all ? clear / all : 1, left: left * this.cell ** 2 };
  }

  /** Slush or broken ice, which shows up on concrete however thin it lies. */
  #cool(k: number): boolean {
    return this.icy && (this.wet[k] as number) + (this.broken[k] as number) > 0.25;
  }

  /** Takes all the snow off a box. Returns how much there was (m³). */
  wipe(box: { x: number; z: number; w: number; d: number }): number {
    let sum = 0;
    this.#within(box, (k) => {
      sum += this.amount[k] as number;
      this.amount[k] = this.ice[k] = 0;
    });
    if (sum > 0) this.#touch(this.#patch(box.x, box.z, Math.hypot(box.w, box.d) / 2), true);
    return sum * this.cell * this.cell;
  }

  #within(box: { x: number; z: number; w: number; d: number }, each: (k: number) => void): void {
    const at = (v: number, n: number): number => v / this.cell + (n - 1) / 2;
    const { midZ } = this;
    const i0 = Math.max(0, Math.ceil(at(box.x - box.w / 2, this.cols)));
    const i1 = Math.min(this.cols - 1, Math.floor(at(box.x + box.w / 2, this.cols)));
    const j0 = Math.max(0, Math.ceil(at(box.z - midZ - box.d / 2, this.rows)));
    const j1 = Math.min(this.rows - 1, Math.floor(at(box.z - midZ + box.d / 2, this.rows)));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * this.cols + i;
        if (!this.solid[k]) each(k);
      }
    }
  }

  /** Whether a spot is past the edge of the grid, with no square of its own. */
  past(x: number, z: number): boolean {
    return this.#at(x, z) < 0;
  }

  /** Is this spot under a building or the car, or off the edge? */
  blocked(x: number, z: number): boolean {
    const k = this.#at(x, z);
    return k < 0 || this.solid[k] !== 0;
  }

  /**
   * A blade's edge slides from one spot to the next, `w` wide, and takes everything above `floor`.
   * Going over the same spot twice takes nothing more. Returns the snow taken (m³), `most` at the most.
   * With `breaks`, snow that's packed solid comes away in lumps.
   */
  shave(
    from: { x: number; z: number },
    to: { x: number; z: number },
    yaw: number,
    w: number,
    floor: number,
    most: number,
    breaks = true,
  ): number {
    const { packSquash, churn } = this.#snow;
    const edge = this.#data.tools.edgeM;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const mx = (from.x + to.x) / 2;
    const mz = (from.z + to.z) / 2;
    const half = Math.abs((to.x - from.x) * sin - (to.z - from.z) * cos) / 2 + this.cell * 0.55;
    const p = this.#patch(mx, mz, Math.hypot(half, w / 2 + edge));
    p.j1 = Math.min(p.j1, this.#end);
    const walled = this.#byWall(p);
    const area = this.cell * this.cell;
    const take = (k: number, i: number, j: number): number => {
      // Snow lying on the next step up is out of its way.
      if (this.solid[k] || (this.ground[k] as number) > floor + STEP_UP_M) return 0;
      const dx = this.xOf(i) - mx;
      const dz = this.zOf(j) - mz;
      if (Math.abs(dx * sin - dz * cos) > half) return 0;
      const out = (Math.abs(dx * cos + dz * sin) - (w / 2 - edge)) / (2 * edge);
      if (out >= 1) return 0;
      // Nor does it reach through a fence, or round behind a hedge.
      if (walled && !this.sees(mx, mz, mx + dx, mz + dz)) return 0;
      // The blade's sides turn up a little, so the cut has steep walls and a flat floor.
      const low = Math.max(this.ground[k] as number, floor) + (out > 0 ? out * out * 0.3 : 0);
      const over = this.surface(k) - low;
      if (over <= 0) return 0;
      return Math.min(this.amount[k] as number, over / (1 - packSquash * (this.pack[k] as number)));
    };
    let want = 0;
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) want += take(j * this.cols + i, i, j);
    }
    want *= area;
    if (want <= 1e-9) return 0;
    const share = Math.min(1, most / want);
    let wet = 0;
    let broken = 0;
    let across = 0;
    let firm = 0;
    let packed = 0;
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) {
        const k = j * this.cols + i;
        const t = take(k, i, j) * share;
        if (t <= 0) continue;
        this.amount[k] = (this.amount[k] as number) - t;
        wet += t * (this.wet[k] as number);
        broken += t * (this.broken[k] as number);
        across += t * ((this.xOf(i) - mx) * cos + (this.zOf(j) - mz) * sin);
        if (this.#pressed[k]) firm += t;
        packed += t * (this.#lumpy[k] as number);
        this.churn[k] = Math.max(this.churn[k] as number, churn.byShave);
      }
    }
    const each = area / (want * share);
    const side = Math.max(-1, Math.min(1, (across * each) / (w / 2)));
    this.took = {
      wet: wet * each,
      broken: broken * each,
      side,
      firm: firm * each,
      packed: packed * each,
    };
    this.#touch(p, true);
    if (firm > 0 && breaks) this.#loosen(p, { x: to.x, z: to.z }, floor);
    return want * share;
  }

  /**
   * Which block of a packed pile a square breaks off with: they're about `blockM` across, and none of them
   * square.
   */
  #blockOf(k: number): number {
    const wide = this.#snow.crumble.blockM / this.cell;
    const i = (k % this.cols) / wide;
    const j = Math.floor(k / this.cols) / wide;
    let near = Infinity;
    let block = 0;
    for (let q = 0; q < 9; q++) {
      const [a, b] = [Math.floor(i) + (q % 3) - 1, Math.floor(j) + Math.floor(q / 3) - 1];
      const n = (b + 1) * BLOCKS + a + 1;
      const d = (a + chance(n) - i) ** 2 + (b + chance(n + 0.5) - j) ** 2;
      if (d < near) [near, block] = [d, n];
    }
    return block;
  }

  /** A scoop out of a packed pile leaves its rim standing over the hole. Bits of it are about to let go. */
  #loosen(cut: Patch, hole: { x: number; z: number }, floor: number): void {
    const { rimM, standM, share, waitS } = this.#snow.crumble;
    const p = clampPatch(wider(cut, Math.round(rimM / this.cell)), this.cols, this.rows);
    for (let j = p.j0; j <= p.j1; j++)
      for (let i = p.i0; i <= p.i1; i++) {
        const k = j * this.cols + i;
        if (!this.#pressed[k] || this.#top(k) - floor < standM) continue;
        const block = this.#blockOf(k);
        const going = this.#loosened.get(block);
        if (going) {
          going.squares.add(k);
          continue;
        }
        // Some of them hold, so what's left of the rim is ragged.
        if (chance(block + 0.25) > share) continue;
        const wait = waitS[0] + (waitS[1] - waitS[0]) * chance(block + 0.75);
        const ticks = Math.ceil(wait / this.#data.timing.tickS);
        this.#loosened.set(block, { ticks, squares: new Set([k]), hole });
      }
  }

  /** The blocks whose time has come lose their hold, and slide into the hole. */
  #crumble(): void {
    this.crumbled = [];
    for (const [block, going] of this.#loosened) {
      if (--going.ticks > 0) continue;
      this.#loosened.delete(block);
      const at = { x: 0, y: 0, z: 0 };
      let n = 0;
      let amount = 0;
      for (const k of going.squares) {
        if (!this.#pressed[k]) continue;
        this.#pressed[k] = 0;
        this.churn[k] = 1;
        const i = k % this.cols;
        at.x += this.xOf(i);
        at.z += this.zOf((k - i) / this.cols);
        at.y = Math.max(at.y, this.surface(k));
        amount += this.amount[k] as number;
        n++;
      }
      if (!n) continue;
      Object.assign(at, { x: at.x / n, z: at.z / n });
      const { hole } = going;
      const far = Math.hypot(hole.x - at.x, hole.z - at.z) || 1;
      const dir = { x: (hole.x - at.x) / far, z: (hole.z - at.z) / far };
      this.crumbled.push({ ...at, dir, volume: amount * this.cell * this.cell });
      this.#touch(this.#patch(at.x, at.z, this.#snow.crumble.blockM), true);
    }
  }

  /**
   * Drops snow (m³) as a mound about `spread` wide. All of it lands somewhere that isn't solid. Snow
   * that sticks together lands in lumps, so the mound is knobbly.
   *
   * Broken ice and snow that was `packed` (0 to 1) come down in lumps too, and heavy ones. They stay as
   * dense as they were and squash the loose snow they land on, so they sink into it instead of
   * standing on top. The amounts still add up: it's all in how far down it's packed.
   */
  add(x: number, z: number, spread: number, volume: number, broken = 0, packed = 0): void {
    const { sinks } = this.#snow;
    const heavy = Math.min(1, broken + packed);
    const weighs = packed + sinks.iceTimes * broken;
    const p = this.#patch(x, z, spread * 2);
    p.j1 = Math.min(p.j1, this.#end);
    if (this.#off(x, z)) return;
    const within = this.solid[this.#at(x, z)] === BURIED;
    const thin = !within && this.#byThin(p);
    // Lumps don't stay on top of the ones already there. They roll off into the low spots between, so
    // tossing more on the same place makes one wide heap.
    const rolls = packed * sinks.rolls;
    const { level, high } = rolls ? this.#lie(p) : { level: 0, high: 0 };
    // The more it stands up already, the less of a lump of its own each one makes.
    const own = 1 - packed * Math.min(1, (high - level) * sinks.rolls * 0.5);
    const lumps = Math.max(this.#storm.toss.lumps, sinks.lumps * heavy) * own;
    const weight = (i: number, j: number): number => {
      const k = j * this.cols + i;
      if (this.solid[k] || this.roofed[k]) return 0;
      const px = this.xOf(i);
      const pz = this.zOf(j);
      if (thin && !this.#clear(x, z, px, pz)) return 0;
      const d2 = (px - x) ** 2 + (pz - z) ** 2;
      const lump = lumps > 0 ? Math.max(0, 1 + lumps * this.#bumps.at(px * 8.5, pz * 8.5)) : 1;
      const up = rolls ? Math.max(0, this.#top(k) - level) : 0;
      return Math.exp(-d2 / (spread * spread) - up * rolls) * lump;
    };
    // Each square's share of it.
    let sum = 0;
    const shares: number[] = [];
    for (let j = p.j0; j <= p.j1; j++)
      for (let i = p.i0; i <= p.i1; i++) {
        const share = weight(i, j);
        shares.push(share);
        sum += share;
      }
    if (sum <= 1e-6) return;
    const each = volume / (this.cell * this.cell) / sum;
    const { byAdd } = this.#snow.churn;
    let n = 0;
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) {
        const add = (shares[n++] as number) * each;
        if (add <= 0) continue;
        const k = j * this.cols + i;
        const before = this.amount[k] as number;
        this.amount[k] = before + add;
        // Fresh snow on packed snow is loose again.
        const pack = ((this.pack[k] as number) * before + heavy * add) / (before + add);
        const down = 1 - Math.exp(-sinks.perM * add * weighs);
        this.pack[k] = pack + Math.max(0, sinks.most - pack) * down;
        this.#mixIn(k, before, add, packed);
        // It goes on holding together, as it did in the pile it came from.
        if (packed > 0 && this.pack[k] > PACKED) this.#pressed[k] = this.#pressed[k] || TOSSED;
        this.churn[k] = Math.max(this.churn[k] as number, byAdd * Math.min(1, add * 50));
        if (this.icy) this.#stirIn(k, before, add, 0, broken);
      }
    }
    this.#touch(p, true);
  }

  /** The nearest spot to this one where snow can lie, a little clear of the edge, or null if there's none within `far`. */
  openNear(x: number, z: number, far: number): { x: number; z: number } | null {
    const p = this.#patch(x, z, far);
    let best: { x: number; z: number } | null = null;
    let near = far;
    for (let j = p.j0; j <= Math.min(p.j1, this.#end); j++)
      for (let i = p.i0; i <= p.i1; i++) {
        const k = j * this.cols + i;
        if (this.solid[k] || this.roofed[k]) continue;
        const at = { x: this.xOf(i), z: this.zOf(j) };
        const d = Math.hypot(at.x - x, at.z - z);
        if (d >= near) continue;
        near = d;
        best = at;
      }
    if (!best || near < 1e-6) return best;
    const out = 0.15 / near;
    const [ox, oz] = [best.x + (best.x - x) * out, best.z + (best.z - z) * out];
    return this.blocked(ox, oz) ? best : { x: ox, z: oz };
  }

  /** The nearest bare ice to a spot, or null if there's none within `far`. */
  iceNear(x: number, z: number, far: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let near = far;
    for (const k of this.#cold) {
      if ((this.ice[k] as number) <= 0 || (this.amount[k] as number) > 0.03) continue;
      const at = { x: this.xOf(k % this.cols), z: this.zOf(Math.floor(k / this.cols)) };
      const d = Math.hypot(at.x - x, at.z - z);
      if (d >= near) continue;
      near = d;
      best = at;
    }
    return best;
  }

  /**
   * Breaks up every plate of ice with its middle in reach, and any that are cracked a little further
   * out. Returns how much ice that was (m³).
   */
  crack(x: number, z: number, r: number): number {
    const { givesAt, moreM } = this.#data.ice.cracks;
    const hit = new Set<number>();
    this.plates.forEach((p, n) => {
      const reach = (this.loose[n] as number) >= givesAt ? r + moreM : r;
      if (Math.hypot(p.x - x, p.z - z) < reach) hit.add(n);
    });
    // Always the one right under the edge.
    const under = this.#plate[this.#at(x, z)] ?? -1;
    if (under >= 0) hit.add(under);
    return this.#breakUp(hit);
  }

  /** Whole plates come loose and lie there in pieces. Returns how much ice that was (m³). */
  #breakUp(plates: Iterable<number>): number {
    let sum = 0;
    for (const n of plates) {
      const cells = this.#cells[n] ?? [];
      for (const k of cells) {
        const has = this.ice[k] as number;
        if (has <= 0) continue;
        this.#stirIn(k, this.amount[k] as number, has, 0, 1);
        this.amount[k] = (this.amount[k] as number) + has;
        this.ice[k] = 0;
        this.pack[k] = 0;
        this.churn[k] = 0.4;
        sum += has;
      }
      this.#show(cells);
    }
    return sum * this.cell * this.cell;
  }

  /**
   * Cracks run out from a spot into the ice round it, `by` as much looser right beside it (0 to 1).
   * Whatever that shakes right off comes loose. Returns how many plates it got to, and the ice it broke
   * up (m³).
   */
  jar(x: number, z: number, by: number): { plates: number; volume: number } {
    const { reachM } = this.#data.ice.cracks;
    const off = new Set<number>();
    let plates = 0;
    this.#cells.forEach((cells, n) => {
      let near = Infinity;
      for (const k of cells) {
        if ((this.ice[k] as number) <= 0) continue;
        const [px, pz] = [this.xOf(k % this.cols), this.zOf(Math.floor(k / this.cols))];
        near = Math.min(near, Math.hypot(px - x, pz - z));
      }
      if (near > reachM) return;
      plates++;
      const now = (this.loose[n] as number) + by * (1 - (0.5 * near) / reachM);
      this.loose[n] = Math.min(1, now);
      if (now >= 1) off.add(n);
      this.#show(cells);
    });
    return { plates, volume: this.#breakUp(off) };
  }

  /** How cracked the ice in a square is (0 to 1). */
  cracked(k: number): number {
    return (this.ice[k] as number) > 0 ? (this.loose[this.#plate[k] as number] as number) : 0;
  }

  /** The plates of a slab that would come up together: some of them, and what's behind those. */
  slab(
    front: readonly number[],
    at: { x: number; z: number },
    yaw: number,
    w: number,
    deepM: number,
  ): number[] {
    const { needs } = this.#data.ice.salt;
    const all = new Set(front);
    this.#ahead(at, yaw, w * 0.8, 0, deepM - this.cell * 2, (k) => {
      if ((this.ice[k] as number) > 0 && (this.amount[k] as number) <= needs)
        all.add(this.#plate[k] as number);
    });
    return [...all];
  }

  /** The plates of bare ice a blade's front edge is up against, with none of it under the blade. */
  against(at: { x: number; z: number }, yaw: number, w: number): number[] {
    const { needs } = this.#data.ice.salt;
    const back = this.cell * 1.1;
    const found = new Set<number>();
    this.#ahead(at, yaw, w, -this.cell * 0.5, this.cell * 1.3, (k) => {
      if ((this.ice[k] as number) <= 0 || (this.amount[k] as number) > needs) return;
      const x = this.xOf(k % this.cols) - Math.sin(yaw) * back;
      const z = this.zOf(Math.floor(k / this.cols)) + Math.cos(yaw) * back;
      const behind = this.#at(x, z);
      if (behind >= 0 && (this.ice[behind] as number) > 0) return;
      found.add(this.#plate[k] as number);
    });
    return [...found];
  }

  /**
   * How some plates are held, taken together: the share of their sides with nothing there any more (0
   * to 1; where the ice ran out by itself doesn't count), how much ground they cover (m²), how thick
   * they are (m), and how loose already (0 to 1).
   */
  holding(plates: readonly number[]): { open: number; m2: number; thickM: number; loose: number } {
    const mine = new Set(plates);
    let [open, stuck, n, ice, loose] = [0, 0, 0, 0, 0];
    for (const id of plates) {
      loose += (this.loose[id] as number) / plates.length;
      for (const k of this.#cells[id] ?? []) {
        if ((this.ice[k] as number) <= 0) continue;
        n++;
        ice += this.ice[k] as number;
        for (const by of [k - 1, k + 1, k - this.cols, k + this.cols]) {
          if ((this.ice[by] as number) > 0) {
            if (!mine.has(this.#plate[by] as number)) stuck++;
          } else if (this.iced[by]) open++;
        }
      }
    }
    return {
      open: open + stuck ? open / (open + stuck) : 0,
      m2: n * this.cell ** 2,
      thickM: ice / Math.max(1, n),
      loose,
    };
  }

  /** Works some plates looser, by this much (0 to 1), and lifts the edge of them nearest a blade. */
  workLoose(
    plates: readonly number[],
    by: number,
    at: { x: number; z: number },
    yaw: number,
    liftM: number,
  ): void {
    this.lower();
    this.#work();
    for (const id of plates) {
      const now = Math.min(1, (this.loose[id] as number) + by);
      this.loose[id] = now;
      for (const k of this.#cells[id] ?? []) {
        if ((this.ice[k] as number) <= 0) continue;
        const dx = this.xOf(k % this.cols) - at.x;
        const dz = this.zOf(Math.floor(k / this.cols)) - at.z;
        const ahead = Math.max(0, dx * Math.sin(yaw) - dz * Math.cos(yaw));
        this.lift[k] = liftM * now * Math.max(0.1, 1 - ahead / (this.#data.ice.pry.slabM * 1.2));
        this.#lifted.push(k);
      }
    }
    this.#show(this.#lifted);
  }

  /** Lets go of ice a blade was lifting. */
  lower(): void {
    for (const k of this.#lifted) this.lift[k] = 0;
    this.#show(this.#lifted);
    this.#lifted = [];
  }

  /** Takes some plates off the ground altogether, with whatever lay on them. Returns both (m³). */
  takeUp(plates: readonly number[]): { ice: number; snow: number } {
    let ice = 0;
    let snow = 0;
    this.lower();
    for (const id of plates) {
      const cells = this.#cells[id] ?? [];
      for (const k of cells) {
        if ((this.ice[k] as number) <= 0) continue;
        ice += this.ice[k] as number;
        snow += this.amount[k] as number;
        this.ice[k] = this.amount[k] = this.salt[k] = 0;
      }
      this.#show(cells);
    }
    const area = this.cell * this.cell;
    return { ice: ice * area, snow: snow * area };
  }

  /** Whether there's ice right under a spot. */
  onIce(x: number, z: number): boolean {
    return this.iceAt(x, z) > 0;
  }

  /** How thick the ice is at a spot (m). */
  iceAt(x: number, z: number): number {
    const k = this.#at(x, z);
    return k < 0 ? 0 : (this.ice[k] as number);
  }

  /** Whether a blade sliding over ice has a hole, or something to scoop up, within `far` ahead of it. */
  worthIt(at: { x: number; z: number }, yaw: number, w: number, far: number): boolean {
    let holes = 0;
    let crumbs = 0;
    this.#ahead(at, yaw, w, 0, far, (k) => {
      if ((this.amount[k] as number) > 0.01) crumbs++;
      if (this.iced[k] && (this.ice[k] as number) <= 0) holes++;
    });
    return holes > 4 || crumbs > 2;
  }

  /** Has the squares in a list drawn again, and lets what's on them slide if it should. */
  #show(squares: readonly number[], slides = false): void {
    if (!squares.length) return;
    const p = { i0: this.cols, i1: 0, j0: this.rows, j1: 0 };
    for (const k of squares) {
      const i = k % this.cols;
      const j = (k - i) / this.cols;
      p.i0 = Math.min(p.i0, i - 1);
      p.i1 = Math.max(p.i1, i + 1);
      p.j0 = Math.min(p.j0, j - 1);
      p.j1 = Math.max(p.j1, j + 1);
    }
    this.#touch(clampPatch(p, this.cols, this.rows), slides);
  }

  /** Chips a little off the top of the ice, and leaves the chips there. Returns how much (m³). */
  chip(x: number, z: number, r: number, takesM: number): number {
    let sum = 0;
    for (const k of this.#cold) {
      const has = this.ice[k] as number;
      if (has <= 0) continue;
      const d = Math.hypot(this.xOf(k % this.cols) - x, this.zOf(Math.floor(k / this.cols)) - z);
      if (d > r) continue;
      const off = Math.min(has, takesM * (1.15 - 0.4 * (d / r)));
      const left = has - off < 0.003 ? 0 : has - off;
      const chips = has - left;
      this.#stirIn(k, this.amount[k] as number, chips, 0, 1);
      this.amount[k] = (this.amount[k] as number) + chips;
      this.ice[k] = left;
      this.churn[k] = 0.8;
      sum += chips;
    }
    if (sum > 0) this.#touch(this.#patch(x, z, r + this.cell), false);
    return sum * this.cell * this.cell;
  }

  /**
   * Shakes salt over a spot. It gets through to ice under no more than `needs` of snow (m), and works on
   * the snow itself anywhere else. Returns the shares of it that landed on each.
   */
  scatter(
    x: number,
    z: number,
    r: number,
    much: number,
    needs: number,
  ): { ice: number; snow: number } {
    if (!this.icy) return { ice: 0, snow: 0 };
    this.#work();
    const { most } = this.#data.ice.onSnow;
    let all = 0;
    let ice = 0;
    let snow = 0;
    const p = this.#patch(x, z, r);
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) {
        const k = j * this.cols + i;
        const d = Math.hypot(this.xOf(i) - x, this.zOf(j) - z);
        if (d > r) continue;
        all++;
        const lies = this.amount[k] as number;
        const through = lies <= needs && ((this.ice[k] as number) > 0 || this.#cool(k));
        if (this.solid[k] || (!through && lies < 0.002)) continue;
        if (through) ice++;
        else snow++;
        // Ice only holds so much. In snow it sinks in, and there's room for more.
        const cap = (this.ice[k] as number) > 0 && through ? 1 : most;
        const on = this.salt[k] as number;
        this.salt[k] = Math.max(on, Math.min(cap, on + much * (1 - (d / r) ** 2)));
        if (this.#isSalted[k]) continue;
        this.#isSalted[k] = 1;
        this.#salted.push(k);
      }
    }
    if (ice + snow) this.#touch(p, false);
    return { ice: all ? ice / all : 0, snow: all ? snow / all : 0 };
  }

  /**
   * A moment of salt at work. Ice turns to slush where it's salted, and so does broken ice. Snow goes
   * grey and sinks. Returns how the patch stands: ice left, ice you can see, and slush, each as a share
   * of the squares it began with.
   */
  melt(dt: number): { left: number; shown: number; slush: number } {
    const { melt, slush, salt } = this.#data.ice;
    // Slush lies flat, but a wall of snow that's going soft can slide.
    if (this.melts) this.#show(this.#salted, true);
    this.#salted = this.#salted.filter((k) => {
      if (!this.melts) return true;
      const on = this.salt[k] as number;
      const ice = this.ice[k] as number;
      const lies = this.amount[k] as number;
      if (on <= 0.01 || (ice <= 0 && lies <= 0)) {
        this.salt[k] = this.#isSalted[k] = 0;
        return false;
      }
      if (ice > 0 && lies <= salt.needs) {
        const off = Math.min(ice, melt.mPerS * dt * Math.min(1, 0.25 + on));
        this.#stirIn(k, lies, off, 1, 0);
        this.amount[k] = lies + off;
        this.ice[k] = ice - off < 0.0008 ? 0 : ice - off;
        this.pack[k] = slush.pack;
        this.salt[k] = Math.max(0, on - off * melt.perM);
      } else if ((this.broken[k] as number) > 0.05 && lies < 0.08) {
        // Broken ice goes to slush first.
        const by = (melt.mPerS * dt * Math.min(1, 0.25 + on)) / 0.02;
        const wetter = Math.min(1, (this.wet[k] as number) + by);
        this.wet[k] = wetter;
        this.broken[k] = wetter >= 1 ? 0 : (this.broken[k] as number) * (1 - by);
        this.pack[k] = Math.max(this.pack[k] as number, slush.pack * wetter);
        this.salt[k] = Math.max(0, on - by * 0.02 * 0.6 * melt.perM);
      } else this.#meltSnow(k, on, lies, dt);
      return true;
    });
    let left = 0;
    let shown = 0;
    let wetN = 0;
    for (const k of this.#cold) {
      if ((this.ice[k] as number) > 0) {
        left++;
        if ((this.amount[k] as number) < 0.02) shown++;
      } else if (
        this.iced[k] &&
        (this.wet[k] as number) > 0.5 &&
        (this.amount[k] as number) > 0.004
      )
        wetN++;
    }
    const n = Math.max(1, this.#began);
    return { left: left / n, shown: shown / n, slush: wetN / n };
  }

  /** Salt in snow: it sinks, goes grey, and runs off. What's left of the ice is heavier going. */
  #meltSnow(k: number, on: number, lies: number, dt: number): void {
    const { onSnow, slush } = this.#data.ice;
    const wet = this.wet[k] as number;
    const kgPerM3 = this.iced[k] && wet > 0.9 && lies < 0.04 ? onSnow.slushKg : this.#storm.kgPerM3;
    const kg = lies * kgPerM3;
    const off = Math.min(kg, on / onSnow.perKg, onSnow.kgPerS * on * dt);
    const now = lies - off / kgPerM3;
    this.amount[k] = now < 0.0015 ? 0 : now;
    this.salt[k] = on - off * onSnow.perKg;
    const greyer = Math.min(1, wet + off * onSnow.greys);
    this.wet[k] = greyer;
    this.pack[k] = Math.max(this.pack[k] as number, slush.pack * greyer);
    this.churn[k] = Math.max(this.churn[k] as number, 0.5 * greyer);
  }

  /**
   * Slush lands on snow. The water soaks down into it, so it sinks and goes grey instead of piling up.
   * On bare ground it's a puddle of slush.
   */
  soak(x: number, z: number, spread: number, volume: number, wet: number): void {
    this.#work();
    const { slush } = this.#data.ice;
    const r = spread * slush.soaksM;
    const p = this.#patch(x, z, r * 1.8);
    const cover = (i: number, j: number): number =>
      Math.exp(-((this.xOf(i) - x) ** 2 + (this.zOf(j) - z) ** 2) / (r * r));
    let sum = 0;
    const each = (fn: (k: number, c: number) => void): void => {
      for (let j = p.j0; j <= p.j1; j++)
        for (let i = p.i0; i <= p.i1; i++) {
          const k = j * this.cols + i;
          if (!this.solid[k]) fn(k, cover(i, j));
        }
    };
    each((_, c) => (sum += c));
    if (sum <= 0) return;
    const add = volume / (this.cell * this.cell) / sum;
    each((k, c) => {
      if (c < 0.03) return;
      const lies = this.amount[k] as number;
      const w = Math.min(1, c * 1.5) * Math.min(1, wet * 1.5);
      // Some of the snow melts into it and runs off.
      const now = lies * (1 - slush.eats * w) + add * c;
      this.amount[k] = now;
      this.wet[k] = Math.max(this.wet[k] as number, w);
      this.pack[k] = Math.max(this.pack[k] as number, w);
      this.churn[k] = Math.max(this.churn[k] as number, 0.5 * w);
    });
    this.#touch(p, true);
  }

  /** Presses the snow down, as a boot does. The amount stays the same. */
  press(x: number, z: number, radius: number, pack: number): void {
    const p = this.#patch(x, z, radius * 1.4);
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) {
        const d = Math.hypot(this.xOf(i) - x, this.zOf(j) - z);
        const cover = smooth((radius * 1.4 - d) / (radius * 0.8));
        const k = j * this.cols + i;
        if (cover <= 0 || this.solid[k]) continue;
        this.pack[k] = Math.max(this.pack[k] as number, pack * cover);
        this.churn[k] = Math.max(this.churn[k] as number, 0.35 * cover);
      }
    }
    this.#touch(p, false);
  }

  /** Lets steep, dug-up snow slide a little way down. Call once a tick. */
  settle(): void {
    this.#crumble();
    this.#slump();
    for (const k of this.#holding) this.#held[k] = 0;
    this.#holding = [];
  }

  #slump(): void {
    if (!this.#sliding.any) return;
    const { cols, rows, cell, solid, icy, amount, pack, ground, churn } = this;
    const [slides, grip, pressed] = [this.#slides, this.#grip, this.#pressed];
    let [now, next] = [this.#sliding, this.#spare];
    // Wherever any of it goes on sliding.
    const after = this.#after;
    after.clear();
    const held = this.#holding.length ? this.#held : null;
    const end = this.#end;
    const { settle, slopeFresh, slopeLoose, slopeCrag, slopePacked, packSquash } = this.#snow;
    const { slush } = this.#data.ice;
    // Nothing gentler than this ever slides, so most squares need no more than a look.
    const least = icy ? 0 : Math.min(slopeFresh, slopeLoose * (1 - slopeCrag)) * cell;
    const top = (k: number): number =>
      (ground[k] as number) + (amount[k] as number) * (1 - packSquash * (pack[k] as number));
    const moved = (i: number, j: number, by: number): void => {
      const b = now.of(i, j);
      if (by > (slides[b] as number)) slides[b] = by;
    };
    const slide = (k: number, n: number, i: number, j: number, diff: number): void => {
      // The blade is in the way, and the pile leans on it until it moves off.
      if (held && (held[k] as number) + (held[n] as number) === BEHIND + IN_FRONT) return;
      const high = diff > 0 ? k : n;
      const low = diff > 0 ? n : k;
      const loose = churn[high] as number;
      // Slush won't stand up. It runs out flat.
      const stands = icy ? 1 - slush.runs * (this.wet[high] as number) : 1;
      const hold =
        stands *
        (slopeFresh +
          (slopeLoose * (1 + slopeCrag * (grip[high] as number)) - slopeFresh) * loose +
          // Packed together, it stands steeper.
          slopePacked * this.#stands(pressed[high] as number) * (pack[high] as number) * loose) *
        cell;
      const over = Math.abs(diff) - hold;
      if (over < settle.minM) return;
      const move = Math.min(
        amount[high] as number,
        (over * settle.share) / (1 - packSquash * (pack[high] as number)),
      );
      if (move < settle.minM * 0.1) return;
      this.#shift(high, low, move);
      churn[low] = Math.max(churn[low] as number, loose * 0.96);
      next.round(i, j);
      moved(i, j, move);
      if (n === k + 1) moved(i + 1, j, move);
      else moved(i, j + 1, move);
    };
    // The snow goes on past the edge of the grid as it fell, so a pile there runs down onto it.
    const spill = (k: number, i: number, j: number): void => {
      if (solid[k] || this.#byRoad(this.zOf(j))) return;
      const over = (amount[k] as number) - (this.#fell[k] as number) - slopeLoose * cell;
      if (over < settle.minM) return;
      amount[k] = (amount[k] as number) - over * settle.share;
      next.round(i, j);
      moved(i, j, over * settle.share);
    };
    for (let pass = 0; pass < settle.passes && now.any; pass++) {
      for (const { i0, i1, j0, j1 } of now.patches())
        for (let j = j0; j <= Math.min(j1, end); j++)
          for (let i = i0; i <= i1; i++) {
            const k = j * cols + i;
            if (!solid[k]) {
              const [right, down] = [k + 1, k + cols];
              if (i < cols - 1 && !solid[right]) {
                const diff = top(k) - top(right);
                if (diff > least || diff < -least) slide(k, right, i, j, diff);
              }
              if (j < rows - 1 && !solid[down]) {
                const diff = top(k) - top(down);
                if (diff > least || diff < -least) slide(k, down, i, j, diff);
              }
            }
            if (i === 0 || j === 0 || i === cols - 1 || j === rows - 1) spill(k, i, j);
          }
      // Where nothing slid this time, nothing can next time.
      after.add(next);
      now.clear();
      [now, next] = [next, now];
    }
    now.clear();
    this.#tellSlid(after);
    this.#after = this.#sliding;
    this.#sliding = after;
  }

  /** Says where it slid, once that's enough to see, or it has come to rest there. */
  #tellSlid(still: Blocks): void {
    const [slides, slid, told] = [this.#slides, this.#slid, this.#spare];
    for (let b = 0; b < slid.length; b++) {
      const by = (slid[b] as number) + (slides[b] as number);
      if (by <= 0) continue;
      slides[b] = 0;
      const tell = by > SEEN_M || !still.on[b];
      slid[b] = tell ? 0 : by;
      if (tell) told.set(b);
    }
    for (const p of told.patches()) {
      this.#changed.mark(p);
      if (this.heard) note(this.heard, p, 1);
    }
    told.clear();
  }

  /** Everything about each square that two games sharing a yard have to agree on. */
  get squares(): Record<
    'amount' | 'pack' | 'churn' | 'lumpy' | 'pressed' | 'wet' | 'broken' | 'ice' | 'salt',
    Float32Array | Uint8Array
  > {
    // They're written straight into from here on.
    if (this.icy) this.#work();
    const { amount, pack, churn, wet, broken, ice, salt } = this;
    const [lumpy, pressed] = [this.#lumpy, this.#pressed];
    return { amount, pack, churn, lumpy, pressed, wet, broken, ice, salt };
  }

  /**
   * Snow slides in over the edge from a road, or out onto one: this much of it (m³ as it lies there, less than
   * nothing to take some away), on a small square of the yard's.
   */
  pour(x: number, z: number, sizeM: number, volume: number): void {
    const p = this.#patch(x, z, sizeM / 2);
    p.j1 = Math.min(p.j1, this.#end);
    let there = 0;
    let n = 0;
    const each = (of: (k: number) => void): void => {
      for (let j = p.j0; j <= p.j1; j++)
        for (let i = p.i0; i <= p.i1; i++) {
          const k = j * this.cols + i;
          if (!this.solid[k]) of(k);
        }
    };
    each((k) => {
      there += this.depth(k);
      n++;
    });
    if (!n) return;
    const more = volume / (this.cell * this.cell);
    const left = Math.max(0, 1 + more / Math.max(1e-6, there));
    // It comes in packed, so it stands lower than there is of it.
    const { most } = this.#snow.sinks;
    const add = more / n / (1 - this.#snow.packSquash * most);
    each((k) => {
      const before = this.amount[k] as number;
      if (more <= 0) this.amount[k] = before * left;
      else {
        this.amount[k] = before + add;
        const pack = this.pack[k] as number;
        this.pack[k] = pack + ((most - pack) * add) / (before + add);
        this.#mixIn(k, before, add, 1);
        if (this.pack[k] > PACKED) this.#pressed[k] ||= TOSSED;
      }
      this.churn[k] = Math.max(this.churn[k] as number, this.#snow.churn.byAdd);
    });
    this.#touch(p, true);
  }

  /** The last row that's worked on: all of them, unless the far ones only show what's in another yard. */
  get #end(): number {
    return this.meets ? this.lastRow : this.rows - 1;
  }

  /** Something else changed this, like another player's game. It's drawn again, and any sliding was done there. */
  retouch(p: Patch, slides = false): void {
    this.#changed.mark(p);
    if (slides) this.#sliding.mark(p, 1);
  }

  /** Another player's salt is on this square now, and it has work to do. */
  resalt(k: number): void {
    if (this.#isSalted[k] || (this.salt[k] as number) <= 0) return;
    this.#isSalted[k] = 1;
    this.#salted.push(k);
  }

  /** What has changed since the last call, for the view to redraw. */
  takeChanged(): Patch[] {
    const all = this.#changed.patches();
    this.#changed.clear();
    return all;
  }
}

/** More blocks across than there ever are. */
const BLOCKS = 1024;

/** A number from 0 to 1 that's always the same for the same block. */
const chance = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const areaOf = (p: Patch): number => (p.i1 - p.i0 + 1) * (p.j1 - p.j0 + 1);

function wider(p: Patch, by: number): Patch {
  return { i0: p.i0 - by, i1: p.i1 + by, j0: p.j0 - by, j1: p.j1 + by };
}

/**
 * Adds a patch to a list. It joins one that's there when they meet, or when one bigger patch is less
 * work than two, and otherwise stays apart: salt melting on the walk and snow landing by the car
 * mustn't make all the ground between them count. `edge` is how far round itself each one works.
 */
function note(list: Patch[], patch: Patch, edge: number): void {
  let p = patch;
  for (let n = 0; n < list.length; n++) {
    const q = list[n] as Patch;
    const both = join(p, q);
    const meet =
      p.i0 - q.i1 <= 2 * edge &&
      q.i0 - p.i1 <= 2 * edge &&
      p.j0 - q.j1 <= 2 * edge &&
      q.j0 - p.j1 <= 2 * edge;
    if (!meet && areaOf(wider(both, edge)) > areaOf(wider(p, edge)) + areaOf(wider(q, edge)))
      continue;
    // Bigger now, so it may reach one it was clear of before.
    list.splice(n, 1);
    p = both;
    n = -1;
  }
  list.push(p === patch ? { ...p } : p);
}

const around = (
  x: number,
  z: number,
  w: number,
  d: number,
): { x0: number; x1: number; z0: number; z1: number } => ({
  x0: x - w,
  x1: x + w,
  z0: z - d,
  z1: z + d,
});

function join(a: Patch, b: Patch): Patch {
  return {
    i0: Math.min(a.i0, b.i0),
    i1: Math.max(a.i1, b.i1),
    j0: Math.min(a.j0, b.j0),
    j1: Math.max(a.j1, b.j1),
  };
}

function clampPatch(p: Patch, cols: number, rows: number): Patch {
  return {
    i0: Math.max(0, p.i0),
    i1: Math.min(cols - 1, p.i1),
    j0: Math.max(0, p.j0),
    j1: Math.min(rows - 1, p.j1),
  };
}
