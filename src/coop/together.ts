import { inHand, toyIds } from '../core/belt';
import { signedToo } from '../core/job';
import { type Patch, TOSSED } from '../core/snowField';
import { isStorm } from '../core/storm';
import type { Body, BodyKind, GameState } from '../core/state';
import type { GameData, Recipe } from '../data';
import { Reader, Writer } from './bytes';
import { Friend } from './friend';
import { readRow, rowOf } from './moves';
import { type Field, Shared } from './shared';
import { type Done, readDeeds, readSaid, type Said, worthTelling, write, writeDeeds } from './talk';

// Two players in one yard. Each one's game plays its own player by the very same rules as ever, on its
// own copy of the yard, so nothing they do waits for the other. What goes between them is what became of
// it: which squares of snow changed, what's in the air, and where they are. The yard belongs to whoever
// started it. A friend can go and come back, and finds it as it is by then.

/** What carries messages between them. `sure` ones all get there, in order. The rest are quick, and may not. */
export interface Pipe {
  send: (sure: boolean, bytes: Uint8Array) => void;
  /** Bytes still waiting to go. */
  readonly waiting: number;
  close: () => void;
}

/** The yard to lay, as one game tells the other. */
export type Plan = Pick<Recipe, 'house' | 'storm' | 'icy'> & {
  /** Whoever's yard it is has the toys, so a friend gets to play with them too. */
  toys?: boolean;
};

export interface Hooks {
  /** A friend's game lays the yard they've been let into, and says where that is. */
  lay: (plan: Plan) => { state: GameState; data: GameData };
  /** The other player's there now, and can be seen. */
  met: () => void;
  /** They've gone, and why. */
  parted: (why: Why) => void;
  /** What their work has just thrown up. */
  deeds: (all: readonly Done[]) => void;
}

/** Why somebody's gone: they left, the host ended it, the two games aren't the same build, or nothing's been heard. */
export type Why = Extract<Said, { t: 'bye' }>['why'];

const SNOW = 1;
const MOVES = 2;
const SAID = 3;
const BODIES = 4;
const DEEDS = 5;

const BODY_KINDS: readonly BodyKind[] = ['clump', 'ball', 'head', 'hat', 'toy', 'arm'];
/** How many numbers go with each thing in the air, and how many of theirs there can be at once. */
const BODY = 16;
const MOST_BODIES = 200;
/** This many messages that make no sense, or this many in a second, and it isn't our game on the other end. */
const MOST_BAD = 20;
const MOST_A_SECOND = 400;

export class Together {
  readonly host: boolean;
  readonly #build: string;
  readonly #data: GameData;
  readonly #hooks: Hooks;
  /** The yard they share, once it's laid, and its number. */
  #yard: { state: GameState; data: GameData; plan: Plan } | null = null;
  #epoch = 0;
  #grids: Shared[] = [];
  /** How the yard lay to begin with, as one number, worked out when it was laid. */
  #began = 0;
  #pipe: Pipe | null = null;
  /** How far along it is with whoever's there: saying hello, laying the yard, sending the snow, or playing. */
  #stage: 'alone' | 'hello' | 'laying' | 'filling' | 'playing' = 'alone';
  #friend: Friend | null = null;
  #filling: Generator | null = null;
  /** The last message about snow sent, and the last of theirs read. */
  #sent = 0;
  #seen = 0;
  #heardAt = 0;
  #now = 0;
  #away = false;
  #due = { snow: 0, moves: 0, job: 0 };
  #deeds: Done[] = [];
  /** The last thing in the air they've been told of. */
  #lastBody = 0;
  /** What friends who've left since had lifted (m³), and whoever's there now. */
  #helped = { before: 0, now: 0 };
  #bad = 0;
  #count = { at: 0, n: 0 };
  /** Bytes sent and got since it started, for the playtest log. */
  readonly bytes = { out: 0, in: 0 };

  constructor(host: boolean, build: string, data: GameData, hooks: Hooks) {
    this.host = host;
    this.#build = build;
    this.#data = data;
    this.#hooks = hooks;
  }

  get playing(): boolean {
    return this.#stage === 'playing';
  }

  /** Somebody's on the other end, whether they're in the yard yet or not. */
  get linked(): boolean {
    return this.#pipe !== null;
  }

  /** The other player, once there's anything to see of them. */
  get friend(): Friend | null {
    return this.playing && this.#friend?.here ? this.#friend : null;
  }

  /** They've said they're looking at something else, or nothing's come from them for a while. */
  get quiet(): 'away' | 'quiet' | null {
    if (!this.playing) return null;
    if (this.#away) return 'away';
    return this.#now - this.#heardAt > this.#data.coop.quietS ? 'quiet' : null;
  }

  /** The host has laid a yard, just now. Anybody who's there comes along to it. */
  begin(state: GameState, data: GameData, plan: Plan): void {
    this.#open(state, data, plan, (this.#epoch + 1) % 256);
    if (this.#pipe && this.#stage !== 'hello') this.#tellYard();
  }

  /** The yard as it lies right now is what both of them start from. */
  #open(state: GameState, data: GameData, plan: Plan, epoch: number): void {
    if (this.#yard && this.#yard.state.snow !== state.snow) this.#close(this.#yard.state.snow);
    this.#yard = { state, data, plan };
    this.#epoch = epoch;
    this.#filling = null;
    this.#lastBody = 0;
    this.#helped = { before: 0, now: 0 };
    this.#deeds = [];
    const { snow, car } = state;
    snow.heard = [];
    // Salt works on whatever's there, whoever put it down, so only one of them can have it do that.
    snow.melts = this.host;
    this.#grids = gridsOf(state, data, this.host);
    this.#began = this.#sum();
    car.changed.top = car.changed.cling = true;
  }

  /** Somebody's on the line. */
  join(pipe: Pipe, now: number): void {
    this.#pipe = pipe;
    this.#stage = 'hello';
    this.#heardAt = this.#now = now;
    this.#friend = null;
    this.#away = false;
    this.#sent = this.#seen = this.#bad = 0;
    this.#say({ t: 'hi', build: this.#build });
  }

  /** The line's gone, or they are. */
  part(why: Why): void {
    const pipe = this.#pipe;
    if (!pipe) return;
    this.#pipe = null;
    this.#stage = 'alone';
    this.#filling = null;
    this.#friend = null;
    this.#helped = { before: this.#helped.before + this.#helped.now, now: 0 };
    if (this.#yard) this.#yard.state.friend = null;
    pipe.close();
    this.#hooks.parted(why);
  }

  /** Says goodbye, and leaves. */
  leave(why: Why): void {
    this.#say({ t: 'bye', why });
    this.part(why);
    const snow = this.#yard?.state.snow;
    if (snow) this.#close(snow);
  }

  /** Done with a yard's snow, so it goes back to being nobody's but the game's own. */
  #close(snow: GameState['snow']): void {
    snow.heard = null;
    snow.melts = true;
  }

  /** They've put the page away, or come back to it. */
  away(is: boolean): void {
    this.#say({ t: 'away', is });
  }

  /** Before the yard's played on: the other player goes to where they are by now. */
  before(now: number): void {
    // After a while with the page put away, there's a moment to catch up with what came meanwhile.
    if (now - this.#now > 1) this.#heardAt = Math.max(this.#heardAt, now - this.#data.coop.quietS);
    this.#now = now;
    this.#friend?.move(now);
    const { friend } = this;
    if (this.#yard)
      this.#yard.state.friend = friend ? { x: friend.player.x, z: friend.player.z } : null;
  }

  /** Once it has been: tells them what came of it. */
  after(events: GameState['events']): void {
    const now = this.#now;
    const { coop } = this.#data;
    const yard = this.#yard;
    if (!yard) return;
    const { state } = yard;
    const due = (what: 'snow' | 'moves' | 'job', perS: number): boolean => {
      if (now < this.#due[what]) return false;
      // Never a burst of them to catch up.
      this.#due[what] = Math.max(this.#due[what] + 1 / perS, now);
      return true;
    };
    if (!this.#pipe) {
      // Nobody to tell, but whoever comes will want to know.
      if (due('snow', 1)) this.#notice(state);
      return;
    }
    const silent = now - this.#heardAt;
    if (silent > (this.#away ? coop.awayS : coop.goneS)) {
      this.part('lost');
      return;
    }
    if (this.#stage === 'filling') this.#fill();
    // How much there is to send while they're being let in is no matter: it's told in order.
    const telling = this.playing || this.#stage === 'filling';
    if (telling && this.#pipe.waiting < coop.waitingB && due('snow', coop.snowHz))
      this.#tellSnow(state);
    if (!this.playing) return;
    this.#tellBodies(state);
    for (const e of events) {
      if (e.type === 'cleared') this.#say({ t: 'done', epoch: this.#epoch, old: false });
      if (e.type === 'snowmanHit' || e.type === 'crumble' || e.type === 'rebuilt')
        this.#tellMan(state);
    }
    if (this.#deeds.length < 24) this.#deeds.push(...worthTelling(events));
    if (due('moves', coop.movesHz)) {
      const at = new Uint8Array(new Float64Array([now]).buffer);
      this.#send(false, MOVES, at, new Uint8Array(rowOf(state.player).buffer));
      if (this.#deeds.length) this.#send(false, DEEDS, writeDeeds(this.#deeds.slice(0, 24)));
      this.#deeds = [];
    }
    if (due('job', 1 / coop.jobS)) this.#tellJob(state);
  }

  // ---- What goes out ----

  #send(sure: boolean, kind: number, ...parts: Uint8Array[]): void {
    const all = new Uint8Array(1 + parts.reduce((sum, p) => sum + p.length, 0));
    all[0] = kind;
    let n = 1;
    for (const p of parts) {
      all.set(p, n);
      n += p.length;
    }
    this.bytes.out += all.length;
    this.#pipe?.send(sure, all);
  }

  #say(what: Said): void {
    this.#send(true, SAID, write(what));
  }

  #tellYard(): void {
    if (!this.#yard) return;
    this.#stage = 'laying';
    const { house, storm, icy, toys = false } = this.#yard.plan;
    this.#say({ t: 'yard', epoch: this.#epoch, house, storm, icy, toys });
  }

  /** Every square that may have changed since last time. */
  #heard(state: GameState): Patch[] {
    const all = state.snow.heard ?? [];
    state.snow.heard = [];
    return all;
  }

  #notice(state: GameState): void {
    const [snow, ...rest] = this.#grids;
    snow?.notice(this.#heard(state));
    for (const g of rest) g.notice([g.whole]);
  }

  /** Opens a message about snow, and hands on a way to send it each time it's grown long enough. */
  #snowMessages(whole: boolean): { w: Writer; flush: () => number; end: () => void } {
    const w = new Writer();
    let head = 0;
    const start = (): void => {
      w.cut(0);
      w.byte(this.#epoch);
      w.byte(whole ? 1 : 0);
      w.whole(++this.#sent);
      w.whole(this.#seen);
      head = w.length;
    };
    const end = (): void => {
      if (w.length > head) this.#send(true, SNOW, w.bytes());
      else this.#sent--;
    };
    start();
    const flush = (): number => {
      if (w.length > this.#data.coop.messageB) {
        end();
        start();
      }
      return this.#sent;
    };
    return { w, flush, end };
  }

  #tellSnow(state: GameState): void {
    const { w, flush, end } = this.#snowMessages(false);
    const [snow, ...rest] = this.#grids;
    snow?.changes(this.#heard(state), w, flush);
    // The car and the ice are small enough to look over whole.
    for (const g of rest) g.changes([g.whole], w, flush);
    end();
  }

  /** Sends a friend who's just come some more of the yard as it stands, as fast as it'll go. */
  #fill(): void {
    const { waitingB } = this.#data.coop;
    for (let i = 0; i < 400 && this.#filling && (this.#pipe?.waiting ?? 0) < waitingB; i++)
      if (this.#filling.next().done) {
        this.#filling = null;
        const state = this.#yard?.state;
        if (!state) return;
        this.#tellMan(state);
        this.#tellJob(state);
        if (state.job.done) this.#say({ t: 'done', epoch: this.#epoch, old: true });
        this.#say({ t: 'go', epoch: this.#epoch });
        this.#play();
      }
  }

  *#everything(all: boolean): Generator<void> {
    const { w, flush, end } = this.#snowMessages(true);
    for (const g of this.#grids) yield* g.everything(w, flush, all);
    end();
  }

  #tellBodies(state: GameState): void {
    const fresh = state.bodies.filter((b) => !b.theirs && b.id > this.#lastBody);
    this.#lastBody = state.nextBody - 1;
    if (!fresh.length) return;
    const row = fresh.flatMap((b) => [
      BODY_KINDS.indexOf(b.kind),
      b.x,
      b.y,
      b.z,
      b.vx,
      b.vy,
      b.vz,
      b.r,
      b.volume,
      b.power,
      b.wet,
      b.broken,
      b.packed,
      b.blown ? 1 : 0,
      b.toy ? toyIds.indexOf(b.toy) : -1,
      b.fuseS ?? 0,
    ]);
    const bytes = new Uint8Array(new Float32Array(row).buffer);
    this.#send(true, BODIES, Uint8Array.of(this.#epoch), bytes);
  }

  #tellMan(state: GameState): void {
    if (!state.snowman) return;
    const { headHp, middleHp, hatOn, stump, rebuildS, hits, push } = state.snowman;
    this.#say({
      t: 'man',
      epoch: this.#epoch,
      headHp,
      middleHp,
      hatOn,
      stump,
      rebuildS,
      hits,
      push: { ...push, count: push.count % 1000 },
    });
  }

  #tellJob(state: GameState): void {
    const { startM3, workedS, started, lines, liftedM3, saltLb } = state.job;
    this.#say({
      t: 'job',
      epoch: this.#epoch,
      startM3,
      workedS,
      started,
      before: lines.map((l) => l.before),
      lifted: liftedM3,
      saltLb,
      caps: [...state.car.caps],
    });
  }

  #play(): void {
    this.#stage = 'playing';
    this.#friend = new Friend(
      (this.#yard as { state: GameState }).state.player,
      this.#data.coop.behindS,
    );
    this.#lastBody = (this.#yard as { state: GameState }).state.nextBody - 1;
    this.#hooks.met();
  }

  // ---- What comes in ----

  /** A message from the other game. Anything that isn't what it should be is thrown away. */
  got(bytes: Uint8Array, now: number): void {
    if (!this.#pipe) return;
    this.bytes.in += bytes.length;
    if (now - this.#count.at > 1) this.#count = { at: now, n: 0 };
    let fine = ++this.#count.n <= MOST_A_SECOND;
    try {
      fine &&= this.#read(bytes, now);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      fine = false;
    }
    if (fine) this.#heardAt = now;
    else if (++this.#bad > MOST_BAD) this.part('lost');
  }

  #read(bytes: Uint8Array, now: number): boolean {
    const body = bytes.subarray(1);
    switch (bytes[0]) {
      case SAID: {
        const said = readSaid(body);
        if (said) this.#hear(said);
        return said !== null;
      }
      case SNOW:
        return this.#takeSnow(body);
      case MOVES: {
        const row = readRow(body.subarray(8));
        const at = new Float64Array(body.slice(0, 8).buffer)[0] as number;
        if (!row || !Number.isFinite(at)) return false;
        if (this.playing) this.#friend?.heard(at, row, now);
        return true;
      }
      case BODIES:
        return this.#takeBodies(body);
      case DEEDS: {
        const deeds = readDeeds(body);
        if (deeds && this.playing) this.#hooks.deeds(deeds);
        return deeds !== null;
      }
      default:
        return false;
    }
  }

  #hear(said: Said): void {
    const state = this.#yard?.state;
    if ('epoch' in said && said.t !== 'yard' && said.epoch !== this.#epoch) return;
    switch (said.t) {
      case 'hi':
        if (said.build !== this.#build) {
          this.#say({ t: 'bye', why: 'old' });
          this.part('old');
        } else if (this.host && this.#stage === 'hello') this.#tellYard();
        break;
      case 'yard': {
        const { house, storm, icy, toys, epoch } = said;
        const known = this.#data.houses.some((h) => h.id === house) && isStorm(this.#data, storm);
        if (this.host || !known) break;
        const plan = { house, storm, icy, toys };
        this.#stage = 'laying';
        const { state: laid, data } = this.#hooks.lay(plan);
        this.#open(laid, data, plan, epoch);
        this.#say({ t: 'laid', epoch, sum: this.#began });
        break;
      }
      case 'laid':
        if (!this.host || this.#stage !== 'laying') break;
        // Laid the same to the last flake, all they need is what's changed since.
        this.#filling = this.#everything(said.sum !== this.#began);
        this.#stage = 'filling';
        break;
      case 'go':
        if (!this.host && this.#stage === 'laying') this.#play();
        break;
      case 'job':
        if (state) this.#takeJob(state, said);
        break;
      case 'done':
        if (!state) break;
        if (said.old) {
          const { sweepS } = this.#data.jobs[0];
          Object.assign(state.job, {
            ready: true,
            done: true,
            signed: 1,
            sinceS: 99,
            sweptS: sweepS,
          });
        } else signedToo(state);
        break;
      case 'man': {
        if (!state?.snowman) break;
        const { headHp, middleHp, hatOn, stump, rebuildS, hits, push } = said;
        Object.assign(state.snowman, { headHp, middleHp, hatOn, stump, rebuildS, hits, push });
        if (hatOn) state.bodies = state.bodies.filter((b) => b.kind !== 'hat' && b.kind !== 'arm');
        break;
      }
      case 'away':
        this.#away = said.is;
        break;
      case 'bye':
        this.part(said.why);
        break;
    }
  }

  #takeSnow(body: Uint8Array): boolean {
    const state = this.#yard?.state;
    const r = new Reader(body);
    const [epoch, flags] = [r.byte(), r.byte()];
    const [sent, seen] = [r.whole(), r.whole()];
    // It's about a yard they've both left.
    if (!state || epoch !== this.#epoch) return true;
    const whole = flags === 1;
    if (whole && this.host) return false;
    const { snow, car } = state;
    while (!r.done) {
      const grid = this.#grids[r.byte()];
      if (!grid) return false;
      const patch = grid.take(r, whole, seen);
      if (grid.id === 0 || grid.id === 3) snow.retouch(grid.id ? this.#iceAt(state) : patch);
      else car.changed.top = car.changed.cling = true;
    }
    this.#seen = sent;
    return true;
  }

  /** Where the ice is, for when a plate of it has cracked a bit more. */
  #iceAt(state: GameState): Patch {
    const { patch } = (this.#yard as { data: GameData }).data.ice;
    const { snow } = state;
    const at = (v: number, n: number, most: number): number =>
      Math.min(most, Math.max(0, Math.round(v / snow.cell + (n - 1) / 2)));
    return {
      i0: at(patch.x - patch.w / 2, snow.cols, snow.cols - 1),
      i1: at(patch.x + patch.w / 2, snow.cols, snow.cols - 1),
      j0: at(patch.z - snow.midZ - patch.d / 2, snow.rows, snow.rows - 1),
      j1: at(patch.z - snow.midZ + patch.d / 2, snow.rows, snow.rows - 1),
    };
  }

  #takeBodies(body: Uint8Array): boolean {
    const state = this.#yard?.state;
    const all = new Float32Array(body.slice(1).buffer);
    if (all.length % BODY || !all.every((v) => Number.isFinite(v) && Math.abs(v) < 100))
      return false;
    if (!state || body[0] !== this.#epoch) return true;
    let room = MOST_BODIES - state.bodies.filter((b) => b.theirs).length;
    for (let n = 0; n < all.length && room-- > 0; n += BODY) {
      const [k, x, y, z, vx, vy, vz, r, volume, power, wet, broken, packed, blown, t, fuseS] =
        all.subarray(n, n + BODY) as unknown as Numbers;
      const kind = BODY_KINDS[k];
      const toy = toyIds[t];
      if (!kind || r > 0.5 || r <= 0 || volume < 0) return false;
      if ((kind === 'toy') !== (toy !== undefined)) return false;
      const one: Body = {
        id: state.nextBody++,
        kind,
        x,
        y,
        z,
        vx,
        vy,
        vz,
        r,
        volume,
        power,
        wet,
        broken,
        packed,
        ageS: 0,
        resting: false,
        fromX: x,
        fromZ: z,
        theirs: true,
        ...(blown > 0.5 && { blown: true as const }),
        ...(toy && { toy, fuseS }),
      };
      state.bodies.push(one);
    }
    return true;
  }

  #takeJob(state: GameState, said: Extract<Said, { t: 'job' }>): void {
    const { job, car } = state;
    this.#helped.now = said.lifted;
    job.helpedM3 = this.#helped.before + this.#helped.now;
    job.started ||= said.started;
    said.caps.forEach((on, n) => {
      if (on || !car.caps[n]) return;
      car.caps[n] = false;
      car.changed.top = true;
    });
    if (this.host) return;
    job.startM3 = said.startM3;
    if (!job.done) job.workedS = said.workedS;
    job.lines.forEach((l, n) => {
      l.before ||= said.before[n] === true;
    });
  }

  #sum(): number {
    return this.#grids.reduce((sum, g) => (Math.imul(sum, 33) ^ g.sum()) >>> 0, 7);
  }

  /** What they're holding, for the playtest log. */
  get holding(): string {
    return this.#friend ? inHand({ player: this.#friend.player } as GameState) : '';
  }
}

type Numbers = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/** Every grid the two games share: the snow on the ground, on the car and clinging to it, and how cracked the ice is. */
function gridsOf(state: GameState, data: GameData, owner: boolean): Shared[] {
  const { stepM } = data.coop;
  const { snow, car } = state;
  const { squares } = snow;
  const amount = (a: Field['a']): Field => ({
    a,
    step: stepM,
    most: Math.round(6 / stepM),
    adds: true,
  });
  const part = (a: Field['a'], more: Partial<Field> = {}): Field => ({
    a,
    step: 1 / 50,
    most: 100,
    ...more,
  });
  const salted = (k: number): void => {
    if (owner) snow.resalt(k);
  };
  return [
    new Shared(
      0,
      snow.cols,
      snow.rows,
      [
        amount(squares.amount),
        part(squares.pack),
        part(squares.churn),
        part(squares.lumpy),
        part(squares.pressed, { step: 1, most: TOSSED }),
        ...(snow.icy
          ? [
              part(squares.wet),
              part(squares.broken),
              part(squares.ice, { step: stepM, most: 2000 }),
              part(squares.salt, { heard: salted, most: 1000 }),
            ]
          : []),
      ],
      owner,
    ),
    new Shared(1, car.cols, car.rows, [amount(car.amount), part(car.loose)], owner),
    new Shared(2, car.wide, car.tall, [part(car.cling)], owner),
    ...(snow.icy ? [new Shared(3, snow.loose.length, 1, [part(snow.loose)], owner)] : []),
  ];
}
