import type { GameData, Town } from '../data';
import type { Motor } from './drive';
import { Rng } from './rng';
import type { GameState } from './state';
import { FACES, type Place, type Spot, toYard } from './town';

// The land between the roads: where every bale lies, and the board fences, which give way to anything with an engine. What's been
// knocked over stays down till the next morning. All of it's in the town's own metres.

/** One length of fence: a post, and the boards on from there to the next one. The last of a run is only a post. */
export interface Panel {
  x: number;
  z: number;
  alongX: boolean;
  /** How long its boards are (m), or 0. */
  long: number;
}

/** What can be down of a panel. */
export const BOARDS = 1;
export const POST = 2;

/** Something that's been broken, and how fast whatever did it was going (m/s). */
export interface Broke {
  panel: number;
  what: number;
  vx: number;
  vz: number;
}

/** A bale on its side, and which way round it lies (radians). `y` is what it's lying on (m). */
export interface Bale {
  x: number;
  y: number;
  z: number;
  turn: number;
}

/** Everywhere there's a way through a fence, and which way that runs. */
export interface Gate extends Spot {
  alongX: boolean;
}

interface Farmland {
  panels: readonly Panel[];
  gates: readonly Gate[];
  bales: readonly Bale[];
}

const made = new WeakMap<Town, Farmland>();

/** Everything there's a lot of, worked out once. */
export function farmland(town: Town): Farmland {
  const there = made.get(town);
  if (there) return there;
  const all = { ...fencing(town), bales: balesOf(town) };
  made.set(town, all);
  return all;
}

function fencing({ farms }: Town): Pick<Farmland, 'panels' | 'gates'> {
  const panels: Panel[] = [];
  const gates: Gate[] = [];
  if (!farms) return { panels, gates };
  const { everyM, gateM } = farms.fence;
  for (const { runs, at, from, to, gates: ways } of farms.lines) {
    const alongX = runs === 'east';
    const spot = (t: number): Spot => (alongX ? { x: t, z: at } : { x: at, z: t });
    const sorted = [...ways].sort((a, b) => a - b);
    const ends = [from, ...sorted.flatMap((g) => [g - gateM / 2, g + gateM / 2]), to];
    for (let i = 0; i < ends.length; i += 2) {
      const [a, b] = [ends[i], ends[i + 1]] as [number, number];
      const many = Math.max(1, Math.round((b - a) / everyM));
      const long = (b - a) / many;
      for (let n = 0; n <= many; n++)
        panels.push({ ...spot(a + n * long), alongX, long: n < many ? long : 0 });
    }
    for (const g of sorted) gates.push({ ...spot(g), alongX });
  }
  return { panels, gates };
}

function balesOf({ farms }: Town): Bale[] {
  if (!farms) return [];
  const { edgeM, r, wideM } = farms.bale;
  const rng = new Rng(farms.seed);
  const all: Bale[] = [];
  for (const { x, z, w, d, bales } of farms.fields) {
    if (!bales) continue;
    // Along the rows the baler went up and down in, which go the long way.
    const east = w > d;
    const [long, wide] = east ? [w, d] : [d, w];
    const rows = Math.max(1, Math.floor((wide - edgeM * 2) / bales.rowM) + 1);
    const each = rows > 1 ? (wide - edgeM * 2) / (rows - 1) : 0;
    for (let i = 0; i < rows; i++) {
      const off = rows > 1 ? i * each - (wide / 2 - edgeM) : 0;
      let along = edgeM - long / 2 + rng.range(0, bales.everyM * 0.8);
      while (along < long / 2 - edgeM) {
        const over = off + rng.range(-1.4, 1.4);
        const spot = east ? { x: x + along, z: z + over } : { x: x + over, z: z + along };
        all.push({ ...spot, y: 0, turn: (east ? 0 : Math.PI / 2) + rng.range(-0.35, 0.35) });
        along += bales.everyM * rng.range(0.75, 1.3);
      }
    }
  }
  for (const { x, z, runs, long } of farms.stacks)
    for (const [high, many] of [long, long - 1].entries())
      for (let i = 0; i < many; i++) {
        const t = (i - (many - 1) / 2) * r * 2.02;
        const spot = runs === 'east' ? { x: x + t, z } : { x, z: z + t };
        all.push({
          ...{ x: spot.x, z: spot.z, y: high * r * Math.sqrt(3) },
          // Their round sides are to each other.
          turn: (runs === 'east' ? Math.PI / 2 : 0) + rng.range(-0.03, 0.03) * wideM,
        });
      }
  return all;
}

/** Where each of the farm buildings is, and which way it faces. */
export const buildingsOf = ({
  farms,
}: Town): { place: Place; is: string; w: number; d: number; h: number }[] =>
  (farms?.buildings ?? []).map(({ x, z, faces, ...b }) => ({
    ...b,
    // It looks out over whatever's on that side of it.
    place: { x, z, faces: FACES[LOOKS[faces]] },
  }));

/** A lot on the north side of a street faces south, and so on round. */
const LOOKS = { north: 'south', south: 'north', east: 'west', west: 'east' } as const;

/** Panels are looked up in squares this big (m). */
const SQUARE_M = 12;

/** The fences as they stand today. */
export class Fences {
  readonly panels: readonly Panel[];
  /** What's been broken so far, in the order it was. */
  readonly broke: Broke[] = [];
  readonly #down: Uint8Array;
  readonly #squares: Map<string, number[]>;
  readonly #rules: NonNullable<Town['farms']>['fence'] | null;

  constructor({ town }: GameData) {
    this.panels = farmland(town).panels;
    this.#rules = town.farms?.fence ?? null;
    this.#down = new Uint8Array(this.panels.length);
    this.#squares = squaresOf(this.panels);
  }

  /** What's down of a panel: its boards, its post, or both. */
  down(panel: number): number {
    return this.#down[panel] ?? 0;
  }

  #near(x: number, z: number): readonly number[] {
    return this.#squares.get(`${Math.floor(x / SQUARE_M)},${Math.floor(z / SQUARE_M)}`) ?? [];
  }

  /** Something this big round is going through here, this fast. Returns how many things it broke. */
  through({ x, z }: Spot, r: number, vx: number, vz: number): number {
    const rules = this.#rules;
    if (!rules || Math.hypot(vx, vz) < rules.fromMps) return 0;
    const was = this.broke.length;
    const breaks = (panel: number, what: number): void => {
      const now = this.down(panel);
      if (!this.panels[panel] || (now & what) === what) return;
      if (what === BOARDS && !this.panels[panel].long) return;
      this.#down[panel] = now | what;
      this.broke.push({ panel, what, vx, vz });
    };
    for (const i of this.#near(x, z)) {
      const p = this.panels[i] as Panel;
      const [along, off] = p.alongX ? [x - p.x, z - p.z] : [z - p.z, x - p.x];
      if (Math.abs(off) > r + rules.postM) continue;
      if (along > -r && along < p.long + r) {
        // Not for brushing by the end of it.
        const past = Math.max(0, -along, along - p.long);
        if (Math.hypot(past, off) < r) breaks(i, BOARDS);
      }
      if (Math.hypot(along, off) < r + rules.postM) {
        breaks(i, POST);
        // The boards up to it were nailed to it too.
        if (this.panels[i - 1]?.long) breaks(i - 1, BOARDS);
      }
    }
    return this.broke.length - was;
  }

  /** Keeps somebody on foot out of whatever's still standing. */
  keepOut(at: Spot, r: number): Spot {
    const rules = this.#rules;
    if (!rules) return at;
    let { x, z } = at;
    for (const i of this.#near(x, z)) {
      const p = this.panels[i] as Panel;
      const gone = this.down(i);
      const [along, off] = p.alongX ? [x - p.x, z - p.z] : [z - p.z, x - p.x];
      const push = (dx: number, dz: number, gap: number): void => {
        const far = Math.hypot(dx, dz);
        if (far >= gap) return;
        const s = far > 1e-6 ? gap / far : 0;
        const [a, b] = far > 1e-6 ? [dx * s - dx, dz * s - dz] : [0, gap];
        if (p.alongX) [x, z] = [x + a, z + b];
        else [x, z] = [x + b, z + a];
      };
      if (!(gone & BOARDS) && p.long)
        push(along - Math.min(p.long, Math.max(0, along)), off, r + rules.thickM);
      else if (!(gone & POST)) push(along, off, r + rules.postM);
    }
    return { x, z };
  }
}

const squares = new WeakMap<readonly Panel[], Map<string, number[]>>();

function squaresOf(panels: readonly Panel[]): Map<string, number[]> {
  const there = squares.get(panels);
  if (there) return there;
  /** As big round as anything that goes through them, and a bit (m). */
  const REACH_M = 1.6;
  const all = new Map<string, number[]>();
  const at = (v: number): number => Math.floor(v / SQUARE_M);
  panels.forEach(({ x, z, alongX, long }, i) => {
    const [x1, z1] = alongX ? [x + long, z] : [x, z + long];
    for (let a = at(x - REACH_M); a <= at(x1 + REACH_M); a++)
      for (let b = at(z - REACH_M); b <= at(z1 + REACH_M); b++) {
        const key = `${String(a)},${String(b)}`;
        const list = all.get(key);
        if (list) list.push(i);
        else all.set(key, [i]);
      }
  });
  squares.set(panels, all);
  return all;
}

/** A round part of something they drive goes through whatever fence is there, and that takes a little off its speed. */
export function throughFence(
  state: GameState,
  data: GameData,
  m: Motor,
  at: Spot,
  r: number,
): void {
  const { town } = state;
  const slows = data.town.farms?.fence.slows;
  if (!town || slows === undefined) return;
  const speed = Math.hypot(m.vx, m.vz);
  const many = town.fences.through(at, r, m.vx, m.vz);
  if (!many) return;
  const keeps = (1 - slows) ** many;
  m.vx *= keeps;
  m.vz *= keeps;
  state.events.push({ type: 'fence', many, speed, ...toYard(town.place, at), y: m.y + 0.6 });
}
