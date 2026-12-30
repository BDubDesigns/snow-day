// Draws the real game with no browser (headless-gl), for looking at it from the player's own view.
import { writeFileSync } from 'node:fs';
import { createCanvas } from 'gl';
import { IDLE, newGame, type GameState, type Input } from '../../src/core/state';
import { SnowField } from '../../src/core/snowField';
import { step } from '../../src/core/step';
import { stormOf } from '../../src/core/storm';
import { atHouse } from '../../src/core/house';
import { loadGameData, type GameData, type Tier } from '../../src/data';
import { GameView } from '../../src/view/gameView';

export const data = loadGameData();

const { phone, pc } = data.look.tiers;
const tierOf = (id: string): Tier => {
  const level = data.graphics.levels.find((l) => l.id === id)?.tier;
  return level ?? (id === 'pc' ? pc : phone);
};

export class Rig {
  readonly state: GameState;
  data: GameData;
  readonly view: GameView;
  readonly #gl: WebGL2RenderingContext;
  input: Input;
  readonly w: number;
  readonly h: number;

  constructor(
    w: number,
    h: number,
    /** What a phone or a computer starts with, or any level by its id. */
    tier = 'phone',
    storm?: string,
    house?: string,
  ) {
    const at = (this.data = atHouse(data, house));
    this.w = w;
    this.h = h;
    const canvas = createCanvas(w, h) as unknown as HTMLCanvasElement;
    this.#gl = canvas.getContext('webgl2', { antialias: true }) as WebGL2RenderingContext;
    this.state = newGame(at, 'shots', new SnowField(at, stormOf(at, storm)));
    this.view = new GameView(canvas, at, this.state, tierOf(tier), this.#gl);
    this.view.resize(w, h, 1);
    this.input = { ...IDLE, yaw: this.state.player.yaw, pitch: this.state.player.pitch };
  }

  /** Plays on. Nothing is painted until `save`, since painting is slow here. */
  run(seconds: number, change: Partial<Input> = {}, draw = 0): this {
    this.input = { ...this.input, ...change };
    const n = Math.max(1, Math.round(seconds * 60));
    for (let i = 0; i < n; i++) {
      step(this.state, this.input, 1 / 60 + 1e-6, this.data);
      this.view.react(this.state.events.splice(0));
      this.view.render(this.state, 1 / 60, i >= n - draw);
    }
    return this;
  }

  /** One frame of a 120 a second screen, painted. */
  half(): this {
    if (++this.#halves % 2) step(this.state, this.input, 1 / 60 + 1e-6, this.data);
    this.view.react(this.state.events.splice(0));
    this.view.render(this.state, 1 / 120);
    return this;
  }
  #halves = 0;

  look(yawDeg: number, pitchDeg: number): this {
    this.input = {
      ...this.input,
      yaw: (yawDeg * Math.PI) / 180,
      pitch: (pitchDeg * Math.PI) / 180,
    };
    return this;
  }

  face(x: number, y: number, z: number): this {
    const p = this.state.player;
    const flat = Math.hypot(x - p.x, z - p.z);
    this.input = {
      ...this.input,
      yaw: Math.atan2(x - p.x, -(z - p.z)),
      pitch: Math.atan2(y - (p.y + data.player.eyeM), flat),
    };
    return this;
  }

  put(x: number, z: number): this {
    Object.assign(this.state.player, { x, z, y: this.state.snow.heightAt(x, z, true) });
    return this;
  }

  /** Raw RGBA, bottom row first; tools/shots/png.py turns it into a picture. */
  save(name: string): this {
    this.view.render(this.state, 0);
    return this.grab(name);
  }

  /** The same for whatever was painted last, like one of the view's stills. */
  grab(name: string): this {
    const px = new Uint8Array(this.w * this.h * 4);
    this.#gl.readPixels(0, 0, this.w, this.h, this.#gl.RGBA, this.#gl.UNSIGNED_BYTE, px);
    writeFileSync(`/tmp/shots/${name}.${this.w}x${this.h}.raw`, px);
    return this;
  }
}
