import type { SnowField } from './snowField';
import type { RoadSnow, Whose } from './roadSnow';
import { type Place, type Spot, toTown, toYard } from './town';

/** How far from the blade the snow is kept level along the edge of a yard (m). */
const NEAR_M = 8;
/** A yard with its middle further off than this is out of reach altogether (m). */
const FAR_M = 45;
/** The copies past the first row are only for the light on the snow, so once in this many ticks will do. */
const SELDOM = 4;
/** The edge of the road's snow and a yard's are level when they're this close (m). */
const LEVEL_M = 0.008;
/** Rows past the line that nobody's yard is across from only have to look right at the line itself. */
const MIRRORS = 2;
/** How many rows past the middle of the road each side keeps a copy of, for how it's drawn there. */
const COPIES = 9;
/** A square that has changed by less than this is as good as the same (m). */
const LEAST_M = 1e-4;
/** Less of a change than this in a copy isn't worth drawing again (m). */
const SHOWS_M = 0.004;
/** They're looked over this many squares at a time. */
const SPAN = 8;

/** A yard's snow, and where that is. */
export interface Side {
  snow: SnowField;
  place: Place;
}

/**
 * One side of the middle of a wide road, where two yards' snow meets. Each has a few rows of its own past there, and
 * those are kept the same as the other's snow. So a bank lies right across the line, and what slides over it goes on
 * down the far side.
 */
class Edge {
  /** The squares just past the line, row by row, and the other yard's square in each spot (or -1). */
  readonly #mine: Int32Array;
  readonly #theirs: Int32Array;
  /** How much lay in each of the first row of them when they were last the same. */
  readonly #was: Float32Array;
  #morning = -1;
  #ticks = 0;
  readonly any: boolean;

  constructor(
    readonly from: Side,
    readonly to: Side,
  ) {
    const [a, b] = [from.snow, to.snow];
    const rows = Math.min(COPIES, a.rows - 1 - a.lastRow);
    this.#mine = new Int32Array(rows * a.cols);
    this.#theirs = new Int32Array(rows * a.cols).fill(-1);
    this.#was = new Float32Array(a.cols);
    let any = false;
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < a.cols; i++) {
        const j = a.lastRow + 1 + r;
        this.#mine[r * a.cols + i] = j * a.cols + i;
        const at = toYard(to.place, toTown(from.place, { x: a.xOf(i), z: a.zOf(j) }));
        if (!b.holds(at.x, at.z)) continue;
        const ti = Math.round(at.x / b.cell + (b.cols - 1) / 2);
        const tj = Math.round((at.z - b.midZ) / b.cell + (b.rows - 1) / 2);
        if (ti < 0 || ti >= b.cols || tj < 0 || tj > b.lastRow) continue;
        this.#theirs[r * a.cols + i] = tj * b.cols + ti;
        any = true;
      }
    this.any = any;
  }

  /** Whether there's a yard across from this column. */
  covers(i: number): boolean {
    return (this.#theirs[i] as number) >= 0;
  }

  /** Whatever has slid over the line since the last time goes on the other yard's own snow. */
  carry(): void {
    const [a, b] = [this.from.snow, this.to.snow];
    if (this.#morning !== a.mornings) return;
    const [here, there] = [a.squares, b.squares];
    for (let i = 0; i < a.cols; i++) {
      const [k, t] = [this.#mine[i] as number, this.#theirs[i] as number];
      if (t < 0 || b.solid[t]) continue;
      const by = (here.amount[k] as number) - (this.#was[i] as number);
      if (Math.abs(by) < LEAST_M) continue;
      const before = there.amount[t] as number;
      const now = Math.max(0, before + by);
      there.amount[t] = now;
      if (by > 0)
        for (const of of ['pack', 'lumpy'] as const) {
          const was = there[of][t] as number;
          there[of][t] = was + (((here[of][k] as number) - was) * by) / now;
        }
      there.churn[t] = Math.max(there.churn[t] as number, here.churn[k] as number);
      there.pressed[t] ||= by > 0 ? (here.pressed[k] as number) : 0;
      const [ti, tj] = [t % b.cols, Math.floor(t / b.cols)];
      b.retouch({ i0: ti, i1: ti, j0: tj, j1: tj }, true);
      b.plowed = true;
    }
  }

  /** Makes the rows past the line the same as what lies there in the other yard, or `justNow` only the first of them. */
  copy(justNow: boolean): void {
    const [a, b] = [this.from.snow, this.to.snow];
    const fresh = this.#morning !== a.mornings;
    this.#morning = a.mornings;
    a.meets = true;
    const [here, there] = [a.squares, b.squares];
    const all = fresh || (!justNow && this.#ticks++ % SELDOM === 0);
    const rows = all ? this.#mine.length / a.cols : 1;
    for (let r = 0; r < rows; r++)
      for (let from = 0; from < a.cols; from += SPAN) {
        const to = Math.min(a.cols, from + SPAN);
        let changed = false;
        for (let i = from; i < to; i++) {
          const n = r * a.cols + i;
          const [k, t] = [this.#mine[n] as number, this.#theirs[n] as number];
          if (t < 0) continue;
          const lies = there.amount[t] as number;
          if (!r) this.#was[i] = lies;
          if (!fresh && lies === here.amount[k] && there.pack[t] === here.pack[k]) continue;
          changed ||= Math.abs(lies - (here.amount[k] as number)) > SHOWS_M;
          here.amount[k] = lies;
          here.pack[k] = there.pack[t] as number;
          here.churn[k] = there.churn[t] as number;
          here.lumpy[k] = there.lumpy[t] as number;
          here.pressed[k] = there.pressed[t] as number;
        }
        if (!changed) continue;
        const j = a.lastRow + 1 + r;
        a.retouch({ i0: from, i1: to - 1, j0: j, j1: j }, r === 0);
      }
  }
}

/** The two sides of every pair of yards that meet, once somebody has worked them out. */
const known = new WeakMap<SnowField, WeakMap<SnowField, readonly Edge[]>>();

function between(a: Side, b: Side): readonly Edge[] {
  let all = known.get(a.snow);
  if (!all) known.set(a.snow, (all = new WeakMap()));
  let edges = all.get(b.snow);
  if (!edges) {
    // Only ones that look at each other across a road can.
    const [f, g] = [a.place.faces, b.place.faces];
    const far = Math.hypot(a.place.x - b.place.x, a.place.z - b.place.z) > 2 * FAR_M;
    const two = far || f.x + g.x || f.z + g.z ? [] : [new Edge(a, b), new Edge(b, a)];
    all.set(b.snow, two.some((e) => !e.any) ? [] : two);
    // That's enough for one tick.
    edges = [];
  }
  return edges;
}

/** With only the road's own snow across from it, a yard has none of its own past the line: it's just as high there. */
function mirror(snow: SnowField, edges: readonly Edge[]): void {
  snow.meets = true;
  const { squares: of, cols, lastRow } = snow;
  const rows = Math.min(MIRRORS, snow.rows - 1 - lastRow);
  for (let i = 0; i < cols; i++) {
    if (edges.some((e) => e.from.snow === snow && e.covers(i))) continue;
    const k = lastRow * cols + i;
    for (let r = 1; r <= rows; r++) {
      const n = k + r * cols;
      if (of.amount[n] === of.amount[k] && of.pack[n] === of.pack[k]) continue;
      of.amount[n] = of.amount[k] as number;
      of.pack[n] = of.pack[k] as number;
      of.churn[n] = of.churn[k] as number;
    }
  }
}

/** A corner of the road's snow just inside a yard, where that is there, and how high it was when they were level. */
interface Corner {
  i: number;
  j: number;
  x: number;
  z: number;
  at: Spot;
  was: number | null;
}

/** Every corner along the edge of a yard, as it was with so many yards there. */
const rims = new WeakMap<SnowField, { yards: number; corners: Corner[] }>();

function rimOf({ snow, place }: Side, yards: number, roads: RoadSnow, whose: Whose): Corner[] {
  const { cell } = roads;
  const ends = [
    { x: snow.xOf(0), z: snow.zOf(0) },
    { x: snow.xOf(snow.cols - 1), z: snow.endZ },
  ].map((at) => toTown(place, at)) as [Spot, Spot];
  const [i0, i1, j0, j1] = [
    Math.floor(Math.min(ends[0].x, ends[1].x) / cell) - 1,
    Math.ceil(Math.max(ends[0].x, ends[1].x) / cell) + 1,
    Math.floor(Math.min(ends[0].z, ends[1].z) / cell) - 1,
    Math.ceil(Math.max(ends[0].z, ends[1].z) / cell) + 1,
  ];
  const corners: Corner[] = [];
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      if (i > i0 + 3 && i < i1 - 3 && j > j0 + 3 && j < j1 - 3) continue;
      const [x, z] = [i * cell, j * cell];
      const at = toYard(place, { x, z });
      const inside = (dx: number, dz: number): boolean => snow.holds(at.x + dx, at.z + dz);
      if (!inside(0, 0)) continue;
      // Yards lie square with the town, so well inside this one is well inside whichever way round it is.
      if (inside(cell, 0) && inside(-cell, 0) && inside(0, cell) && inside(0, -cell)) continue;
      if (whose(x, z) === 'edge') corners.push({ i, j, x, z, at, was: null });
    }
  rims.set(snow, { yards, corners });
  return corners;
}

/**
 * The road's snow and a yard's are as high as each other where they meet. With `slid`, whatever has gone over
 * the edge since the last time goes into the yard's snow, or comes out of it.
 */
export function level(
  sides: readonly Side[],
  roads: RoadSnow,
  whose: Whose,
  near: Spot,
  slid: boolean,
): void {
  // They're worked out for one yard at a time, so nothing hitches.
  let busy = false;
  for (const side of sides) {
    const { snow, place } = side;
    if (Math.hypot(place.x - near.x, place.z - near.z) > FAR_M) continue;
    const known = rims.get(snow);
    if (known?.yards !== sides.length) {
      if (busy) continue;
      busy = true;
    }
    const corners =
      known?.yards === sides.length ? known.corners : rimOf(side, sides.length, roads, whose);
    for (const c of corners) {
      if (Math.abs(c.x - near.x) > NEAR_M || Math.abs(c.z - near.z) > NEAR_M) {
        c.was = null;
        continue;
      }
      if (!roads.keeps(c.i, c.j)) continue;
      const high = roads.corner(c.i, c.j);
      if (slid && c.was !== null && Math.abs(high - c.was) > LEAST_M) {
        snow.pour(c.at.x, c.at.z, roads.cell, (high - c.was) * roads.cell ** 2);
        snow.plowed = true;
      }
      const now = snow.heightAt(c.at.x, c.at.z);
      if (Math.abs(high - now) > LEVEL_M) {
        roads.level(c.i, c.j, now);
        c.was = now;
      } else c.was = high;
    }
  }
}

/**
 * Snow slides on across the middle of the road between any two yards a blade has been in. Call it once a tick, and
 * again with `justNow` when a blade has cut into either.
 */
export function meet(sides: readonly Side[], justNow = false): void {
  const all: Edge[] = [];
  for (let i = 0; i < sides.length; i++)
    for (let j = i + 1; j < sides.length; j++) {
      const [a, b] = [sides[i] as Side, sides[j] as Side];
      if (!a.snow.plowed && !b.snow.plowed) continue;
      const edges = between(a, b);
      for (const e of edges) e.carry();
      for (const e of edges) e.copy(justNow);
      all.push(...edges);
    }
  for (const { snow } of sides) if (snow.plowed && snow.lastRow < snow.rows - 1) mirror(snow, all);
}
