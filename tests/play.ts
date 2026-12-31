import {
  loadGameData,
  parseGameData,
  rawGameData,
  type GameData,
  type ShovelId,
} from '../src/data';
import { newGame, type GameState, type Input } from '../src/core/state';
import { tick } from '../src/core/step';
import { type Career, fromSave } from '../src/core/career';

/** The game just as it ships. */
export const game = loadGameData();
/** The same, with the brush for sale as well, which the shop's holding back for now. */
export const stocked: GameData = parseGameData({
  ...rawGameData,
  career: { ...rawGameData.career, later: ['blower'] },
});
/** The same, but with nothing along the walk in the first yard, for trying the tools out in the open. */
export const data: GameData = { ...game, yard: { ...game.yard, blocks: [] } };

/** A player with a script: holds buttons for a while, a tick at a time. */
export class Script {
  readonly state: GameState;
  /** The game's data, or a copy of it at another house. */
  readonly data: GameData;
  input: Input;

  constructor(seed = 'test', at = data) {
    this.data = at;
    this.state = newGame(at, seed);
    this.input = { ...this.state.last };
  }

  /** Hands them a shovel, or none at all, with any other lying a long way off. */
  give(id: ShovelId | null): this {
    const { state } = this;
    state.player.shovel = id;
    state.shovels = id ? [{ id, x: 0, z: 0, y: 0, yaw: 0, held: true }] : [];
    return this;
  }

  run(seconds: number, change: Partial<Input> = {}): this {
    this.input = { ...this.input, ...change };
    const ticks = Math.round(seconds / data.timing.tickS);
    for (let i = 0; i < ticks; i++) tick(this.state, this.input, this.data);
    return this;
  }

  tap(button: 'main' | 'second' | 'grab' | 'swap' | 'source' | 'tool' | 'toolBack'): this {
    return this.run(0.05, { [button]: true }).run(0.05, { [button]: false });
  }

  put(x: number, z: number, yaw = 0, pitch = 0): this {
    Object.assign(this.state.player, { x, z, y: this.state.snow.heightAt(x, z, true) });
    return this.run(0.02, { yaw, pitch });
  }

  /** Looks straight at a spot, `y` metres up. */
  face(x: number, y: number, z: number): this {
    const p = this.state.player;
    const flat = Math.hypot(x - p.x, z - p.z);
    return this.run(0.02, {
      yaw: Math.atan2(x - p.x, -(z - p.z)),
      pitch: Math.atan2(y - (p.y + data.player.eyeM), flat),
    });
  }

  /** Brings the clipboard up and signs it, if everything on it's checked. */
  sign(): this {
    const { job, player } = this.state;
    if (!job.ready || job.done) return this;
    this.run(1, { main: false });
    if (!player.board) this.run(0.05, { board: true }).run(0.05, { board: false });
    return this.run(data.jobs[0].signS + 0.1, { main: true }).run(0.1, { main: false });
  }

  /** Counts events of one type, wherever they are in the log. */
  saw(type: string): number {
    return this.state.events.filter((e) => e.type === type).length;
  }
}

/** A career with this changed in it, on a morning with whoever would call for it then, and the first days behind it. */
export function morning(career: Career, change: Partial<Career> = {}): Career {
  // Who called is left out, so it's dealt again.
  const past = { everybody: career.everybody ?? 0 };
  const saved = { version: 1, ...career, ...past, ...change, calls: undefined };
  const dealt = fromSave(game, JSON.stringify(saved));
  if (!dealt) throw new Error('Nobody could have a career like that');
  return dealt;
}
