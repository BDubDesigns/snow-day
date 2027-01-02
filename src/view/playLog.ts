import type { Log } from '@qcfailed/kit/logs';
import type { GameEvent } from '../core/events';
import { type Job, jobOn } from '../core/job';
import type { Mode } from '../core/recipe';
import type { GameState } from '../core/state';
import type { GameData } from '../data';
import { DriveLog } from './driveLog';
import type { DeviceKind } from './input/moves';

/** What the player has in their hands and in front of them this frame. */
export interface Scene {
  using: DeviceKind;
  /** The make of the controller, when that's what they're using. */
  brand?: string;
  /** The yard, a menu, or a phone being held upright. */
  screen: string;
  /** Which house they're at. */
  house?: string;
  /** Arcade or Career, once they've picked. */
  mode?: Mode;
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
  readonly #drive: DriveLog;
  #scene: Scene | null = null;
  #job: Job | null = null;
  #started = false;
  #nextS = 0;
  #count = { scoops: 0, throws: 0, snowballs: 0, chops: 0, slabs: 0, hops: 0 };
  /** This go on the trampoline, until they stop. */
  #bounces = { times: 0, topMps: 0 };
  /** Brushing the car: how long, and how much has fallen off it since the last line. */
  #brush = { s: 0, nextS: Infinity, shedM3: 0 };
  /** Salt shaken since the last line about it: how long, and how much. */
  #sprinkled = { s: 0, lb: 0 };
  /** Seconds spent on this job with each way to play, menus left out. */
  #with: Partial<Record<DeviceKind, number>> = {};

  constructor(log: Log, data: GameData) {
    this.#log = log;
    this.#data = data;
    this.#drive = new DriveLog(log, data.logs.drive);
  }

  /** Every frame, with what happened in it. `dt` is 0 while the yard waits. */
  frame(state: GameState, events: readonly GameEvent[], scene: Scene, dt: number): void {
    this.#look(scene);
    const job = jobOn(state);
    if (job !== this.#job) this.#begin(job);
    if (job.started && !this.#started) {
      this.#started = true;
      this.#log.log('job.start', {
        name: job.name,
        ...this.#morning(state, scene),
        using: scene.using,
      });
    }
    for (const e of events) this.#react(e);
    const { times, topMps } = this.#bounces;
    if (times > 0 && state.player.hop.at === 'ground') {
      if (times > 1) this.#log.log('mat.bounced', { times, topMps: tenth(topMps) });
      this.#bounces = { times: 0, topMps: 0 };
    }
    if (events.some((e) => e.type === 'blade' || e.type === 'intake')) this.#plowing(state);
    this.#drive.frame(state.motor, dt);
    this.#brushing(state, scene, dt);
    if (!job.started) return;
    if (events.some((e) => e.type === 'cleared')) this.#log.log('job.cleared', this.#sums(job));
    if (job.done) return;
    this.#with[scene.using] = (this.#with[scene.using] ?? 0) + dt;
    if (job.workedS >= this.#nextS) {
      this.#log.log('job.progress', this.#sums(job));
      this.#nextS += this.#data.logs.progressS;
    }
  }

  /** What fell, where they are, and which way they're playing. */
  #morning(state: GameState, { house, mode }: Scene): Record<string, unknown> {
    const { storm, icy } = state.snow;
    return {
      ...(mode && { mode }),
      storm: storm.id,
      icy,
      ...(house !== undefined && { house }),
    };
  }

  /** The blade or the blower went down or came up: which way it throws, and how much it's moved since they started. */
  #plowing({ plow, thrower }: GameState): void {
    if (thrower)
      this.#log.log(thrower.down ? 'thrower.down' : 'thrower.up', {
        throws: thrower.way < 0 ? 'left' : 'right',
        metres: Math.round(thrower.went),
        m3: tenth(thrower.moved),
      });
    if (!plow) return;
    this.#log.log(plow.down ? 'plow.down' : 'plow.up', {
      throws: plow.way < 0 ? 'left' : plow.way > 0 ? 'right' : 'ahead',
      metres: Math.round(plow.went),
      m3: tenth(plow.moved),
    });
  }

  /** How the car's coming along, every so often while they brush. */
  #brushing(state: GameState, scene: Scene, dt: number): void {
    const { act } = state.player;
    const b = this.#brush;
    if (act.kind === 'sweep') {
      if (b.s === 0) this.#log.log('car.start', this.#morning(state, scene));
      b.s += dt;
    }
    if (b.s <= b.nextS || b.s === 0) return;
    b.nextS += this.#data.logs.progressS;
    this.#log.log('car.progress', {
      percent: percent(state.carShare),
      brushS: tenth(b.s),
      fellLitres: litres(b.shedM3),
    });
    b.shedM3 = 0;
  }

  #look(scene: Scene): void {
    const was = this.#scene;
    this.#scene = scene;
    if (scene.using !== was?.using || scene.brand !== was.brand) {
      const { using, brand } = scene;
      this.#log.log('controls.using', { using, ...(brand !== undefined && { brand }) });
    }
    if (scene.mode && scene.mode !== was?.mode) this.#log.log('mode.play', { mode: scene.mode });
    if (scene.screen !== was?.screen) this.#log.log('screen.show', { screen: scene.screen });
  }

  /** A fresh job. One they'd started and not finished says how far it got. */
  #begin(job: Job): void {
    if (this.#job && this.#started && !this.#job.done)
      this.#log.log('job.left', this.#sums(this.#job));
    this.#job = job;
    this.#started = false;
    // They may have come back to one they'd put some time in on already.
    const { progressS } = this.#data.logs;
    this.#nextS = (Math.floor(job.workedS / progressS) + 1) * progressS;
    this.#count = { scoops: 0, throws: 0, snowballs: 0, chops: 0, slabs: 0, hops: 0 };
    this.#with = {};
    this.#brush = { s: 0, nextS: progressS, shedM3: 0 };
    this.#sprinkled = { s: 0, lb: 0 };
  }

  #sums(job: Job): Record<string, unknown> {
    const spent = Object.entries(this.#with).map(([kind, s]) => [kind, tenth(s)] as const);
    return {
      percent: percent(job.share),
      workedS: tenth(job.workedS),
      ...this.#count,
      litres: litres(job.liftedM3),
      saltLb: tenth(job.saltLb),
      blownS: tenth(job.blownS),
      controlsS: Object.fromEntries(spent),
    };
  }

  #react(e: GameEvent): void {
    const log = this.#log;
    switch (e.type) {
      case 'hop':
        this.#count.hops++;
        break;
      case 'onMat':
        log.log('mat.on', { clear: percent(e.clear), springs: e.springs });
        break;
      case 'bounce':
        this.#bounces.times = e.times;
        this.#bounces.topMps = Math.max(this.#bounces.topMps, e.speed);
        break;
      case 'lift':
        this.#count.scoops++;
        log.log('snow.scoop', { tool: e.tool, litres: litres(e.volume) });
        break;
      case 'toss':
        this.#count.throws++;
        log.log('snow.throw', { litres: litres(e.volume), gentle: tenth(e.gentle) });
        break;
      case 'dropped':
        log.log('steps.push', { tool: e.tool, litres: litres(e.volume) });
        break;
      case 'dump':
        this.#count.throws++;
        log.log('snow.dump', {
          tool: e.tool,
          litres: litres(e.volume),
          side: e.side < 0 ? 'left' : 'right',
        });
        break;
      case 'lit':
      case 'doused':
        log.log(`toy.${e.type}`, { toy: e.toy });
        break;
      case 'bang':
        if (!e.theirs)
          log.log('toy.bang', {
            toy: e.toy,
            litres: litres(e.volume),
            holeM: tenth(e.r),
            awayM: tenth(e.away),
          });
        break;
      case 'throw':
        if (e.toy) {
          log.log('toy.throw', { toy: e.toy, power: tenth(e.power) });
          break;
        }
        this.#count.snowballs++;
        log.log('snowball.throw', { power: tenth(e.power) });
        break;
      case 'snowmanHit':
        log.log('snowman.hit', { part: e.part, hard: e.hard, distM: tenth(e.dist) });
        break;
      case 'waved':
        log.log('neighbor.wave', { house: e.house, why: e.why });
        break;
      case 'flinched':
        log.log('neighbor.flinch', { house: e.house });
        break;
      case 'grab':
      case 'putDown':
        log.log(`tool.${e.type}`, { tool: e.shovel });
        break;
      case 'tool':
        log.log('tool.switch', { to: e.to, by: e.by });
        break;
      case 'shoved':
        log.log('snow.push', {
          litres: litres(e.volume),
          s: tenth(e.seconds),
          metres: tenth(e.metres),
          maxKg: tenth(e.maxKg),
          ran: e.ran,
          ...(e.way && { way: e.way }),
          stuck: e.stuckM !== null,
          ...(e.stuckM !== null && { stuckAtM: tenth(e.stuckM) }),
          ...(e.refused && { refused: true }),
        });
        break;
      case 'turned':
        log.log('pusher.turn', { way: e.way });
        break;
      case 'blows':
        if (!e.on && e.metres > 0.1)
          log.log('snow.blow', {
            litres: litres(e.volume),
            s: tenth(e.seconds),
            metres: tenth(e.metres),
          });
        break;
      case 'chute':
        log.log('blower.chute', { way: e.way });
        break;
      case 'blowerStops':
        log.log('cant.blow', { why: e.why });
        break;
      case 'chop':
        this.#count.chops++;
        log.log('ice.chop', { steel: e.steel, litres: litres(e.volume), cracked: e.cracked });
        break;
      case 'pry':
        this.#count.slabs++;
        log.log('ice.pry', {
          tool: e.tool,
          s: tenth(e.seconds),
          litres: litres(e.volume),
          open: percent(e.open),
        });
        break;
      case 'clunk':
        log.log('cant.pry');
        break;
      case 'salt':
        // It comes every tick, so one line for each second of shaking.
        this.#sprinkled.s += this.#data.timing.tickS;
        this.#sprinkled.lb += e.pounds;
        if (this.#sprinkled.s < 1) break;
        log.log('ice.salt', {
          onIce: percent(e.share),
          onSnow: percent(e.onSnow),
          lb: Math.round(this.#sprinkled.lb * 100) / 100,
        });
        this.#sprinkled = { s: 0, lb: 0 };
        break;
      case 'iceSeen':
      case 'slushy':
      case 'iceGone':
        log.log(`ice.${e.type === 'iceSeen' ? 'seen' : e.type === 'slushy' ? 'slush' : 'gone'}`);
        break;
      case 'shed':
        this.#brush.shedM3 += e.volume;
        break;
      case 'wentIn':
        log.log(`${e.to}.walkedIn`);
        break;
      case 'carClear':
        log.log('car.cleared', { brushS: tenth(this.#brush.s) });
        break;
      case 'checked':
      case 'erased':
        log.log(`clip.${e.type}`, { line: e.line });
        break;
      case 'parked':
        this.#log.log('drive.parked', { at: e.at, mission: e.mission });
        break;
      case 'fence':
        this.#log.log('drive.fence', { many: e.many, mps: tenth(e.speed) });
        break;
      case 'keepOff':
      case 'parkFirst':
        this.#log.log(`drive.${e.type}`);
        break;
      case 'board':
        if (e.up) log.log('clip.up');
        break;
      case 'ready':
      case 'shut':
        log.log(`clip.${e.type}`);
        break;
      case 'bump':
        log.log('tool.bump');
        break;
      case 'plowStuck':
        log.log('plow.stuck', { kg: Math.round(e.kg) });
        break;
      case 'through':
        log.log('drift.through');
        break;
      case 'tooDeep':
        log.log('cant.getThrough', { plow: e.plow });
        break;
      case 'stuck':
        log.log('cant.push');
        break;
      case 'refused':
        log.log('cant.pushAgain');
        break;
      case 'unstuck':
        log.log('snow.freed');
        break;
      case 'noSnow':
      case 'tired':
      case 'pocketFull':
        log.log(`cant.${e.type}`);
        break;
    }
  }
}
