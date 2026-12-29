import type { GameState } from '../core/state';
import type { GameData } from '../data';
import type { Door, Knock, NoAnswer } from './door';
import type { Friend } from './friend';
import type { Done } from './talk';
import { type Pipe, type Plan, Together, type Why } from './together';

// Playing with a friend, from opening a yard or knocking on one to saying goodbye. It says how it's
// going in `status`, and does nothing at all until somebody asks it to.

/** A line to another phone, being laid. */
export interface Line extends Pipe {
  /** What the other phone needs to know to reach this one. */
  readonly way: string;
  /** For whoever knocked: the way to reach the host, once they've said. */
  take: (way: string) => Promise<void>;
}
export interface LineHooks {
  open: () => void;
  got: (bytes: Uint8Array) => void;
  gone: () => void;
}
/** Lays lines. `to` is the way to whoever's knocked, or null to be the one knocking. */
export type LayLine = (to: string | null, hooks: LineHooks) => Promise<Line>;

/**
 * What's going on. `opening`: getting a code. `waiting`: a yard with nobody else in it. `knocking`: at
 * somebody's door. `linking`: the two phones are finding each other. `coming`: the yard's being sent
 * over. `back`: the line dropped, and it's being tried again.
 */
export type How =
  'off' | 'opening' | 'waiting' | 'knocking' | 'linking' | 'coming' | 'together' | 'back';
/** What went wrong, or who's gone. */
export type Trouble = NoAnswer | Why | 'nobody' | 'cant' | 'taken';

export interface Status {
  role: 'host' | 'friend' | null;
  how: How;
  /** What to tell a friend. */
  code: string;
  trouble: Trouble | null;
}

export interface SessionHooks {
  lay: (plan: Plan) => { state: GameState; data: GameData };
  changed: (status: Status, was: Status) => void;
  deeds: (all: readonly Done[]) => void;
}

/** A line on its way to somebody, by the number their page made up. */
interface Laying {
  line: Line | null;
  who: string;
}

/** What the host says to a third person at the door, in place of a way in. */
const TAKEN = 'taken';
const NOTHING: Status = { role: null, how: 'off', code: '', trouble: null };

export class Session {
  readonly #data: GameData;
  readonly #build: string;
  readonly #door: Door;
  readonly #layLine: LayLine;
  readonly #hooks: SessionHooks;
  readonly #clock: () => number;
  readonly #token: (code: string) => string;
  #status: Status = NOTHING;
  #together: Together | null = null;
  #key = '';
  /** Goes up whenever what it's doing changes, so anything late from before is dropped. */
  #turn = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** The line that's being laid, and the one in use. */
  #laying: Laying | null = null;
  #line: { line: Line; who: string } | null = null;
  /** Until when a friend whose line dropped goes on trying to get back (s). */
  #backUntil = 0;

  constructor(
    data: GameData,
    build: string,
    door: Door,
    layLine: LayLine,
    hooks: SessionHooks,
    {
      clock = () => performance.now() / 1000,
      token,
    }: { clock?: () => number; token: (code: string) => string },
  ) {
    this.#data = data;
    this.#build = build;
    this.#door = door;
    this.#layLine = layLine;
    this.#hooks = hooks;
    this.#clock = clock;
    this.#token = token;
  }

  get status(): Status {
    return this.#status;
  }
  /** They're in a yard with room for two, whether or not anybody else is there just now. */
  get on(): boolean {
    return this.#status.role === 'host' || (this.#together?.playing ?? false) || this.#wasIn;
  }
  get friend(): Friend | null {
    return this.#together?.friend ?? null;
  }
  get quiet(): 'away' | 'quiet' | null {
    return this.#together?.quiet ?? null;
  }
  get bytes(): { out: number; in: number } {
    return this.#together?.bytes ?? { out: 0, in: 0 };
  }
  /** The friend has been let into a yard, and hasn't left it. */
  #wasIn = false;

  #say(change: Partial<Status>): void {
    const was = this.#status;
    this.#status = { ...was, ...change };
    this.#hooks.changed(this.#status, was);
  }

  #start(host: boolean): Together {
    const now = this.#turn;
    const mine =
      <A extends unknown[]>(f: (...a: A) => void) =>
      (...a: A): void => {
        if (this.#turn === now) f(...a);
      };
    this.#together = new Together(host, this.#build, this.#data, {
      lay: (plan) => {
        this.#wasIn = true;
        return this.#hooks.lay(plan);
      },
      met: mine(() => {
        this.#say({ how: 'together', trouble: null });
      }),
      parted: mine((why) => {
        this.#parted(why);
      }),
      deeds: mine(this.#hooks.deeds),
    });
    return this.#together;
  }

  // ---- Whoever's yard it is ----

  /** Opens the yard they're in to a friend, and gets a code for it. */
  async host(state: GameState, data: GameData, plan: Plan): Promise<void> {
    this.leave();
    const turn = ++this.#turn;
    this.#start(true).begin(state, data, plan);
    this.#say({ role: 'host', how: 'opening', code: '', trouble: null });
    await this.#open(turn);
  }

  async #open(turn: number): Promise<void> {
    const got = await this.#door.open();
    if (turn !== this.#turn) {
      if (got.ok) void this.#door.close(got.got.room, got.got.key);
      return;
    }
    if (!got.ok) {
      this.#say({ trouble: got.why });
      // With nowhere to meet there's no use trying again.
      if (got.why !== 'unset') this.#later(() => void this.#open(turn), 5);
      return;
    }
    this.#key = got.got.key;
    this.#say({ how: 'waiting', code: got.got.room, trouble: null });
    this.#later(() => void this.#look(turn), this.#data.coop.look.hostS);
  }

  /** The host has laid another yard. Whoever's with them comes along. */
  begin(state: GameState, data: GameData, plan: Plan): void {
    this.#together?.begin(state, data, plan);
  }

  /** Is anybody at the door? */
  async #look(turn: number): Promise<void> {
    const { code } = this.#status;
    const { look } = this.#data.coop;
    const got = await this.#door.look(code, this.#key);
    if (turn !== this.#turn) return;
    if (got.ok) for (const k of got.got.knocks) await this.#letIn(turn, k);
    if (turn !== this.#turn) return;
    if (!got.ok && got.why === 'none' && !this.#line) {
      // The code's had its day. A new one takes its place.
      this.#say({ how: 'opening', code: '' });
      this.#later(() => void this.#open(turn), 1);
      return;
    }
    const busy = this.#line !== null && !this.quiet;
    this.#later(() => void this.#look(turn), busy ? look.busyS : look.hostS);
  }

  async #letIn(turn: number, { n, who, offer }: Knock): Promise<void> {
    const { coop } = this.#data;
    const { code } = this.#status;
    // Two's enough. The one who's in can knock again though, since their line may have dropped.
    const other = this.#line ?? this.#laying;
    if (other && other.who !== who) {
      await this.#door.answer(code, this.#key, n, TAKEN);
      return;
    }
    this.#laying?.line?.close();
    const laying: Laying = { line: null, who };
    this.#laying = laying;
    const line = await this.#lay(turn, laying, offer);
    if (!line) {
      if (this.#laying === laying) this.#laying = null;
      return;
    }
    if (!this.#line) this.#say({ how: 'linking', trouble: null });
    await this.#door.answer(code, this.#key, n, line.way);
    setTimeout(() => {
      if (turn !== this.#turn || this.#laying !== laying) return;
      line.close();
      this.#laying = null;
      if (!this.#line) this.#say({ how: 'waiting', trouble: 'cant' });
    }, coop.connectS * 1000);
  }

  /** Lays a line, and puts it to use once it's open. */
  async #lay(turn: number, laying: Laying, to: string | null): Promise<Line | null> {
    let line: Line | null = null;
    const current = (): boolean => turn === this.#turn && this.#line?.line === line && !!line;
    try {
      line = await this.#layLine(to, {
        open: () => {
          if (!line || turn !== this.#turn || this.#laying !== laying) return;
          this.#laying = null;
          // The old one's no good if they've had to come round again.
          const old = this.#line;
          this.#line = null;
          if (old) this.#together?.part('lost');
          this.#line = { line, who: laying.who };
          this.#say({ how: 'coming', trouble: null });
          this.#together?.join(line, this.#clock());
        },
        got: (bytes) => {
          if (current()) this.#together?.got(bytes, this.#clock());
        },
        gone: () => {
          if (current()) this.#together?.part('lost');
        },
      });
    } catch {
      return null;
    }
    if (turn !== this.#turn || this.#laying !== laying) {
      line.close();
      return null;
    }
    laying.line = line;
    return line;
  }

  /** The other one's gone. The host's yard stays open, and a friend whose line dropped tries to get back. */
  #parted(why: Why): void {
    // Only making way for a new line to the same friend.
    if (!this.#line) return;
    this.#line = null;
    if (this.#status.role === 'host') {
      this.#say({ how: 'waiting', trouble: why });
      this.#later(() => void this.#look(this.#turn), 0.2);
      return;
    }
    if (why !== 'lost') {
      this.#end(why);
      return;
    }
    const turn = this.#turn;
    this.#backUntil = this.#clock() + this.#data.coop.retryS;
    this.#say({ how: 'back' });
    void this.#knock(turn);
  }

  // ---- Whoever comes along ----

  /** Knocks on a friend's yard. */
  async join(code: string): Promise<void> {
    this.leave();
    const turn = ++this.#turn;
    this.#start(false);
    this.#backUntil = 0;
    this.#say({ role: 'friend', how: 'knocking', code, trouble: null });
    await this.#knock(turn);
  }

  async #knock(turn: number): Promise<void> {
    const { coop } = this.#data;
    const { code, how } = this.#status;
    const who = this.#token(code);
    const back = how === 'back';
    const over = (): boolean => turn !== this.#turn;
    const failed = (why: Trouble): void => {
      if (over()) return;
      this.#laying?.line?.close();
      this.#laying = null;
      // What's worth another try is a line that dropped, while there's still time.
      const again = back && (why === 'offline' || why === 'cant' || why === 'nobody');
      if (again && this.#clock() < this.#backUntil) this.#later(() => void this.#knock(turn), 1);
      else this.#end(back && why !== 'none' ? 'lost' : back ? 'ended' : why);
    };
    const laying: Laying = { line: null, who };
    this.#laying = laying;
    const line = await this.#lay(turn, laying, null);
    if (over()) return;
    if (!line) {
      failed('cant');
      return;
    }
    const knocked = await this.#door.knock(code, who, line.way);
    if (over()) return;
    if (!knocked.ok) {
      failed(knocked.why);
      return;
    }
    const until = back ? this.#backUntil : this.#clock() + coop.look.waitS;
    let answer: string | undefined;
    while (answer === undefined) {
      await sleep(coop.look.friendS);
      if (over()) return;
      const heard = await this.#door.heard(code, who, knocked.got.n);
      if (over()) return;
      if (heard.ok) answer = heard.got.answer;
      else if (heard.why !== 'offline') {
        // The knock's gone, so there's nobody left to answer it.
        failed(heard.why === 'none' ? 'nobody' : heard.why);
        return;
      }
      if (answer === undefined && this.#clock() > until) {
        failed('nobody');
        return;
      }
    }
    if (answer === TAKEN) {
      failed('taken');
      return;
    }
    if (!back) this.#say({ how: 'linking' });
    try {
      await line.take(answer);
    } catch {
      failed('cant');
      return;
    }
    await sleep(coop.connectS);
    // Still being laid after all that, so it isn't going to be.
    if (!over() && this.#laying === laying) failed('cant');
  }

  // ---- Both ----

  #later(f: () => void, s: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(f, s * 1000);
  }

  /** It's over for a friend, and why. They find themselves on their own again. */
  #end(trouble: Trouble): void {
    this.#stop('left');
    this.#say({ ...NOTHING, trouble });
  }

  #stop(why: Why): void {
    this.#turn++;
    clearTimeout(this.#timer);
    this.#together?.leave(why);
    this.#laying?.line?.close();
    this.#laying = null;
    this.#line = null;
    this.#together = null;
    this.#wasIn = false;
  }

  /** Goodbye. A host's yard closes to everybody, and a friend just goes. */
  leave(): void {
    const { role, code } = this.#status;
    if (!role) {
      if (this.#status.trouble) this.#status = NOTHING;
      return;
    }
    if (role === 'host' && code) void this.#door.close(code, this.#key);
    this.#stop(role === 'host' ? 'ended' : 'left');
    this.#say(NOTHING);
  }

  /** The page has been put away, or come back to. */
  away(is: boolean): void {
    this.#together?.away(is);
  }
  /** Right before a tick of the game, and right after. */
  before(): void {
    this.#together?.before(this.#clock());
  }
  after(events: GameState['events']): void {
    this.#together?.after(events);
  }
}

const sleep = (s: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, s * 1000);
  });
