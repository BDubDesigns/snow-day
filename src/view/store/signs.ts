import * as THREE from 'three';

// Everything in the store with words on it: the signs over the aisles and the coolers, and the price tags.

const SERIF = 'Georgia, "Times New Roman", "Noto Serif", serif';
const SANS = 'Arial, Helvetica, sans-serif';
const GREEN = '#16352c';
const PLUM = '#4a1f2b';
const GOLD = '#c9a45c';
const CREAM = '#f1e6cb';

type Ink = CanvasRenderingContext2D;

function page(w: number, h: number): { canvas: HTMLCanvasElement; ink: Ink } | null {
  const canvas = (globalThis as { document?: Document }).document?.createElement('canvas');
  const ink = canvas?.getContext('2d');
  if (!canvas || !ink) return null;
  canvas.width = w;
  canvas.height = h;
  return { canvas, ink };
}

function print(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Words in the middle of a spot, as big as asked or as big as fits. */
function words(
  ink: Ink,
  text: string,
  [x, y]: readonly [number, number],
  px: number,
  room: number,
  font = SERIF,
): void {
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.font = `700 ${String(px)}px ${font}`;
  const wide = ink.measureText(text).width;
  if (wide > room) ink.font = `700 ${String(Math.floor((px * room) / wide))}px ${font}`;
  ink.fillText(text, x, y);
}

/** The price tag that hangs by a tool: what it is, and what it costs. Null where there's nothing to paint on. */
export function tag(what: string, price: string): THREE.Mesh | null {
  const [w, h] = [324, 198];
  const made = page(w, h);
  if (!made) return null;
  const { canvas, ink } = made;
  ink.fillStyle = '#ffe14a';
  ink.fillRect(0, 0, w, h);
  ink.fillStyle = '#f7f5ee';
  ink.fillRect(8, 8, w - 16, 58);
  ink.fillStyle = '#1d1f22';
  words(ink, what, [w / 2, 39], 42, w - 40, SANS);
  words(ink, price, [w / 2, 128], 104, w - 40, SANS);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.22),
    new THREE.MeshStandardMaterial({ map: print(canvas), roughness: 0.5 }),
  );
  mesh.receiveShadow = true;
  return mesh;
}

/** A sign and where it hangs. Its front faces +z, turned `turn` round. */
export interface Hanging {
  /** Metres, and how finely it's painted (px to the metre). */
  w: number;
  h: number;
  px: number;
  at: readonly [number, number, number];
  turn?: number;
  /** It says the same on its back. */
  both?: boolean;
  /** How far out from there its face is, for one on a box (m). */
  thick?: number;
  paint: (ink: Ink, w: number, h: number) => void;
}

/** All of them as one draw, off one sheet. Whatever's left unpainted is see-through. */
export function hang(list: readonly Hanging[]): THREE.Mesh | null {
  const wide = 2048;
  const spots: { x: number; y: number }[] = [];
  let [x, y, tall] = [2, 2, 0];
  for (const s of list) {
    const [w, h] = [Math.ceil(s.w * s.px), Math.ceil(s.h * s.px)];
    if (x + w > wide) [x, y, tall] = [2, y + tall + 4, 0];
    spots.push({ x, y });
    x += w + 4;
    tall = Math.max(tall, h);
  }
  const high = y + tall + 2;
  const made = page(wide, high);
  if (!made) return null;
  const { canvas, ink } = made;
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  list.forEach((s, i) => {
    const spot = spots[i] as { x: number; y: number };
    const [w, h] = [Math.ceil(s.w * s.px), Math.ceil(s.h * s.px)];
    ink.save();
    ink.translate(spot.x, spot.y);
    s.paint(ink, w, h);
    ink.restore();
    for (const back of s.both ? [0, Math.PI] : [0]) {
      const turn = new THREE.Matrix4().makeRotationY((s.turn ?? 0) + back).setPosition(...s.at);
      const n = new THREE.Vector3(0, 0, 1).transformDirection(turn);
      const k = pos.length / 3;
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ] as const) {
        const v = new THREE.Vector3(
          (a - 0.5) * s.w,
          (b - 0.5) * s.h,
          (s.thick ?? 0.014) + 0.002,
        ).applyMatrix4(turn);
        pos.push(v.x, v.y, v.z);
        norm.push(n.x, n.y, n.z);
        uv.push((spot.x + a * w) / wide, 1 - (spot.y + (1 - b) * h) / high);
      }
      index.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ map: print(canvas), roughness: 0.55, alphaTest: 0.5 }),
  );
}

/** What's down an aisle: its number in the middle, and two things either side. */
export const aisleSign =
  (n: number, sells: readonly [string, string, string, string]) =>
  (ink: Ink, w: number, h: number): void => {
    ink.fillStyle = '#2f1219';
    ink.fillRect(0, 0, w, h);
    ink.fillStyle = PLUM;
    const gap = h * 0.05;
    const half = (h - gap * 3) / 2;
    const mid = w * 0.2;
    const side = (w - mid - gap * 4) / 2;
    sells.forEach((what, i) => {
      const [x, y] = [i % 2 ? gap * 3 + side + mid : gap, gap + Math.floor(i / 2) * (half + gap)];
      ink.fillStyle = PLUM;
      ink.fillRect(x, y, side, half);
      ink.fillStyle = CREAM;
      const lines = what.split(' & ');
      lines.forEach((line, k) => {
        const text = k < lines.length - 1 ? `${line} &` : line;
        const at = y + (half * (k + 1)) / (lines.length + 1);
        words(ink, text.toUpperCase(), [x + side / 2, at], h * 0.135, side * 0.9);
      });
    });
    ink.fillStyle = '#35604f';
    ink.fillRect(gap * 2 + side, gap, mid, h - gap * 2);
    ink.fillStyle = CREAM;
    words(ink, String(n), [w / 2, h * 0.54], h * 0.72, mid);
  };

/** A long carved board: dark green, a gold line round it, and cream letters. */
export const carved =
  (text: string, ground = GREEN) =>
  (ink: Ink, w: number, h: number): void => {
    ink.fillStyle = ground;
    ink.fillRect(0, 0, w, h);
    ink.strokeStyle = GOLD;
    ink.lineWidth = h * 0.022;
    ink.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14);
    ink.fillStyle = 'rgba(0,0,0,.5)';
    words(ink, text, [w / 2 + h * 0.015, h * 0.55], h * 0.56, w - h * 0.6);
    ink.fillStyle = CREAM;
    words(ink, text, [w / 2, h * 0.53], h * 0.56, w - h * 0.6);
  };

/** The produce sign: a green board with its corners cut in, and a heap of fruit along the top. */
export function produceSign(ink: Ink, w: number, h: number): void {
  const [top, r] = [h * 0.3, h * 0.09];
  const board = (by: number): void => {
    ink.beginPath();
    ink.moveTo(by + r, top + by);
    ink.lineTo(w - by - r, top + by);
    ink.arc(w - by, top + by, r, Math.PI, Math.PI / 2, true);
    ink.lineTo(w - by, h - by - r);
    ink.arc(w - by, h - by, r, -Math.PI / 2, Math.PI, true);
    ink.lineTo(by + r, h - by);
    ink.arc(by, h - by, r, 0, -Math.PI / 2, true);
    ink.lineTo(by, top + by + r);
    ink.arc(by, top + by, r, Math.PI / 2, 0, true);
    ink.closePath();
  };
  const fruit = (x: number, y: number, size: number, colour: string): void => {
    ink.fillStyle = colour;
    ink.beginPath();
    ink.arc(w * x, h * y, h * size, 0, Math.PI * 2);
    ink.fill();
    ink.fillStyle = 'rgba(255,255,255,.28)';
    ink.beginPath();
    ink.arc(w * x - h * size * 0.32, h * y - h * size * 0.34, h * size * 0.34, 0, Math.PI * 2);
    ink.fill();
  };
  for (const [x, lean] of [
    [0.3, -0.5],
    [0.42, 0.2],
    [0.6, -0.3],
    [0.72, 0.5],
  ] as const) {
    ink.fillStyle = '#3f7a45';
    ink.beginPath();
    ink.ellipse(w * x, h * 0.2, h * 0.07, h * 0.17, lean, 0, Math.PI * 2);
    ink.fill();
  }
  fruit(0.36, 0.25, 0.12, '#c4392c');
  fruit(0.62, 0.24, 0.12, '#e08a2a');
  for (let i = 0; i < 7; i++)
    fruit(0.7 + (i % 3) * 0.035, 0.2 + Math.floor(i / 3) * 0.06, 0.05, '#5c3a7a');
  fruit(0.49, 0.2, 0.13, '#d9b13a');
  board(0);
  ink.fillStyle = '#0d211b';
  ink.fill();
  board(h * 0.03);
  ink.fillStyle = GREEN;
  ink.fill();
  board(h * 0.06);
  ink.strokeStyle = GOLD;
  ink.lineWidth = h * 0.012;
  ink.stroke();
  ink.fillStyle = CREAM;
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.font = `italic 700 ${String(Math.round(h * 0.2))}px ${SERIF}`;
  ink.fillText('Fresh', w * 0.5, h * 0.45);
  ink.fillStyle = '#0d211b';
  words(ink, 'PRODUCE', [w / 2 + h * 0.014, h * 0.745], h * 0.34, w * 0.86);
  ink.fillStyle = CREAM;
  words(ink, 'PRODUCE', [w / 2, h * 0.73], h * 0.34, w * 0.86);
}

/** A sign bent into an arch: plum, with a green edge and a gold line. */
export const arched =
  (text: string) =>
  (ink: Ink, w: number, h: number): void => {
    // The top of the arch touches the top of the sheet, and its feet touch the bottom corners.
    const thick = h * 0.5;
    const rise = h - thick;
    const r = (rise * rise + (w / 2) ** 2) / (2 * rise);
    const spread = Math.asin(w / 2 / r) * 0.985;
    const mid = r - thick / 2;
    const band = (width: number, colour: string, short = 0): void => {
      ink.beginPath();
      ink.arc(w / 2, r, mid, -Math.PI / 2 - spread + short, -Math.PI / 2 + spread - short);
      ink.strokeStyle = colour;
      ink.lineWidth = width;
      ink.stroke();
    };
    band(thick, GREEN);
    band(thick * 0.82, GOLD, (thick * 0.09) / mid);
    band(thick * 0.77, PLUM, (thick * 0.115) / mid);
    ink.fillStyle = CREAM;
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    ink.font = `700 ${String(Math.round(thick * 0.56))}px ${SERIF}`;
    const chars = Array.from(text);
    const gap = thick * 0.06;
    const wides = chars.map((c) => ink.measureText(c).width + gap);
    let along = -wides.reduce((a, b) => a + b, 0) / 2;
    chars.forEach((c, i) => {
      const wide = wides[i] ?? 0;
      const a = (along + wide / 2) / mid;
      along += wide;
      ink.save();
      ink.translate(w / 2 + Math.sin(a) * mid, r - Math.cos(a) * mid);
      ink.rotate(a);
      ink.fillText(c, 0, thick * 0.02);
      ink.restore();
    });
  };

/** White letters lit up on red, over the way out. */
export function exitSign(ink: Ink, w: number, h: number): void {
  ink.fillStyle = '#f4f2ec';
  ink.fillRect(0, 0, w, h);
  ink.fillStyle = '#c0261d';
  words(ink, 'EXIT', [w / 2, h * 0.54], h * 0.78, w * 0.86, SANS);
}

/** A till's number, dark red on a box with a light in it. */
export const lit =
  (text: string) =>
  (ink: Ink, w: number, h: number): void => {
    ink.fillStyle = '#f7f3e6';
    ink.fillRect(0, 0, w, h);
    ink.fillStyle = '#64292c';
    words(ink, text, [w / 2, h * 0.55], h * 0.8, w * 0.9);
  };

/** A strip of slate in a wooden edge, with the word chalked on it. */
export const slate =
  (text: string) =>
  (ink: Ink, w: number, h: number): void => {
    ink.fillStyle = '#8a6846';
    ink.fillRect(0, 0, w, h);
    ink.fillStyle = '#23282a';
    ink.fillRect(h * 0.09, h * 0.09, w - h * 0.18, h * 0.82);
    ink.fillStyle = '#eef0ea';
    words(ink, text, [w / 2, h * 0.54], h * 0.6, w - h * 0.5, SANS);
  };

/** The front of the ice cream chest: pale blue, with a cone at each end. */
export function iceCreamSign(ink: Ink, w: number, h: number): void {
  ink.fillStyle = '#2f6ea8';
  ink.fillRect(0, 0, w, h);
  ink.fillStyle = '#eaf4fb';
  words(ink, 'ICE CREAM', [w / 2, h * 0.54], h * 0.5, w * 0.62, SANS);
  for (const x of [w * 0.1, w * 0.9]) {
    ink.fillStyle = '#d9a35c';
    ink.beginPath();
    ink.moveTo(x - h * 0.15, h * 0.45);
    ink.lineTo(x + h * 0.15, h * 0.45);
    ink.lineTo(x, h * 0.9);
    ink.fill();
    ink.fillStyle = x < w / 2 ? '#f4c3cf' : '#f6ecd2';
    ink.beginPath();
    ink.arc(x, h * 0.34, h * 0.2, 0, Math.PI * 2);
    ink.fill();
  }
}
