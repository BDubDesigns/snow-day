import * as THREE from 'three';
import { Rng } from '../core/rng';

/**
 * One small tiling picture of noise that every surface shares: a height in alpha, its slopes in red
 * and green, and a second, finer height in blue.
 */
export function noiseTexture(size = 256): THREE.DataTexture {
  const layer = (seed: string, base: number, octaves: number): Float32Array => {
    const rng = new Rng(seed);
    const out = new Float32Array(size * size);
    let gain = 1;
    for (let o = 0; o < octaves; o++) {
      const n = base * 2 ** o;
      const grid = Float32Array.from({ length: n * n }, () => rng.next() * 2 - 1);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * n;
          const fy = (y / size) * n;
          const ix = Math.floor(fx);
          const iy = Math.floor(fy);
          const u = fx - ix;
          const v = fy - iy;
          const s = u * u * (3 - 2 * u);
          const t = v * v * (3 - 2 * v);
          const g = (a: number, b: number): number => grid[(b % n) * n + (a % n)] as number;
          const top = g(ix, iy) * (1 - s) + g(ix + 1, iy) * s;
          const low = g(ix, iy + 1) * (1 - s) + g(ix + 1, iy + 1) * s;
          const k = y * size + x;
          out[k] = (out[k] as number) + (top * (1 - t) + low * t) * gain;
        }
      }
      gain *= 0.55;
    }
    let most = 0;
    for (const h of out) most = Math.max(most, Math.abs(h));
    return out.map((h) => h / most);
  };
  const a = layer('coarse', 8, 5);
  const b = layer('fine', 32, 3);
  const px = new Uint8Array(size * size * 4);
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (i: number, j: number): number =>
        a[((j + size) % size) * size + ((i + size) % size)] as number;
      const k = (y * size + x) * 4;
      px[k] = byte((at(x + 1, y) - at(x - 1, y)) * 2.2);
      px[k + 1] = byte((at(x, y + 1) - at(x, y - 1)) * 2.2);
      px[k + 2] = byte(b[y * size + x] as number);
      px[k + 3] = byte(a[y * size + x] as number);
    }
  }
  const tex = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** How wide a tile of clods is (m), and how many of them it is across. */
const CLODS_ACROSS = 5;

/**
 * A tiling block of clods of packed snow, `CLODS_ACROSS` of them each way and no two the same size. It's solid all
 * the way through, so whatever cuts into it shows the clods that were inside. How far into the gap between
 * two of them it is goes in red, and which way it is out from the middle of one, the rounder the further out,
 * in the other three.
 */
export function clodBlock(size = 64): THREE.Data3DTexture {
  const across = CLODS_ACROSS;
  const rng = new Rng('clods');
  // With one more all the way round, so nothing has to wrap while it's being worked out.
  const wide = across + 2;
  const wrap = (i: number): number => (i - 1 + across) % across;
  /** Where the middle of each one is, what a distance cubed is divided by for its size, and how it tips. */
  const own = Array.from({ length: across ** 3 }, () => ({
    off: [rng.range(-0.45, 0.45), rng.range(-0.45, 0.45), rng.range(-0.45, 0.45)],
    r3: rng.range(0.7, 1.12) ** 3,
    tip: [rng.range(-0.35, 0.35), rng.range(-0.35, 0.35), rng.range(-0.35, 0.35)],
  }));
  const mid = new Float32Array(wide ** 3 * 4);
  const tips = new Float32Array(wide ** 3 * 3);
  for (let n = 0; n < wide ** 3; n++) {
    const cell = [n % wide, Math.floor(n / wide) % wide, Math.floor(n / wide ** 2)] as const;
    const [i, j, k] = cell.map(wrap) as [number, number, number];
    const { off, r3, tip } = own[(k * across + j) * across + i] as (typeof own)[number];
    mid.set([...cell.map((c, a) => c - 0.5 + (off[a] as number)), 1 / r3], n * 4);
    tips.set(tip, n * 3);
  }
  const px = new Uint8Array(size ** 3 * 4);
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  let at = 0;
  for (let c = 0; c < size; c++) {
    const z = ((c + 0.5) / size) * across;
    for (let b = 0; b < size; b++) {
      const y = ((b + 0.5) / size) * across;
      for (let a = 0; a < size; a++, at += 4) {
        const x = ((a + 0.5) / size) * across;
        const corner = (Math.floor(z) * wide + Math.floor(y)) * wide + Math.floor(x);
        let first = Infinity;
        let second = Infinity;
        let mine = 0;
        for (let q = 0; q < 27; q++) {
          const n =
            corner + (q % 3) + (Math.floor(q / 3) % 3) * wide + Math.floor(q / 9) * wide * wide;
          const m = n * 4;
          const dx = x - (mid[m] as number);
          const dy = y - (mid[m + 1] as number);
          const dz = z - (mid[m + 2] as number);
          // A little squarer than round, so they look broken off and not rolled.
          const cubed = Math.abs(dx * dx * dx) + Math.abs(dy * dy * dy) + Math.abs(dz * dz * dz);
          const d = cubed * (mid[m + 3] as number);
          if (d < first) {
            second = first;
            first = d;
            mine = n;
          } else if (d < second) second = d;
        }
        const near = Math.cbrt(first);
        px[at] = byte(Math.max(0, 1 - (Math.cbrt(second) - near) * 2.2));
        const m = mine * 4;
        const [dx, dy, dz] = [
          x - (mid[m] as number),
          y - (mid[m + 1] as number),
          z - (mid[m + 2] as number),
        ];
        const steep =
          Math.min(1, near) ** 2 / Math.max(1e-6, Math.sqrt(dx * dx + dy * dy + dz * dz));
        px[at + 1] = byte((dx * steep + (tips[mine * 3] as number)) * 0.36 + 0.5);
        px[at + 2] = byte((dy * steep + (tips[mine * 3 + 1] as number)) * 0.36 + 0.5);
        px[at + 3] = byte((dz * steep + (tips[mine * 3 + 2] as number)) * 0.36 + 0.5);
      }
    }
  }
  const tex = new THREE.Data3DTexture(px, size, size, size);
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
