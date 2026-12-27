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

/**
 * A tiling picture of clods of packed snow, about `across` of them wide and no two the same size: how
 * far into the gap between two of them it is in red, a shade for each clod in green, and the slope of
 * its rounded top in blue and alpha.
 */
export function clodTexture(size = 256, across = 9): THREE.DataTexture {
  const rng = new Rng('clods');
  const clods = Array.from({ length: across * across }, (_, n) => ({
    x: (n % across) + 0.5 + rng.range(-0.8, 0.8),
    y: Math.floor(n / across) + 0.5 + rng.range(-0.8, 0.8),
    r: rng.range(0.62, 1.1),
    shade: rng.next(),
    tipX: rng.range(-0.35, 0.35),
    tipY: rng.range(-0.35, 0.35),
  }));
  const px = new Uint8Array(size * size * 4);
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = { x: ((x + 0.5) / size) * across, y: ((y + 0.5) / size) * across };
      const [i, j] = [Math.floor(at.x), Math.floor(at.y)];
      let [first, second] = [Infinity, Infinity];
      let [shade, slopeX, slopeY] = [0, 0, 0];
      for (let dj = -2; dj <= 2; dj++)
        for (let di = -2; di <= 2; di++) {
          const n = ((j + dj + across) % across) * across + ((i + di + across) % across);
          const clod = clods[n] as (typeof clods)[number];
          // The same clod, on whichever tile is nearest.
          const dx = at.x - clod.x - Math.floor((i + di) / across) * across;
          const dy = at.y - clod.y - Math.floor((j + dj) / across) * across;
          // A little squarer than round, so they look broken off and not rolled.
          const d = (Math.abs(dx) ** 3 + Math.abs(dy) ** 3) ** (1 / 3) / clod.r;
          if (d < first) {
            second = first;
            first = d;
            const steep = Math.min(1, d) ** 2 / Math.max(1e-6, Math.hypot(dx, dy));
            shade = clod.shade;
            [slopeX, slopeY] = [dx * steep + clod.tipX, dy * steep + clod.tipY];
          } else if (d < second) second = d;
        }
      const gap = Math.max(0, 1 - (second - first) * 2.2);
      px.set(
        [byte(gap), byte(shade), byte(slopeX * 0.36 + 0.5), byte(slopeY * 0.36 + 0.5)],
        (y * size + x) * 4,
      );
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
