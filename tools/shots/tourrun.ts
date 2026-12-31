// Runs the main screen's tour right round, the way main.ts does, and says what it keeps hold of and how long it holds a
// frame up. node tourrun.mjs [phone | desk] [rounds]
import { createCanvas } from 'gl';
import { CarSnow } from '../../src/core/carSnow';
import { atHouse } from '../../src/core/house';
import { SnowField } from '../../src/core/snowField';
import { newGame } from '../../src/core/state';
import { loadGameData } from '../../src/data';
import { GameView } from '../../src/view/gameView';
import { Tour } from '../../src/view/tour';
import { Yards } from '../../src/yards';

const [kind = 'phone', rounds = '2'] = process.argv.slice(2);
const phone = kind === 'phone';
const classes = { add: () => undefined, remove: () => undefined };
Object.assign(globalThis, {
  window: { matchMedia: () => ({ matches: false }) },
  document: {
    body: { dataset: {} as Record<string, string> },
    createElement: () => ({
      ...{
        width: 1,
        height: 1,
        data: new Uint8Array(4 * 512 * 512),
        style: {},
        classList: classes,
      },
      ...{ getContext: () => null, addEventListener: () => undefined },
    }),
  },
});
const [w, h] = [228, 103];
const canvas = createCanvas(w, h) as unknown as HTMLCanvasElement;
const real = canvas.getContext('webgl2') as unknown as Record<string, unknown>;

/** What's on the graphics chip, by adding up what's sent there and what's let go. */
const held = new Map<object, number>();
const total = (): number => [...held.values()].reduce((a, b) => a + b, 0) / 1e6;
const PX: Record<number, number> = { 6403: 1, 33319: 2, 6407: 3, 6408: 4 };
const bound = new Map<number, object | null>();
/** Programs made so far, and how many of them are still held. */
let compiled = 0;
let kept = 0;
const sizeOf: Record<number, number> = { 5121: 1, 5131: 2, 5126: 4, 5125: 4, 5123: 2 };
const wraps: Record<string, (...a: never[]) => void> = {
  bindBuffer: (t: number, b: object) => void bound.set(t, b),
  bufferData: (t: number, d: number | ArrayBufferView) => {
    const b = bound.get(t);
    if (b) held.set(b, typeof d === 'number' ? d : d.byteLength);
  },
  deleteBuffer: (b: object) => void held.delete(b),
  bindTexture: (t: number, b: object) => void bound.set(t, b),
  texStorage2D: (t: number, levels: number, format: number, x: number, y: number) => {
    const b = bound.get(t);
    // Half floats of four are 8 bytes, depth 4, a single byte 1, and the rest 4.
    const each = format === 34842 ? 8 : format === 33321 ? 1 : 4;
    if (b) held.set(b, x * y * each * (levels > 1 ? 4 / 3 : 1) * (t === 34067 ? 6 : 1));
  },
  texImage2D: (
    t: number,
    _l: number,
    _i: number,
    x: number,
    y: number,
    _b: number,
    f: number,
    k: number,
  ) => {
    const b = bound.get(t);
    if (b && typeof y === 'number') held.set(b, x * y * (PX[f] ?? 4) * (sizeOf[k] ?? 1));
  },
  deleteTexture: (b: object) => void held.delete(b),
  linkProgram: () => {
    compiled++;
    kept++;
  },
  deleteProgram: () => void kept--,
};
const gl = new Proxy(real, {
  get(t, k: string) {
    const f = t[k];
    const mine = wraps[k];
    if (!mine) return f;
    return (...a: never[]) => {
      mine(...a);
      return (f as (...a: never[]) => unknown)(...a);
    };
  },
}) as unknown as WebGL2RenderingContext;

const data = loadGameData();
const at = atHouse(data, 'short');
const state = newGame(
  at,
  'tour',
  new SnowField(at, data.storms[0]),
  new CarSnow(at, data.storms[0]),
);
const tier = data.graphics.levels.find((l) => l.id === (phone ? 'medium' : 'high'))?.tier;
if (!tier) throw new Error('no level');
const view = new GameView(canvas, at, state, tier, gl);
view.resize(w, h, 1);
const yards = new Yards(
  data,
  view,
  { data: at, snow: state.snow, car: state.car },
  'short',
  data.tour.lean[phone ? 'touch' : 'desk'],
);
yards.likely = ['single'];
const host = { append: () => undefined, clientWidth: 912 } as unknown as HTMLElement;
const tour = new Tour(host, data, view, yards);
const { body } = document;
let last = '';
let s = 0;
let since = 0;
let worst = 0;
let busy = 0;
const seen: string[] = [];
const slow: number[] = [];
const heap = (): string => {
  (globalThis as { gc?: () => void }).gc?.();
  const { heapUsed, arrayBuffers } = process.memoryUsage();
  return `page ${((heapUsed + arrayBuffers) / 1e6).toFixed(0)} MB, chip ${total().toFixed(0)} MB`;
};
const want = data.tour.places.length * Number(rounds) + 1;
let homeS = 0;
let turns = 0;
for (let n = 0; seen.length < want && s < 600; n++) {
  const dt = 1 / 60;
  s += dt;
  tour.before(true, dt);
  if (body.dataset['tour'] !== last) {
    if (last)
      console.log(
        `  ${(s - since).toFixed(1)} s, worst piece ${worst.toFixed(1)} ms, ${busy.toFixed(0)} ms in all over ${String(turns)} frames, programs ${String(compiled)} (holds ${String(kept)}), ${heap()}`,
      );
    last = body.dataset['tour'] ?? '';
    seen.push(last);
    console.log(last);
    since = s;
    worst = busy = turns = 0;
  }
  const a = performance.now();
  const may = tour.workMs ?? data.timing.readyMs.waiting;
  yards.work(state, may);
  if (may) turns++;
  const ms = performance.now() - a;
  if (!homeS && view.homeReady) homeS = s;
  worst = Math.max(worst, ms);
  busy += ms;
  if (ms > 8) slow.push(ms);
  view.render(state, dt, n % 20 === 0);
  tour.after();
  if (n % 4 === 0) await new Promise((go) => setTimeout(go, 0));
}
console.log(
  `home ready after ${homeS.toFixed(1)} s of frames; pieces over 8 ms: ${slow.map((v) => v.toFixed(0)).join(' ')}`,
);
