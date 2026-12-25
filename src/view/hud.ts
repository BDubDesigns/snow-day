import { buttonsFor, type ButtonIcon } from '../core/buttons';
import type { GameEvent } from '../core/events';
import { powerLeft } from '../core/player';
import type { GameState } from '../core/state';
import type { GameData } from '../data';
import type { ControlParts } from './controls';
import type { DeviceKind } from './input/moves';
import type { Nav, Pad, PadChanges } from './input/pad';
import { buttonName, type PadAction, yesButton } from './input/padLayout';
import { PadTest } from './padTest';

const line = (d: string): string =>
  `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

const ICONS: Record<ButtonIcon, string> = {
  dig: line(
    '<path d="M31 6l8 8M35 10L22 23"/><path d="M14 21l13 13-5 6c-6 3-12 1-14-1s-4-8-1-14z" fill="currentColor" fill-opacity=".22"/>',
  ),
  toss: line(
    '<path d="M7 30c5 8 17 8 22 0" fill="currentColor" fill-opacity=".22"/><path d="M29 30l12-6"/><circle cx="16" cy="15" r="4.5"/><circle cx="27" cy="11" r="3"/><path d="M16 26v-3M27 21v-3"/>',
  ),
  ball: line(
    '<circle cx="24" cy="21" r="11" fill="currentColor" fill-opacity=".22"/><path d="M8 34c4 7 28 7 32 0"/><path d="M19 17c1-2 3-3 5-3"/>',
  ),
  throw: line(
    '<circle cx="33" cy="16" r="8" fill="currentColor" fill-opacity=".22"/><path d="M7 38c3-9 8-14 16-17M6 25c3-4 6-6 11-8M17 41c2-5 5-9 9-12"/>',
  ),
  scoop: line(
    '<path d="M8 22c0 10 6 16 16 16s16-6 16-16" fill="currentColor" fill-opacity=".22"/><path d="M13 22c1-7 5-10 11-10s10 3 11 10"/>',
  ),
  pack: line(
    '<circle cx="16" cy="30" r="7" fill="currentColor" fill-opacity=".22"/><circle cx="32" cy="30" r="7" fill="currentColor" fill-opacity=".22"/><circle cx="24" cy="17" r="7" fill="currentColor" fill-opacity=".22"/>',
  ),
  cancel: line('<path d="M15 15l18 18M33 15L15 33"/>'),
};

const GEAR = line(
  '<path d="M9 15h16M35 15h4M9 33h4M23 33h16"/><circle cx="30" cy="15" r="4.5"/><circle cx="18" cy="33" r="4.5"/>',
);

/** One thing to try next, shown until they've done it. `{main}` is what shovels on what they're using. */
interface Hint {
  say: string | Record<DeviceKind, string>;
  done: (e: GameEvent) => boolean;
}

/** The finish card tucks itself away after this long, or as soon as they dig again (s). */
const FINISH_S = 14;

const HINTS: Hint[] = [
  { say: 'Hold {main} to push in and fill up', done: (e) => e.type === 'lift' },
  {
    say: {
      touch: 'Keep holding, slide to look at the lawn, and let go to throw',
      keys: 'Keep holding, look at the lawn, and let go to throw',
      pad: 'Keep holding, look at the lawn with the right stick, and let go to throw',
    },
    done: (e) => e.type === 'land',
  },
  {
    say: 'Clear between the orange stakes, down to the concrete',
    done: (e) => e.type === 'progress',
  },
  {
    say: 'Walk forward while you hold, to scrape a long strip',
    done: (e) => e.type === 'progress',
  },
];

const KEY_NAMES: Record<Exclude<PadAction, 'menu'>, string> = {
  shovel: 'the left button',
  second: 'F',
  grab: 'E',
  swap: 'Q',
};

export interface MenuHooks {
  sensitivity: (v: number) => void;
  muted: (v: boolean) => void;
  freshSnow: () => void;
  /** A panel opened or closed: the yard waits while one is up. */
  opened: (open: boolean) => void;
  /** They want full screen, or they've had enough of it. */
  full: (v: boolean) => void;
  install: () => void;
  /** They'd rather carry on without the controller that dropped out. */
  goOn: () => void;
}

export interface Saved {
  sensitivity: number;
  muted: boolean;
  fps: boolean;
  /** Whether a tap (or a click) takes the page full screen. */
  full: boolean;
  /** What they've changed on each controller. */
  pads: PadChanges;
}

/** Everything drawn over the picture: buttons, the aim dot, hints and the small menu. */
export class Hud {
  readonly parts: ControlParts;
  readonly #data: GameData;
  readonly #root: HTMLElement;
  readonly #el: Record<
    | 'hint'
    | 'job'
    | 'share'
    | 'finish'
    | 'toast'
    | 'aim'
    | 'stamina'
    | 'fps'
    | 'menu'
    | 'pips'
    | 'sourceName'
    | 'tips'
    | 'test'
    | 'lost',
    HTMLElement
  >;
  #hint = 0;
  #toastS = 0;
  /** Counts down to the finish card (s). 0 means none is due. */
  #finishIn = 0;
  #percent = -1;
  /** How long the finish card has been up (s). */
  #openS = 0;
  #shown = '';
  #using: DeviceKind | null = null;
  #pad: Pad | null = null;
  #test: PadTest | null = null;
  /** The control a controller has picked in the open panel. */
  #picked: HTMLElement | null = null;
  readonly #open: (on: boolean) => void;
  readonly #fresh: () => void;
  readonly #hooks: MenuHooks;
  readonly #save: () => void;

  constructor(root: HTMLElement, data: GameData, saved: Saved, hooks: MenuHooks) {
    this.#root = root;
    this.#data = data;
    const { min, max } = data.controls.sensitivity;
    root.innerHTML = `
      <div class="aim"><i></i></div>
      <p class="toast" role="status"></p>
      <div class="top">
        <div class="job"><span class="where"></span><span class="bar"><i></i></span><b></b></div>
        <p class="hint" role="status"></p>
      </div>
      <section class="finish" hidden aria-live="polite">
        <h2></h2>
        <p></p>
        <div class="acts"><button class="on">Keep playing</button><button class="again">Fresh snow</button></div>
        <p class="again-key"></p>
      </section>
      <div class="stick"><b></b></div>
      <div class="stamina"><i></i></div>
      <button class="round gear" aria-label="Settings">${GEAR}</button>
      <output class="fps" hidden></output>
      <button class="pill source"><small>Snow from</small><span class="name"></span><span class="pips">${'<i></i>'.repeat(data.throwing.pocket)}</span></button>
      <button class="pill grab"></button>
      <button class="round second"></button>
      <button class="round main"></button>
      <ul class="tips"></ul>
      <section class="menu" hidden aria-label="Settings">
        <h2>Settings</h2>
        <label>Look speed<input type="range" id="speed" min="${min}" max="${max}" step="0.05" value="${saved.sensitivity}" /></label>
        <label class="row"><input type="checkbox" id="sound" ${saved.muted ? '' : 'checked'} /> Sound</label>
        <label class="row"><input type="checkbox" id="rate" ${saved.fps ? 'checked' : ''} /> Show frame rate</label>
        <label class="row full-row"><input type="checkbox" id="full" ${saved.full ? 'checked' : ''} /> Full screen</label>
        <p class="how"></p>
        <p class="how share" hidden>To install it, tap your browser's Share button, then Add to Home Screen.</p>
        <div class="acts" hidden><button class="install">Install on this device</button></div>
        <div class="acts"><button class="testing">Controller test</button></div>
        <div class="acts"><button class="fresh">Fresh snow</button><button class="back">Back to the yard</button></div>
      </section>
      <section class="menu test" hidden aria-label="Controller test">
        <h2>Controller test</h2>
        <div class="bench"></div>
        <div class="acts"><button class="back tested">Done</button></div>
      </section>
      <section class="menu lost" hidden aria-label="Controller disconnected" aria-live="assertive">
        <h2>Your controller dropped out</h2>
        <p>Turn it back on and press any button. Your shovel stays right where it is.</p>
        <div class="acts"><button class="back go-on">Play without it</button></div>
      </section>`;
    const get = (sel: string): HTMLElement => {
      const el = root.querySelector<HTMLElement>(sel);
      if (!el) throw new Error(`Missing ${sel}`);
      return el;
    };
    this.parts = {
      stage: get('.stick').ownerDocument.getElementById('app') as HTMLElement,
      main: get('.main'),
      second: get('.second'),
      grab: get('.grab'),
      source: get('.source'),
      stick: get('.stick'),
      knob: get('.stick b'),
    };
    this.#el = {
      hint: get('.hint'),
      job: get('.job'),
      share: get('.job b'),
      finish: get('.finish'),
      toast: get('.toast'),
      aim: get('.aim'),
      stamina: get('.stamina'),
      fps: get('.fps'),
      menu: get('.menu'),
      pips: get('.pips'),
      sourceName: get('.source .name'),
      tips: get('.tips'),
      test: get('.test'),
      lost: get('.lost'),
    };
    this.#el.fps.hidden = !saved.fps;
    const save = (): void => {
      saved.sensitivity = Number(get('#speed').getAttribute('data-v') ?? saved.sensitivity);
      try {
        localStorage.setItem('snow-day-settings', JSON.stringify(saved));
      } catch {
        // Private browsing: the settings just last until the page closes.
      }
    };
    this.#hooks = hooks;
    this.#save = save;
    const open = (on: boolean): void => {
      this.#el.menu.hidden = !on;
      this.#el.test.hidden = this.#el.lost.hidden = true;
      this.#test?.close();
      this.#pick(null);
      hooks.opened(on);
    };
    this.#open = open;
    get('.testing').addEventListener('click', () => {
      this.#el.menu.hidden = true;
      this.#el.test.hidden = false;
      this.#pick(null);
    });
    get('.tested').addEventListener('click', () => {
      open(true);
    });
    get('.go-on').addEventListener('click', () => {
      open(false);
      hooks.goOn();
    });
    get('.gear').addEventListener('click', () => {
      open(this.#el.menu.hidden !== false);
    });
    get('.back').addEventListener('click', () => {
      open(false);
    });
    get('.job .where').textContent = data.jobs[0].name;
    const fresh = (): void => {
      if (this.#panel()) open(false);
      this.closeFinish();
      hooks.freshSnow();
    };
    this.#fresh = fresh;
    get('.fresh').addEventListener('click', fresh);
    get('.again').addEventListener('click', fresh);
    get('.finish .on').addEventListener('click', () => {
      this.closeFinish();
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey) fresh();
    });
    get('#speed').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      get('#speed').setAttribute('data-v', String(v));
      hooks.sensitivity(v);
      save();
    });
    get('#sound').addEventListener('change', (e) => {
      saved.muted = !(e.target as HTMLInputElement).checked;
      hooks.muted(saved.muted);
      save();
    });
    get('#rate').addEventListener('change', (e) => {
      saved.fps = (e.target as HTMLInputElement).checked;
      this.#el.fps.hidden = !saved.fps;
      save();
    });
    get('#full').addEventListener('change', (e) => {
      saved.full = (e.target as HTMLInputElement).checked;
      hooks.full(saved.full);
      save();
    });
    get('.install').addEventListener('click', hooks.install);
  }

  /** Shows only what this device can do: go full screen, and be installed (and how). */
  offers(canFill: boolean, install: 'ask' | 'share' | null): void {
    const { menu } = this.#el;
    (menu.querySelector('.full-row') as HTMLElement).hidden = !canFill;
    (menu.querySelector('.share') as HTMLElement).hidden = install !== 'share';
    (menu.querySelector('.install')?.parentElement as HTMLElement).hidden = install !== 'ask';
  }

  /** The controller, once the controls exist, for its button names and the test. */
  meet(pad: Pad): void {
    this.#pad = pad;
    this.#test = new PadTest(this.#root.querySelector('.bench') as HTMLElement, pad, this.#save);
  }

  #panel(): HTMLElement | null {
    const { menu, test, lost } = this.#el;
    return [menu, test, lost].find((p) => !p.hidden) ?? null;
  }

  /** The controller they were playing with has gone. A menu that's already up says enough. */
  lost(): void {
    if (this.#panel()) return;
    this.#open(false);
    this.#el.lost.hidden = false;
    this.#hooks.opened(true);
  }

  #pick(el: HTMLElement | null): void {
    this.#picked?.classList.remove('picked');
    this.#picked = el;
    el?.classList.add('picked');
    el?.scrollIntoView({ block: 'nearest' });
  }

  /** Steps made with a controller: through a panel if one's up, and otherwise only to open one. */
  nav(steps: readonly Nav[]): void {
    for (const step of steps) {
      const panel = this.#panel();
      if (!panel) {
        if (step === 'menu') this.#open(true);
        else if (step === 'yes' && !this.#el.finish.hidden) this.#fresh();
        continue;
      }
      if (panel === this.#el.lost) return;
      const testing = panel === this.#el.test;
      const all = [...panel.querySelectorAll<HTMLElement>('input, button')].filter(
        (el) => !el.closest('[hidden]'),
      );
      const at = this.#picked ? all.indexOf(this.#picked) : -1;
      if (step === 'up' || step === 'down') {
        const next = at < 0 ? 0 : at + (step === 'down' ? 1 : -1);
        this.#pick(all[Math.max(0, Math.min(all.length - 1, next))] ?? null);
      } else if (step === 'yes') this.#picked?.click();
      else if (step === 'left' || step === 'right') {
        const el = this.#picked;
        if (el instanceof HTMLInputElement && el.type === 'range') {
          el.value = String(Number(el.value) + (step === 'right' ? 0.1 : -0.1));
          el.dispatchEvent(new Event('input'));
        } else this.#pick(all[at + (step === 'right' ? 1 : -1)] ?? el);
      } else if (!testing) {
        // In the test, every button is there to be pressed, so only Done leaves.
        this.#open(false);
      }
    }
  }

  /** What to press for something, on whatever they're using. */
  #name(action: Exclude<PadAction, 'menu'>): string {
    if (this.#using === 'pad' && this.#pad) {
      const [first] = this.#pad.binds()[action];
      return first === undefined ? 'nothing yet' : buttonName(this.#pad.brand, first);
    }
    return KEY_NAMES[action];
  }

  /** Everything that names a button, brought up to date when they pick up something else. */
  #relabel(): void {
    const { finish, menu } = this.#el;
    const pad = this.#using === 'pad' && this.#pad;
    (finish.querySelector('.again-key') as HTMLElement).textContent = pad
      ? `Press ${buttonName(pad.brand, yesButton(pad.brand))} for fresh snow`
      : this.#using === 'keys'
        ? 'Or press R for fresh snow'
        : '';
    (menu.querySelector('.how') as HTMLElement).textContent = pad
      ? `Left stick walks, and all the way over runs. Right stick looks. Hold ${this.#name('shovel')} to fill the shovel, and let go to throw. ${this.#name('grab')} puts the shovel down.`
      : this.#using === 'keys'
        ? 'Move WASD, run Shift, look with the mouse. Hold the left button to fill the shovel, and let go to throw. R lays fresh snow. E puts the shovel down, and then the left button makes snowballs.'
        : 'Your left thumb walks from wherever you put it down. Your right thumb looks. A game controller works here too: pair it, then press any button on it.';
  }

  frameRate(fps: number, ratio: number): void {
    this.#el.fps.textContent = `${Math.round(fps)} fps, ${ratio.toFixed(2)}x`;
  }

  react(events: readonly GameEvent[]): void {
    for (const e of events) {
      const hint = HINTS[this.#hint];
      if (hint?.done(e)) this.#hint++;
      else {
        // Someone who skips ahead has no need of the earlier hints.
        const later = HINTS.findIndex((h, i) => i > this.#hint && h.done(e));
        if (later > 0) this.#hint = later + 1;
      }
      if (e.type === 'progress' && Math.abs(e.share - 0.5) < 0.1) this.#toast('Halfway there!');
      if (e.type === 'lift') this.closeFinish();
      if (e.type === 'cleared') {
        this.#hint = HINTS.length;
        this.#finishIn = this.#data.jobs[0].sweepS;
      }
      if (e.type === 'headOff') this.#toast('Knocked his block off!');
      else if (e.type === 'crumble') this.#toast('Down he goes!');
      else if (e.type === 'snowmanHit' && e.part === 'hat') this.#toast('Hat trick!');
      else if (e.type === 'snowmanHit' && e.part === 'head' && !e.hard)
        this.#toast('Right in the face!');
      else if (e.type === 'noSnow') this.#toast('No snow in reach here');
      else if (e.type === 'pocketFull')
        this.#toast(`You can only carry ${this.#data.throwing.pocket}`);
    }
  }

  closeFinish(): void {
    this.#finishIn = 0;
    this.#el.finish.hidden = true;
  }

  /** The wind has taken the last scraps: say how it went, and let them carry on or go again. */
  #finish(state: GameState): void {
    const { job } = state;
    const box = this.#el.finish;
    const m = Math.floor(job.workedS / 60);
    const s = String(Math.floor(job.workedS % 60)).padStart(2, '0');
    // Fresh snow weighs about 130 kg a cubic metre.
    const pounds = Math.max(10, Math.round((job.liftedM3 * 130 * 2.2) / 10) * 10);
    (box.querySelector('h2') as HTMLElement).textContent = 'All clear!';
    (box.querySelector('p') as HTMLElement).textContent =
      `${m}:${s}, and about ${pounds} pounds of snow`;
    box.hidden = false;
    this.#openS = 0;
  }

  #toast(text: string): void {
    this.#el.toast.textContent = text;
    this.#el.toast.classList.remove('on');
    // Restarts the little pop even when the same words come twice.
    this.#el.toast.getBoundingClientRect();
    this.#el.toast.classList.add('on');
    this.#toastS = 1.5;
  }

  update(state: GameState, using: DeviceKind, kept: boolean, dt: number): void {
    const p = state.player;
    const { main, second, grab, source } = this.parts;
    const b = buttonsFor(state, this.#data);
    if (using !== this.#using) {
      this.#using = using;
      for (const kind of ['touch', 'keys', 'pad'] as const)
        this.#root.classList.toggle(kind, kind === using);
    }
    if (!this.#el.test.hidden) this.#test?.update();
    // Any press brings the controller back, and the yard with it.
    if (!this.#el.lost.hidden && this.#pad?.report().status === 'on') this.#open(false);
    const names =
      using === 'touch'
        ? ''
        : (['shovel', 'second', 'grab', 'swap'] as const).map((a) => this.#name(a));
    const key = JSON.stringify([b, p.pocket, p.shovel, using, names]);
    if (key !== this.#shown) {
      this.#shown = key;
      const face = (el: HTMLElement, f: { icon: ButtonIcon; label: string } | null): void => {
        el.hidden = !f;
        if (f) el.innerHTML = `<u></u>${ICONS[f.icon]}<span>${f.label}</span>`;
      };
      face(main, b.main);
      face(second, b.second);
      grab.hidden = !b.grab;
      grab.textContent = b.grab ?? '';
      grab.classList.toggle('near', !!b.grab?.startsWith('Grab'));
      source.hidden = !b.source;
      this.#el.sourceName.textContent = b.source === 'carried' ? 'pockets' : 'near me';
      [...this.#el.pips.children].forEach((pip, i) => {
        pip.classList.toggle('full', i < p.pocket);
      });
      document.body.dataset['main'] = b.main.label;
      const tips: [string, string][] = [];
      if (names) {
        tips.push([names[0] === KEY_NAMES.shovel ? 'Left button' : (names[0] ?? ''), b.main.label]);
        if (b.second) tips.push([names[1] ?? '', b.second.label]);
        if (b.grab) tips.push([names[2] ?? '', b.grab]);
        if (b.source)
          tips.push([
            names[3] ?? '',
            b.source === 'carried' ? `Snow from pockets (${p.pocket})` : 'Snow from near me',
          ]);
      }
      this.#el.tips.replaceChildren(
        ...tips.map(([press, does]) => {
          const li = document.createElement('li');
          const cap = document.createElement('kbd');
          cap.textContent = press;
          li.append(does, cap);
          return li;
        }),
      );
      this.#relabel();
    }
    const tool = p.shovel ? this.#data.tools.shovels[p.shovel] : this.#data.tools.hands;
    const winding = p.act.kind === 'wind';
    const fill = winding ? p.power : p.act.kind === 'dig' ? p.load / tool.liftM3 : 0;
    const digButton = p.act.kind === 'dig' && !p.shovel ? second : main;
    for (const el of [main, second])
      el.style.setProperty('--fill', String(el === digButton ? fill : 0));
    // With no button on the screen to fill, the ring round the middle shows it.
    const ring = winding ? p.power : using === 'touch' ? 0 : fill;
    this.#el.aim.style.setProperty('--fill', String(ring));
    this.#el.aim.classList.toggle('full', winding && p.power >= 1);
    this.#el.stamina.style.setProperty('--fill', p.stamina.toFixed(3));
    this.#el.stamina.classList.toggle('on', p.stamina < 0.995);
    this.#el.stamina.classList.toggle('low', powerLeft(p, this.#data) < 1);

    // Once the wind has been through, a stray flake in a corner shouldn't hold it at 99.
    const { share, done } = state.job;
    const percent = done && share > 0.98 ? 100 : Math.floor(share * 100 + 1e-6);
    if (percent !== this.#percent) {
      this.#percent = percent;
      this.#el.share.textContent = `${percent}%`;
      this.#el.job.style.setProperty('--fill', state.job.share.toFixed(3));
      this.#el.job.classList.toggle('done', state.job.done);
    }
    if (this.#finishIn > 0) {
      this.#finishIn -= dt;
      if (this.#finishIn <= 0) this.#finish(state);
    } else if (!this.#el.finish.hidden && (this.#openS += dt) > FINISH_S) this.closeFinish();

    const hint = HINTS[this.#hint];
    const say =
      kept && p.load > 0
        ? 'Still holding your snow. Press {main} again, then let go to throw'
        : hint
          ? typeof hint.say === 'string'
            ? hint.say
            : hint.say[using]
          : '';
    const text = say.replace('{main}', using === 'touch' ? 'Shovel' : this.#name('shovel'));
    if (this.#el.hint.textContent !== text) this.#el.hint.textContent = text;
    if (this.#toastS > 0) {
      this.#toastS -= dt;
      if (this.#toastS <= 0) this.#el.toast.classList.remove('on');
    }
  }
}
