import * as THREE from 'three';
import type { SnowField } from '../core/snowField';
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
/** How far out of the snow its middle sits, as a share of its size. */
const SITS = 0.12;
/** Less snow under it than this, and it would look like a job left undone (m). */
const BARE_M = 0.02;

/**
 * Loose lumps on a pile that's being pushed. They break out of the top, tumble down the front or off the
 * ends of the blade, and lie where they stop. Only for show: the snow rules have never heard of them. It's
 * a fixed pool, and the ones that have lain longest go first.
 */
export class Clods {
  readonly mesh: THREE.InstancedMesh;
  readonly #look: Look['clods'];
  readonly #paint = new THREE.MeshLambertMaterial();
  readonly #live: Clod[] = [];
  #owed = 0;
  #snow: SnowField | null = null;
  #stormWas = '';
  #ticksWere = 0;

  constructor(shape: THREE.BufferGeometry, look: Look['clods']) {
    this.#look = look;
    this.mesh = new THREE.InstancedMesh(shape, this.#paint, look.max);
    this.mesh.name = 'clods';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
  }

  /** Takes on the colour of the snow it's in. */
  setLook({ fresh, churned }: Look['snow']): void {
    this.#paint.color.set(fresh).lerp(TINT.set(churned), 0.5);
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
    const f = { x: Math.sin(p.yaw), z: -Math.cos(p.yaw) };
    const { x, z } = p.digAt;
    const pushing = p.act.kind === 'shove' && p.act.done;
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
        if (Math.abs(on + c.r * SITS - c.y) < 0.012 && snow.depthAt(c.x, c.z) > BARE_M) continue;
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
    const { max, perM, smallM, bigM, offEnds } = this.#look;
    this.#owed += went * perM * chunky;
    for (; this.#owed >= 1; this.#owed--) {
      const off = Math.random() < offEnds;
      const way = Math.random() < 0.5 ? -1 : 1;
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
      if (this.#live.length >= max) this.#live.shift();
      this.#live.push({
        x,
        y: on + r * 0.3,
        z,
        vx: f.x * on2 - f.z * out,
        vy: 0.1 + Math.random() * 0.3,
        vz: f.z * on2 + f.x * out,
        r,
        flat: 0.5 + Math.random() * 0.35,
        turn: new THREE.Quaternion().random(),
        shown: 0,
        gone: false,
        still: 0,
      });
    }
  }

  #roll(c: Clod, snow: SnowField, dt: number): void {
    c.shown = Math.max(0, Math.min(1, c.shown + (c.gone ? -9 : 12) * dt));
    const e = 0.06;
    const on = snow.heightAt(c.x, c.z) + c.r * SITS;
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
const AXIS = new THREE.Vector3();
const TURN = new THREE.Quaternion();
const SPOT = new THREE.Vector3();
const SIZE = new THREE.Vector3();
const AT = new THREE.Matrix4();
