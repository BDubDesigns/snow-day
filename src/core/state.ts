import type { GameData, ShovelId } from '../data';
import type { GameEvent } from './events';
import { newJob, type Job } from './job';
import { Rng } from './rng';
import { newSnowman, type Snowman } from './snowman';
import { SnowField } from './snowField';

/** What the player is pressing this tick. A phone, a keyboard, a bot or a server can all fill it in. */
export interface Input {
  /** Right and forward, each -1 to 1. */
  moveX: number;
  moveZ: number;
  run: boolean;
  /** Where they look (radians). Yaw 0 faces north, and turning right is positive. */
  yaw: number;
  pitch: number;
  /** The big button and the small one. Each changes with what's held. */
  main: boolean;
  second: boolean;
  /** Pick up or put down a shovel. */
  grab: boolean;
  /** Swap between snow near you and the snowballs you carry. */
  swap: boolean;
}

export const IDLE: Input = {
  moveX: 0,
  moveZ: 0,
  run: false,
  yaw: 0,
  pitch: 0,
  main: false,
  second: false,
  grab: false,
  swap: false,
};

export type ActKind =
  'none' | 'dig' | 'lift' | 'toss' | 'gather' | 'draw' | 'wind' | 'throw' | 'pack';

export interface Player {
  x: number;
  z: number;
  /** Where the feet are, eased, so footsteps and piles don't jolt the view. */
  y: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  /** How far into the snow the feet are (m). */
  sunkM: number;
  strideM: number;
  leftFoot: boolean;
  stamina: number;
  restS: number;
  /** The shovel in hand, or null for bare hands. */
  shovel: ShovelId | null;
  /** Snow on the shovel or in the arms (m³). */
  load: number;
  /** A snowball in the hand, ready to throw. */
  ball: boolean;
  /** Snowballs carried for later. */
  pocket: number;
  source: 'near' | 'carried';
  act: { kind: ActKind; s: number; done: boolean };
  /** The windup, 0 to 1. */
  power: number;
  /** Where the front edge of the blade (or the hands) is working, and how low. */
  digAt: { x: number; y: number; z: number };
  /**
   * The scoop under way. `reach` is how far ahead of the feet the edge is, `arm` how much of that the
   * arms have pushed, and `pushed` how far the blade has gone in all, walking included.
   */
  scoop: {
    reach: number;
    arm: number;
    pushed: number;
    spill: number;
    yaw: number;
    pitch: number;
    restS: number;
  };
  /** Where a toss is going: settled the moment it starts. `gentle` is 1 for tipping it out close by. */
  tossTo: { x: number; y: number; z: number; gentle: number };
  /** A press does one job. These stay set until the button comes up. */
  mainSpent: boolean;
  secondSpent: boolean;
  grabSpent: boolean;
  swapSpent: boolean;
}

export interface ShovelItem {
  id: ShovelId;
  x: number;
  z: number;
  y: number;
  yaw: number;
  held: boolean;
}

export type BodyKind = 'ball' | 'clump' | 'head' | 'hat';

/** Something in the air (or a hat lying in the snow). */
export interface Body {
  id: number;
  kind: BodyKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  /** Snow it carries (m³), for what it leaves where it lands. */
  volume: number;
  power: number;
  ageS: number;
  resting: boolean;
  fromX: number;
  fromZ: number;
}

export interface GameState {
  elapsedS: number;
  ticks: number;
  /** Time not yet played out in whole ticks. */
  spareS: number;
  rng: Rng;
  snow: SnowField;
  player: Player;
  shovels: ShovelItem[];
  bodies: Body[];
  nextBody: number;
  snowman: Snowman;
  job: Job;
  /** Everything since the view last looked. */
  events: GameEvent[];
  last: Input;
}

/** A fresh yard. The same seed and the same input always play out the same way. */
export function newGame(
  data: GameData,
  seed: number | string,
  snow = new SnowField(data),
): GameState {
  const { spawn, shovelSpots } = data.yard;
  const yaw = (spawn.yawDeg * Math.PI) / 180;
  const pitch = (spawn.pitchDeg * Math.PI) / 180;
  return {
    elapsedS: 0,
    ticks: 0,
    spareS: 0,
    rng: new Rng(seed),
    snow,
    player: {
      x: spawn.x,
      z: spawn.z,
      y: snow.heightAt(spawn.x, spawn.z, true),
      vx: 0,
      vz: 0,
      yaw,
      pitch,
      sunkM: 0,
      strideM: 0,
      leftFoot: false,
      stamina: 1,
      restS: 0,
      shovel: data.jobs[0].shovel,
      load: 0,
      ball: false,
      pocket: 0,
      source: 'near',
      act: { kind: 'none', s: 0, done: false },
      power: 0,
      digAt: { x: spawn.x, y: 0, z: spawn.z },
      scoop: { reach: 1, arm: 0, pushed: 0, spill: 0, yaw, pitch, restS: 0 },
      tossTo: { x: spawn.x, y: 0, z: spawn.z, gentle: 0 },
      mainSpent: false,
      secondSpent: false,
      grabSpent: false,
      swapSpent: false,
    },
    shovels: [
      { id: data.jobs[0].shovel, x: spawn.x, z: spawn.z, y: 0, yaw, held: true },
      ...shovelSpots.map((s) => ({
        id: s.shovel,
        x: s.x,
        z: s.z,
        y: snow.heightAt(s.x, s.z),
        yaw: (s.yawDeg * Math.PI) / 180,
        held: false,
      })),
    ],
    bodies: [],
    nextBody: 1,
    snowman: newSnowman(data),
    job: newJob(),
    events: [],
    last: { ...IDLE, yaw, pitch },
  };
}

/** Starts the yard over in place, under the same storm or another, so everything holding on to this state sees the fresh one. */
export function restart(
  state: GameState,
  data: GameData,
  seed: number | string,
  storm = state.snow.storm,
): void {
  state.snow.fall(storm);
  Object.assign(state, newGame(data, seed, state.snow));
}
