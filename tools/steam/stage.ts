// A morning in the real game, with somebody playing it from a script while it's filmed. The rules, the snow and the
// drawing are the game's own: nothing here can show what a player couldn't see. Opened by page.ts, never shipped.
import { behind, forSaleAt, parkedOut } from '../../src/core/drive';
import { gearStand } from '../../src/core/gearSale';
import { atHouse } from '../../src/core/house';
import { newPlow } from '../../src/core/plow';
import { cross, crossing, letOut, townOf } from '../../src/core/roam';
import { newRoute, startOut } from '../../src/core/route';
import { SnowField } from '../../src/core/snowField';
import { type Input, newGame } from '../../src/core/state';
import { step } from '../../src/core/step';
import { stormOf } from '../../src/core/storm';
import { newThrower } from '../../src/core/thrower';
import type { Unplowed } from '../../src/core/townSnow';
import type { Fitted, GameData, Hour, RideId, Tier, ToolId, VehicleId } from '../../src/data';
import { GameView } from '../../src/view/gameView';
import { Yards } from '../../src/yards';
import { Script } from '../../tests/play';
import { Tape } from './tape';

/** What's to be filmed: where, in what snow, at what time of day, and with what in hand. */
export interface Scene {
  storm: string;
  house: string;
  hour?: Hour;
  icy?: boolean;
  tools?: ToolId[];
  /** What's theirs to drive. Anything else stands where it's for sale. */
  rides?: RideId[];
  /** A road that's a job, with them at the wheel in front of it. */
  route?: string;
  /** Roads nobody has plowed yet. With some, the truck has something on the front. */
  unplowed?: Unplowed;
  /** What that is. The plow, unless it says. */
  front?: Fitted;
  /** Seconds to spend getting the other yards ready, for a scene that looks round. */
  readyS?: number;
}

export interface Screen {
  w: number;
  h: number;
  /** How much finer than that it's drawn, and then shrunk. */
  ratio: number;
  fps: number;
  /** The most time to spend getting the rest of the town ready. Little is quicker, and leaves it plain. */
  readyS: number;
  tier: Tier;
}

const TICK = 1 / 60 + 1e-6;

/** Somebody playing it, on camera whenever they `roll`. */
export class Actor extends Script {
  readonly view: GameView;
  readonly tape: Tape;
  readonly #screen: Screen;
  /** The yard they're in now. It changes when they walk or drive on into another. */
  at: GameData;
  #rolling = false;
  #till = Infinity;
  #unseen = 0;
  #ticks = 0;
  /** Where they look eases toward where they mean to, by this much a second. None is straight there. */
  easy = 0;

  constructor(at: GameData, view: GameView, state: Script['state'], screen: Screen, tape: Tape) {
    super('film', at);
    Object.assign(this, { state });
    this.input = { ...state.last, yaw: state.player.yaw, pitch: state.player.pitch };
    this.at = at;
    this.view = view;
    this.tape = tape;
    this.#screen = screen;
  }

  /** Plays on, a tick at a time, and films it if the camera's on. */
  override run(seconds: number, change: Partial<Input> = {}): this {
    this.input = { ...this.input, ...change };
    const n = Math.max(seconds > 0 ? 1 : 0, Math.round(seconds * 60));
    for (let i = 0; i < n; i++) this.#tick();
    return this;
  }

  /** The same with nobody watching at all, which is much quicker. */
  unseen(play: () => void): this {
    this.#unseen++;
    play();
    this.#unseen--;
    // It all has to catch up with where they've got to: hands, snow and whatever's in the air.
    if (!this.#unseen) this.view.render(this.state, 0, false);
    return this;
  }

  /** From here on it's on camera. */
  roll(mostS = Infinity): this {
    this.#rolling = true;
    this.#ticks = 0;
    this.#till = mostS * 60;
    return this;
  }

  cut(): this {
    this.#rolling = false;
    return this;
  }

  /** One picture of it as it is now. */
  snap(name: string): this {
    this.view.render(this.state, 0);
    this.tape.picture(name);
    return this;
  }

  /** Turns to look that way, gently. Degrees, 0 is north and right is more. */
  turn(yawDeg: number, pitchDeg: number, seconds: number, change: Partial<Input> = {}): this {
    const from = { yaw: this.input.yaw, pitch: this.input.pitch };
    const by = (yawDeg * Math.PI) / 180 - from.yaw;
    const yaw = Math.atan2(Math.sin(by), Math.cos(by));
    const pitch = (pitchDeg * Math.PI) / 180 - from.pitch;
    const n = Math.max(1, Math.round(seconds * 60));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const e = t * t * (3 - 2 * t);
      this.run(1 / 60, { ...change, yaw: from.yaw + yaw * e, pitch: from.pitch + pitch * e });
    }
    return this;
  }

  /** Walks to a spot without looking away. */
  walkTo(x: number, z: number, pace = 1, maxS = 12): this {
    const p = this.state.player;
    for (let i = 0; i < maxS * 60; i++) {
      const [dx, dz] = [x - p.x, z - p.z];
      const far = Math.hypot(dx, dz);
      if (far < 0.07) break;
      const { yaw } = this.input;
      const go = Math.min(1, far * 2.2) * pace;
      this.run(1 / 60, {
        moveX: ((dx * Math.cos(yaw) + dz * Math.sin(yaw)) / far) * go,
        moveZ: ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far) * go,
      });
    }
    return this.run(1 / 60, { moveX: 0, moveZ: 0 });
  }

  /** Which way they'd look to see a spot (degrees). */
  toward(x: number, y: number, z: number): [yaw: number, pitch: number] {
    const p = this.state.player;
    const deg = 180 / Math.PI;
    const flat = Math.hypot(x - p.x, z - p.z);
    return [
      Math.atan2(x - p.x, p.z - z) * deg,
      Math.atan2(y - p.y - this.at.player.eyeM, flat) * deg,
    ];
  }

  /**
   * Drives for a while along a line, looking the way the real controls do: from behind, or `round` from there with
   * the right stick (degrees), which is held as a player would.
   */
  drive(
    seconds: number,
    change: Partial<Input>,
    line: { x: number } | { z: number; east: boolean } | null = null,
    round: { yaw: number; pitch: number } = { yaw: 0, pitch: -9 },
  ): this {
    const { state } = this;
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      const m = state.motor;
      if (!m || !state.town) throw new Error('They have nothing to drive');
      let moveX = 0;
      if (line) {
        const along = 'x' in line;
        const north = Math.cos(m.yaw) > 0;
        const off = along
          ? (line.x - m.x) * (north ? 1 : -1)
          : line.east
            ? line.z - m.z
            : m.z - line.z;
        const want =
          (along ? (north ? 0 : Math.PI) : ((line.east ? 1 : -1) * Math.PI) / 2) +
          Math.atan2(off, 7);
        const by = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw));
        moveX = Math.max(-1, Math.min(1, by * 3));
      }
      const to = behind(m, state.town.place) + (round.yaw * Math.PI) / 180;
      const by = Math.atan2(Math.sin(to - this.input.yaw), Math.cos(to - this.input.yaw));
      this.run(1 / 60, {
        gas: 0,
        slide: false,
        blade: false,
        bladeLeft: false,
        bladeRight: false,
        moveX,
        ...change,
        yaw: this.input.yaw + by * (1 - Math.exp(-3.4 / 60)),
        pitch:
          this.input.pitch +
          ((round.pitch * Math.PI) / 180 - this.input.pitch) * (1 - Math.exp(-3 / 60)),
      });
    }
    return this;
  }

  #tick(): void {
    const { state, view } = this;
    step(state, this.input, TICK, this.at);
    if (state.motor?.on) state.player.yaw = this.input.yaw;
    const events = state.events.splice(0);
    if (this.#unseen) return;
    view.react(events);
    const to = crossing(state, this.at);
    const over = to === null ? null : cross(state, to);
    if (over) {
      this.at = over.data;
      this.input = { ...this.input, yaw: state.player.yaw };
      view.cross(over);
    }
    const every = Math.round(60 / this.#screen.fps);
    if (this.#ticks >= this.#till) this.#rolling = false;
    const due = this.#rolling && this.#ticks++ % every === 0;
    view.render(state, 1 / 60, due);
    const hit = view.knocked();
    if (hit !== null) events.push({ type: 'knock', speed: hit, ...state.player });
    if (this.#rolling) this.tape.hear(state, events);
    if (due) this.tape.frame();
  }
}

/** Sets a scene up the way the game's own main.ts does, and hands back somebody to play it. */
export async function setScene(
  data: GameData,
  scene: Scene,
  screen: Screen,
  tapeOf: (gl: WebGL2RenderingContext, sound: GameData['storms'][number]['sound']) => Tape,
): Promise<Actor> {
  const { house, icy = false, tools = ['red'], rides = [], unplowed = false, hour } = scene;
  const { front = 'plow' } = scene;
  const at = atHouse(data, house);
  const storm = stormOf(at, scene.storm);
  const snow = new SnowField(at, storm);
  const plow = unplowed !== false;
  snow.snowedIn = unplowed === true;
  snow.fall(storm, icy);
  const state = newGame(at, 'film', snow, undefined, tools);
  const canvas = document.createElement('canvas');
  document.body.replaceChildren(canvas);
  const { w, h, ratio, tier } = screen;
  const view = new GameView(canvas, at, state, {
    ...tier,
    maxPixelRatio: Math.max(ratio, tier.maxPixelRatio),
  });
  view.resize(w, h, ratio);
  view.setHour(hour);
  const yards = new Yards(data, view, { data: at, snow: state.snow, car: state.car }, house);
  letOut(state, at, townOf(data, unplowed));
  const [motor = null, ...rest] = parkedOut(data, house, rides, plow);
  state.motor = motor;
  const forSale = Object.keys(data.vehicles) as VehicleId[];
  state.others = [
    ...rest,
    ...forSale.filter((v) => !rides.includes(v)).map((v) => forSaleAt(data, v, 'sale')),
  ];
  const wears = plow ? rides.find((r) => data[front].mounts[r]) : undefined;
  state.plow = wears && front === 'plow' ? newPlow(data, wears) : null;
  state.thrower = wears && front === 'thrower' ? newThrower(data, wears) : null;
  state.sale = plow ? null : gearStand(data, 'plow');
  if (scene.route !== undefined) {
    state.route = newRoute(data, scene.route);
    startOut(state, state.route);
    state.job.off = true;
  }
  // What the clipboard says on a Career morning.
  const caller = data.career.neighbors.find((n) => (n.route ?? n.house) === (scene.route ?? house));
  view.title({
    who: caller?.name ?? '',
    what: `Overnight: ${storm.name.toLowerCase()}`,
    bill: () => '',
  });
  yards.begin(house, { storm, icy, unplowed, everyYard: false });
  // The rest of the town gets its snow, the way it does while somebody plays.
  const until = performance.now() + Math.min(screen.readyS, scene.readyS ?? 20) * 1000;
  while (performance.now() < until) {
    yards.work(state, 50);
    await new Promise((go) => setTimeout(go, 1));
  }
  view.render(state, 0, false);
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('No 3D here');
  return new Actor(at, view, state, screen, tapeOf(gl, storm.sound));
}
