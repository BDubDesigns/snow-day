import { describe, expect, it } from 'vitest';
import { game as data } from './play';
import { HitchLog, type Went } from '../src/view/hitchLog';
import { SoundLog } from '../src/view/soundLog';

type Line = [string, Record<string, unknown> | undefined];
const listen = (): { lines: Line[]; log: (...line: Line) => void } => {
  const lines: Line[] = [];
  return { lines, log: (...line) => void lines.push(line) };
};
const went = (more: Partial<Went> = {}): Went => ({
  ...{ pageMs: 3, readyMs: 1, readying: '', stepMs: 1, reflecting: false, close: 'hall' },
  has: { programs: 10, shapes: 100, pictures: 20 },
  ...more,
});

describe('writing up a late frame', () => {
  const { lateMs, goneMs, most } = data.logs.hitch;

  it('tells what the frame before it did', () => {
    const notes = listen();
    const hitches = new HitchLog(notes, data.logs.hitch);
    hitches.frame(8, true, went());
    hitches.frame(
      8,
      true,
      went({
        pageMs: 90,
        readying: 'raise hall',
        has: { programs: 12, shapes: 140, pictures: 20 },
      }),
    );
    hitches.frame(lateMs + 50, true, went());
    expect(notes.lines).toHaveLength(1);
    expect(notes.lines[0]).toEqual([
      'perf.hitch',
      expect.objectContaining({
        ...{ ms: lateMs + 50, pageMs: 90, readying: 'raise hall' },
        ...{ newPrograms: 2, newShapes: 40, newPictures: 0 },
      }),
    ]);
  });

  it('leaves out menus, a page that was away, and more than anyone would read', () => {
    const notes = listen();
    const hitches = new HitchLog(notes, data.logs.hitch);
    hitches.frame(8, true, went());
    hitches.frame(lateMs + 50, false, went());
    hitches.frame(goneMs + 1, true, went());
    expect(notes.lines).toEqual([]);
    for (let i = 0; i < most * 2; i++) hitches.frame(1000, true, went());
    expect(notes.lines).toHaveLength(most);
  });
});

describe('listening for gaps in the sound', () => {
  const { everyS, gapMs } = data.logs.sound;
  const clock = (): AudioContext & { currentTime: number; state: string } =>
    ({ state: 'running', currentTime: 0, sampleRate: 48_000, baseLatency: 0.045 }) as never;

  it('says when it started, and then nothing while it keeps up', () => {
    const notes = listen();
    const sound = new SoundLog(notes, data.logs.sound);
    const ctx = clock();
    sound.frame(null, 0);
    for (let s = 0; s < 60; s += 0.1) {
      ctx.currentTime = s;
      sound.frame(ctx, s * 1000);
    }
    expect(notes.lines.map(([what]) => what)).toEqual(['sound.state']);
  });

  it('says how much was lost when its clock falls behind, and when the device stops it', () => {
    const notes = listen();
    const sound = new SoundLog(notes, data.logs.sound);
    const ctx = clock();
    sound.frame(ctx, 0);
    ctx.currentTime = everyS - (gapMs * 3) / 1000;
    sound.frame(ctx, everyS * 1000);
    expect(notes.lines.at(-1)).toEqual([
      'sound.gap',
      expect.objectContaining({ lostMs: gapMs * 3 }),
    ]);
    ctx.state = 'interrupted';
    sound.frame(ctx, everyS * 1000 + 8);
    expect(notes.lines.at(-1)).toEqual([
      'sound.state',
      expect.objectContaining({ state: 'interrupted' }),
    ]);
  });
});
