import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Career, newCareer, offers, readSave, sleep, toSave } from '../src/core/career';
import { idsOf, type Kind, unpack, VERSION } from '../src/core/saves';
import { type GameData, parseGameData, rawGameData, type VehicleId } from '../src/data';
import { game as data } from './play';

/** As much of an old save as any version has kept. */
interface Old extends Partial<Omit<Career, 'day' | 'money' | 'tools'>> {
  day: number;
  money: number;
  tools: string[];
}

const folder = new URL('saves/', import.meta.url);
const saves = readdirSync(folder)
  .filter((file) => file.endsWith('.json'))
  .flatMap((file) =>
    (
      JSON.parse(readFileSync(new URL(file, folder), 'utf8')) as { when: string; text: string }[]
    ).map(({ when, text }) => ({
      name: `${file.slice(0, -5)}: ${when}`,
      text,
      old: JSON.parse(text) as Old,
    })),
  );

const open = (text: string, at: GameData = data): Career => {
  const read = readSave(at, text);
  if (typeof read === 'string') throw new Error(read);
  expect(read.lost, 'src/data/saves.ts has to say what became of these').toEqual([]);
  return read.career;
};

/** What they're called by now. What's been taken out isn't in it. */
const now = (kind: Kind, ids: readonly string[] = []): string[] =>
  ids
    .map((id) => data.saves.renamed[kind]?.[id] ?? id)
    .filter((id) => data.saves.gone[kind]?.[id] === undefined);

describe('a save from an older version', () => {
  it('is here from every version that changed what is saved', () => {
    expect(new Set(saves.map((s) => s.name.split(':')[0])).size).toBeGreaterThanOrEqual(19);
  });

  it.each(saves)('carries on with everything they had, $name', ({ text, old }) => {
    const c = open(text);
    const back = (['tools', 'rides'] as const)
      .flatMap((kind) => (old[kind] ?? []).map((id: string) => data.saves.gone[kind]?.[id] ?? 0))
      .reduce((sum, n) => sum + n, 0);
    expect(c.day).toBe(old.day);
    expect(c.money).toBe(old.money + back);
    expect(c.tools).toEqual(now('tools', old.tools));
    expect(c.rides).toEqual(now('rides', old.rides));
    for (const has of ['plow', 'thrower', 'snowshoes'] as const)
      expect(c[has], has).toBe(old[has] ?? false);
    // Before there was the big blower, that was something else.
    if (old.thrower) expect(c.opened).toBe(old.opened);
    expect(c.worked.map((w) => [w.neighbor, w.percent, w.paid])).toEqual(
      (old.worked ?? []).map((w) => [now('neighbors', [w.neighbor])[0], w.percent, w.paid]),
    );
    expect(c.done).toEqual(expect.arrayContaining(now('neighbors', old.done)));
    expect(c.been).toEqual(expect.arrayContaining(now('places', old.been)));
    expect(c.taught).toEqual(expect.arrayContaining(now('lessons', old.taught)));
    expect(c.feats).toEqual(now('toys', old.feats));
    expect(c.stash).toEqual(old.stash ?? {});
    expect(c.credit).toEqual(old.credit ?? { melt: 0, gas: 0 });
    expect(c.ended).toBe(old.ended ?? 0);

    // It's one this version makes of it, and there's work in it the next day.
    expect(open(toSave(c))).toEqual(c);
    expect(offers(data, sleep(data, c)).length).toBeGreaterThan(0);
  });

  it('is here for everything there is to have, so none of it can be renamed without a word', () => {
    const olds = saves.map((s) => s.old);
    const all: Record<Kind, readonly (readonly string[] | undefined)[]> = {
      neighbors: olds.map((o) => o.done),
      tools: olds.map((o) => o.tools),
      toys: olds.map((o) => o.feats),
      rides: olds.flatMap((o) => [o.rides, o.takes && [o.takes]]),
      places: olds.map((o) => o.been),
      lessons: olds.map((o) => o.taught),
      storms: olds.map((o) => o.storm && [o.storm]),
    };
    const had = new Set(
      (Object.keys(all) as Kind[]).flatMap((kind) =>
        now(
          kind,
          all[kind].flatMap((list) => list ?? []),
        ).map((id) => `${kind}.${id}`),
      ),
    );
    const missing = (Object.entries(idsOf(data)) as [Kind, readonly string[]][])
      .flatMap(([kind, ids]) => ids.map((id) => `${kind}.${id}`))
      // They've had those from the start, and never buy any.
      .filter((id) => !had.has(id) && id !== 'tools.hands');
    expect(missing, 'Nothing in tests/saves has these yet. Run: npm run saves').toEqual([]);
    const keys = new Set(olds.flatMap((o) => Object.keys(o)));
    const fresh = Object.keys(newCareer(data)).filter((key) => !keys.has(key));
    expect(fresh, 'Nothing in tests/saves has these yet. Run: npm run saves').toEqual([]);
  });
});

/** The game with this said about the ids in old saves. */
const withSaves = (change: object): GameData =>
  parseGameData({ ...rawGameData, saves: { ...rawGameData.saves, ...change } });

describe('an id that changes', () => {
  const text = saves.filter((s) => s.name.endsWith('With everything there is')).at(-1)?.text ?? '';
  const full = open(text);

  it('is the same thing to an old save, wherever it comes up in it', () => {
    const renamed: Record<Kind, Record<string, string>> = {
      neighbors: { pond: 'rink', greens: 'manor' },
      tools: { sweeper: 'brush' },
      toys: { banger: 'firecracker' },
      rides: { pickup: 'truck' },
      places: { shop: 'store' },
      lessons: { hello: 'start' },
      storms: { flurries: full.storm },
    };
    /** What they were called back then. */
    const then = (kind: Kind, ids: readonly string[]): string[] => {
      const names = Object.entries(renamed[kind]);
      return ids.map((id) => names.find(([, is]) => is === id)?.[0] ?? id);
    };
    const old = {
      ...(JSON.parse(text) as object),
      tools: then('tools', full.tools),
      load: then('tools', full.load),
      rides: then('rides', full.rides),
      stash: { banger: full.stash.firecracker },
      feats: then('toys', full.feats),
      worked: full.worked.map((w) => ({ ...w, neighbor: then('neighbors', [w.neighbor])[0] })),
      calls: then('neighbors', full.calls),
      done: then('neighbors', full.done),
      been: then('places', full.been),
      taught: then('lessons', full.taught),
      storm: 'flurries',
      news: { ...full.news, about: 'pond' },
    };
    expect(old.worked.map((w) => w.neighbor)).toContain('greens');
    const at = withSaves({ renamed });
    expect(open(JSON.stringify(old), at)).toEqual(full);
    // With nothing said about them, those are what's lost, and nothing else is.
    const read = readSave(data, JSON.stringify(old));
    if (typeof read === 'string') throw new Error(read);
    expect(new Set(read.lost)).toEqual(
      new Set(
        Object.entries(renamed).flatMap(([kind, ids]) =>
          Object.keys(ids).map((id) => `${kind}.${id}`),
        ),
      ),
    );
    expect(read.career).toMatchObject({ day: full.day, money: full.money, plow: true });
  });

  it('is paid back for if it is gone, and everything else is still theirs', () => {
    const old = JSON.parse(text) as { tools: string[]; load: string[]; rides: string[] };
    old.tools.push('rake');
    old.load = ['pusher', 'rake', 'steel'];
    old.rides = ['sled', ...old.rides];
    const gone = { tools: { rake: 40, firecracker: 0 }, rides: { sled: 300 } };
    const c = open(JSON.stringify(old), withSaves({ gone }));
    expect(c).toMatchObject({
      money: full.money + 340,
      tools: full.tools,
      load: ['pusher', 'steel'],
      rides: ['truck'] satisfies VehicleId[],
      done: full.done,
    });
    // Once, and not every time it's opened.
    expect(open(toSave(c), withSaves({ gone })).money).toBe(c.money);
  });

  it('has to be one that is no more, and to end at one that is', () => {
    for (const [change, what] of [
      [{ renamed: { neighbors: { birch: 'alder' } } }, /still is one/],
      [{ renamed: { tools: { rake: 'hoe' } } }, /There is no hoe/],
      [{ gone: { rides: { truck: 400 } } }, /still is one/],
    ] as const)
      expect(() => withSaves(change)).toThrow(what);
  });
});

describe('a save from another version', () => {
  const known = ['day', 'money', 'tools', 'worked', 'boots'];
  const old = (version: number): string =>
    JSON.stringify({ version, day: 3, money: 120, tools: ['red'], worked: [] });
  const steps = [
    (s: object) => ({ ...s, boots: 1 }),
    (s: { boots?: number }) => ({ ...s, boots: (s.boots ?? 10) * 2 }),
  ];

  it('goes through every step since, in order, and none from before', () => {
    const boots = (version: number): unknown => {
      const read = unpack(data, old(version), known, steps);
      return typeof read === 'string' ? read : read.old['boots'];
    };
    expect([1, 2, 3, 4].map(boots)).toEqual([2, 20, undefined, 'newer']);
  });

  it('is kept out of the way if a step falls over on it', () => {
    const falls = (): never => {
      throw new Error('No boots');
    };
    expect(unpack(data, old(1), known, [falls])).toBe('garbled');
  });

  it('says which version it is', () => {
    expect(JSON.parse(toSave(newCareer(data)))).toMatchObject({ version: VERSION });
  });
});

describe('where the saves are', () => {
  it('is where they have always been, since under another name there are none', () => {
    const { web, demo, full } = data.editions;
    expect([web.save, full.save, demo.save]).toEqual([
      'snow-day-career',
      'snow-day-career',
      'snow-day-career-demo',
    ]);
  });
});
