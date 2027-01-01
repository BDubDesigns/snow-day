import type { GameData } from '../../data';
import { type Device, type Feel, type Moves, gasOf, pastEdge, type Point, walk } from './moves';
import { Hold } from './wheel';

/** The parts of the page the controls listen to. The HUD owns how they look. */
export interface ControlParts {
  stage: HTMLElement;
  main: HTMLElement;
  second: HTMLElement;
  grab: HTMLElement;
  source: HTMLElement;
  opener: HTMLElement;
  gps: HTMLElement;
  tool: HTMLElement;
  jump: HTMLElement;
  left: HTMLElement;
  right: HTMLElement;
  board: HTMLElement;
  stick: HTMLElement;
  knob: HTMLElement;
}

/** A finger on the button for tools: where its middle is, how far it has slid from that (px), and whether that's a slide. */
interface Picker {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  slid: boolean;
}

/**
 * Thumbs on glass. The left one walks with a stick that appears where it lands, the right one looks,
 * and a press on a button keeps aiming as that thumb slides.
 */
export class Touch implements Device {
  readonly kind = 'touch';
  readonly #data: GameData;
  readonly #parts: ControlParts;
  readonly #held = { main: new Set<number>(), second: new Set<number>(), jump: new Set<number>() };
  readonly #tapped = {
    grab: false,
    source: false,
    opener: false,
    gps: false,
    tool: false,
    left: false,
    right: false,
    board: false,
  };
  /** A press counts for at least this long (s), so a quick one can't fall between two frames. */
  readonly #atLeast = { main: 0, second: 0, jump: 0 };
  readonly #turned = { x: 0, y: 0 };
  #stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  readonly #lookers = new Map<number, { x: number; y: number }>();
  /** The finger on a button, where it went down, and whether it has slid off to look. */
  #press: { id: number; x: number; y: number; far: boolean } | null = null;
  readonly #hold: Hold;
  /** They're at the line to sign on, so a finger on the left is for that and not for walking. */
  #signing = false;
  /** The finger on the button for tools, and how far it has slid from the middle (px). */
  #picker: Picker | null = null;

  /** `cancelled`: the phone took away the finger that was picking a tool. */
  constructor(
    data: GameData,
    parts: ControlParts,
    paused: () => boolean,
    used: () => void,
    cancelled: () => void,
  ) {
    this.#data = data;
    this.#parts = parts;
    this.#hold = new Hold(data);
    const { stage, main, second, grab, source, opener, gps, tool, jump, left, right, board } =
      parts;
    const button = (el: HTMLElement, which: 'main' | 'second' | 'jump'): void => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (e.pointerType !== 'mouse') used();
        el.setPointerCapture(e.pointerId);
        this.#held[which].add(e.pointerId);
        this.#atLeast[which] = data.controls.pressS;
        this.#lookers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.#press = { id: e.pointerId, x: e.clientX, y: e.clientY, far: false };
        el.classList.add('down');
      });
      el.addEventListener('pointermove', (e) => {
        this.#look(e);
      });
      const up = (e: PointerEvent): void => {
        this.#held[which].delete(e.pointerId);
        this.#lookers.delete(e.pointerId);
        if (this.#press?.id === e.pointerId) this.#press = null;
        el.classList.remove('down');
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    };
    button(main, 'main');
    button(second, 'second');
    button(jump, 'jump');
    for (const [el, which] of [
      [grab, 'grab'],
      [source, 'source'],
      [opener, 'opener'],
      [gps, 'gps'],
      [tool, 'tool'],
      [left, 'left'],
      [right, 'right'],
      [board, 'board'],
    ] as const) {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (e.pointerType !== 'mouse') used();
        this.#tapped[which] = true;
      });
    }
    // Held, or slid off, the one for tools opens the wheel, and the thumb points from wherever it landed.
    tool.addEventListener('pointerdown', (e) => {
      tool.setPointerCapture(e.pointerId);
      this.#picker = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, slid: false };
      tool.classList.add('down');
    });
    tool.addEventListener('pointermove', (e) => {
      if (this.#picker?.id === e.pointerId) this.#slide(this.#picker, e);
    });
    tool.addEventListener('pointerup', (e) => {
      if (this.#picker?.id === e.pointerId) this.#letGo();
    });
    tool.addEventListener('pointercancel', (e) => {
      if (this.#picker?.id !== e.pointerId) return;
      this.#letGo();
      this.#hold.drop();
      cancelled();
    });

    stage.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || paused()) return;
      used();
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      const walks = e.clientX < stage.clientWidth * 0.45;
      if (walks && this.#signing) return;
      if (walks && !this.#stick) {
        this.#stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
        this.#draw();
      } else this.#lookers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    stage.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') return;
      if (this.#stick?.id === e.pointerId) this.#push(this.#stick, e);
      else this.#look(e);
    });
    const up = (e: PointerEvent): void => {
      if (this.#stick?.id === e.pointerId) {
        this.#stick = null;
        this.#draw();
      }
      this.#lookers.delete(e.pointerId);
    };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    // Keeps a phone from scrolling, zooming or selecting under the thumbs.
    for (const type of ['touchstart', 'touchmove'] as const) {
      stage.addEventListener(
        type,
        (e) => {
          e.preventDefault();
        },
        { passive: false },
      );
    }
  }

  #letGo(): void {
    this.#picker = null;
    this.#parts.tool.classList.remove('down');
  }

  #slide(p: Picker, e: PointerEvent): void {
    const { reachPx, slidePx } = this.#data.controls.toolWheel;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    const d = Math.hypot(dx, dy);
    p.slid ||= d > slidePx;
    // The middle follows a thumb that's gone past the rim, as the walking stick's does.
    const over = Math.max(0, 1 - reachPx / Math.max(d, 1e-3));
    p.x += dx * over;
    p.y += dy * over;
    p.dx = dx * (1 - over);
    p.dy = dy * (1 - over);
  }

  #push(s: { x: number; y: number; dx: number; dy: number }, e: PointerEvent): void {
    const { reachPx } = this.#data.controls.touch;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    const d = Math.hypot(dx, dy);
    // Past the rim, the stick's middle follows the thumb, so turning back answers at once.
    if (d > reachPx) {
      s.x += dx * (1 - reachPx / d);
      s.y += dy * (1 - reachPx / d);
    }
    const k = Math.min(1, reachPx / Math.max(d, 1e-3)) / reachPx;
    s.dx = dx * k;
    s.dy = dy * k;
    this.#draw();
  }

  #look(e: PointerEvent): void {
    const from = this.#lookers.get(e.pointerId);
    if (!from) return;
    this.#turned.x += e.clientX - from.x;
    this.#turned.y += e.clientY - from.y;
    from.x = e.clientX;
    from.y = e.clientY;
    const p = this.#press;
    if (p?.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > this.#data.controls.edge.fromPx)
      p.far = true;
  }

  #draw(): void {
    const { stick, knob } = this.#parts;
    const s = this.#stick;
    stick.classList.toggle('on', s !== null);
    if (!s) {
      stick.style.transform = '';
      knob.style.transform = '';
      stick.classList.remove('run');
      return;
    }
    const { reachPx } = this.#data.controls.touch;
    stick.style.transform = `translate(${s.x}px, ${s.y}px)`;
    knob.style.transform = `translate(${s.dx * reachPx}px, ${s.dy * reachPx}px)`;
    stick.classList.toggle('run', Math.hypot(s.dx, s.dy) > this.#data.controls.stick.runAt);
  }

  release(): void {
    this.#held.main.clear();
    this.#held.second.clear();
    this.#held.jump.clear();
    this.#atLeast.main = this.#atLeast.second = this.#atLeast.jump = 0;
    this.#lookers.clear();
    this.#press = null;
    this.#letGo();
    this.#hold.drop();
    this.#tapped.tool = false;
    this.#stick = null;
    this.#draw();
    this.#parts.main.classList.remove('down');
    this.#parts.second.classList.remove('down');
    this.#parts.jump.classList.remove('down');
  }

  read(dt: number, feel: Feel): Moves {
    this.#signing = feel.signing;
    if (feel.signing && this.#stick) {
      this.#stick = null;
      this.#draw();
    }
    const c = this.#data.controls;
    const { clientWidth: w, clientHeight: h } = this.#parts.stage;
    // The same slide turns as far on any phone. With a load up it turns further: the lawn is big.
    const rate =
      ((feel.aiming ? c.touch.aimBoost : 1) * c.touch.radPerPx * c.touch.perShortSidePx) /
      Math.max(280, Math.min(w, h, 700));
    let lookX = this.#turned.x * rate;
    let lookY = -this.#turned.y * rate;
    this.#turned.x = this.#turned.y = 0;
    // The button sits in a corner, so a thumb sliding off it to aim soon runs out of glass. Held
    // against an edge, the view keeps turning that way.
    const edge = this.#press?.far ? this.#lookers.get(this.#press.id) : undefined;
    if (edge) {
      lookX += pastEdge(edge.x, w, c.edge.px) * c.edge.radPerS * dt;
      lookY -= pastEdge(edge.y, h, c.edge.px) * c.edge.radPerS * dt * 0.6;
    }
    const { grab, source, opener, gps, left, right, board } = this.#tapped;
    const at = this.#picker;
    const picking = feel.picks.length > 0;
    const tool = this.#hold.step(this.#tapped.tool, at !== null, picking, dt, at?.slid);
    const { reachPx } = c.toolWheel;
    const wheel: Point | null = this.#hold.isOpen()
      ? { x: (at?.dx ?? 0) / reachPx, y: (at?.dy ?? 0) / reachPx }
      : null;
    this.#tapped.left = this.#tapped.right = this.#tapped.board = this.#tapped.opener = false;
    this.#tapped.gps = false;
    this.#tapped.grab = this.#tapped.source = this.#tapped.tool = false;
    const main = this.#held.main.size > 0 || this.#atLeast.main > 0;
    const second = this.#held.second.size > 0 || this.#atLeast.second > 0;
    const jump = this.#held.jump.size > 0 || this.#atLeast.jump > 0;
    this.#atLeast.jump -= dt;
    this.#atLeast.main -= dt;
    this.#atLeast.second -= dt;
    const way = walk(this.#stick?.dx ?? 0, this.#stick?.dy ?? 0, c);
    return {
      ...way,
      gas: gasOf(way),
      slide: main,
      lookX,
      lookY,
      main,
      second,
      jump,
      grab,
      swap: false,
      wheel,
      source,
      tool,
      toolBack: false,
      dumpLeft: left,
      dumpRight: right,
      chuteLeft: left,
      chuteRight: right,
      // The same three buttons work a plow, when there's one to work.
      blade: tool,
      bladeLeft: left,
      bladeRight: right,
      opener,
      gps,
      board,
    };
  }
}
