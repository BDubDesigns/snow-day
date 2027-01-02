import * as THREE from 'three';
import { type Job, jobOn } from '../../core/job';
import type { GameState } from '../../core/state';
import { asGear, joinGear, METAL, NYLON, PLASTIC } from '../gear/material';
import { softBox } from '../propKit';
import type { Marks } from '../jobBoard';
import type { NextUp } from '../nextUp';
import { reached, type Stroke } from './pencil';
import { checkOf, NAME, noteFor, paint, PAPER, type Row, type Sheet, SIGN } from './sheet';

/** The board, and the paper on it (m). Its middle is the origin, +y is up the page and +z faces them. */
const BOARD = { w: 0.232, h: 0.322, d: 0.0036 };
const PAGE = { w: 0.21, h: 0.2704, down: 0.012 };
/** How long the pencil takes over a check, and an eraser over rubbing one out (s). */
const CHECK_S = 0.3;
const RUB_S = 0.45;
/** Between putting the pencil down on one line and the next (s). */
const GAP_S = 0.16;

function boardGeometry(): THREE.BufferGeometry {
  const { w, h, d } = BOARD;
  const top = h / 2;
  const put = (g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry =>
    g.translate(x, y, z);
  const roll = new THREE.CylinderGeometry(0.0062, 0.0062, 0.112, 20).rotateZ(Math.PI / 2);
  const parts = [
    asGear(softBox(w, h, d, 0.006, 5), PLASTIC, 0x6b4526),
    // The clip: a plate riveted on, a rolled spring, and a jaw that bites the paper.
    asGear(
      put(softBox(0.128, 0.026, 0.0022, 0.004, 5), 0, top - 0.015, d / 2 + 0.001),
      METAL,
      0xc4c9ce,
    ),
    asGear(put(roll, 0, top - 0.0165, d / 2 + 0.0072), METAL, 0xd4d8dc),
    asGear(
      put(softBox(0.118, 0.022, 0.0016, 0.003, 5).rotateX(-0.2), 0, top - 0.033, d / 2 + 0.0052),
      METAL,
      0xd9dde0,
    ),
    asGear(
      put(softBox(0.06, 0.022, 0.0016, 0.004, 5).rotateX(0.55), 0, top - 0.0045, d / 2 + 0.0125),
      METAL,
      0xd9dde0,
    ),
  ];
  for (const s of [-1, 1])
    parts.push(
      asGear(
        put(
          new THREE.CylinderGeometry(0.0028, 0.0032, 0.0016, 12).rotateX(Math.PI / 2),
          s * 0.052,
          top - 0.0085,
          d / 2 + 0.0026,
        ),
        METAL,
        0xa9afb5,
      ),
    );
  return joinGear(parts);
}

/** A stub of yellow pencil: its point is at the origin and it runs back along +z. */
function pencilGeometry(): THREE.BufferGeometry {
  const r = 0.0036;
  const rod = (a: number, b: number, from: number, to: number, sides = 6): THREE.BufferGeometry =>
    new THREE.CylinderGeometry(b, a, to - from, sides)
      .rotateX(Math.PI / 2)
      .translate(0, 0, (from + to) / 2);
  return joinGear([
    asGear(rod(0.0002, 0.0011, 0, 0.0045, 10), PLASTIC, 0x2b2c30),
    asGear(rod(0.0011, r, 0.0045, 0.019, 10), PLASTIC, 0xd9b184),
    asGear(rod(r, r, 0.019, 0.128), PLASTIC, 0xe0a21c),
    asGear(rod(r * 1.04, r * 1.04, 0.128, 0.14, 14), METAL, 0xb9a45c),
    asGear(rod(r, r * 0.96, 0.14, 0.15, 14), NYLON, 0xd07f7c),
  ]);
}

/** A sheet of paper with a little life in it: held flat at the top, lifting a touch at the bottom corners. */
function pageGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(PAGE.w, PAGE.h, 10, 14);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / PAGE.w;
    const v = 0.5 - p.getY(i) / PAGE.h;
    p.setZ(i, 0.0006 + 0.0065 * v ** 5 * (0.35 + 1.9 * (u + 0.15) ** 2));
  }
  g.translate(0, -PAGE.down, BOARD.d / 2);
  g.computeVertexNormals();
  return g;
}

export interface Title {
  who: string;
  what: string;
  bill: () => string;
  /** What's next in Career, for the top of the page. */
  next?: () => NextUp | null;
  /** How the job's marked, in Career. */
  marks?: () => Marks | null;
}

/** What the pencil is doing to one line. */
interface Mark {
  /** What the rules say, and what's on the paper so far. */
  checked: boolean;
  mark: number;
  rub: number;
}

/**
 * The clipboard in their hands: the board, the form on it, and a pencil. It follows the job, and does each
 * check and each rubbing out in front of them when it's up, or behind their back when it isn't.
 */
export class Board {
  readonly group = new THREE.Group();
  readonly pencil: THREE.Mesh;
  /** Who the job's for, what's written at the foot of the page, and what they've used up puts on the bill. */
  title: Title = { who: '', what: '', bill: () => '' };
  /** What they've signed with a finger, as strokes on the paper. */
  scrawl: readonly Stroke[] | null = null;
  readonly #ink: CanvasRenderingContext2D | null;
  readonly #page: THREE.CanvasTexture | null = null;
  #job: Job | null = null;
  #marks: Mark[] = [];
  #signed = 0;
  #wait = 0;
  #busy: { row: number; how: 'check' | 'rub' } | null = null;
  #painted = '';

  constructor(gear: THREE.Material) {
    const board = new THREE.Mesh(boardGeometry(), gear);
    board.receiveShadow = true;
    this.pencil = new THREE.Mesh(pencilGeometry(), gear);
    this.pencil.frustumCulled = board.frustumCulled = false;
    this.pencil.matrixAutoUpdate = false;
    const paper = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      envMapIntensity: 0.5,
      // Paper this close to their face is easy to read, whichever way the sun is.
      emissive: 0xffe6bd,
      emissiveIntensity: 0.3,
    });
    // The tools that take pictures have no page to make a canvas on.
    const canvas = (globalThis as { document?: Document }).document?.createElement('canvas');
    this.#ink = null;
    if (canvas) {
      canvas.width = PAPER.w;
      canvas.height = PAPER.h;
      this.#ink = canvas.getContext('2d');
      this.#page = new THREE.CanvasTexture(canvas);
      this.#page.colorSpace = THREE.SRGBColorSpace;
      this.#page.anisotropy = 4;
      paper.map = paper.emissiveMap = this.#page;
    }
    const page = new THREE.Mesh(pageGeometry(), paper);
    page.receiveShadow = true;
    page.frustumCulled = false;
    this.group.add(board, page);
    this.group.name = 'clipboard';
  }

  /** A spot on the paper, in the board's own space. */
  static on([x, y]: readonly [number, number], off = 0.001): THREE.Vector3 {
    return new THREE.Vector3(
      (x / PAPER.w - 0.5) * PAGE.w,
      (0.5 - y / PAPER.h) * PAGE.h - PAGE.down,
      BOARD.d / 2 + off,
    );
  }

  /** The corners of the room for a name, in the world: top left, then bottom right. */
  signAt(): [THREE.Vector3, THREE.Vector3] {
    this.group.updateWorldMatrix(true, false);
    const { x, y, w, h, under } = SIGN;
    return [
      Board.on([x, y - h]).applyMatrix4(this.group.matrixWorld),
      Board.on([x + w, y + under]).applyMatrix4(this.group.matrixWorld),
    ];
  }

  /**
   * Moves the pencil on, and paints the page if anything on it changed and any of it can be `seen`. It only
   * writes once it's all the way `up`. Returns where the pencil's writing.
   */
  update(state: GameState, dt: number, up: boolean, seen = up): THREE.Vector3 | null {
    const job = jobOn(state);
    if (job !== this.#job) {
      this.#job = job;
      this.#marks = job.lines.map(() => ({ checked: false, mark: 0, rub: 0 }));
      this.#signed = 0;
      this.#busy = null;
      this.scrawl = null;
    }
    // Snow back on it before it was signed, so the page is clean again there.
    if (!job.ready && !job.done) this.scrawl = null;
    const at = this.#write(job, dt, up);
    // How far along it is changes all the time they work, and painting it is slow.
    if (seen) this.#paint(job);
    return at;
  }

  #write(job: Job, dt: number, up: boolean): THREE.Vector3 | null {
    const due = job.lines.findIndex((l, i) => {
      const m = this.#marks[i] as Mark;
      return l.checked ? m.mark < 1 : m.mark > 0;
    });
    if (!up) {
      // Nobody's looking, so it's just done.
      job.lines.forEach((l, i) => {
        const m = this.#marks[i] as Mark;
        if (!l.checked && m.mark > 0) m.rub = 1;
        m.mark = l.checked ? 1 : 0;
      });
      this.#busy = null;
      this.#wait = GAP_S * 1.6;
      this.#signed = job.signed;
      return null;
    }
    this.#wait -= dt;
    if (due >= 0 && this.#wait <= 0) {
      const line = job.lines[due] as Job['lines'][number];
      const m = this.#marks[due] as Mark;
      const how = line.checked ? 'check' : 'rub';
      this.#busy = { row: due, how };
      m.mark =
        how === 'check' ? Math.min(1, m.mark + dt / CHECK_S) : Math.max(0, m.mark - dt / RUB_S);
      if (how === 'rub') m.rub = Math.max(m.rub, 1 - m.mark);
      if (m.mark === (how === 'check' ? 1 : 0)) {
        this.#busy = null;
        this.#wait = GAP_S;
      }
      const check = checkOf(due);
      if (how === 'check') return Board.on(reached([check], m.mark));
      // Back and forth over it, a bit further down each time.
      const go = 1 - m.mark;
      const mid = reached([check], 0.55);
      return Board.on([mid[0] + Math.sin(go * 26) * 34, mid[1] - 26 + go * 40]);
    }
    if (job.signed !== this.#signed) {
      this.#signed = job.signed;
      if (!this.scrawl && job.signed > 0) return Board.on(reached(NAME, job.signed));
    }
    return null;
  }

  /** What the pencil's doing to a check right now, for the sound of it. */
  get busy(): 'check' | 'rub' | null {
    return this.#busy?.how ?? null;
  }

  /** Where the pencil hovers with nothing to do: by the name if that's all that's left, or off the page. */
  static rest(ready: boolean): THREE.Vector3 {
    return ready
      ? Board.on([SIGN.x + 40, SIGN.y - 40], 0.012)
      : Board.on([PAPER.w * 1.07, PAPER.h * 0.78], 0.012);
  }

  #paint(job: Job): void {
    if (!this.#ink || !this.#page) return;
    const rows: Row[] = job.lines.map((line, i) => {
      const { mark, rub } = this.#marks[i] as Mark;
      return { id: line.id, label: line.label, note: noteFor(line), mark, rub };
    });
    const { who, what, bill, next, marks } = this.title;
    const sheet: Sheet = {
      who,
      what,
      bill: bill(),
      next: next?.() ?? null,
      marks: marks?.() ?? null,
      rows,
      signed: this.#signed,
      scrawl: this.scrawl,
      ready: job.ready || job.done,
    };
    const key = JSON.stringify([sheet, this.scrawl?.length]);
    if (key === this.#painted) return;
    this.#painted = key;
    paint(this.#ink, sheet);
    this.#page.needsUpdate = true;
  }
}
