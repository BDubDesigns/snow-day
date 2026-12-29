import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Door } from '../src/coop/door';
import { LETTERS, newToken } from '../src/coop/room';
import { type LayLine, type Line, type LineHooks, Session, type Status } from '../src/coop/session';
import { atHouse } from '../src/core/house';
import { SnowField } from '../src/core/snowField';
import { type GameState, newGame } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { type GameData, loadGameData } from '../src/data';
import { Site } from './meetingSite';

const data = loadGameData();
const { rooms } = data.coop;

describe('where two phones find each other', () => {
  it('passes one offer in and one answer back, and keeps neither', async () => {
    const site = new Site();
    const door = new Door('/api/coop', site.fetch);
    const opened = await door.open();
    if (!opened.ok) throw new Error(opened.why);
    const { room, key } = opened.got;
    expect(room).toMatch(new RegExp(`^[${LETTERS}]{6}$`));
    const who = newToken();
    const knocked = await door.knock(room, who, 'my way');
    if (!knocked.ok) throw new Error(knocked.why);
    const { n } = knocked.got;
    expect(await door.heard(room, who, n)).toEqual({ ok: true, got: {} });
    expect(await door.look(room, key)).toEqual({
      ok: true,
      got: { knocks: [{ n, who, offer: 'my way' }] },
    });
    expect((await door.answer(room, key, n, 'your way')).ok).toBe(true);
    // Once it's been used, the friend's address isn't there any more. Once it's fetched, nor is the host's.
    expect(site.db.prepare('SELECT offer FROM coop_knocks').get()).toEqual({ offer: '' });
    expect(await door.look(room, key)).toEqual({ ok: true, got: { knocks: [] } });
    expect(await door.heard(room, who, n)).toEqual({ ok: true, got: { answer: 'your way' } });
    expect(site.count('coop_knocks')).toBe(0);
    await door.close(room, key);
    expect(site.count('coop_rooms')).toBe(0);
    expect(await door.knock(room, who, 'my way')).toEqual({ ok: false, why: 'none' });
  });

  it('only lets the host look, answer or close, and only whoever knocked hear', async () => {
    const site = new Site();
    const door = new Door('/api/coop', site.fetch);
    const opened = await door.open();
    if (!opened.ok) throw new Error();
    const { room, key } = opened.got;
    const who = newToken();
    const knocked = await door.knock(room, who, 'my way');
    const n = knocked.ok ? knocked.got.n : 0;
    const other = newToken();
    const none = { ok: false, why: 'none' };
    expect(await door.look(room, other)).toEqual(none);
    expect(await door.answer(room, other, n, 'x')).toEqual(none);
    expect(await door.close(room, other)).toEqual(none);
    await door.answer(room, key, n, 'your way');
    expect(await door.heard(room, other, n)).toEqual(none);
  });

  it('turns away anything that is not one of its questions', async () => {
    const site = new Site();
    const status = async (body: unknown, more?: RequestInit): Promise<number> =>
      (await site.ask(body, more)).status;
    expect(await status(undefined, { method: 'GET', body: null })).toBe(405);
    expect(await status({ do: 'open' }, { headers: { origin: 'https://else.test' } })).toBe(403);
    expect(await status({ do: 'open' }, { headers: { origin: 'https://game.test' } })).toBe(200);
    expect(await status('{')).toBe(400);
    expect(await status({ do: 'burn' })).toBe(400);
    expect(await status({ do: 'knock', room: 'bcdfgh', who: newToken(), offer: 'x' })).toBe(400);
    expect(await status({ do: 'knock', room: 'BCDFGH', who: "' OR 1", offer: 'x' })).toBe(400);
    expect(await status('x'.repeat(rooms.maxBytes * 2))).toBe(413);
    site.bound = false;
    expect(await status({ do: 'open' })).toBe(501);
  });

  it('has only so many at one door, and forgets them, and the room, in time', async () => {
    const site = new Site();
    const door = new Door('/api/coop', site.fetch);
    const opened = await door.open();
    if (!opened.ok) throw new Error();
    const { room } = opened.got;
    for (let i = 0; i < rooms.knocks; i++)
      expect((await door.knock(room, newToken(), 'x')).ok).toBe(true);
    expect((await door.knock(room, newToken(), 'x')).ok).toBe(false);
    site.later(rooms.knockS + 1);
    expect((await door.knock(room, newToken(), 'x')).ok).toBe(true);
    expect(site.count('coop_knocks')).toBe(1);
    site.later(rooms.lastsS);
    expect(await door.knock(room, newToken(), 'x')).toEqual({ ok: false, why: 'none' });
    await door.open();
    expect(site.count('coop_rooms')).toBe(1);
    expect(site.count('coop_knocks')).toBe(0);
  });
});

/** Two phones' worth of lines, joined up in here in place of the internet. */
class Air {
  readonly #ends = new Map<string, { end: End; hooks: LineHooks }>();
  #n = 0;
  /** Whether two phones can reach each other at all. */
  works = true;

  readonly lay: LayLine = (_, hooks) => {
    const end = new End(`way ${String(++this.#n)}`, (way) => {
      const other = this.#ends.get(way);
      if (!other || !this.works) return;
      end.other = other.end;
      other.end.other = end;
      setTimeout(() => {
        hooks.open();
        other.hooks.open();
      }, 50);
    });
    end.hooks = hooks;
    this.#ends.set(end.way, { end, hooks });
    return Promise.resolve(end);
  };

  /** Pulls the plug on every line there is. */
  cut(): void {
    for (const { end } of this.#ends.values()) end.drop();
  }
}
class End implements Line {
  other: End | null = null;
  hooks: LineHooks | null = null;
  waiting = 0;
  constructor(
    readonly way: string,
    readonly meet: (way: string) => void,
  ) {}
  take(way: string): Promise<void> {
    this.meet(way);
    return Promise.resolve();
  }
  send(_: boolean, bytes: Uint8Array): void {
    const { other } = this;
    setTimeout(() => other?.hooks?.got(bytes.slice()), 20);
  }
  close(): void {
    const { other } = this;
    this.hooks = this.other = null;
    setTimeout(() => other?.drop(), 60);
  }
  drop(): void {
    const { hooks } = this;
    this.other = null;
    hooks?.gone();
  }
}

class Phone {
  state: GameState;
  here: GameData = atHouse(data, 'short');
  readonly told: Status[] = [];
  readonly session: Session;
  constructor(site: Site, air: Air, who = newToken(), build = 'one') {
    this.state = this.#yard();
    this.session = new Session(
      data,
      build,
      new Door('/', site.fetch),
      air.lay,
      {
        lay: () => {
          this.state = this.#yard();
          return { state: this.state, data: this.here };
        },
        changed: (s) => this.told.push(s),
        deeds: () => undefined,
      },
      { clock: () => Date.now() / 1000, token: () => who },
    );
  }
  #yard(): GameState {
    return newGame(this.here, 'x', new SnowField(this.here, stormOf(data, 'fresh')));
  }
  host(): Promise<void> {
    const plan = { house: 'short', storm: 'fresh', icy: false } as const;
    return this.session.host(this.state, this.here, plan);
  }
  get how(): string {
    const { how, trouble } = this.session.status;
    return trouble ? `${how}: ${trouble}` : how;
  }
}

describe('getting together', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const wait = async (s: number, ...phones: Phone[]): Promise<void> => {
    for (let t = 0; t < s; t += 0.1) {
      await vi.advanceTimersByTimeAsync(100);
      for (const { session } of phones) {
        session.before();
        session.after([]);
      }
    }
  };

  it('asks nobody anything until somebody chooses to', async () => {
    const site = new Site();
    const phone = new Phone(site, new Air());
    await wait(30, phone);
    expect(site.asked).toBe(0);
    expect(phone.session.on).toBe(false);
  });

  it('gets a code, lets a friend in, and says when each comes and goes', async () => {
    const [site, air] = [new Site(), new Air()];
    const [a, b, c] = [new Phone(site, air), new Phone(site, air), new Phone(site, air)];
    void a.host();
    await wait(1, a);
    expect(a.how).toBe('waiting');
    void b.session.join(a.session.status.code);
    await wait(6, a, b);
    expect([a.how, b.how]).toEqual(['together', 'together']);
    // Two's enough.
    void c.session.join(a.session.status.code);
    await wait(16, a, b, c);
    expect([a.how, b.how, c.how]).toEqual(['together', 'together', 'off: taken']);
    expect(c.session.on).toBe(false);

    b.session.leave();
    await wait(1, a, b);
    expect([a.how, b.how]).toEqual(['waiting: left', 'off']);
    expect(a.session.on).toBe(true);
    void b.session.join(a.session.status.code);
    await wait(6, a, b);
    expect([a.how, b.how]).toEqual(['together', 'together']);
    a.session.leave();
    await wait(1, a, b);
    expect([a.how, b.how]).toEqual(['off', 'off: ended']);
    expect(site.count('coop_rooms')).toBe(0);
  });

  it('finds its own way back when the line drops', async () => {
    const [site, air] = [new Site(), new Air()];
    const [a, b] = [new Phone(site, air), new Phone(site, air)];
    void a.host();
    await wait(1, a);
    void b.session.join(a.session.status.code);
    await wait(6, a, b);
    air.cut();
    expect([a.how, b.how]).toEqual(['waiting: lost', 'back']);
    site.down = true;
    await wait(10, a, b);
    expect(b.how).toBe('back');
    site.down = false;
    await wait(12, a, b);
    expect([a.how, b.how]).toEqual(['together', 'together']);
    // For good, this time.
    air.works = false;
    air.cut();
    await wait(100, a, b);
    expect(b.how).toBe('off: lost');
    expect(a.how).toMatch(/^waiting/);
  });

  it('says plainly what went wrong', async () => {
    const [site, air] = [new Site(), new Air()];
    const [a, b] = [new Phone(site, air), new Phone(site, air)];
    void b.session.join('BCDFGH');
    await wait(1, b);
    expect(b.how).toBe('off: none');
    void a.host();
    await wait(1, a);
    air.works = false;
    void b.session.join(a.session.status.code);
    await wait(40, a, b);
    expect([a.how, b.how]).toEqual(['waiting: cant', 'off: cant']);
    air.works = true;
    const old = new Phone(site, air, newToken(), 'older');
    void old.session.join(a.session.status.code);
    await wait(10, a, old);
    expect([a.how, old.how]).toEqual(['waiting: old', 'off: old']);
    // And the yard's still there for somebody with the right one.
    void b.session.join(a.session.status.code);
    await wait(6, a, b);
    expect(a.how).toBe('together');

    const far = new Phone(site, air);
    site.bound = false;
    void far.host();
    await wait(1, far);
    expect(far.how).toBe('opening: unset');
  });
});
