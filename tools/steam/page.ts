// Opened by take.mjs, which asks for one shot at a time.
import { type GameData, loadGameData, type Tier } from '../../src/data';
import { SHOTS } from './shots';
import { setScene, type Screen } from './stage';
import { Tape } from './tape';

const data: GameData = loadGameData();

// The view's own dice (which way a flake goes) fall the same every time, so a shot can be taken again.
let seed = 1;
Math.random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** The look they'd get by picking this in Settings. */
function levelOf(id: string): Tier {
  const level = data.graphics.levels.find((l) => l.id === id);
  if (!level) throw new Error(`There is no "${id}" in Settings`);
  return level.tier;
}

async function take(
  id: string,
  { level, ...screen }: Omit<Screen, 'tier'> & { level: string },
): Promise<string> {
  const shot = SHOTS.find((s) => s.id === id);
  if (!shot) throw new Error(`There is no shot called "${id}"`);
  const began = performance.now();
  // One with a size of its own is drawn at just that.
  const own = shot.size && { w: shot.size[0], h: shot.size[1], ratio: 1 };
  const drawn = { ...screen, ...own, tier: levelOf(level) };
  const actor = await setScene(
    data,
    shot.scene,
    drawn,
    (gl, sound) => new Tape(gl, data, sound, id, drawn),
  );
  const set = performance.now();
  shot.play(actor);
  const played = performance.now();
  await actor.tape.sound();
  const s = (ms: number): string => (ms / 1000).toFixed(1);
  return `set ${s(set - began)} s, played ${s(played - set)} s, ${JSON.stringify(actor.view.cost)}`;
}

Object.assign(globalThis, {
  film: { take, shots: SHOTS.map(({ id, kind, size }) => ({ id, kind, size })) },
});
