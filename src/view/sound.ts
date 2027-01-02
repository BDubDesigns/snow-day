import type { Motor } from '../core/drive';
import type { GameEvent } from '../core/events';
import type { Plow } from '../core/plow';
import type { Goes, Storm } from '../data';
import { Dance } from './dance';
import { farewell } from './farewell';
import { type Pitch, pitchOf, Voice } from './voice';

interface Engine {
  hums: { pitch: Pitch; by: number }[];
  hum: Voice;
  tyres: Voice;
  slide: Voice;
}

/**
 * How far ahead a phone gets its sound ready (s). Any less, and one busy moment on it is a gap in the sound. Any more,
 * and a boot's heard after it's landed.
 */
const PHONE_AHEAD_S = 0.045;

/** How fast it's going at the top of each gear (m/s). */
const GEARS = [5, 9, 14, 24];

/** Every sound is made here from noise and a few tones, so there are no files to load. */
export class Sound {
  #ctx: AudioContext | null = null;
  #out: GainNode | null = null;
  #noise: AudioBuffer | null = null;
  #dig: Voice | null = null;
  #gusts: GainNode | null = null;
  #digFor = 0;
  #brush: Voice | null = null;
  #pencil: Voice | null = null;
  /** A plow's blade: its edge on the road, and the snow rolling along it. */
  #blade: Record<'edge' | 'snow', Voice> | null = null;
  #engine: Engine | null = null;
  /** A snowblower's little engine, and the snow going through it. */
  #blower: Engine | null = null;
  /** The phone, while it's going off. */
  #buzzing: GainNode | null = null;
  /** How loud the bristles are, and how long until they go quiet (s). */
  #sweeping = { loud: 0, s: 0 };
  /** A fuse, burning. */
  #fuse: Voice | null = null;
  /** The same for the other player's blade or brush, a way off. */
  #theirs: Voice | null = null;
  #theirWork = { loud: 0, s: 0 };
  /** How much of a sound's loudness is heard: all of it, but for what's a way off. */
  #share = 1;
  muted = false;
  /** On a phone, which has less to spare and is easier to knock out of step. */
  readonly #phone: boolean;

  constructor(phone = false) {
    this.#phone = phone;
  }

  /** What the browser's playing it on, for the log. */
  get heard(): AudioContext | null {
    return this.#ctx;
  }

  /** How the snow under foot sounds: dry powder hisses, wet snow slaps. */
  snow: Storm['sound'] = { pitch: 1, loud: 1, thud: 0 };

  /** Phones keep sound off until a touch, so call this from one. */
  wake(): void {
    if (this.#ctx) {
      if (this.#ctx.state === 'suspended') void this.#ctx.resume();
      return;
    }
    try {
      const ctx = new AudioContext(this.#phone ? { latencyHint: PHONE_AHEAD_S } : {});
      this.#ctx = ctx;
      const out = ctx.createGain();
      out.gain.value = this.muted ? 0 : 0.8;
      out.connect(ctx.destination);
      this.#out = out;
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.#noise = buf;
      this.#wind(ctx, out, buf);
      this.#dig = this.#scrunch(ctx, out, buf);
      this.#brush = this.#scrunch(ctx, out, buf);
      this.#pencil = this.#scrunch(ctx, out, buf);
      this.#fuse = this.#scrunch(ctx, out, buf);
      this.#theirs = this.#scrunch(ctx, out, buf);
      this.#engine = this.#motor(ctx, out, buf);
      this.#blower = this.#motor(ctx, out, buf);
      this.#blade = { edge: this.#scrunch(ctx, out, buf), snow: this.#scrunch(ctx, out, buf) };
    } catch {
      // No sound on this device. The game plays on without it.
      this.#ctx = null;
    }
  }

  /** Pointing at another tool on the wheel: one small wooden tick. */
  tick(): void {
    this.#tone(1150, 820, 0.05, 0.035, 'triangle');
  }

  /** A page in Settings sliding over: a bank of dry snow shifting, and settling. */
  page(): void {
    this.#puff(900, 0.7, 0.075, 0.07, 0.16, 0, 2100);
    this.#puff(320, 0.9, 0.05, 0.012, 0.09, 0.17, 190);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.#out && this.#ctx)
      this.#out.gain.setTargetAtTime(muted ? 0 : 0.8, this.#ctx.currentTime, 0.05);
  }

  #loop(ctx: AudioContext, buf: AudioBuffer): AudioBufferSourceNode {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start();
    return s;
  }

  #wind(ctx: AudioContext, out: GainNode, buf: AudioBuffer): void {
    const low = ctx.createBiquadFilter();
    low.type = 'bandpass';
    low.frequency.value = 340;
    low.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.value = 0.035;
    const slow = ctx.createOscillator();
    slow.frequency.value = 0.09;
    const much = ctx.createGain();
    much.gain.value = 0.018;
    slow.connect(much).connect(g.gain);
    slow.start();
    // Shut out by a door, when there is one (indoors, below).
    this.#gusts = ctx.createGain();
    this.#loop(ctx, buf).connect(low).connect(g).connect(this.#gusts).connect(out);
  }

  /** Snow being moved, or a tyre on it. `q` is how narrow a hiss it is. */
  #scrunch(ctx: AudioContext, out: GainNode, buf: AudioBuffer, q = 0.8): Voice {
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1900;
    band.Q.value = q;
    this.#loop(ctx, buf).connect(band);
    return new Voice(ctx, out, band);
  }

  /** The car: a low burble that climbs with the revs, and its tyres on the snow. */
  #motor(ctx: AudioContext, out: GainNode, buf: AudioBuffer): Engine {
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 300;
    low.Q.value = 1.1;
    const hums = (
      [
        ['sawtooth', 1, 0.5],
        ['square', 0.5, 0.34],
        ['triangle', 2.01, 0.3],
      ] as const
    ).map(([type, by, much]) => {
      const o = ctx.createOscillator();
      o.type = type;
      const g = ctx.createGain();
      g.gain.value = much;
      o.connect(g).connect(low);
      o.start();
      return { pitch: pitchOf(o), by };
    });
    return {
      hums,
      hum: new Voice(ctx, out, low),
      tyres: this.#scrunch(ctx, out, buf, 0.5),
      slide: this.#scrunch(ctx, out, buf, 1.1),
    };
  }

  /** How the car sounds right now, or with null, nothing. */
  drive(m: Motor | null, { pitch: deep, loud: big }: Goes['sound'] = { pitch: 1, loud: 1 }): void {
    const [ctx, e] = [this.#ctx, this.#engine];
    if (!ctx || !e) return;
    const t = ctx.currentTime;
    if (!m?.on || this.muted) {
      for (const v of [e.hum, e.tyres, e.slide]) v.loud(0, t, 0.12);
      return;
    }
    const speed = Math.hypot(m.vx, m.vz);
    // It climbs through each gear and drops into the next.
    let gear = 0;
    while (gear < GEARS.length - 1 && speed > (GEARS[gear] as number)) gear++;
    const [from, to] = [gear ? (GEARS[gear - 1] as number) * 0.62 : 0, GEARS[gear] as number];
    const pull = Math.abs(m.gas);
    // With the wheels spinning it revs on past the speed it's doing.
    const loose = Math.min(0.5, Math.abs(m.aside) * 0.035 + (m.slide ? 0.12 : 0)) * pull;
    const revs = Math.min(1.15, Math.max(0, (speed - from) / (to - from)) + loose);
    const hz = (34 + 64 * revs + 5 * pull) * deep;
    for (const { pitch: to, by } of e.hums) to.to(hz * by, t, 0.07);
    e.hum.hz(170 + 260 * revs + 420 * pull * (0.4 + revs), t, 0.08);
    e.hum.loud((0.05 + 0.055 * pull + 0.03 * revs) * big, t, 0.08);
    const { pitch, loud } = this.snow;
    const rush = Math.min(1, speed / 20);
    e.tyres.hz((260 + 900 * rush) * pitch, t, 0.08);
    e.tyres.loud((0.13 * rush + Math.min(0.12, m.deep * speed * 0.06)) * loud, t, 0.09);
    const skid = Math.min(1, Math.abs(m.aside) / 9) + (m.slide ? 0.25 * rush : 0);
    e.slide.hz((1250 + 900 * rush) * pitch, t, 0.05);
    e.slide.loud(0.24 * Math.min(1, skid) * loud, t, 0.06);
  }

  /**
   * How a snowblower sounds right now: the one they're behind, or the `big` one on the front of the truck. With null,
   * nothing. `works` is whether it's turning, `strain` how hard that is and `much` how thick the snow's coming out (0 to 1).
   */
  blower(b: { works: boolean; strain: number; much: number; big?: boolean } | null): void {
    const [ctx, e] = [this.#ctx, this.#blower];
    if (!ctx || !e) return;
    const t = ctx.currentTime;
    if (!b || this.muted) {
      for (const v of [e.hum, e.tyres, e.slide]) v.loud(0, t, 0.09);
      return;
    }
    const { works, strain, big = false } = b;
    // The big one is lower and louder, with more of a roar to it.
    const [deep, loudly] = big ? [0.74, 1.55] : [1, 1];
    // It ticks over till it's asked to work. Then the revs come up, and the deeper it digs the further they drop.
    const hz = (works ? 57 - 19 * strain : 31) * deep * (1 + (Math.random() - 0.5) * 0.02);
    for (const { pitch: to, by } of e.hums) to.to(hz * by, t, works ? 0.16 : 0.1);
    e.hum.hz((works ? 620 - 190 * strain : 260) * deep, t, 0.12);
    e.hum.loud((works ? 0.062 + 0.034 * strain : 0.026) * loudly, t, 0.1);
    const { pitch, loud } = this.snow;
    // The snow rushing up the chute, and the auger chewing at it.
    const much = works ? b.much : 0;
    e.tyres.hz((1500 + 500 * much) * pitch * deep, t, 0.08);
    e.tyres.loud(0.17 * much ** 0.6 * loud * loudly, t, 0.08);
    e.slide.hz(410 * pitch * deep, t, 0.08);
    e.slide.loud(0.2 * much ** 0.7 * loud * loudly * (0.7 + 0.5 * Math.random()), t, 0.04);
  }

  /** How a plow's blade sounds right now, or with null, nothing. */
  plow(plow: Plow | null, m: Motor | null): void {
    const [ctx, b] = [this.#ctx, this.#blade];
    if (!ctx || !b) return;
    const t = ctx.currentTime;
    const speed = plow && m?.on && !this.muted && plow.up < 0.12 ? Math.hypot(m.vx, m.vz) : 0;
    const rush = Math.min(1, speed / 11);
    const { pitch, loud } = this.snow;
    // Steel on asphalt growls, and the more snow there is in the way, the less of that gets out.
    const much = plow ? Math.min(1, plow.kg / 90) : 0;
    b.edge.q(2.4, t, 0.05);
    b.edge.hz(420 + 760 * rush, t, 0.06);
    b.edge.loud(0.2 * Math.min(1, speed / 3) * (1 - 0.6 * much), t, 0.05);
    b.snow.q(0.5, t, 0.05);
    b.snow.hz((300 + 520 * rush) * pitch, t, 0.08);
    b.snow.loud(0.42 * Math.min(1, speed / 4) * much * loud, t, 0.07);
  }

  /** One puff of filtered noise: most of what snow sounds like. */
  #puff(
    freq: number,
    q: number,
    vol: number,
    attack: number,
    decay: number,
    delay = 0,
    slideTo = freq,
  ): void {
    const { ctx, out, buf } = { ctx: this.#ctx, out: this.#out, buf: this.#noise };
    if (!ctx || !out || !buf || this.muted) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    // One that slides is worked out again for every sample. Most don't.
    if (slideTo === freq) f.frequency.value = freq;
    else {
      f.frequency.setValueAtTime(freq, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t + attack + decay);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * this.#share), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random());
    s.stop(t + attack + decay + 0.05);
  }

  #tone(
    freq: number,
    to: number,
    vol: number,
    length: number,
    type: OscillatorType = 'sine',
    delay = 0,
  ): void {
    const ctx = this.#ctx;
    const out = this.#out;
    if (!ctx || !out || this.muted) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol * this.#share), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + length + 0.02);
  }

  /** A puff of whatever snow is on the ground today. */
  #flump(
    freq: number,
    q: number,
    vol: number,
    attack: number,
    decay: number,
    slideTo = freq,
  ): void {
    const { pitch, loud } = this.snow;
    this.#puff(freq * pitch, q, vol * loud, attack, decay / pitch ** 0.4, 0, slideTo * pitch);
  }

  /** Snow under a boot is a run of tiny cracks, not one hiss. */
  /** A mat taking somebody's weight and giving it back, with its springs creaking round the edge. */
  #boing(hard: number): void {
    this.#puff(150, 1, 0.1 + 0.14 * hard, 0.006, 0.12, 0, 80);
    this.#tone(118 - 26 * hard, 172 + 46 * hard, 0.05 + 0.07 * hard, 0.34, 'triangle');
    this.#tone(236 - 40 * hard, 330 + 70 * hard, 0.014 + 0.02 * hard, 0.26, 'sine', 0.02);
    for (let i = 0; i < 3; i++)
      this.#puff(1500 + i * 420 + Math.random() * 200, 9, 0.02 * hard, 0.01, 0.07, 0.03 + i * 0.05);
  }

  #crunch(vol: number, low: number): void {
    const { pitch, loud } = this.snow;
    for (let i = 0; i < 5; i++) {
      this.#puff(
        (low + Math.random() * 1300) * pitch,
        1.6,
        vol * loud * (0.5 + Math.random() * 0.6),
        0.004,
        0.03 + Math.random() * 0.03,
        i * 0.017 + Math.random() * 0.012,
      );
    }
    this.#puff(170, 0.8, vol * 1.1 * loud, 0.008, 0.07);
  }

  /** One stroke of a pencil on paper: a dry little scratch that climbs as it speeds up. */
  #scratch(length: number, delay: number, from: number, to: number): void {
    this.#puff(from, 3.2, 0.085, 0.012, length, delay, to);
    this.#puff(from * 1.9, 5, 0.035, 0.008, length * 0.8, delay + 0.006, to * 1.7);
    // The board under it answers, very quietly.
    this.#puff(430, 2, 0.03, 0.006, length * 0.7, delay);
  }

  /** One struck note of a small bell: a few tones that aren't quite in tune, the high ones dying first. */
  #ding(freq: number, vol: number, long: number, delay = 0): void {
    this.#tone(freq, freq, vol, long, 'sine', delay);
    this.#tone(freq * 2.76, freq * 2.76, vol * 0.45, long * 0.6, 'sine', delay);
    this.#tone(freq * 5.4, freq * 5.4, vol * 0.18, long * 0.35, 'sine', delay);
  }

  /** The bell over the store's door, on the way in and the way out. The wind stays outside. */
  indoors(inside: boolean, bell = true): void {
    if (this.#ctx) this.#gusts?.gain.setTargetAtTime(inside ? 0.15 : 1, this.#ctx.currentTime, 0.2);
    if (!bell) return;
    this.#ding(1980, 0.05, 1, 0.05);
    this.#ding(2230, 0.04, 0.9, 0.19);
    this.#ding(1980, 0.025, 0.8, 0.36);
  }

  /** The store's doors: a hum, rollers along a track, and a soft bump at the end of it. */
  #slideDoor(open: boolean): void {
    this.#tone(open ? 92 : 108, open ? 118 : 84, 0.035, 0.7, 'triangle');
    this.#puff(open ? 520 : 640, 0.9, 0.075, 0.09, 0.62, 0, open ? 760 : 430);
    this.#puff(2600, 1.6, 0.012, 0.1, 0.55, 0.04);
    this.#puff(210, 1.2, open ? 0.07 : 0.12, 0.006, 0.1, 0.68, 120);
  }

  /** The big door at home: the opener's motor, the rollers clattering up the track, and a bump at the end. */
  #rollDoor(open: boolean): void {
    this.#tone(open ? 74 : 82, open ? 82 : 70, 0.05, 1.8, 'triangle');
    this.#puff(340, 0.8, 0.07, 0.1, 1.7, 0, open ? 430 : 280);
    for (let i = 0; i < 9; i++)
      this.#puff(1500 + (i % 3) * 260, 2.2, 0.03, 0.004, 0.05, 0.1 + i * 0.19);
    this.#puff(160, 1.1, open ? 0.1 : 0.2, 0.006, 0.16, 1.84, 90);
  }

  /** A hen or two with something to say: a few short notes, and a longer one that goes up. */
  cluck(hens: number): void {
    for (let n = 0; n < Math.min(3, hens); n++) {
      const at = n * 0.23 + Math.random() * 0.1;
      const high = 520 + Math.random() * 160;
      for (let i = 0; i < 3; i++) this.#squawk(high, high * 0.72, 0.03, 0.075, at + i * 0.15);
      this.#squawk(high * 0.95, high * 1.5, 0.04, 0.2, at + 0.47);
    }
  }

  #squawk(from: number, to: number, vol: number, long: number, at: number): void {
    this.#tone(from, to, vol, long, 'sawtooth', at);
    this.#puff(from * 2.6, 5, vol * 0.9, 0.006, long * 0.8, at, to * 2.6);
  }

  /** The band at the Grange, heard through its walls: how loud that is from here (0 to 1). */
  dance(near: number): void {
    const [ctx, out] = [this.#ctx, this.#out];
    if (!ctx || !out) return;
    if (near > 0 && !this.muted) this.#band ??= new Dance(ctx, out);
    this.#band?.play(this.muted ? 0 : near);
  }
  #band: Dance | null = null;

  /** A chapter's over, and they're off down the road. */
  farewell(): void {
    const [ctx, out] = [this.#ctx, this.#out];
    if (ctx && out && !this.muted) farewell(ctx, out);
  }

  /** A phone going off on a wooden table: the motor in it, the table under it, and a jar of change that joins in. */
  buzz(forS: number): void {
    const [ctx, out] = [this.#ctx, this.#out];
    if (!ctx || !out || this.muted) return;
    const t = ctx.currentTime;
    const gate = ctx.createGain();
    gate.gain.setValueAtTime(0, t);
    gate.gain.linearRampToValueAtTime(0.085, t + 0.03);
    gate.gain.setValueAtTime(0.085, t + forS - 0.05);
    gate.gain.linearRampToValueAtTime(0, t + forS);
    const wood = ctx.createBiquadFilter();
    Object.assign(wood, { type: 'lowpass' });
    wood.frequency.value = 720;
    gate.connect(wood).connect(out);
    for (const [freq, type] of [
      [158, 'sawtooth'],
      [79, 'square'],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.connect(gate);
      o.start(t);
      o.stop(t + forS + 0.02);
    }
    this.#buzzing = gate;
    const n = Math.round(forS * 13);
    for (let i = 0; i < n; i++) {
      this.#puff(210 + (i % 2) * 60, 3, 0.09, 0.004, 0.05, i / 13);
      if (i % 3 === 1) this.#puff(4300 + (i % 5) * 320, 9, 0.014, 0.002, 0.04, i / 13 + 0.02);
    }
  }

  /** The morning show coming on: four notes out of a small speaker across the room, over a bit of wind. */
  sting(): void {
    [523, 659, 784, 1047].forEach((hz, i) => {
      const long = i === 3 ? 1.1 : 0.34;
      this.#tone(hz, hz * 0.998, 0.035, long, 'triangle', 0.35 + i * 0.16);
      this.#tone(hz / 2, hz / 2, 0.022, long, 'sine', 0.35 + i * 0.16);
    });
    this.#puff(480, 0.8, 0.02, 1.2, 2.4, 0.3, 760);
  }

  /** The button on the remote, and the set going off. */
  click(): void {
    this.#puff(2600, 2.4, 0.07, 0.002, 0.03);
    this.#tone(190, 70, 0.05, 0.16, 'sine', 0.03);
  }

  /** A thumb on the phone, and it's quiet. */
  hush(): void {
    this.#buzzing?.gain.cancelScheduledValues(0);
    this.#buzzing?.gain.setValueAtTime(0, 0);
    this.#buzzing = null;
    this.#puff(700, 1.4, 0.12, 0.003, 0.05, 0, 320);
    this.#tone(880, 1175, 0.05, 0.12, 'sine', 0.02);
  }

  /** A tool going down in the back of the car, or up on its peg. */
  stow(): void {
    this.#puff(900, 1.4, 0.05, 0.08, 0.2, 0.05, 1500);
    this.#puff(300, 1.2, 0.16, 0.004, 0.09, 0.56, 150);
    this.#puff(2300, 3, 0.05, 0.002, 0.07, 0.57);
  }

  /** A sale: keys, the drawer, and its bell. */
  till(): void {
    this.#puff(1700, 2, 0.12, 0.003, 0.04);
    this.#puff(1300, 2, 0.12, 0.003, 0.05, 0.09);
    this.#ding(2640, 0.07, 1.3, 0.17);
    this.#puff(420, 0.8, 0.2, 0.01, 0.16, 0.2, 180);
  }

  /** A boot on hard tile. */
  tread(hard: number): void {
    this.#puff(260 + Math.random() * 40, 1.1, 0.12 * hard, 0.003, 0.05, 0, 150);
    this.#puff(1500 + Math.random() * 500, 1.6, 0.035 * hard, 0.002, 0.025);
  }

  /** While a name's being written. `share` is how far along it is (0 to 1), or null once the pencil's up. */
  write(share: number | null): void {
    const ctx = this.#ctx;
    if (!ctx || !this.#pencil) return;
    const pencil = this.#pencil;
    const t = ctx.currentTime;
    // It swells and drops with every hump of the writing.
    const swing = share === null ? 0 : 0.5 + 0.5 * Math.sin(share * 46);
    pencil.q(2.6, t, 0.02);
    pencil.hz(2700 + 1700 * swing, t, 0.02);
    pencil.loud(share === null ? 0 : 0.025 + 0.05 * swing, t, 0.018);
  }

  /** A fuse hissing and spitting this far off (m). Infinity is none. */
  fizz(m: number): void {
    const [ctx, f] = [this.#ctx, this.#fuse];
    if (!ctx || !f) return;
    const loud = this.muted || m > 25 ? 0 : 0.085 / (1 + (m / 2.2) ** 2);
    f.hz(5600 + Math.random() * 1900, ctx.currentTime, 0.01);
    f.loud(loud * (0.5 + Math.random() * 0.8), ctx.currentTime, 0.012);
  }

  /** A bang this far off (m). Snow on the ground soaks it up, so what comes back off the houses is only the low end of it. */
  #bang(m: number): void {
    const near = 1 / (1 + (m / 7) ** 1.4);
    const late = m / 340;
    this.#puff(3200, 0.5, 0.9 * near, 0.0015, 0.05, late, 900);
    this.#puff(900, 0.4, 0.95 * near, 0.002, 0.2, late, 130);
    this.#tone(165, 34, 0.85 * near, 0.34, 'sine', late);
    this.#puff(220, 0.5, 0.34 * (0.35 + near), 0.02, 0.5, late + 0.06, 70);
    for (const [s, hz] of [
      [0.24, 330],
      [0.41, 240],
      [0.68, 170],
    ] as const)
      this.#puff(hz, 0.7, 0.17 * (0.4 + 0.6 * near) * (1 - s), 0.03, 0.3, late + s, 80);
    // And the snow it threw up patters down again.
    for (let i = 0; i < 9; i++)
      this.#puff(
        600 + Math.random() * 700,
        1,
        0.07 * near,
        0.004,
        0.06,
        0.5 + Math.random() * 0.6,
        260,
      );
  }

  /** What the other player's work sounds like from here, `share` as loud as their own. */
  friend(events: readonly GameEvent[], share: number): void {
    const ctx = this.#ctx;
    if (!ctx || share < 0.01) return;
    this.#share = share;
    const rest: GameEvent[] = [];
    for (const e of events) {
      if (e.type !== 'cut' && e.type !== 'scrape' && e.type !== 'sweep') {
        rest.push(e);
        continue;
      }
      // Word of it comes a dozen times a second, so it's kept up till the next.
      const loud = e.type === 'sweep' ? 0.2 : 0.26 * this.snow.loud;
      this.#theirWork = { loud: loud * share, s: 0.16 };
      const hz = e.type === 'scrape' ? 4200 : e.type === 'sweep' ? 2700 : e.bare ? 2900 : 1700;
      this.#theirs?.hz(hz, ctx.currentTime, 0.03);
    }
    this.#hear(rest, ctx);
    this.#share = 1;
  }

  react(events: readonly GameEvent[], dt: number): void {
    const ctx = this.#ctx;
    if (!ctx) return;
    this.#digFor -= dt;
    this.#sweeping.s -= dt;
    this.#hear(events, ctx);
    const on = this.#digFor > 0 && !this.muted;
    this.#dig?.loud(
      on ? (0.2 + Math.random() * 0.12) * this.snow.loud : 0,
      ctx.currentTime,
      on ? 0.02 : 0.04,
    );
    const { loud, s } = this.#sweeping;
    const swish = s > 0 && !this.muted ? loud * (0.8 + Math.random() * 0.4) : 0;
    this.#brush?.loud(swish, ctx.currentTime, swish > 0 ? 0.03 : 0.05);
    const off = this.#theirWork;
    off.s -= dt;
    if (off.s <= 0) off.loud = 0;
    const work = this.muted ? 0 : off.loud * (0.8 + Math.random() * 0.4);
    this.#theirs?.loud(work, ctx.currentTime, 0.04);
  }

  #hear(events: readonly GameEvent[], ctx: AudioContext): void {
    for (const e of events) {
      switch (e.type) {
        case 'blade':
          // The pump whines, and a drop ends with steel on the road.
          this.#tone(e.down ? 210 : 150, e.down ? 120 : 260, 0.05, 0.4, 'sawtooth');
          if (e.down) {
            this.#puff(300, 1.2, 0.5, 0.004, 0.16, 0.4, 90);
            this.#ding(310, 0.05, 0.35, 0.4);
          }
          break;
        case 'angle':
          this.#tone(190, 235, 0.035, 0.3, 'sawtooth');
          break;
        case 'turned':
          // Gloves shift on the shaft, and the plastic edge scrapes round.
          this.#puff(520, 3, 0.09, 0.01, 0.07);
          this.#puff(1900, 1.4, 0.07, 0.02, 0.13, 0.05);
          break;
        case 'chute':
          // The crank rattles round.
          for (let i = 0; i < 4; i++) this.#puff(1500 + i * 90, 5, 0.06, 0.003, 0.025, i * 0.05);
          break;
        case 'blowerStops':
          this.#tone(150, 80, 0.18, 0.1, 'triangle');
          this.#puff(900, 2, 0.12, 0.003, 0.06);
          break;
        case 'storeDoor':
          this.#slideDoor(e.open);
          break;
        case 'garageDoor':
          this.#rollDoor(e.open);
          break;
        case 'hop':
          this.#puff(520, 0.9, 0.05, 0.03, 0.1, 0, 900);
          break;
        case 'landed':
          this.#crunch(0.14 + Math.min(0.16, e.speed * 0.03 + e.deep * 0.5), 800);
          this.#puff(120, 0.9, 0.1 + 0.03 * e.speed, 0.005, 0.09, 0, 70);
          break;
        case 'bounce':
          if (e.muffled) {
            this.#crunch(0.16, 700);
            this.#puff(140, 1, 0.24, 0.006, 0.16, 0, 70);
          } else this.#boing(Math.min(1, e.speed / 5));
          break;
        case 'step':
          this.#crunch(0.11 + Math.min(0.14, e.deep * 0.7), 950);
          break;
        case 'stab':
          this.#crunch(0.2, e.tool === 'hands' ? 1500 : 1100);
          if (e.tool !== 'hands') this.#puff(3200, 3, 0.1, 0.004, 0.09, 0, 2100);
          break;
        case 'cut':
          this.#digFor = 0.07;
          this.#dig?.hz(
            // A blade on bare concrete rasps. In snow it hushes.
            ((e.bare
              ? 2900
              : e.tool === 'steel'
                ? 1300
                : e.tool === 'red'
                  ? 1800
                  : e.tool === 'pusher'
                    ? 1150
                    : 2300) +
              e.full * 600) *
              this.snow.pitch,
            ctx.currentTime,
            0.03,
          );
          break;
        case 'scrape':
          this.#digFor = 0.05;
          this.#dig?.hz(4200, ctx.currentTime, 0.02);
          break;
        case 'sweep': {
          // Snow muffles the bristles. On bare paint and glass they swish.
          const snowy = Math.min(1, e.volume * 2500);
          this.#sweeping = { loud: Math.min(1, e.speed / 1.6) * (0.16 + 0.1 * snowy), s: 0.07 };
          this.#brush?.hz(
            (e.face === 'top' ? 3300 : 4300) - 1900 * snowy + Math.min(900, e.speed * 420),
            ctx.currentTime,
            0.03,
          );
          break;
        }
        case 'shed':
          // It lets go with a soft crack, and thumps down a moment later. Big chunks thump lower.
          if (e.volume > 0.0012) {
            const big = Math.min(1, e.volume / 0.008);
            this.#puff(1500 - 500 * big, 1.2, 0.03 + 0.05 * big, 0.004, 0.06, 0, 700);
            this.#puff(
              520 - 200 * big,
              0.6,
              0.05 + 0.17 * big,
              0.012,
              0.12 + 0.08 * big,
              0.36,
              170,
            );
          }
          break;
        case 'bump':
          // A plastic blade against rubber or a bumper: a dull knock.
          this.#tone(170, 95, 0.2, 0.09, 'triangle');
          this.#puff(620, 1.4, 0.14, 0.003, 0.05);
          break;
        case 'tool':
          this.#puff(e.to === 'brush' ? 1700 : 1000, 1, 0.14, 0.01, 0.09, 0, 700);
          this.#tone(
            e.to === 'brush' ? 420 : 300,
            e.to === 'brush' ? 520 : 260,
            0.05,
            0.07,
            'triangle',
            0.05,
          );
          break;
        case 'carClear':
          for (const [i, f] of [494, 587, 784, 988].entries())
            this.#tone(f, f * 1.005, 0.13, 0.42, 'triangle', 0.15 + i * 0.09);
          break;
        case 'checked':
          // Down, and a longer flick up.
          this.#scratch(0.07, 0.02, 2300, 2900);
          this.#scratch(0.15, 0.115, 2500, 4300);
          break;
        case 'erased':
          // Rubber on paper: dull, back and forth, with a last sweep of the crumbs.
          for (let i = 0; i < 5; i++)
            this.#puff(i % 2 ? 980 : 760, 1.5, 0.11, 0.025, 0.055, i * 0.085, i % 2 ? 760 : 1050);
          this.#puff(2600, 0.9, 0.035, 0.03, 0.13, 0.47, 1500);
          break;
        case 'board':
          // The page flaps, and the clip ticks.
          this.#puff(e.up ? 1500 : 1900, 0.8, 0.07, 0.03, 0.12, 0, e.up ? 2600 : 900);
          this.#tone(e.up ? 1250 : 900, e.up ? 1100 : 760, 0.018, 0.05, 'triangle', 0.06);
          break;
        case 'gotIn':
          // The door, and it catches on the second turn.
          this.#tone(150, 70, 0.2, 0.11, 'triangle');
          this.#puff(700, 1, 0.16, 0.003, 0.07);
          for (let i = 0; i < 4; i++) this.#puff(330 + i * 12, 3, 0.1, 0.02, 0.06, 0.22 + i * 0.1);
          break;
        case 'starts':
          // It's sat out all night, so it takes some turning over.
          for (let i = 0; i < 6; i++)
            this.#puff(260 + i * 14, 3, 0.16 * e.near, 0.02, 0.07, i * 0.13);
          this.#flump(150, 0.8, 0.3 * e.near, 0.05, 0.9, 80);
          this.#tone(46, 62, 0.2 * e.near, 1.3, 'sawtooth', 0.8);
          break;
        case 'pullsOut':
          this.#tone(58, 92, 0.16 * e.near, 1.6, 'sawtooth');
          this.#puff(420, 0.7, 0.2 * e.near, 0.3, 1.2, 0.1, 240);
          break;
        case 'honk':
          // Two notes at once, and twice.
          for (const at of [0, 0.24])
            for (const f of [415, 523])
              this.#tone(f, f * 0.995, 0.11 * e.near, at ? 0.42 : 0.16, 'sawtooth', at);
          break;
        case 'gotOut':
          this.#tone(150, 70, 0.2, 0.11, 'triangle');
          this.#puff(700, 1, 0.16, 0.003, 0.07);
          break;
        case 'knock': {
          const hard = Math.min(1, e.speed / 12);
          this.#tone(130, 48, 0.2 + 0.3 * hard, 0.16, 'triangle');
          this.#puff(520, 0.8, 0.16 + 0.3 * hard, 0.003, 0.12, 0, 200);
          break;
        }
        case 'fence': {
          // Dry boards going one after another, and the posts under them.
          const hard = 0.5 + Math.min(0.5, e.speed / 20);
          for (let i = 0; i < Math.min(5, e.many + 1); i++) {
            const at = i * 0.035 + Math.random() * 0.03;
            this.#puff(900 + Math.random() * 900, 2.2, 0.3 * hard, 0.001, 0.05, at, 420);
            this.#tone(310 - i * 34, 120, 0.17 * hard, 0.07, 'triangle', at);
          }
          this.#puff(2600, 1.2, 0.11 * hard, 0.004, 0.28, 0.06, 900);
          this.#tone(118, 52, 0.26 * hard, 0.15, 'triangle');
          break;
        }
        case 'through':
        case 'opened':
          // The last of it falls away.
          this.#flump(420, 0.5, 0.5, 0.005, 0.5, 120);
          this.#puff(900, 0.6, 0.22, 0.12, 0.8, 0.12, 260);
          break;
        case 'fellIn':
          // A wall of it going over, and all the way along.
          this.#flump(300, 0.5, 0.6, 0.02, 1.1, 90);
          this.#puff(700, 0.5, 0.3, 0.15, 1.3, 0.1, 200);
          break;
        case 'plough':
          this.#flump(360, 0.5, 0.2 + Math.min(0.3, e.speed * 0.02), 0.01, 0.4, 150);
          break;
        case 'ready':
          for (const [i, f] of [587, 784].entries())
            this.#tone(f, f * 1.004, 0.1, 0.32, 'triangle', 0.32 + i * 0.13);
          break;
        case 'parked':
          // The hand brake goes on, and two soft notes say that's it.
          for (const i of [0, 1, 2]) this.#puff(1900 + i * 160, 2, 0.05, 0.004, 0.02, i * 0.045);
          for (const [i, f] of [440, 659].entries())
            this.#tone(f, f * 1.003, 0.085, 0.26, 'triangle', 0.16 + i * 0.1);
          break;
        case 'progress':
          this.#tone(523, 784, 0.1, 0.22, 'triangle');
          break;
        case 'cleared':
          this.#puff(300, 0.5, 0.35, 0.5, 1.1, 0, 1400);
          for (const [i, f] of [392, 494, 587, 784, 988].entries())
            this.#tone(f, f * 1.005, 0.14, 0.5, 'triangle', 0.9 + i * 0.09);
          break;
        case 'chop':
          // Cracks running off through the ice: a quick zip, up and away.
          if (e.cracked > 0) {
            this.#tone(700, 2400, 0.05, 0.09, 'triangle', 0.03);
            for (let i = 0; i < 6; i++)
              this.#puff(2200 + i * 420, 7, 0.13 - i * 0.012, 0.002, 0.03, 0.02 + i * 0.024);
          }
          if (e.volume <= 0) this.#tone(1900, 1500, 0.06, 0.05, 'triangle');
          else if (e.steel) {
            // Steel on ice: a ring, a crack, and the pieces settling.
            this.#tone(2300, 1750, 0.09, 0.14, 'triangle');
            this.#puff(2600, 1.6, 0.4, 0.002, 0.05);
            for (let i = 0; i < 4; i++)
              this.#puff(3000 + Math.random() * 1800, 6, 0.1, 0.002, 0.04, 0.05 + i * 0.035);
          } else {
            this.#tone(520, 400, 0.1, 0.06, 'triangle');
            this.#puff(2100, 2, 0.2, 0.002, 0.05);
          }
          break;
        case 'wiggle': {
          // It creaks, and crackles more the nearer it is to letting go.
          const { loose } = e;
          this.#tone(190 + loose * 130, 150 + loose * 170, 0.05 + 0.03 * loose, 0.09, 'triangle');
          for (let i = 0; i < 2 + Math.round(loose * 4); i++)
            this.#puff(
              2300 + Math.random() * 2600,
              8,
              0.07 + 0.09 * loose,
              0.002,
              0.022,
              Math.random() * 0.11,
            );
          break;
        }
        case 'pry': {
          // A sharp crack, then the slab knocks down on the blade.
          const big = Math.min(1, e.w / 0.4);
          this.#puff(1900 - 500 * big, 1.4, 0.26 + 0.2 * big, 0.002, 0.07, 0, 900);
          this.#tone(900 - 260 * big, 330, 0.12, 0.08, 'triangle');
          const ring = e.tool === 'steel' ? 1250 : 420;
          this.#tone(ring, ring * 0.82, 0.09, e.tool === 'steel' ? 0.16 : 0.07, 'triangle', 0.1);
          this.#puff(3400, 5, 0.12, 0.002, 0.05, 0.1);
          this.#puff(2700, 6, 0.08, 0.002, 0.05, 0.15);
          break;
        }
        case 'clunk':
          this.#tone(240, 130, 0.2, 0.09, 'triangle');
          this.#tone(1500, 1250, 0.05, 0.1, 'triangle');
          this.#puff(900, 1.5, 0.16, 0.002, 0.05);
          break;
        case 'salt':
          if (Math.random() < 0.4) this.#puff(5200 + Math.random() * 1800, 4, 0.05, 0.003, 0.03);
          break;
        case 'soak':
          this.#puff(340, 0.7, 0.3, 0.006, 0.16, 0, 120);
          this.#puff(1400, 1.2, 0.1, 0.004, 0.1, 0.02, 500);
          break;
        case 'slushy':
        case 'iceGone':
          this.#tone(587, 880, 0.1, 0.24, 'triangle');
          break;
        case 'shoved':
          this.#flump(520, 0.6, 0.12 + Math.min(0.16, e.volume), 0.03, 0.16, 260);
          break;
        case 'heft':
          // A dull thump as their weight goes into it, quieter than the one when it sticks.
          this.#puff(380, 0.8, 0.07 + 0.06 * e.strain, 0.03, 0.2, 0, 170);
          break;
        case 'stuck':
          this.#tone(130, 72, 0.22, 0.16, 'triangle');
          this.#puff(480, 1, 0.18, 0.01, 0.14, 0, 200);
          break;
        case 'lift':
          this.#flump(900, 0.7, 0.14, 0.03, 0.12, 1700);
          break;
        case 'dump':
          // It slides off the plastic, then drops.
          this.#puff(1900, 1.4, 0.12, 0.05, 0.16, 0, 700);
          this.#flump(430, 0.7, 0.16, 0.05, 0.14, 240);
          break;
        case 'toss':
          this.#flump(500, 0.8, 0.22, 0.05, 0.16, 1500);
          break;
        case 'land':
          this.#flump(420, 0.6, 0.2 + Math.min(0.2, e.volume * 14), 0.006, 0.14, 200);
          if (this.snow.thud > 0) this.#tone(105, 46, 0.2 * this.snow.thud, 0.12);
          break;
        case 'gather':
          this.#crunch(0.16, 1700);
          break;
        case 'packed':
          for (let i = 0; i < 3; i++) this.#puff(2500 - i * 250, 5, 0.12, 0.01, 0.05, i * 0.08);
          break;
        case 'draw':
        case 'grab':
        case 'putDown':
          this.#puff(1200, 1, 0.14, 0.008, 0.08, 0, 600);
          break;
        case 'strike':
          // The wheel of the lighter, twice, since it never catches the first time.
          for (const at of [0.1, 0.24]) {
            this.#puff(3900, 3, 0.1, 0.002, 0.045, at, 5200);
            this.#tone(1900, 1300, 0.02, 0.03, 'triangle', at + 0.03);
          }
          break;
        case 'lit':
          this.#puff(5200, 2, 0.16, 0.01, 0.16, 0, 7200);
          break;
        case 'doused':
          this.#puff(2600, 1.2, 0.07, 0.02, 0.16, 0, 900);
          break;
        case 'plop':
          if (e.on === 'snow') this.#flump(700, 0.8, 0.07, 0.004, 0.07, 300);
          else this.#tone(520, 260, 0.05 + Math.min(0.08, e.speed * 0.01), 0.05, 'triangle');
          break;
        case 'bang':
          this.#bang(e.away);
          break;
        case 'throw':
          this.#puff(
            500 + e.power * 500,
            1.2,
            0.12 + e.power * 0.22,
            0.05,
            0.16,
            0,
            1900 + e.power * 1300,
          );
          break;
        case 'splat': {
          const v = 0.2 + e.power * 0.28;
          this.#puff(e.on === 'snow' ? 650 : 1500, 0.6, v, 0.003, 0.13, 0, 380);
          if (e.on === 'wood' || e.on === 'wall') this.#tone(190, 85, v * 0.7, 0.13, 'triangle');
          if (e.on === 'car') this.#tone(320, 130, v * 0.7, 0.22, 'triangle');
          break;
        }
        case 'snowmanHit':
          this.#tone(150, 60, 0.5, 0.13);
          break;
        case 'headOff':
          this.#tone(240, 720, 0.3, 0.16, 'triangle');
          this.#puff(700, 0.5, 0.4, 0.004, 0.3, 0.02, 250);
          break;
        case 'crumble':
          this.#puff(380, 0.5, 0.5, 0.01, 0.5, 0, 140);
          // Every lump of him comes down somewhere.
          if (e.blown)
            for (const s of [0.5, 0.72, 0.88]) this.#puff(300, 0.6, 0.3, 0.01, 0.3, s, 130);
          break;
        case 'rebuilt':
          for (const [i, f] of [392, 494, 587, 784].entries())
            this.#tone(f, f * 1.01, 0.12, 0.24, 'triangle', i * 0.075);
          break;
        case 'noSnow':
        case 'noCar':
        case 'pocketFull':
        case 'tired':
          this.#tone(260, 190, 0.09, 0.12, 'triangle');
          break;
        default:
          break;
      }
    }
  }
}
