import { describe, expect, it } from 'vitest';
import type { Offer } from '../src/core/career';
import { MOST, notesFor, pinned } from '../src/view/garage/notes';
import { data } from './play';

const { neighbors } = data.career;
const offer = (id: string, more: Partial<Offer> = {}): Offer => {
  const neighbor = neighbors.find((n) => n.id === id);
  if (!neighbor) throw new Error(`No ${id}`);
  const { pays, says } = neighbor;
  return {
    ...{ neighbor, says, pays, usual: pays, car: false, icy: false, gold: false, urgent: false },
    ...more,
  };
};

describe('the notes on the board in the garage', () => {
  it('has one for everybody who called, by name, with where they live and what it pays', () => {
    const notes = notesFor(data, [
      offer('alder', { gold: true, pays: 50 }),
      offer('hall', { urgent: true, by: 'morning' }),
      offer('sides'),
    ]);
    expect(notes.map(({ name, kind, pays, gold, by }) => [name, kind, pays, gold, by])).toEqual([
      ['Mrs. Alder', 'single wide', '$50', true, ''],
      // It goes by its own name, and a road isn't the house it starts from.
      ['Town hall', '', '$40', false, '9 AM'],
      ['The town office', '', '$100', false, ''],
    ]);
  });

  it('says what comes off the price of something, and keeps the name of a place in town', () => {
    const notes = notesFor(data, [
      offer('mill', { gold: true, pays: 120 }),
      offer('laurel', { gold: true, pays: 150, off: 'truck' }),
    ]);
    expect(notes.map(({ name, kind, pays }) => [name, kind, pays])).toEqual([
      ['The mill', 'Plowed Inn', '$120'],
      ['Mrs. Laurel', 'the farm', '$150 off'],
    ]);
  });

  it('fits them all on the cork, however many there are, and none over another', () => {
    const { w, h } = data.garage.calls;
    for (let n = 0; n <= MOST; n++) {
      const all = pinned(
        neighbors.slice(0, n).map((p) => p.id),
        w,
        h,
      );
      expect(all).toHaveLength(n);
      all.forEach((a, i) => {
        expect(Math.abs(a.x) + a.w / 2, String(n)).toBeLessThan(w / 2 + 0.005);
        expect(Math.abs(a.y) + a.h / 2, String(n)).toBeLessThan(h / 2 + 0.005);
        for (const b of all.slice(i + 1)) {
          const apart = Math.max(
            Math.abs(a.x - b.x) - (a.w + b.w) / 2,
            Math.abs(a.y - b.y) - (a.h + b.h) / 2,
          );
          expect(apart, String(n)).toBeGreaterThan(-0.01);
        }
      });
    }
  });
});
