import type { GameData } from '../../data';
import { type Device, type Feel, type Moves, pastEdge, type Point } from './moves';
import { Hold } from './wheel';

/** Mouse and keyboard. The mouse locks to the page on the first press, and looks around either way. */
export class MouseKeys implements Device {
  readonly kind = 'keys';
  readonly #data: GameData;
  readonly #stage: HTMLElement;
  readonly #keys = new Set<string>();
  readonly #held = new Set<'main' | 'second'>();
  readonly #tapped = {
    grab: false,
    swap: false,
    source: false,
    tool: false,
    toolBack: false,
    board: false,
    left: false,
    right: false,
    bladeLeft: false,
    bladeRight: false,
    opener: false,
    gps: false,
    jump: false,
  };
  readonly #turned = { x: 0, y: 0 };
  readonly #hold: Hold;
  /** Where the mouse has got to since the wheel opened, from the middle (px). */
  readonly #aim = { x: 0, y: 0 };
  /** The page wouldn't lock the mouse, so it looks around as it moves, and a drag held at an edge keeps turning. */
  #loose = false;
  #at: { x: number; y: number } | null = null;
  /** The button went down on a mouse that was still free, and hasn't come up yet. */
  #catching = false;

  constructor(data: GameData, stage: HTMLElement, paused: () => boolean, used: () => void) {
    this.#data = data;
    this.#stage = stage;
    this.#hold = new Hold(data);
    stage.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || paused()) return;
      used();
      if (e.button === 0) this.#catching = !this.locked && !this.#loose;
      if (!this.locked) void this.#lock();
      if (e.button === 0) this.#held.add('main');
      if (e.button === 2) this.#held.add('second');
      // A locked mouse is captured already, and asking again is an error.
      if (this.locked) return;
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        // The lock's on its way, which is as good.
      }
    });
    stage.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || paused()) return;
      this.#at = { x: e.clientX, y: e.clientY };
      if (!this.locked && !e.buttons && !this.#loose && !this.#hold.isOpen()) return;
      this.#turned.x += e.movementX;
      this.#turned.y += e.movementY;
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) used();
    });
    // A second button pressed while the first is down arrives as a move, so this reads them afresh.
    const buttons = (e: PointerEvent): void => {
      if (e.pointerType !== 'mouse') return;
      if (!(e.buttons & 1)) {
        this.#held.delete('main');
        this.#catching = false;
      }
      if (!(e.buttons & 2)) this.#held.delete('second');
      if (e.type !== 'pointermove' || paused()) return;
      if (e.button === 0 && e.buttons & 1) this.#held.add('main');
      if (e.button === 2 && e.buttons & 2) this.#held.add('second');
    };
    for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const)
      stage.addEventListener(type, buttons);
    stage.addEventListener('pointerleave', () => {
      this.#at = null;
    });
    // One turn of the wheel is one change, however many steps the browser cuts it into.
    let wheelAt = -Infinity;
    stage.addEventListener(
      'wheel',
      (e) => {
        if (paused() || e.ctrlKey || Math.abs(e.deltaY) < 1) return;
        const fresh = e.timeStamp - wheelAt > data.controls.wheelMs;
        wheelAt = e.timeStamp;
        if (!fresh) return;
        used();
        this.#tapped[e.deltaY < 0 ? 'toolBack' : 'tool'] = true;
      },
      { passive: true },
    );
    window.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey) return;
      // Held down it comes again and again, and every one of them would press a button that was clicked last.
      if (/^(Arrow|Space)/.test(e.code) && !paused()) e.preventDefault();
      if (e.repeat || paused()) return;
      used();
      this.#keys.add(e.code);
      // Either side of W, so with a load up they tip it out to that side.
      if (e.code === 'Space') this.#tapped.jump = true;
      if (e.code === 'KeyE') this.#tapped.grab = this.#tapped.right = true;
      if (e.code === 'KeyQ') this.#tapped.swap = this.#tapped.left = true;
      if (e.code === 'KeyC') this.#tapped.source = this.#tapped.bladeRight = true;
      if (e.code === 'KeyZ') this.#tapped.bladeLeft = true;
      if (e.code === 'KeyB') this.#tapped.tool = true;
      if (e.code === 'KeyT') this.#tapped.board = true;
      if (e.code === 'KeyF') this.#tapped.opener = true;
      if (e.code === 'KeyN') this.#tapped.gps = true;
    });
    window.addEventListener('keyup', (e) => {
      this.#keys.delete(e.code);
    });
  }

  get catching(): boolean {
    return this.#catching;
  }

  get locked(): boolean {
    return document.pointerLockElement === this.#stage;
  }

  async #lock(): Promise<void> {
    try {
      await (this.#stage.requestPointerLock() as unknown as Promise<void> | undefined);
      this.#loose = false;
    } catch {
      // Refused, or too soon after Escape. The next click asks again.
      this.#loose = true;
    }
  }

  release(): void {
    this.#keys.clear();
    this.#held.clear();
    this.#hold.drop();
    this.#tapped.swap = this.#tapped.jump = false;
    this.#at = null;
  }

  /** Where the mouse points on the wheel, or the arrow keys. It stops at the rim, so turning back answers at once. */
  #pointing(px: number, key: (...codes: string[]) => number): Point {
    const aim = this.#aim;
    aim.x += this.#turned.x;
    aim.y += this.#turned.y;
    this.#turned.x = this.#turned.y = 0;
    const k = Math.min(1, px / Math.max(Math.hypot(aim.x, aim.y), 1e-3));
    aim.x *= k;
    aim.y *= k;
    const x = key('ArrowRight') - key('ArrowLeft');
    const y = key('ArrowDown') - key('ArrowUp');
    return x || y ? { x, y } : { x: aim.x / px, y: aim.y / px };
  }

  read(dt: number, { picks }: Feel): Moves {
    const c = this.#data.controls;
    const key = (...codes: string[]): number => (codes.some((k) => this.#keys.has(k)) ? 1 : 0);
    const swap = this.#hold.step(this.#tapped.swap, key('KeyQ') > 0, picks.length > 0, dt);
    let wheel: Point | null = null;
    if (this.#hold.isOpen()) wheel = this.#pointing(c.toolWheel.mousePx, key);
    else this.#aim.x = this.#aim.y = 0;
    let lookX = this.#turned.x * c.mouseRadPerPx;
    let lookY = -this.#turned.y * c.mouseRadPerPx;
    this.#turned.x = this.#turned.y = 0;
    if (!wheel) {
      lookX += (key('ArrowRight') - key('ArrowLeft')) * c.keyRadPerS * dt;
      lookY += (key('ArrowUp') - key('ArrowDown')) * c.keyRadPerS * dt;
    }
    // Only while dragging, or the view would spin whenever the mouse went for the settings button.
    if (this.#loose && !this.locked && this.#at && this.#held.size > 0 && !wheel) {
      const { clientWidth: w, clientHeight: h } = this.#stage;
      lookX += pastEdge(this.#at.x, w, c.edge.px) * c.edge.radPerS * dt;
      lookY -= pastEdge(this.#at.y, h, c.edge.px) * c.edge.radPerS * dt * 0.6;
    }
    const { grab, source, tool, toolBack, board, left, right } = this.#tapped;
    const { bladeLeft, bladeRight, opener, gps, jump } = this.#tapped;
    this.#tapped.jump = false;
    this.#tapped.bladeLeft = this.#tapped.bladeRight = this.#tapped.opener = false;
    this.#tapped.gps = false;
    this.#tapped.left = this.#tapped.right = this.#tapped.board = false;
    this.#tapped.tool = this.#tapped.toolBack = false;
    this.#tapped.grab = this.#tapped.swap = this.#tapped.source = false;
    return {
      moveX: key('KeyD') - key('KeyA'),
      moveZ: key('KeyW') - key('KeyS'),
      gas: key('KeyW') - key('KeyS'),
      slide: key('Space') > 0 || this.#held.size > 0,
      run: key('ShiftLeft', 'ShiftRight') > 0,
      jump: jump || key('Space') > 0,
      lookX,
      lookY,
      // For anybody with no mouse, or a trackpad that won't hold a click.
      main: this.#held.has('main') || key('KeyV') > 0,
      second: this.#held.has('second') || key('KeyF') > 0,
      grab,
      swap,
      wheel,
      source,
      tool,
      toolBack,
      dumpLeft: left,
      dumpRight: right,
      // The keys that swing a plow swing a chute too.
      chuteLeft: bladeLeft,
      chuteRight: bladeRight,
      blade: swap,
      bladeLeft,
      bladeRight,
      opener,
      gps,
      board,
    };
  }
}
