// Cuts the trailer from what take.mjs filmed, with the game's own sound:
// node tools/steam/cut.mjs --in <folder of clips> --font <Fredoka SemiBold .ttf> --out trailer.mp4
// Needs ffmpeg, and what art/name.py needs. The words are the captions, on packed snow like the game's own.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({
  options: {
    in: { type: 'string', default: '/tmp/steam' },
    out: { type: 'string', default: '/tmp/steam/trailer.mp4' },
    font: { type: 'string' },
    size: { type: 'string', default: '1920x1080' },
    fps: { type: 'string', default: '30' },
  },
});

/** In order: the clip, from when to when (s), and what it says over it. */
const CUT = [
  ['c1-first-scoop', 0.35, 4.7, 'Start with one little red shovel'],
  ['c2-clean-walk', 1.9, 5.55, 'Dig down to the concrete'],
  ['c9-sign', 0.55, 3.3, 'Get paid'],
  ['c3-pusher', 0.5, 4, 'Buy a bigger one'],
  ['c4-stuck', 0.6, 3.9, 'Push too much and it pushes back'],
  ['c5-brush', 0.4, 4.7, 'Brush off the car'],
  ['c6-ice', 0, 1.35, 'Break up the ice'],
  ['c6-ice', 3.15, 5.4],
  ['c7-snowball', 0.6, 3.5, 'Take a break'],
  ['c10-for-sale', 0.2, 3, 'Save up for the truck'],
  ['c11-drive', 0.4, 3.2],
  ['c12-plow', 0.2, 2.7, 'Then put a plow on it'],
  ['c12-plow', 3.5, 5.3],
  ['c13-drift', 0.1, 3.2, 'Eat through the big ones'],
  ['c14-end', 0, 3.8, 'name'],
];

/** How loud a clip is next to the rest. The truck's engine would drown the shovel. */
const LOUD = { 'c11-drive': 0.35, 'c12-plow': 0.35, 'c13-drift': 0.45 };

const [W, H] = o.size.split('x').map(Number);
const work = `${o.in}/cut`;
mkdirSync(work, { recursive: true });
const py = fileURLToPath(new URL('./art/name.py', import.meta.url));
const words = new Map();
for (const [, , , said] of CUT) {
  if (!said || words.has(said)) continue;
  const file = `${work}/words-${words.size}.png`;
  const how =
    said === 'name'
      ? ['two', `${Math.round(W * 0.5)}`, 'sub']
      : ['strip', `${Math.round(H * 0.045)}`, said];
  execFileSync('python3', [py, o.font, file, ...how], { stdio: 'inherit' });
  words.set(said, file);
}

const inputs = [];
const steps = [];
let n = 0;
const parts = CUT.map(([clip, from, to, said], i) => {
  const long = to - from;
  inputs.push('-ss', `${from}`, '-t', `${long}`, '-i', `${o.in}/${clip}.mkv`);
  inputs.push('-ss', `${from}`, '-t', `${long}`, '-i', `${o.in}/${clip}.wav`);
  const [v, a] = [n, n + 1];
  n += 2;
  let picture = `[${v}:v]fps=${o.fps},scale=${W}:${H},setsar=1,format=yuv444p`;
  if (said) {
    inputs.push('-loop', '1', '-t', `${long}`, '-i', words.get(said));
    const last = said === 'name';
    const fade = last
      ? 'fade=in:st=0.3:d=0.5:alpha=1'
      : `fade=in:st=0.1:d=0.18:alpha=1,fade=out:st=${Math.min(long - 0.25, 2.6)}:d=0.2:alpha=1`;
    steps.push(`[${n}:v]format=rgba,fps=${o.fps},${fade}[w${i}]`);
    steps.push(`${picture}[p${i}]`);
    const at = last ? `(W-w)/2:H*0.1` : `(W-w)/2:H*0.045`;
    picture = `[p${i}][w${i}]overlay=${at}:format=auto:eof_action=pass,format=yuv444p`;
    n++;
  }
  if (i === CUT.length - 1) picture += `,fade=out:st=${long - 0.6}:d=0.6`;
  steps.push(`${picture}[v${i}]`);
  // Every cut's a hair soft to the ear, or it clicks.
  const out = i === CUT.length - 1 ? 1 : 0.06;
  steps.push(
    `[${a}:a]aresample=48000,volume=${LOUD[clip] ?? 1},apad,atrim=0:${long},afade=in:d=0.05,afade=out:st=${long - out}:d=${out}[a${i}]`,
  );
  return `[v${i}][a${i}]`;
});
steps.push(`${parts.join('')}concat=n=${CUT.length}:v=1:a=1[v][m]`);
// As loud as other trailers, without squashing it.
steps.push('[m]loudnorm=I=-17:TP=-1.5:LRA=11,aresample=48000,pan=stereo|c0=c0|c1=c0[a]');
const made = spawnSync(
  'ffmpeg',
  [
    ...['-y', '-loglevel', 'error', ...inputs, '-filter_complex', steps.join(';')],
    ...['-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16'],
    ...['-maxrate', '24M', '-bufsize', '48M', '-pix_fmt', 'yuv420p', '-profile:v', 'high'],
    ...['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'],
    ...['-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', o.out],
  ],
  { stdio: 'inherit' },
);
if (made.status) process.exit(made.status);
const s = CUT.reduce((sum, [, from, to]) => sum + to - from, 0);
console.log(`${o.out}: ${s.toFixed(1)} s`);
