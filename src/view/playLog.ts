import type { Log } from '@qcfailed/kit/logs';
import type { GameEvent } from '../core/events';
import { type Job, jobData } from '../core/job';
import type { GameState } from '../core/state';
import type { GameData } from '../data';
import type { DeviceKind } from './input/moves';

/** What the player has in their hands and in front of them this frame. */
export interface Scene {
  using: DeviceKind;
  /** The make of the controller, when that's what they're using. */
  brand?: string;
  /** The yard, a menu, or a phone being held upright. */
  screen: string;
}

const tenth = (n: number): number => Math.round(n * 10) / 10;
const litres = (m3: number): number => tenth(m3 * 1000);
const percent = (share: number): number => tenth(share * 100);

/**
 * Turns play into lines in the playtest log, for tuning: which controls, how a job goes over time,
 * and every scoop and throw. It only listens. To log something new, add a case for its event.
 */
export class PlayLog {
  readonly #log: Log;
  readonly #data: GameData;
  #scene: Scene | null = null;
  #job: Job | null = null;
  #started = false;
  #nextS = 0;
  #count = { scoops: 0, throws: 0, snowballs: 0 };
  /** Seconds spent on this job with each way to play, menus left out. */
  #with: Partial<Record<DeviceKind, number>> = {};

  constructor(log: Log, data: GameData) {
    this.#log = log;
    this.#data = data;
  }

  /** Every frame, with what happened in it. `dt` is 0 while the yard waits. */
  frame(state: GameState, events: readonly GameEvent[], scene: Scene, dt: number): void {
    this.#look(scene);
    const { job } = state;
    if (job !== this.#job) this.#begin(job);
    if (job.started && !this.#started) {
      this.#started = true;
      this.#log.log('job.start', { name: jobData(state, this.#data).name, using: scene.using });
    }
    for (const e of events) this.#react(e);
    if (!job.started) return;
    if (events.some((e) => e.type === 'cleared')) this.#log.log('job.cleared', this.#sums(job));
    if (job.done) return;
    this.#with[scene.using] = (this.#with[scene.using] ?? 0) + dt;
    if (job.workedS >= this.#nextS) {
      this.#log.log('job.progress', this.#sums(job));
      this.#nextS += this.#data.logs.progressS;
    }
  }

  #look(scene: Scene): void {
    const was = this.#scene;
    this.#scene = scene;
    if (scene.using !== was?.using || scene.brand !== was.brand) {
      const { using, brand } = scene;
      this.#log.log('controls.using', { using, ...(brand !== undefined && { brand }) });
    }
    if (scene.screen !== was?.screen) this.#log.log('screen.show', { screen: scene.screen });
  }

  /** A fresh job. One they'd started and not finished says how far it got. */
  #begin(job: Job): void {
    if (this.#job && this.#started && !this.#job.done)
      this.#log.log('job.left', this.#sums(this.#job));
    this.#job = job;
    this.#started = false;
    this.#nextS = this.#data.logs.progressS;
    this.#count = { scoops: 0, throws: 0, snowballs: 0 };
    this.#with = {};
  }

  #sums(job: Job): Record<string, unknown> {
    const spent = Object.entries(this.#with).map(([kind, s]) => [kind, tenth(s)] as const);
    return {
      percent: percent(job.share),
      workedS: tenth(job.workedS),
      ...this.#count,
      litres: litres(job.liftedM3),
      controlsS: Object.fromEntries(spent),
    };
  }

  #react(e: GameEvent): void {
    const log = this.#log;
    switch (e.type) {
      case 'lift':
        this.#count.scoops++;
        log.log('snow.scoop', { tool: e.tool, litres: litres(e.volume) });
        break;
      case 'toss':
        this.#count.throws++;
        log.log('snow.throw', { litres: litres(e.volume), gentle: tenth(e.gentle) });
        break;
      case 'throw':
        this.#count.snowballs++;
        log.log('snowball.throw', { power: tenth(e.power) });
        break;
      case 'snowmanHit':
        log.log('snowman.hit', { part: e.part, hard: e.hard, distM: tenth(e.dist) });
        break;
      case 'grab':
      case 'putDown':
        log.log(`tool.${e.type}`, { tool: e.shovel });
        break;
      case 'noSnow':
      case 'tired':
      case 'pocketFull':
        log.log(`cant.${e.type}`);
        break;
    }
  }
}
