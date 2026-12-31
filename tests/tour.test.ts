import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGameData, parseGameData } from '../src/data';
import { gone, type Vista, vistaOf } from '../src/view/vista';
import type { GameView } from '../src/view/gameView';
import type { Yards } from '../src/yards';

const data = loadGameData();
const { holdS, places, waitS } = data.tour;

describe('a way through a place', () => {
  it('sets off gently, comes gently to rest, and gets there', () => {
    expect(gone(0)).toBe(0);
    expect(gone(1)).toBeCloseTo(1);
    expect(gone(5)).toBeCloseTo(1);
    const steps = Array.from({ length: 100 }, (_, i) => gone((i + 1) / 100) - gone(i / 100));
    expect(Math.min(...steps)).toBeGreaterThan(0);
    const most = Math.max(...steps);
    expect(steps[0]).toBeLessThan(most / 10);
    expect(steps[99]).toBeLessThan(most / 10);
  });

  it('is slow everywhere, and never goes underground', () => {
    for (const place of places) {
      for (let i = 0; i < 100; i++) {
        const [a, b] = [i, i + 1].map((n) => vistaOf(data, place, gone(n / 100), 0).eye) as [
          Vista['eye'],
          Vista['eye'],
        ];
        const speed = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / (holdS / 100);
        expect(speed, place.id).toBeLessThan(3);
        expect(a.y, place.id).toBeGreaterThan(1);
      }
    }
  });

  it('is told off for a place that is nowhere, and for a first one that has to be waited for', () => {
    const [first, second] = places;
    const withPlaces = (list: unknown[]): unknown => ({
      ...data,
      tour: { ...data.tour, places: list },
    });
    expect(() => parseGameData(withPlaces([first, { ...second, at: 'moon' }]))).toThrow(
      /no yard or landmark/,
    );
    expect(() => parseGameData(withPlaces([first, { ...second, near: ['moon'] }]))).toThrow(
      /no house/,
    );
    expect(() => parseGameData(withPlaces([first, first]))).toThrow(/share this id/);
    expect(() => parseGameData(withPlaces([second, first]))).toThrow(/before any yard is ready/);
  });
});

describe('the look round town', () => {
  const page = { calm: false, tour: {} as Record<string, string> };
  const over = { on: false, gone: false, style: {}, width: 1, height: 1 };

  beforeEach(() => {
    page.calm = false;
    page.tour = {};
    vi.stubGlobal('window', { matchMedia: () => ({ matches: page.calm }) });
    vi.stubGlobal('document', {
      body: { dataset: page.tour },
      createElement: () =>
        Object.assign(over, {
          remove: () => (over.on = false),
          classList: {
            add: () => (over.gone = true),
            remove: () => (over.gone = false),
          },
        }),
    });
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  /** The tour with nothing real behind it. Yards are ready as soon as there's been time to work on them. */
  async function open(
    look?: string,
    laidAt = 0,
  ): Promise<{
    seen: string[];
    frames: (s: number, on?: boolean) => void;
    view: { from: Vista | null };
    yards: { busy: boolean };
    worked: { still: boolean }[];
  }> {
    const { Tour } = await import('../src/view/tour');
    const view = { from: null as Vista | null, copy: () => true };
    const laid = new Set<string>();
    const yards = { wanted: [] as string[], busy: true, shows: (h: string) => laid.has(h) };
    const host = { clientWidth: 900, append: () => (over.on = true) } as unknown as HTMLElement;
    const tour = new Tour(host, data, view as unknown as GameView, yards as unknown as Yards, look);
    const seen: string[] = [];
    const worked: { still: boolean }[] = [];
    let was = '';
    let all = 0;
    return {
      ...{ seen, view, yards, worked },
      frames: (s, on = true) => {
        for (let t = 0; t < s; t += 0.05) {
          tour.before(on, 0.05);
          all += 0.05;
          const at = JSON.stringify(view.from?.eye);
          if (all > laidAt && tour.workMs !== 0 && yards.wanted.some((h) => !laid.has(h))) {
            worked.push({ still: at === was || over.on || seen.length === 0 });
            for (const h of yards.wanted) laid.add(h);
          }
          was = at;
          tour.after();
          const now = page.tour['tour'];
          if (now && now !== seen.at(-1)) seen.push(now);
        }
      },
    };
  }

  it('goes right round and starts again, with every yard got ready while the view is still', async () => {
    const { seen, frames, yards, worked } = await open();
    frames(1);
    expect(seen).toEqual(['hall']);
    yards.busy = false;
    const ids = places.map((p) => p.id);
    for (let i = 0; seen.length < 2 * ids.length + 1 && i < 100; i++) frames(5);
    expect(seen.slice(0, 2 * ids.length + 1)).toEqual([...ids, ...ids, ids[0]]);
    expect(worked.length).toBeGreaterThan(3);
    expect(worked.every((w) => w.still)).toBe(true);
  });

  it('sets off in the end, even if not everything is ready', async () => {
    const { frames, view } = await open();
    frames(1);
    const eye = view.from?.eye;
    frames(1);
    expect(view.from?.eye).toEqual(eye);
    frames(waitS + 2);
    expect(view.from?.eye).not.toEqual(eye);
  });

  it('begins where a link says to, and waits for the yard there, however slow it is', async () => {
    const { seen, frames, view } = await open('manor', waitS + 20);
    frames(1);
    const eye = view.from?.eye;
    frames(waitS + 15);
    expect(seen).toEqual([]);
    expect(view.from?.eye).toEqual(eye);
    frames(10);
    expect(seen).toEqual(['manor']);
    expect(view.from?.eye).not.toEqual(eye);
  });

  it('is gone once a mode is picked, and back where it was after', async () => {
    const { seen, frames, view, yards } = await open();
    yards.busy = false;
    for (let i = 0; seen.length < 3; i++) frames(1);
    frames(0.1, false);
    expect(view.from).toBeNull();
    expect(page.tour).toEqual({});
    expect(over.on).toBe(false);
    frames(1);
    expect(seen.at(-1)).toBe(places[2]?.id);
    expect(view.from).not.toBeNull();
  });

  it('is out of the way from the very first frame, when a link goes straight past the main screen', async () => {
    const { seen, frames, view } = await open();
    view.from = vistaOf(data, places[0] as (typeof places)[number], 0, 0);
    frames(0.1, false);
    expect(view.from).toBeNull();
    expect(seen).toEqual([]);
  });

  it('stays still in one place for whoever asks for less motion', async () => {
    page.calm = true;
    const { seen, frames, view, yards } = await open();
    yards.busy = false;
    frames(1);
    const eye = view.from?.eye;
    frames(3 * holdS);
    expect(seen).toEqual(['hall']);
    expect(view.from?.still).toBe(true);
    expect(view.from?.eye).toEqual(eye);
  });
});
