import * as THREE from 'three';
import type { GameData } from '../../data';
import { MOST, type Note, type Pinned, pinned, scatter } from './notes';

// The notes on the board in the garage: one for everybody who's called, in somebody's handwriting, each on whatever paper was
// by the phone.

type Ink = CanvasRenderingContext2D;

/** One note on the sheet they're all painted on (px), and how many of them go across it. */
const PX = 384;
const ACROSS = 4;
/** What's round each on the sheet, for its edges and its shadow. */
const EDGE = 10;
/** The strip at the foot of the sheet: the soft shadow under a note, and the colours of the pins. */
const FOOT = 64;
const WIDE = PX * ACROSS;
const HIGH = PX * Math.ceil(MOST / ACROSS) + FOOT;

const PINS = ['#b3261e', '#2f6da3', '#d9a92c', '#3c7a45'];
const PENS = ['#1f3c86', '#20242c', '#1f3c86'];
const RED_PEN = '#c11f1a';

/** Whatever hand there is on the device: Windows, Apple, Android, and then anything. */
const HAND =
  '"Segoe Print", "Bradley Hand", Noteworthy, "Comic Sans MS", "Comic Neue", casual, "Marker Felt", sans-serif';

/** Written by hand: each letter a little off from the last. As big as asked, or as fits. */
function write(
  ink: Ink,
  text: string,
  at: { x: number; y: number; room: number; px: number; weight?: number },
  r: (n: number) => number,
): number {
  const font = (px: number): string => `${String(at.weight ?? 700)} ${String(px)}px ${HAND}`;
  ink.font = font(at.px);
  const wide = ink.measureText(text).width;
  const px = wide > at.room ? Math.floor((at.px * at.room) / wide) : at.px;
  ink.font = font(px);
  ink.textBaseline = 'middle';
  ink.textAlign = 'left';
  let x = at.x - ink.measureText(text).width / 2;
  Array.from(text).forEach((c, i) => {
    ink.save();
    ink.translate(x, at.y + (r(i + 20) - 0.5) * px * 0.07);
    ink.rotate((r(i + 50) - 0.5) * 0.09);
    ink.fillText(c, 0, 0);
    ink.restore();
    x += ink.measureText(c).width;
  });
  return px;
}

/** A line that somebody drew without a ruler. */
function stroke(ink: Ink, points: readonly (readonly [number, number])[], wide: number): void {
  ink.lineWidth = wide;
  ink.lineCap = ink.lineJoin = 'round';
  ink.beginPath();
  points.forEach(([x, y], i) => {
    const before = points[i - 1];
    if (!before) ink.moveTo(x, y);
    else ink.quadraticCurveTo(before[0], before[1], (before[0] + x) / 2, (before[1] + y) / 2);
  });
  ink.stroke();
}

/** The paper: a yellow sheet off a legal pad, a page out of a notebook, a plain card, or gold for one that pays double. */
function paper(ink: Ink, w: number, h: number, gold: boolean, r: (n: number) => number): void {
  const kind = gold ? 3 : Math.floor(r(9) * 3);
  const colour = ['#fbf0a3', '#f8f6ee', '#efe6d2', '#ffd24d'][kind] as string;
  const shade = ink.createLinearGradient(0, 0, w * 0.25, h);
  shade.addColorStop(0, colour);
  shade.addColorStop(1, ['#f1e38a', '#ebe8de', '#e2d7be', '#f5bb2b'][kind] as string);
  ink.fillStyle = shade;
  ink.fillRect(0, 0, w, h);
  if (kind < 2) {
    const gap = h / 9.5;
    ink.fillStyle = kind ? 'rgba(88,130,190,.42)' : 'rgba(110,140,120,.4)';
    for (let y = gap * 1.6; y < h - 4; y += gap) ink.fillRect(0, y, w, 1.6);
    ink.fillStyle = 'rgba(205,90,90,.5)';
    ink.fillRect(w * 0.1, 0, 2, h);
    // Torn off at the top, where it came out of the pad.
    ink.globalCompositeOperation = 'destination-out';
    ink.beginPath();
    ink.moveTo(0, 0);
    for (let i = 0; i <= 26; i++) ink.lineTo((w * i) / 26, 2 + r(i + 90) * 7);
    ink.lineTo(w, 0);
    ink.fill();
    ink.globalCompositeOperation = 'source-over';
  }
  // Folded once, in somebody's pocket.
  const fold = h * (0.46 + r(8) * 0.12);
  const crease = ink.createLinearGradient(0, fold - 9, 0, fold + 9);
  crease.addColorStop(0, 'rgba(60,45,20,0)');
  crease.addColorStop(0.48, 'rgba(60,45,20,.1)');
  crease.addColorStop(0.56, 'rgba(255,255,255,.34)');
  crease.addColorStop(1, 'rgba(255,255,255,0)');
  ink.fillStyle = crease;
  ink.fillRect(0, fold - 9, w, 18);
}

/** One of those: who, where they live, and what it pays. */
function paint(ink: Ink, note: Note, w: number, h: number): void {
  const r = scatter(note.id);
  paper(ink, w, h, note.double, r);
  const mid = w * 0.52;
  const room = w * 0.84;
  const pen = PENS[Math.floor(r(6) * PENS.length)] as string;
  ink.fillStyle = ink.strokeStyle = pen;
  // The name is what's to be read from across the garage, so it's as big as the paper takes: on two lines sooner than small.
  const words = note.name.split(' ');
  const two = words.length > 1;
  const lines = two ? [words.slice(0, -1).join(' '), words.at(-1) ?? ''] : [note.name];
  const px = h * (two ? 0.235 : 0.27);
  let y = h * (two ? 0.235 : 0.34);
  for (const line of lines) {
    write(ink, line, { x: mid, y, room, px }, r);
    y += h * 0.215;
  }
  y -= h * 0.035;
  if (note.kind) write(ink, note.kind, { x: mid, y, room, px: h * 0.115, weight: 500 }, r);
  // What it pays, with a ring round it.
  const foot = h * 0.855;
  const pays = { x: note.by ? w * 0.27 : mid, y: foot };
  const size = h * 0.15;
  write(ink, note.pays, { ...pays, room: w * 0.4, px: size }, r);
  const long = ink.measureText(note.pays).width / 2 + w * 0.05;
  const ring = Array.from({ length: 15 }, (_, i) => {
    const a = (i / 13) * Math.PI * 2 - 2.2;
    const out = 1 + (i / 15) * 0.12;
    return [pays.x + Math.cos(a) * long * out, foot + Math.sin(a) * h * 0.1 * out] as const;
  });
  stroke(ink, ring, h * 0.009);
  if (note.by) {
    ink.fillStyle = ink.strokeStyle = RED_PEN;
    const x = w * 0.71;
    write(ink, `by ${note.by}!`, { x, y: foot - h * 0.01, room: w * 0.46, px: h * 0.16 }, r);
    stroke(
      ink,
      [
        [w * 0.5, foot + h * 0.085],
        [w * 0.7, foot + h * 0.07],
        [w * 0.94, foot + h * 0.08],
      ],
      h * 0.012,
    );
  }
  // Stuck on across the corner, in green, for a mission.
  if (note.story) {
    ink.save();
    ink.translate(w * 0.17, h * 0.1);
    ink.rotate(-0.1);
    ink.fillStyle = '#0f8f31';
    ink.fillRect(-w * 0.155, -h * 0.062, w * 0.34, h * 0.124);
    ink.fillStyle = '#ffffff';
    write(ink, 'Mission', { x: w * 0.015, y: 0, room: w * 0.3, px: h * 0.085 }, r);
    ink.restore();
  }
  // A star, the sort that goes on homework, with how many times over it pays.
  if (note.double) {
    const [sx, sy, big] = [w * 0.87, h * 0.13, w * 0.1];
    ink.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2 + 0.2;
      const out = i % 2 ? big * 0.45 : big;
      ink.lineTo(sx + Math.cos(a) * out, sy + Math.sin(a) * out);
    }
    ink.closePath();
    ink.fillStyle = '#e58a00';
    ink.fill();
    ink.strokeStyle = '#fff3b8';
    ink.lineWidth = w * 0.01;
    ink.stroke();
  }
}

/** The corners of the sheet a note's on, with a strip of soft shadow for under it and a colour for its pin. */
const cell = (i: number): { x: number; y: number } => ({
  x: (i % ACROSS) * PX,
  y: Math.floor(i / ACROSS) * PX,
});

/** How finely a note's bent: across and up. */
const BENT = [3, 6] as const;

/** All of them, as one draw. */
export class CallsBoard {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly #at: GameData['garage']['calls'];
  readonly #ink: Ink | null;
  readonly #map: THREE.CanvasTexture | null;
  #drawn = '';

  constructor({ garage }: GameData) {
    this.#at = garage.calls;
    const canvas = (globalThis as { document?: Document }).document?.createElement('canvas');
    if (canvas) Object.assign(canvas, { width: WIDE, height: HIGH });
    this.#ink = canvas?.getContext('2d') ?? null;
    this.#map = canvas && this.#ink ? new THREE.CanvasTexture(canvas) : null;
    if (this.#map) {
      this.#map.colorSpace = THREE.SRGBColorSpace;
      this.#map.anisotropy = 8;
    }
    this.mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({
        map: this.#map,
        roughness: 0.8,
        transparent: true,
        alphaTest: 0.02,
      }),
    );
    this.mesh.position.set(this.#at.x, this.#at.y, -garage.room.d / 2 + 0.024);
    this.mesh.receiveShadow = true;
    this.put([]);
  }

  /** Who's on it now. Nothing's painted again unless that's changed. */
  put(notes: readonly Note[]): void {
    const key = JSON.stringify(notes);
    if (key === this.#drawn) return;
    this.#drawn = key;
    const shown = notes.slice(0, MOST);
    const { w, h } = this.#at;
    const where = pinned(
      shown.map((n) => n.id),
      w,
      h,
    );
    this.mesh.visible = shown.length > 0;
    this.#paint(shown, where);
    this.mesh.geometry.dispose();
    this.mesh.geometry = this.#shape(shown, where);
  }

  #paint(notes: readonly Note[], where: readonly Pinned[]): void {
    const ink = this.#ink;
    if (!ink || !this.#map) return;
    ink.clearRect(0, 0, WIDE, HIGH);
    notes.forEach((note, i) => {
      const { x, y } = cell(i);
      const { w, h } = where[i] as Pinned;
      const wide = PX - EDGE * 2;
      ink.save();
      ink.translate(x + EDGE, y + EDGE);
      ink.beginPath();
      // As tall as the note is, so nothing on it's stretched.
      const high = Math.min(wide, (wide * h) / w);
      ink.rect(0, 0, wide, high);
      ink.clip();
      paint(ink, note, wide, high);
      ink.restore();
    });
    const top = HIGH - FOOT;
    const soft = ink.createRadialGradient(32, 32, 6, 32, 32, 31);
    soft.addColorStop(0, 'rgba(28,18,8,.5)');
    soft.addColorStop(0.55, 'rgba(28,18,8,.3)');
    soft.addColorStop(1, 'rgba(28,18,8,0)');
    ink.save();
    ink.translate(0, top);
    ink.fillStyle = soft;
    ink.fillRect(0, 0, 64, 64);
    PINS.forEach((c, i) => {
      ink.fillStyle = c;
      ink.fillRect(72 + i * 32, 8, 24, 48);
    });
    ink.restore();
    this.#map.needsUpdate = true;
  }

  #shape(notes: readonly Note[], where: readonly Pinned[]): THREE.BufferGeometry {
    const [pos, uv, index]: [number[], number[], number[]] = [[], [], []];
    const put = (x: number, y: number, z: number, px: number, py: number): void => {
      pos.push(x, y, z);
      uv.push(px / WIDE, 1 - py / HIGH);
    };
    const grid = (nx: number, ny: number): void => {
      const k = pos.length / 3 - (nx + 1) * (ny + 1);
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const a = k + j * (nx + 1) + i;
          index.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
        }
    };
    const top = HIGH - FOOT;
    where.forEach(({ x, y, w, h, turn }, i) => {
      // What it throws on the cork, lower down and a bit to one side.
      for (const [b, a] of [
        [1, -1],
        [1, 1],
        [-1, -1],
        [-1, 1],
      ] as const)
        put(
          x + 0.008 + (a * (w + 0.05)) / 2,
          y - 0.014 + (b * (h + 0.045)) / 2,
          0.0004 + i * 1e-5,
          32 + a * 31,
          top + 32 - b * 31,
        );
      grid(1, 1);
      const { x: cx, y: cy } = cell(i);
      const wide = PX - EDGE * 2;
      const high = Math.min(wide, (wide * h) / w);
      const r = scatter((notes[i] as Note).id);
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      // It hangs from its pin, so it turns round that, and the foot of it comes away from the board.
      const curl = 0.012 + r(4) * 0.016;
      const lean = (r(5) - 0.5) * 0.014;
      const hang = h / 2 - 0.022;
      const at = (a: number, b: number, z: number): [number, number, number] => [
        x + a * c - (b - hang) * s,
        y + hang + a * s + (b - hang) * c,
        z,
      ];
      const [nx, ny] = BENT;
      for (let j = 0; j <= ny; j++)
        for (let k = 0; k <= nx; k++) {
          const [u, v] = [k / nx, j / ny];
          const z = 0.0022 + i * 0.0004 + curl * v * v + lean * (u - 0.5) * v;
          put(
            ...at((u - 0.5) * w, (0.5 - v) * h, Math.max(0.0015, z)),
            cx + EDGE + u * wide,
            cy + EDGE + v * high,
          );
        }
      grid(nx, ny);
      // The pin.
      const colour = 72 + Math.floor(r(7) * PINS.length) * 32 + 12;
      const ball = new THREE.SphereGeometry(0.0115, 9, 6);
      const from = pos.length / 3;
      const p = ball.getAttribute('position');
      const [px, py] = at(0, hang, 0);
      for (let k = 0; k < p.count; k++)
        put(px + p.getX(k), py + p.getY(k), 0.011 + p.getZ(k), colour, top + 32);
      for (const n of ball.getIndex()?.array ?? []) index.push(from + n);
      ball.dispose();
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }
}
