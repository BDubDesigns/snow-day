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
