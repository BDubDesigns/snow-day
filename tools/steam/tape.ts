import type { Motor } from '../../src/core/drive';
import type { GameEvent } from '../../src/core/events';
import { type Plow, wearsPlow } from '../../src/core/plow';
import type { GameState } from '../../src/core/state';
import { rideOf } from '../../src/core/drive';
import type { GameData, Goes, Storm } from '../../src/data';
import { Sound } from '../../src/view/sound';

/** All the game's sounds go by, for one tick. */
interface Heard {
  events: GameEvent[];
  motor: Motor | null;
  goes: Goes['sound'] | undefined;
  plow: Plow | null;
  blower: Parameters<Sound['blower']>[0];
}

/** Whichever snowblower they're at the back of, or behind the wheel of. The same as main.ts has it. */
function blowing({ motor, thrower, player }: GameState): Heard['blower'] {
  if (motor?.on && thrower?.on === motor.is) {
    const { down, strain, flow } = thrower;
    return down ? { works: true, strain, much: Math.min(1, flow / 1.6), big: true } : null;
  }
  if (motor?.on || player.shovel !== 'blower') return null;
  const { strain, flow } = player.blow;
  return { works: player.act.kind === 'blow', strain, much: Math.min(1, flow / 0.07) };
}

/** Sends every frame off to take.mjs as it's drawn, and keeps note of what there was to hear. */
export class Tape {
  readonly #gl: WebGL2RenderingContext;
  readonly #data: GameData;
  readonly #snow: Storm['sound'];
  readonly #name: string;
  readonly #to: string;
  readonly #heard: Heard[] = [];
  #px = new Uint8Array(0);

  constructor(
    gl: WebGL2RenderingContext,
    data: GameData,
    snow: Storm['sound'],
    name: string,
    to: { w: number; h: number },
  ) {
    this.#gl = gl;
    this.#data = data;
    this.#snow = snow;
    this.#name = name;
    this.#to = `${String(to.w)}:${String(to.h)}`;
  }

  #send(what: string): void {
    const gl = this.#gl;
    const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
    if (this.#px.length !== w * h * 4) this.#px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, this.#px);
    // Not to be done in a page people use, but here the script mustn't go on till the frame's safe.
    const to = new XMLHttpRequest();
    to.open('POST', `/film/${what}?w=${String(w)}&h=${String(h)}&to=${this.#to}`, false);
    to.send(this.#px);
  }

  frame(): void {
    this.#send(`frame/${this.#name}`);
  }

  picture(name: string): void {
    this.#send(`picture/${name}`);
  }

  hear(state: GameState, events: GameEvent[]): void {
    const { motor, plow } = state;
    this.#heard.push(
      structuredClone({
        events,
        motor,
        goes: motor ? rideOf(this.#data, motor.is).goes.sound : undefined,
        plow: wearsPlow(state) === motor ? plow : null,
        blower: blowing(state),
      }),
    );
  }

  /** What it sounded like, made by the game's own sounds. */
  async sound(): Promise<void> {
    const heard = this.#heard;
    if (!heard.length) return;
    const rate = 48_000;
    const ctx = new OfflineAudioContext(1, Math.ceil((heard.length / 60) * rate), rate);
    const real = globalThis.AudioContext;
    globalThis.AudioContext = function () {
      return ctx;
    } as unknown as typeof AudioContext;
    const sound = new Sound();
    sound.snow = this.#snow;
    const at = (h: Heard): void => {
      sound.react(h.events, 1 / 60);
      sound.drive(h.motor, h.goes);
      sound.plow(h.plow, h.motor);
      sound.blower(h.blower);
    };
    sound.wake();
    globalThis.AudioContext = real;
    at(heard[0] as Heard);
    heard.forEach((h, i) => {
      if (i === 0) return;
      void ctx.suspend(i / 60).then(() => {
        at(h);
        return ctx.resume();
      });
    });
    const made = await ctx.startRendering();
    await fetch(`/film/sound/${this.#name}?rate=${String(rate)}`, {
      method: 'POST',
      body: made.getChannelData(0).slice().buffer,
    });
  }
}
