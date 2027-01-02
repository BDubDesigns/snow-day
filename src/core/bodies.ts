import type { GameData, SnowmanKind, ToyId } from '../data';
import type { SnowmanPart, Surface } from './events';
import { type Neighbor, pelted, standsAt } from './neighbors';
import { broken, mend, partAt, shapeOf, type Snowman, standingParts } from './snowman';
import type { Body, BodyKind, GameState } from './state';
import { goOff, landToy } from './toys';
import { placeOf, toTown, toYard } from './town';
import { houseIn } from './house';
import { solidBoxes } from './world';

/** The longest hop between hit checks, so a fast ball can't skip through a thin fence. */
const HOP_M = 0.09;

export function spawnBody(
  state: GameState,
  kind: BodyKind,
  at: { x: number; y: number; z: number },
  v: { x: number; y: number; z: number },
  more: {
    r: number;
    volume: number;
    power?: number;
    wet?: number;
    broken?: number;
    packed?: number;
    blown?: true;
    toy?: ToyId;
    fuseS?: number;
    man?: SnowmanKind;
  },
): void {
  state.bodies.push({
    id: state.nextBody++,
    kind,
    ...at,
    vx: v.x,
    vy: v.y,
    vz: v.z,
    r: more.r,
    volume: more.volume,
    power: more.power ?? 0,
    wet: more.wet ?? 0,
    broken: more.broken ?? 0,
    packed: more.packed ?? 0,
    ageS: 0,
    resting: false,
    fromX: at.x,
    fromZ: at.z,
    ...(more.blown && { blown: true }),
    ...(more.man && { man: more.man }),
    ...(more.toy && { toy: more.toy, fuseS: more.fuseS ?? 0 }),
  });
}

/** How much of some snow is packed lumps or broken ice, which come down hard (0 to 1). */
export const heaviness = (of: { broken: number; packed: number }): number =>
  Math.min(1, of.broken + of.packed);

/** How far out from the snowman's lowest ball snow that slid off him lies (m). */
const SKIRT_M = 0.05;

export interface Hit {
  nx: number;
  ny: number;
  nz: number;
  on: Surface;
  part?: SnowmanPart;
  /** Whoever it hit. */
  who?: Neighbor;
}

function hitBox(
  b: { x: number; z: number; w: number; d: number; h: number; on: Surface },
  p: Body,
): Hit | null {
  const dx = p.x - b.x;
  const dz = p.z - b.z;
  if (p.y > b.h + p.r) return null;
  const ox = Math.abs(dx) - b.w / 2;
  const oz = Math.abs(dz) - b.d / 2;
  if (ox > p.r || oz > p.r) return null;
  const top = p.y - b.h;
  if (top > Math.max(ox, oz)) return { nx: 0, ny: 1, nz: 0, on: b.on };
  if (ox > oz) return { nx: Math.sign(dx), ny: 0, nz: 0, on: b.on };
  return { nx: 0, ny: 0, nz: Math.sign(dz), on: b.on };
}

/** The car: on top (and on whatever snow is there), or against one of its sides. */
function hitCar(state: GameState, p: Body): Hit | null {
  const { car } = state;
  const { shape } = car;
  const x = p.x - shape.x;
  const z = p.z - shape.z;
  if (p.y > 1.8 || shape.outside(x, z) > p.r + shape.data.mirror.outM) return null;
  const top = car.surface(x, z);
  const over = top > 0 && p.y - p.r * 0.5 < top;
  if (over && p.y > top - 0.09) return { nx: 0, ny: 1, nz: 0, on: 'car' };
  if (!shape.inside(x, p.y, z, p.r * 0.6)) return null;
  const { x: ox, z: oz } = shape.away(x, z);
  return { nx: ox, ny: 0, nz: oz, on: 'car' };
}

/** Snow that hits the car stays there: in a heap on top, or stuck to a side. */
function stickToCar(state: GameState, p: Body, hit: Hit): void {
  const { car } = state;
  const x = p.x - car.shape.x;
  const z = p.z - car.shape.z;
  if (hit.ny > 0.5) car.add(x, z, 0.09, p.volume);
  else if (Math.abs(hit.nx) > Math.abs(hit.nz)) car.splat(x > 0 ? 'left' : 'right', z, p.y, 0.1);
  else car.splat(z > 0 ? 'nose' : 'tail', x, p.y, 0.1);
}

/** A snowman as he stands in his own yard, and how to get from there to the metres of the yard they're in, and back. */
interface Standing {
  man: Snowman;
  data: GameData;
  there: (at: { x: number; z: number }) => { x: number; z: number };
  here: (at: { x: number; z: number }) => { x: number; z: number };
}

/** The one in the yard they're in, and the ones in the other yards, for whatever's thrown over from the street. */
export function* snowmen({ snowman, town }: GameState, data: GameData): Generator<Standing> {
  const same = (at: { x: number; z: number }) => at;
  if (snowman) yield { man: snowman, data, there: same, here: same };
  if (!town) return;
  for (const kept of town.kept.values()) {
    if (!kept.snowman) continue;
    const place = placeOf(kept.data, houseIn(kept.data).id);
    yield {
      man: kept.snowman,
      data: kept.data,
      there: (at) => toYard(place, toTown(town.place, at)),
      here: (at) => toYard(town.place, toTown(place, at)),
    };
  }
}

/** Something runs into the snowman. What's lit and thrown finds the ones in the other yards too. */
function hitMan(state: GameState, data: GameData, p: Body, r: number): Hit | null {
  for (const { man, data: his, there, here } of snowmen(state, data)) {
    if (man !== state.snowman && !p.toy) continue;
    const at = there(p);
    for (const s of standingParts(man, his)) {
      const [dx, dy, dz] = [at.x - s.x, p.y - s.y, at.z - s.z];
      const d = Math.hypot(dx, dy, dz);
      if (d >= s.r + r) continue;
      const n = 1 / Math.max(d, 1e-6);
      const middle = here(s);
      return {
        nx: (p.x - middle.x) * n,
        ny: dy * n,
        nz: (p.z - middle.z) * n,
        on: 'snowman',
        part: s.part,
      };
    }
  }
  return null;
}

function findHit(state: GameState, data: GameData, p: Body): Hit | null {
  // His own head flies off from the middle of him, so only what's thrown at him counts.
  if (p.kind === 'ball' || p.kind === 'toy' || (p.kind === 'clump' && !p.man)) {
    const hit = hitMan(state, data, p, p.r);
    if (hit) return hit;
  }
  if (p.kind === 'ball' || p.kind === 'clump') {
    const { bodyM, tallM } = data.people.manners;
    for (const who of state.neighbors) {
      const at = who.here && standsAt(state, data, who);
      if (!at || p.y < who.y || p.y > who.y + tallM) continue;
      const [dx, dz] = [p.x - at.x, p.z - at.z];
      const d = Math.max(1e-6, Math.hypot(dx, dz));
      if (d < bodyM + p.r) return { nx: dx / d, ny: 0, nz: dz / d, on: 'coat', who };
    }
  }
  for (const b of solidBoxes(data)) {
    const hit = hitBox(b, p);
    if (hit) return hit;
  }
  const car = hitCar(state, p);
  if (car) return car;
  for (const c of data.yard.posts) {
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const d = Math.hypot(dx, dz);
    if (p.y < c.h && d < c.r + p.r) {
      const on = c.kind === 'mailbox' ? 'wood' : 'tree';
      return { nx: dx / Math.max(d, 1e-6), ny: 0, nz: dz / Math.max(d, 1e-6), on };
    }
  }
  // A throw at the other player, in either game: it bursts on them, and drops at their feet.
  const them = p.theirs ? state.player : state.friend;
  if (them && (p.kind === 'ball' || p.kind === 'clump')) {
    const { bodyM, tallM } = data.coop.friend;
    const [dx, dz] = [p.x - them.x, p.z - them.z];
    const d = Math.hypot(dx, dz);
    const up = p.y - state.snow.heightAt(them.x, them.z, true);
    if (up < tallM && d < bodyM + p.r)
      return { nx: dx / Math.max(d, 1e-6), ny: 0, nz: dz / Math.max(d, 1e-6), on: 'snow' };
  }
  const floor = state.snow.heightAt(p.x, p.z);
  if (p.y - p.r * 0.5 < floor) {
    return { nx: 0, ny: 1, nz: 0, on: floor > 0.03 ? 'snow' : 'ground' };
  }
  return null;
}

/** A snowball meets the snowman: wear a part down, knock the hat off, or take his head. */
function hitSnowman(
  state: GameState,
  data: GameData,
  p: Pick<Body, 'x' | 'y' | 'z' | 'vx' | 'vz' | 'fromX' | 'fromZ' | 'power'>,
  part: SnowmanPart,
): void {
  const man = state.snowman;
  const shape = shapeOf(data);
  const kind = data.yard.snowman?.kind;
  if (!man || !shape || !kind) return;
  const s = data.snowman;
  const hard = p.power >= data.throwing.hardPower;
  const speed = Math.max(0.1, Math.hypot(p.vx, p.vz));
  man.hits++;
  man.push = { x: p.vx / speed, z: p.vz / speed, count: man.push.count + 1 };
  const dist = Math.hypot(p.x - p.fromX, p.z - p.fromZ);
  state.events.push({
    type: 'snowmanHit',
    part,
    power: p.power,
    hard,
    dist,
    x: p.x,
    y: p.y,
    z: p.z,
  });
  const damage = hard ? s.hardDamage : 1;
  const flyOff = (up: number, share: number) => ({
    x: p.vx * share + state.rng.range(-0.6, 0.6),
    y: up,
    z: p.vz * share + state.rng.range(-0.6, 0.6),
  });
  const dropHat = (up: number): void => {
    if (!man.hatOn) return;
    man.hatOn = false;
    spawnBody(state, 'hat', partAt(man, shape.hat), flyOff(up, 0.22), {
      r: shape.hat.r * 0.5,
      volume: 0,
      man: kind,
    });
  };
  const dropHead = (up: number, share: number): void => {
    if (man.headHp <= 0) return;
    man.headHp = 0;
    dropHat(up + 1.2);
    const at = partAt(man, shape.head);
    spawnBody(state, 'head', at, flyOff(up, share), {
      r: shape.head.r,
      volume: s.spillM3.head * shape.snow,
      man: kind,
    });
    state.events.push({ type: 'headOff', ...at });
  };
  if (part === 'hat') dropHat(2.6);
  if (part === 'head') {
    if (man.headHp > damage) {
      man.headHp -= damage;
      if (man.headHp === 1) dropHat(1.8);
    } else dropHead(2.4, 0.3);
  }
  if (part === 'middle' && shape.middle) {
    const { y } = shape.middle;
    man.middleHp -= hard ? 2 : 1;
    if (man.middleHp <= 0) {
      man.middleHp = 0;
      dropHead(0.8, 0.12);
      state.events.push({ type: 'crumble', ...partAt(man, shape.middle) });
      for (let i = 0; i < 5; i++) {
        const a = state.rng.range(0, Math.PI * 2);
        spawnBody(
          state,
          'clump',
          { x: man.x + Math.cos(a) * 0.2, y, z: man.z + Math.sin(a) * 0.2 },
          { x: Math.cos(a) * 1.3 + p.vx * 0.06, y: 1.2, z: Math.sin(a) * 1.3 + p.vz * 0.06 },
          { r: 0.12, volume: (s.spillM3.middle * shape.snow) / 5 },
        );
      }
    }
  }
  if (broken(man, data)) man.rebuildS = Math.max(man.rebuildS, s.rebuildS);
}

/** How hard a bang throws the bits of him about (m/s), from the furthest to the nearest, and how much of that is up. */
const BITS_MPS = [3, 7.5] as const;
const BITS_UP_MPS = [1.6, 4.8] as const;

/**
 * A bang by a snowman, whoever's yard he's in, goes by how far it is to the nearest side of him, up in the air or down
 * on the ground: his head comes off, or this near, he goes up in lumps, and his hat and his arms with him.
 */
export function wreckSnowmen(
  state: GameState,
  data: GameData,
  from: { x: number; y: number; z: number },
  { headM, allM }: { headM: number; allM: number },
): void {
  for (const one of snowmen(state, data)) {
    const at = { ...one.there(from), y: from.y };
    const gap = Math.min(
      ...standingParts(one.man, one.data).map(
        (s) => Math.hypot(at.x - s.x, at.y - s.y, at.z - s.z) - s.r,
      ),
    );
    if (gap < allM) blowUp(state, one, at);
    else if (gap < headM && one.man === state.snowman && one.man.headHp > 0) {
      const { man } = one;
      // However much there was left of it, this is the last of it.
      man.headHp = 1;
      const { y = 0 } = shapeOf(data)?.head ?? {};
      const [dx, dz] = [man.x - at.x, man.z - at.z];
      const k = 7 / Math.max(0.1, Math.hypot(dx, dz));
      const head = { x: man.x, y, z: man.z, vx: dx * k, vz: dz * k, fromX: at.x, fromZ: at.z };
      hitSnowman(state, data, { ...head, power: 1 }, 'head');
    }
  }
}

/** All of him above a stump goes up, and every lump of it comes down somewhere. */
function blowUp(
  state: GameState,
  { man, data, here }: Standing,
  from: { x: number; y: number; z: number },
): void {
  const shape = shapeOf(data);
  const kind = data.yard.snowman?.kind;
  if (man.stump || !shape || !kind) return;
  const { rng } = state;
  const { spillM3, bits, blownS } = data.snowman;
  const parts = standingParts(man, data).filter(({ part }) => part !== 'hat');
  const arms = man.middleHp > 0 || !shape.middle;
  /** Away from the bang, from a spot in him, and up. */
  const fling = (
    what: BodyKind,
    at: { x: number; y: number; z: number },
    share: number,
    more: Omit<Parameters<typeof spawnBody>[4], 'man'>,
  ): void => {
    const [dx, dy, dz] = [at.x - from.x, at.y - from.y, at.z - from.z];
    const d = Math.max(0.15, Math.hypot(dx, dy, dz));
    const near = 1 / (1 + d * 0.5);
    const mps = (BITS_MPS[0] + (BITS_MPS[1] - BITS_MPS[0]) * near * rng.range(0.5, 1)) * share;
    const spot = here(at);
    const on = here({ x: at.x + (dx / d) * mps, z: at.z + (dz / d) * mps });
    const up = Math.max(0, (dy / d) * mps) * 0.5 + rng.range(...BITS_UP_MPS) * share;
    const v = {
      x: on.x - spot.x + rng.range(-1.1, 1.1),
      y: up,
      z: on.z - spot.z + rng.range(-1.1, 1.1),
    };
    spawnBody(state, what, { ...spot, y: Math.max(0.15, at.y) }, v, { ...more, man: kind });
  };
  const volume = parts.reduce(
    (sum, { part }) => sum + (part === 'hat' ? 0 : spillM3[part]) * shape.snow,
    0,
  );
  const n = Math.max(9, Math.round(bits * Math.sqrt(shape.snow)));
  const size = Math.cbrt(shape.snow);
  for (let i = 0; i < n; i++) {
    const s = parts[i % parts.length];
    if (!s) break;
    const [a, up, out] = [rng.range(0, Math.PI * 2), rng.range(-0.5, 0.8), rng.range(0.3, 0.8)];
    const at = {
      x: s.x + Math.cos(a) * s.r * out,
      y: s.y + s.r * up,
      z: s.z + Math.sin(a) * s.r * out,
    };
    // A few big ones, and a lot that aren't.
    const r = (i < n * 0.3 ? rng.range(0.1, 0.15) : rng.range(0.045, 0.085)) * size;
    fling('clump', at, 1, { r, volume: volume / n, packed: 0.5 });
  }
  if (man.hatOn && man.headHp > 0)
    fling('hat', partAt(man, shape.hat), 1.15, { r: shape.hat.r * 0.5, volume: 0 });
  if (arms) {
    const { y } = shape.middle ?? shape.base;
    for (const side of [-1, 1])
      fling('arm', partAt(man, { x: side * 0.5 * size, y: y + 0.15 }), 1, { r: 0.05, volume: 0 });
  }
  Object.assign(man, { headHp: 0, middleHp: 0, hatOn: false, stump: true, rebuildS: blownS });
  man.hits++;
  const middle = partAt(man, shape.middle ?? shape.head);
  state.events.push({ type: 'crumble', ...here(middle), y: middle.y, blown: true });
}

export function stepBodies(state: GameState, data: GameData, dt: number): void {
  const g = data.throwing.gravity;
  // A hit can add bodies (a flying head). Those start moving next tick.
  const flying = state.bodies.slice();
  const gone = new Set<number>();
  for (const p of flying) {
    p.ageS += dt;
    if (p.toy) {
      p.fuseS = (p.fuseS ?? 0) - dt;
      if (p.fuseS <= 0) {
        gone.add(p.id);
        goOff(state, data, p, p.toy);
        continue;
      }
      // Whatever it was stuck in may have been knocked out from round it.
      if (p.inMan && !hitMan(state, data, p, p.r + 0.06)) {
        p.inMan = p.perched = p.resting = false;
      }
      if (p.perched) continue;
    }
    if (p.resting) {
      p.y = state.snow.heightAt(p.x, p.z) + p.r;
      continue;
    }
    if (p.ageS > data.throwing.lifeS) {
      gone.add(p.id);
      continue;
    }
    const hops = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vy, p.vz) * dt) / HOP_M));
    const h = dt / hops;
    for (let i = 0; i < hops; i++) {
      p.x += p.vx * h;
      p.y += p.vy * h - 0.5 * g * h * h;
      p.z += p.vz * h;
      p.vy -= g * h;
      const hit = findHit(state, data, p);
      if (!hit) continue;
      if (land(state, data, p, hit)) gone.add(p.id);
      break;
    }
  }
  state.bodies = state.bodies.filter((b) => !gone.has(b.id));
}

/** The furthest snow slides to get off something (m). Any further in, it's gone, as on a roof. */
const SLIDES_M = 2.5;

/** Nothing lies on a wooden porch or a wall, so what comes down on one slides off its nearest side. */
function offTop({ snow }: GameState, x: number, z: number): { x: number; z: number } {
  if (!snow.holds(x, z) || !snow.blocked(x, z)) return { x, z };
  return snow.openNear(x, z, SLIDES_M) ?? { x, z };
}

/** Something arrives. Returns true if it's used up. */
function land(state: GameState, data: GameData, p: Body, hit: Hit): boolean {
  const { nx, ny, nz, on, part, who } = hit;
  const at = { x: p.x, y: p.y, z: p.z };
  if (p.toy) return landToy(state, data, p, p.toy, hit);
  if (who) pelted(state, data, who, p.volume);
  if (p.kind === 'hat' || p.kind === 'arm') {
    if (ny > 0.5) {
      p.resting = true;
      p.vx = p.vy = p.vz = 0;
    } else {
      // Glances off a wall and drops.
      p.x += nx * p.r;
      p.z += nz * p.r;
      p.vx = nx * 0.4;
      p.vz = nz * 0.4;
    }
    return false;
  }
  if (p.kind === 'ball') {
    const size = p.r;
    state.events.push({
      type: 'splat',
      ...at,
      nx,
      ny,
      nz,
      on,
      size,
      power: p.power,
      ...(part ? { part } : {}),
    });
    if (p.theirs) return true;
    if (on === 'car') stickToCar(state, p, hit);
    if (on === 'snowman' && part) hitSnowman(state, data, p, part);
    if (on === 'snow' || on === 'ground') state.snow.add(p.x, p.z, 0.09, p.volume);
    return true;
  }
  // Too many of those to say so every time.
  if (p.theirs && p.blown) return true;
  if (p.theirs) {
    const { volume, broken, packed } = p;
    state.events.push(
      p.wet > 0.3
        ? { type: 'soak', ...at, volume }
        : { type: 'land', ...at, volume, broken, packed },
    );
    return true;
  }
  if (p.blown) return settleDown(state, data, p, hit);
  // A clump or a head: against a wall it slides down and lands at the foot of it.
  if (on === 'car' && ny > 0.5) {
    const { shape } = state.car;
    state.car.add(p.x - shape.x, p.z - shape.z, 0.13, p.volume);
    state.events.push({ type: 'land', ...at, volume: p.volume, broken: 0, packed: 0 });
    return true;
  }
  let x = p.x + nx * 0.18;
  let z = p.z + nz * 0.18;
  const man = state.snowman;
  const his = shapeOf(data);
  if (on === 'snowman' && man && his) {
    // Off his round belly, it comes down beside his feet, on the side it hit.
    const flat = Math.hypot(nx, nz);
    const [ox, oz] = flat > 0.1 ? [nx, nz] : [p.fromX - man.x, p.fromZ - man.z];
    const k = (his.base.r + SKIRT_M) / Math.max(1e-6, Math.hypot(ox, oz));
    x = man.x + ox * k;
    z = man.z + oz * k;
  }
  if (ny > 0.5) ({ x, z } = offTop(state, x, z));
  const { spreadM, heavySpread } = data.tools.clump;
  const { spread, lost } = state.snow.storm.toss;
  if (p.kind === 'clump' && p.wet > 0.3) {
    state.snow.soak(x, z, spreadM, p.volume, p.wet);
    state.events.push({ type: 'soak', ...at, volume: p.volume });
    return true;
  }
  if (p.kind === 'head') state.snow.add(x, z, 0.24, p.volume);
  else {
    // Lumps don't blow away like powder does, and they roll out flatter.
    const heavy = heaviness(p);
    const wide = spreadM * spread * (1 + (heavySpread - 1) * heavy);
    const volume = p.volume * (1 - lost * (1 - heavy));
    state.snow.add(x, z, wide, volume, p.broken, p.packed);
  }
  const { volume, broken, packed } = p;
  state.events.push({ type: 'land', ...at, volume, broken, packed });
  return true;
}

/** A bit of what a snowblower throws comes down, onto the car or wherever's under it. */
function settleDown(state: GameState, data: GameData, p: Body, hit: Hit): boolean {
  const { shape } = state.car;
  const { spreadM } = data.tools.shovels.blower.blow?.out ?? { spreadM: 0.4 };
  const { spread, lost } = state.snow.storm.toss;
  const volume = p.volume * (1 - lost * (1 - heaviness(p)));
  if (hit.on === 'car' && hit.ny > 0.5)
    state.car.add(p.x - shape.x, p.z - shape.z, spreadM * 0.6, volume);
  else {
    // Off a wall or a tree it drops straight down, at the foot of it.
    let x = p.x + hit.nx * 0.2;
    let z = p.z + hit.nz * 0.2;
    if (hit.ny > 0.5) ({ x, z } = offTop(state, x, z));
    if (p.wet > 0.3) state.snow.soak(x, z, spreadM, volume, p.wet);
    else state.snow.add(x, z, spreadM * Math.sqrt(spread), volume, p.broken, p.packed);
  }
  return true;
}

/** He puts himself back together once nobody is standing on the spot. */
export function stepSnowman(state: GameState, data: GameData, dt: number): void {
  const man = state.snowman;
  if (!man || man.rebuildS <= 0) return;
  man.rebuildS = Math.max(0, man.rebuildS - dt);
  if (man.rebuildS > 0) return;
  const { player } = state;
  if (Math.hypot(player.x - man.x, player.z - man.z) < data.snowman.rebuildClearM) {
    man.rebuildS = 0.5;
    return;
  }
  mend(man, data);
  state.bodies = state.bodies.filter((b) => b.kind !== 'hat' && b.kind !== 'arm');
  state.events.push({ type: 'rebuilt' });
}
