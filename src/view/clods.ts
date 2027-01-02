import * as THREE from 'three';
import type { GameEvent } from '../core/events';
import type { SnowField } from '../core/snowField';
import { facing } from '../core/pusher';
import type { GameState } from '../core/state';
import type { Look } from '../data';

interface Clod {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  /** How flat it is, and which way it lies. */
  flat: number;
  /** How far out of the snow its middle sits, as a share of its size. */
  sits: number;
  turn: THREE.Quaternion;
  /** 0 to 1: it grows out of the pile, and sinks away when it's done. */
  shown: number;
  gone: boolean;
  /** How long it's been lying still (s). Once it's settled, it only looks round now and then. */
  still: number;
}

/** How much of its speed a clod keeps rolling through snow for a second, and how it takes to a slope. */
const ROLL = 0.004;
const DOWNHILL = 5;
/** How many of them roll off the end of a blade that's turned to one side (0 to 1). */
const ROLLS_OFF = 0.6;
/** How far out of the snow the ones off a push sit. A shovel's are half buried. */
const SITS = 0.12;
/** Less snow under it than this, and it would look like a job left undone (m). */
const BARE_M = 0.02;
/** How many come up with a whole m³ of packed snow. */
const PER_M3 = 320;

/** And with a whole m³ going over the front of a step. */
const SPILLS_PER_M3 = 420;

/** A few lumps coming down together: how big they are and how far apart (m), and how they come to rest. */
export interface Fall {
  n: number;
  smallM: number;
  bigM: number;
  wideM: number;
  /** How far out of the snow their middles sit, least and most, as a share of their size. */
  sits: readonly [number, number];
  /** The furthest they tip over from lying flat (radians). Without it, they lie any way up. */
  tips?: number;
}

type Event<T> = Extract<GameEvent, { type: T }>;

/**
 * Loose lumps on a pile that's being pushed or dug. They break out of the top, tumble down the front or off the
 * ends of the blade, come away with each scoop and with bits of the rim, and lie where they stop. Only for show: the snow rules have never heard of them. It's
 * a fixed pool, and the ones that have lain longest go first.
 */
export class Clods {
  readonly mesh: THREE.InstancedMesh;
  readonly #look: Look['clods'];
  readonly #paint: THREE.MeshLambertMaterial | null = null;
  readonly #live: Clod[] = [];
  #owed = 0;
  /** Lumps still owed to the scoop so far, and to what's going over the front of a step. */
  #dug = 0;
  #fell = 0;
  #facing = { x: 0, z: -1 };
  #snow: SnowField | null = null;
  #stormWas = '';
  #ticksWere = 0;

  /** They're the colour of the snow, unless they're made of something else. */
  constructor(shape: THREE.BufferGeometry, look: Look['clods'], made?: THREE.Material) {
    this.#look = look;
    if (!made) this.#paint = new THREE.MeshLambertMaterial();
    this.mesh = new THREE.InstancedMesh(shape, made ?? this.#paint ?? undefined, look.max);
    this.mesh.name = 'clods';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
  }

  /** Takes on the colour of the snow it's in. */
  setLook({ fresh, churned }: Look['snow']): void {
    this.#paint?.color.set(fresh).lerp(TINT.set(churned), 0.5);
  }

  /** `went` is how far the blade has pushed since the last frame (m), and `chunky` how much this snow clumps. */
  update(state: GameState, went: number, bladeW: number, chunky: number, dt: number): void {
    const { snow, player: p } = state;
    // Another yard, another storm, or the same morning over again.
    if (snow !== this.#snow || snow.storm.id !== this.#stormWas || state.ticks < this.#ticksWere)
      this.#live.length = 0;
    this.#snow = snow;
    this.#stormWas = snow.storm.id;
    this.#ticksWere = state.ticks;
    const pushing = p.act.kind === 'shove' && p.act.done;
    const yaw = pushing ? facing(p) : p.yaw;
    const f = { x: Math.sin(yaw), z: -Math.cos(yaw) };
    this.#facing = f;
    const { x, z } = p.digAt;
    if (pushing && went > 0) this.#breakOut(state, f, went, bladeW, chunky, dt);
    if (!this.#live.length) {
      this.mesh.count = 0;
      return;
    }
    let moved = false;
    for (let i = this.#live.length - 1; i >= 0; i--) {
      const c = this.#live[i] as Clod;
      const side = (c.x - x) * f.z * -1 + (c.z - z) * f.x;
      const ahead = (c.x - x) * f.x + (c.z - z) * f.z;
      // The blade has caught it up, and it goes back into the pile.
      if (pushing && Math.abs(side) < bladeW / 2 && ahead < 0.06 && ahead > -0.4) c.gone = true;
      const inPile = pushing && Math.abs(side) < bladeW / 2 + 0.05 && ahead < 1.6 && ahead > 0;
      if (c.still > 0.4 && !inPile && !c.gone) {
        c.still += dt;
        // Asleep. It wakes if the snow under it is dug away or buries it.
        if ((state.ticks + i) % 12 !== 0) continue;
        const on = snow.heightAt(c.x, c.z);
        if (Math.abs(on + c.r * c.sits - c.y) < 0.012 && snow.depthAt(c.x, c.z) > BARE_M) continue;
        if (on > c.y + c.r) c.gone = true;
        c.still = 0;
      }
      moved = true;
      this.#roll(c, snow, dt);
      if (c.gone && c.shown <= 0) this.#live.splice(i, 1);
    }
    if (moved) this.#place();
  }

  #breakOut(
    { snow, player: p }: GameState,
    f: { x: number; z: number },
    went: number,
    w: number,
    chunky: number,
    dt: number,
  ): void {
    const { perM, smallM, bigM, offEnds } = this.#look;
    this.#owed += went * perM * chunky;
    for (; this.#owed >= 1; this.#owed--) {
      // Turned to one side, they mostly roll off it there.
      const turned = p.shove.way !== 0;
      const off = Math.random() < (turned ? Math.max(offEnds, ROLLS_OFF) : offEnds);
      const way = turned ? p.shove.way : Math.random() < 0.5 ? -1 : 1;
      const side = off ? way * w * (0.42 + Math.random() * 0.1) : (Math.random() - 0.5) * w * 0.86;
      const ahead = off ? 0.08 + Math.random() * 0.35 : 0.15 + Math.random() * 0.75;
      const x = p.digAt.x + f.x * ahead - f.z * side;
      const z = p.digAt.z + f.z * ahead + f.x * side;
      const on = snow.heightAt(x, z);
      // Only a pile that stands up has anything to lose.
      if (on - snow.heightAt(x + f.x * 1.4, z + f.z * 1.4) < 0.07) continue;
      const mps = went / Math.max(dt, 1e-3);
      const out = off ? way * (0.1 + Math.random() * 0.35) : (Math.random() - 0.5) * 0.3;
      const on2 = off ? mps * 0.4 : mps * 1.2 + Math.random() * 0.5;
      const r = smallM + (bigM - smallM) * Math.random() ** 2.2;
      const go = { x: f.x * on2 - f.z * out, z: f.z * on2 + f.x * out };
      this.#add(x, on + r * 0.3, z, go, 0.1 + Math.random() * 0.3, r, SITS);
    }
  }

  /** Lumps that come up with a scoop out of a packed pile, and roll back off the front of it. */
  scoop({ x, y, z, volume, firm }: Event<'cut'>, chunky: number): void {
    this.#dug += volume * PER_M3 * chunky * firm;
    const n = Math.floor(this.#dug);
    this.#dug -= n;
    const { x: fx, z: fz } = this.#facing;
    this.#breakUp(
      { x: x + fx * 0.12, y, z: z + fz * 0.12 },
      { x: fx * -0.35, z: fz * -0.35 },
      n,
      0.16,
      0.9,
    );
  }

  /** Lumps going over the front of a step: off the lip all along the blade, and on down whatever's below. */
  spill({ x, y, z, w, dir, volume }: Event<'spill'>, chunky: number): void {
    const snow = this.#snow;
    if (!snow) return;
    const { smallM, bigM } = this.#look;
    this.#fell += volume * SPILLS_PER_M3 * chunky;
    for (; this.#fell >= 1; this.#fell--) {
      const side = (Math.random() - 0.5) * w * 0.94;
      const out = 0.02 + Math.random() * 0.06;
      const [cx, cz] = [x + dir.x * out - dir.z * side, z + dir.z * out + dir.x * side];
      if (snow.blocked(cx, cz)) continue;
      const r = smallM * 0.8 + (bigM * 1.2 - smallM) * Math.random() ** 2;
      const mps = 0.45 + Math.random() * 0.75;
      const aside = (Math.random() - 0.5) * 0.5;
      const go = { x: dir.x * mps - dir.z * aside, z: dir.z * mps + dir.x * aside };
      const from = Math.max(snow.heightAt(cx, cz), y + 0.03 + Math.random() * 0.1);
      this.#add(cx, from, cz, go, 0.25 + Math.random() * 0.45, r, SITS - 0.45 * Math.random());
    }
  }

  /** A bit of the rim breaks up as it lets go. */
  rimGoes({ dir, volume, ...at }: Event<'rim'>, chunky: number): void {
    const n = Math.round((0.4 + Math.min(1.6, volume * 400) + Math.random()) * chunky);
    this.#breakUp(at, { x: dir.x * 0.55, z: dir.z * 0.55 }, n, 0.05, 0.25);
  }

  /** Lumps that were thrown come down round a spot, bounce once, and stay half sunk in the snow. */
  fall(at: { x: number; y: number; z: number }, how: Fall): void {
    const snow = this.#snow;
    if (!snow) return;
    for (let i = 0; i < how.n; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = how.wideM * Math.sqrt(Math.random());
      const x = at.x + Math.cos(a) * out;
      const z = at.z + Math.sin(a) * out;
      if (snow.blocked(x, z)) continue;
      const r = how.smallM + (how.bigM - how.smallM) * Math.random() ** 1.7;
      const y = Math.max(snow.heightAt(x, z), Math.min(at.y, snow.heightAt(x, z) + 0.12));
      const go = Math.random() * 0.3;
      const sits = how.sits[0] + (how.sits[1] - how.sits[0]) * Math.random();
      this.#add(x, y, z, { x: Math.cos(a) * go, z: Math.sin(a) * go }, 0.3, r, sits);
      const c = this.#live.at(-1);
      if (!c || how.tips === undefined) continue;
      AXIS.set(Math.cos(a * 3), 0, Math.sin(a * 3));
      c.turn.setFromAxisAngle(UP, a * 5);
      c.turn.premultiply(TURN.setFromAxisAngle(AXIS, how.tips * Math.sqrt(Math.random())));
    }
  }

  /** A blade takes whatever's lying round a spot. */
  take(x: number, z: number, r: number): void {
    for (const c of this.#live)
      if (Math.hypot(c.x - x, c.z - z) < r) {
        c.gone = true;
        c.still = 0;
      }
  }

  /** `n` lumps, from anywhere up to `wide` round a spot, going about `go` (m/s). */
  #breakUp(
    at: { x: number; y: number; z: number },
    go: { x: number; z: number },
    n: number,
    wide: number,
    up: number,
  ): void {
    const snow = this.#snow;
    if (!snow) return;
    const { smallM, bigM } = this.#look;
    for (let i = 0; i < n; i++) {
      const x = at.x + (Math.random() - 0.5) * 2 * wide;
      const z = at.z + (Math.random() - 0.5) * 2 * wide;
      // Mostly crumbs, with a good lump now and then.
      const r = smallM * 0.7 + (bigM * 1.25 - smallM) * Math.random() ** 2.4;
      const by = 0.6 + Math.random() * 0.8;
      const vx = go.x * by + (Math.random() - 0.5) * 0.25;
      const vz = go.z * by + (Math.random() - 0.5) * 0.25;
      const y = Math.max(snow.heightAt(x, z), at.y - 0.04) + r * 0.2;
      this.#add(x, y, z, { x: vx, z: vz }, up * Math.random(), r, SITS - 0.5 * Math.random());
    }
  }

  #add(
    x: number,
    y: number,
    z: number,
    go: { x: number; z: number },
    up: number,
    r: number,
    sits: number,
  ): void {
    if (this.#live.length >= this.#look.max) this.#live.shift();
    this.#live.push({
      x,
      y,
      z,
      vx: go.x,
      vy: up,
      vz: go.z,
      r,
      flat: 0.5 + Math.random() * 0.35,
      sits,
      turn: new THREE.Quaternion().random(),
      shown: 0,
      gone: false,
      still: 0,
    });
  }

  #roll(c: Clod, snow: SnowField, dt: number): void {
    c.shown = Math.max(0, Math.min(1, c.shown + (c.gone ? -9 : 12) * dt));
    const e = 0.06;
    const on = snow.heightAt(c.x, c.z) + c.r * c.sits;
    if (c.y > on + 0.01 || c.vy > 0) {
      c.vy -= 9.8 * dt;
      c.y += c.vy * dt;
      if (c.y <= on) {
        c.y = on;
        c.vy = 0;
      }
    } else {
      c.y = on;
      c.vy = 0;
      c.vx -= (snow.heightAt(c.x + e, c.z) - snow.heightAt(c.x - e, c.z)) * (DOWNHILL / e) * dt;
      c.vz -= (snow.heightAt(c.x, c.z + e) - snow.heightAt(c.x, c.z - e)) * (DOWNHILL / e) * dt;
      const keep = ROLL ** dt;
      c.vx *= keep;
      c.vz *= keep;
    }
    const mps = Math.hypot(c.vx, c.vz);
    if (mps > 1.6) {
      c.vx *= 1.6 / mps;
      c.vz *= 1.6 / mps;
    }
    if (mps < 0.05 && c.vy === 0) {
      c.vx = c.vz = 0;
      c.still += dt;
      if (snow.depthAt(c.x, c.z) < BARE_M) c.gone = true;
      return;
    }
    c.still = 0;
    if (!snow.blocked(c.x + c.vx * dt, c.z + c.vz * dt)) {
      c.x += c.vx * dt;
      c.z += c.vz * dt;
    } else c.vx = c.vz = 0;
    AXIS.set(c.vz, 0, -c.vx).normalize();
    c.turn.premultiply(TURN.setFromAxisAngle(AXIS, (mps * dt) / (c.r * 1.4)));
  }

  #place(): void {
    let n = 0;
    for (const c of this.#live) {
      const s = c.r * c.shown;
      if (s <= 0) continue;
      AT.compose(SPOT.set(c.x, c.y, c.z), c.turn, SIZE.set(s, s * c.flat, s * 0.85));
      this.mesh.setMatrixAt(n++, AT);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const TINT = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const AXIS = new THREE.Vector3();
const TURN = new THREE.Quaternion();
const SPOT = new THREE.Vector3();
const SIZE = new THREE.Vector3();
const AT = new THREE.Matrix4();
