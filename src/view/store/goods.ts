import * as THREE from 'three';
import type { Rng } from '../../core/rng';

// What's for sale on the shelves. Every packet is drawn from a sheet of plain labels painted here when they
// first walk in: what's in it, and nobody's name. Each shape is one draw, however many of them there are.

/** How a label is laid out. */
type Look = 'band' | 'oval' | 'split' | 'sun' | 'bowl' | 'stripes' | 'tray';
/** What it says, the packet's colour, the panel's, the ink's and the picture's, and how it's laid out. */
type Pack = readonly [word: string, base: string, panel: string, ink: string, art: string, Look];

const PACKS = {
  flour: ['FLOUR', '#efe8d6', '#2f5d8c', '#ffffff', '#d8b25a', 'band'],
  sugar: ['SUGAR', '#f4f2ea', '#d2517c', '#ffffff', '#e8a9bf', 'oval'],
  rice: ['RICE', '#c8372d', '#fff4d6', '#8f1d17', '#f2d16b', 'sun'],
  oats: ['OATS', '#1f4f82', '#f3e3ba', '#1c3352', '#d2a24b', 'bowl'],
  cake: ['CAKE MIX', '#8a1f3b', '#fbe9d0', '#8a1f3b', '#d98c4a', 'bowl'],
  cocoa: ['COCOA', '#4a2b1c', '#f0d9a8', '#4a2b1c', '#a8683a', 'oval'],
  syrup: ['SYRUP', '#7b3f17', '#f6d98b', '#5a2a0e', '#c9702a', 'oval'],
  jam: ['JAM', '#7d1635', '#fff1df', '#7d1635', '#c9274d', 'bowl'],
  honey: ['HONEY', '#e0a126', '#fff3cc', '#8a5510', '#c27d12', 'oval'],
  tea: ['TEA', '#2c6b4d', '#f2ecd2', '#1d4a35', '#9fbf6a', 'split'],
  coffee: ['COFFEE', '#7a1d1d', '#f1dfbd', '#4c1410', '#2e1a12', 'band'],
  rings: ['HONEY RINGS', '#f0b52c', '#c2371f', '#ffffff', '#8a5a1a', 'bowl'],
  flakes: ['CORN FLAKES', '#f3f0e4', '#2f7a46', '#ffffff', '#e39a2d', 'bowl'],
  bran: ['BRAN', '#5b3f7c', '#f3e9d2', '#40295c', '#b9803f', 'bowl'],
  puffs: ['PUFFS', '#2a75b8', '#ffd84d', '#1b3f66', '#e8602c', 'sun'],
  granola: ['GRANOLA', '#6d8a3a', '#f5ecd1', '#3d5020', '#b0752f', 'split'],
  beans: ['BEANS', '#b5442c', '#f6e6c2', '#6d2415', '#7a3a22', 'band'],
  corn: ['CORN', '#2f7d3c', '#ffe27a', '#1f5227', '#f2c12e', 'band'],
  peas: ['PEAS', '#3f8f4d', '#eef3d8', '#1f5a2d', '#6fbf58', 'oval'],
  soup: ['SOUP', '#c42f2a', '#f7f1e3', '#9c1d1a', '#d98a3d', 'split'],
  tomato: ['TOMATOES', '#d9402f', '#f7ecd4', '#a32318', '#e8553c', 'bowl'],
  peaches: ['PEACHES', '#f1a24a', '#fff3da', '#9c4a16', '#f28a3c', 'oval'],
  chili: ['CHILI', '#6d1a17', '#f3c44e', '#5c1210', '#c4371f', 'sun'],
  broth: ['BROTH', '#e4d7b2', '#8c5a22', '#fff4da', '#d9a642', 'band'],
  tuna: ['TUNA', '#2b6ca3', '#f2f6f7', '#1a456b', '#9cc6d9', 'stripes'],
  pasta: ['PASTA', '#21518f', '#f3dd9a', '#173a68', '#e6bd55', 'split'],
  sauce: ['SAUCE', '#a82a22', '#f8edd2', '#7c1a15', '#d9442f', 'oval'],
  salt: ['SALT', '#25407a', '#f6f7f8', '#1c3160', '#c9d6ea', 'band'],
  crackers: ['CRACKERS', '#c93a2c', '#ffd96b', '#7a1d14', '#e0a24a', 'split'],
  cookies: ['COOKIES', '#2d4f8f', '#ffffff', '#233f75', '#8a5a30', 'bowl'],
  chips: ['CHIPS', '#e9b92b', '#b9271e', '#ffffff', '#f6dc77', 'sun'],
  corners: ['CORN CHIPS', '#c9342b', '#ffd34f', '#7a1712', '#f0a62f', 'sun'],
  ridges: ['RIDGES', '#2c7a57', '#f4efd9', '#1c5139', '#e7c35a', 'oval'],
  pretzels: ['PRETZELS', '#6b4a8e', '#f4e6c9', '#46305f', '#a5672e', 'oval'],
  popcorn: ['POPCORN', '#d8443a', '#fff8e6', '#a62a22', '#f4e2a5', 'stripes'],
  jerky: ['JERKY', '#2a2320', '#d9762b', '#ffffff', '#7a2f1c', 'band'],
  towels: ['TOWELS', '#e9f0f5', '#3f8fc4', '#ffffff', '#bcd9ea', 'band'],
  tissue: ['TISSUE', '#cfe3ee', '#6a7fc0', '#ffffff', '#f4f8fb', 'oval'],
  napkins: ['NAPKINS', '#f2ede2', '#4a9a7a', '#ffffff', '#cfe6da', 'split'],
  foil: ['FOIL', '#3c5fa8', '#e2e6ea', '#29427a', '#aab4bf', 'stripes'],
  bags: ['BAGS', '#f0c419', '#c22f26', '#ffffff', '#fff0a8', 'band'],
  bleach: ['BLEACH', '#f3f5f4', '#2c62b0', '#ffffff', '#8fb6e2', 'band'],
  dish: ['DISH SOAP', '#2f8fce', '#ffffff', '#1f5f92', '#b8e2f4', 'oval'],
  laundry: ['LAUNDRY', '#e0592b', '#ffffff', '#1f4e93', '#ffc93d', 'sun'],
  cleaner: ['CLEANER', '#3a9a5b', '#fdf6c9', '#1f6a3a', '#ffe14d', 'split'],
  shampoo: ['SHAMPOO', '#8a5fae', '#f6effa', '#5b3a7c', '#c9a7e0', 'oval'],
  lotion: ['LOTION', '#f1c9cf', '#ffffff', '#a4546a', '#f5a3b3', 'oval'],
  soap: ['SOAP', '#5fb0a6', '#f3fbf9', '#2f6f67', '#bfe6df', 'band'],
  bandage: ['BANDAGES', '#ffffff', '#c93434', '#ffffff', '#e9b48f', 'band'],
  dog: ['DOG FOOD', '#a93b28', '#fbe7b9', '#6b2114', '#c98a4a', 'bowl'],
  cat: ['CAT FOOD', '#5a3f8a', '#ffe6a6', '#3d295f', '#e0803a', 'oval'],
  battery: ['BATTERIES', '#22272c', '#d98f2b', '#1c1f22', '#f3c66a', 'band'],
  bulbs: ['BULBS', '#2f6e9e', '#fff1a3', '#1f4a6b', '#ffe05c', 'bowl'],
  tape: ['TAPE', '#c0332b', '#e9ecee', '#7a1d18', '#5f6a72', 'split'],
  milk: ['MILK', '#f6f8fa', '#2a6cb5', '#ffffff', '#bcd8ef', 'band'],
  juice: ['JUICE', '#f08a24', '#fff6dc', '#b2550f', '#ffb347', 'bowl'],
  cola: ['COLA', '#8d1f1c', '#f4ead6', '#6d1512', '#e4b04c', 'stripes'],
  rootBeer: ['ROOT BEER', '#4d2a17', '#e8c277', '#3a1d0e', '#a8622c', 'oval'],
  lemon: ['LEMON LIME', '#2e9a4c', '#f8f46a', '#1a6a31', '#d8ee5a', 'sun'],
  water: ['WATER', '#7fc1e4', '#ffffff', '#2a6fa3', '#4b9ed0', 'band'],
  cheddar: ['CHEDDAR', '#e98a1f', '#fff3d0', '#8f4a0a', '#ffb648', 'split'],
  mozzarella: ['MOZZARELLA', '#1f8a86', '#f7fbf8', '#125a57', '#e8f0e4', 'oval'],
  butter: ['BUTTER', '#f2d767', '#2e6a49', '#fff6d6', '#fbeea8', 'band'],
  bacon: ['BACON', '#b32a27', '#fbe9c7', '#7c1815', '#d9756a', 'stripes'],
  iceCream: ['ICE CREAM', '#5b2f22', '#fbeed3', '#5b2f22', '#f3e3c3', 'bowl'],
  berry: ['BERRY SWIRL', '#d9e4f2', '#a62a5c', '#ffffff', '#d66a93', 'bowl'],
  pops: ['ICE POPS', '#2f8fd0', '#ffffff', '#c2372e', '#ff9a3c', 'sun'],
  gum: ['GUM', '#2f9a78', '#f4fbf7', '#1c6a51', '#a9e0cc', 'band'],
  mints: ['MINTS', '#e8f1f4', '#2b6ca3', '#ffffff', '#a8cbe0', 'oval'],
  chocolate: ['CHOCOLATE', '#3d2116', '#d9a23c', '#2a150d', '#6b3d27', 'band'],
  chews: ['CHEWS', '#c92f5c', '#ffe45a', '#8a1a3c', '#ff8a3c', 'sun'],
  beef: ['BEEF', '#e9e6de', '#f6f4ec', '#22252a', '#8c1d20', 'tray'],
  pork: ['PORK', '#e9e6de', '#f6f4ec', '#22252a', '#c97a70', 'tray'],
} satisfies Record<string, Pack>;

type PackId = keyof typeof PACKS;
const IDS = Object.keys(PACKS) as PackId[];
/** How many labels across the sheet, and how many rows of them. */
const ACROSS = 8;
const ROWS = Math.ceil(IDS.length / ACROSS);

/** Five ways of being a packet. All stand on 0, face +z with their fronts at 0, and are 1 across. */
type Shape = 'box' | 'tin' | 'jar' | 'bottle' | 'bag';
/** One thing on a shelf: which label, which shape, and how wide, tall and deep (m). */
type Good = readonly [PackId, Shape, w: number, h: number, d: number];

/** What stands together, the way a store sorts it. */
const SECTIONS = {
  baking: [
    ['flour', 'box', 0.17, 0.26, 0.12],
    ['sugar', 'box', 0.15, 0.22, 0.1],
    ['cake', 'box', 0.14, 0.19, 0.05],
    ['cocoa', 'tin', 0.1, 0.14, 0.1],
    ['syrup', 'bottle', 0.085, 0.24, 0.085],
    ['honey', 'jar', 0.08, 0.15, 0.08],
    ['jam', 'jar', 0.08, 0.13, 0.08],
    ['salt', 'tin', 0.085, 0.14, 0.085],
  ],
  cereal: [
    ['rings', 'box', 0.2, 0.3, 0.07],
    ['flakes', 'box', 0.2, 0.3, 0.07],
    ['bran', 'box', 0.19, 0.27, 0.07],
    ['puffs', 'box', 0.2, 0.29, 0.07],
    ['granola', 'box', 0.16, 0.24, 0.06],
    ['oats', 'tin', 0.13, 0.24, 0.13],
    ['tea', 'box', 0.14, 0.09, 0.08],
    ['coffee', 'tin', 0.15, 0.17, 0.15],
  ],
  tins: [
    ['beans', 'tin', 0.076, 0.11, 0.076],
    ['corn', 'tin', 0.076, 0.11, 0.076],
    ['peas', 'tin', 0.076, 0.11, 0.076],
    ['soup', 'tin', 0.068, 0.1, 0.068],
    ['tomato', 'tin', 0.1, 0.12, 0.1],
    ['peaches', 'tin', 0.1, 0.12, 0.1],
    ['chili', 'tin', 0.076, 0.11, 0.076],
    ['tuna', 'tin', 0.086, 0.045, 0.086],
    ['broth', 'box', 0.095, 0.2, 0.06],
    ['pasta', 'box', 0.09, 0.25, 0.05],
    ['sauce', 'jar', 0.09, 0.18, 0.09],
    ['rice', 'bag', 0.17, 0.24, 0.07],
  ],
  snacks: [
    ['chips', 'bag', 0.24, 0.31, 0.12],
    ['corners', 'bag', 0.24, 0.31, 0.12],
    ['ridges', 'bag', 0.24, 0.31, 0.12],
    ['pretzels', 'bag', 0.21, 0.28, 0.1],
    ['popcorn', 'bag', 0.2, 0.29, 0.11],
    ['crackers', 'box', 0.18, 0.21, 0.07],
    ['cookies', 'box', 0.2, 0.16, 0.08],
    ['jerky', 'bag', 0.13, 0.2, 0.04],
  ],
  paper: [
    ['towels', 'box', 0.36, 0.28, 0.24],
    ['tissue', 'box', 0.3, 0.27, 0.2],
    ['napkins', 'box', 0.19, 0.18, 0.18],
    ['foil', 'box', 0.31, 0.06, 0.06],
    ['bags', 'box', 0.26, 0.09, 0.07],
    ['tissue', 'box', 0.23, 0.11, 0.12],
  ],
  cleaning: [
    ['bleach', 'bottle', 0.15, 0.3, 0.13],
    ['laundry', 'bottle', 0.18, 0.29, 0.13],
    ['laundry', 'box', 0.2, 0.25, 0.1],
    ['dish', 'bottle', 0.085, 0.24, 0.07],
    ['cleaner', 'bottle', 0.1, 0.27, 0.08],
    ['soap', 'box', 0.1, 0.065, 0.06],
  ],
  bath: [
    ['shampoo', 'bottle', 0.075, 0.21, 0.06],
    ['lotion', 'bottle', 0.08, 0.2, 0.06],
    ['soap', 'bottle', 0.08, 0.19, 0.07],
    ['bandage', 'box', 0.1, 0.12, 0.04],
    ['soap', 'box', 0.1, 0.065, 0.06],
    ['tissue', 'box', 0.23, 0.11, 0.12],
  ],
  odds: [
    ['battery', 'box', 0.09, 0.13, 0.03],
    ['bulbs', 'box', 0.12, 0.12, 0.07],
    ['tape', 'box', 0.11, 0.11, 0.05],
    ['dog', 'bag', 0.3, 0.33, 0.13],
    ['cat', 'tin', 0.086, 0.05, 0.086],
    ['cat', 'box', 0.18, 0.26, 0.07],
    ['dog', 'tin', 0.076, 0.11, 0.076],
    ['bags', 'box', 0.26, 0.09, 0.07],
  ],
  candy: [
    ['gum', 'box', 0.075, 0.025, 0.09],
    ['mints', 'box', 0.06, 0.04, 0.08],
    ['chocolate', 'box', 0.14, 0.03, 0.09],
    ['chews', 'bag', 0.11, 0.14, 0.03],
    ['chocolate', 'box', 0.09, 0.05, 0.09],
  ],
  cheese: [
    ['cheddar', 'bag', 0.15, 0.22, 0.05],
    ['mozzarella', 'bag', 0.15, 0.22, 0.05],
    ['butter', 'box', 0.13, 0.07, 0.07],
    ['cheddar', 'box', 0.16, 0.07, 0.06],
    ['bacon', 'box', 0.19, 0.045, 0.2],
    ['mozzarella', 'box', 0.1, 0.09, 0.09],
  ],
  milk: [
    ['milk', 'bottle', 0.15, 0.27, 0.15],
    ['milk', 'box', 0.095, 0.23, 0.095],
    ['juice', 'box', 0.095, 0.23, 0.095],
    ['juice', 'bottle', 0.12, 0.26, 0.12],
  ],
  drinks: [
    ['cola', 'bottle', 0.1, 0.3, 0.1],
    ['rootBeer', 'bottle', 0.1, 0.3, 0.1],
    ['lemon', 'bottle', 0.1, 0.3, 0.1],
    ['water', 'bottle', 0.075, 0.23, 0.075],
    ['cola', 'box', 0.39, 0.13, 0.26],
    ['lemon', 'box', 0.39, 0.13, 0.26],
    ['cola', 'tin', 0.066, 0.13, 0.066],
    ['water', 'box', 0.38, 0.2, 0.26],
  ],
} satisfies Record<string, readonly Good[]>;

export type Section = keyof typeof SECTIONS;

/** A shelf to fill: where its front edge starts, with x running along it and +z out to whoever's looking. */
export interface Shelf {
  frame: THREE.Matrix4;
  long: number;
  /** How far it is up to the one over it, and how far back there's room (m). */
  gap: number;
  section: Section;
  /** How brightly it's lit from inside (0 for a plain shelf). */
  glow?: number;
}

interface Placed {
  m: THREE.Matrix4;
  pack: number;
  cap: THREE.Color;
  glow: number;
  shade: number;
}

const CAPS = [0xeceeee, 0xc9352b, 0x2f62a8, 0xe2b93a, 0x2c2f33, 0x3c8a55];
const TIN = new THREE.Color(0xb4b8bb);

/** Fills shelves, then hands back everything on them as a draw for each shape. */
export class Stock {
  readonly #put: Record<Shape, Placed[]> = { box: [], tin: [], jar: [], bottle: [], bag: [] };
  readonly #rng: Rng;

  constructor(rng: Rng) {
    this.#rng = rng;
  }

  /** Lines a shelf with what belongs there: a few of one thing side by side, then a few of the next. */
  fill({ frame, long, gap, section, glow = 0 }: Shelf): void {
    const rng = this.#rng;
    const goods: readonly Good[] = SECTIONS[section].filter(([, , , h]) => h < gap - 0.03);
    let x = 0.015;
    let last: Good | null = null;
    while (x < long - 0.05 && goods.length) {
      let good = rng.pick(goods);
      if (good === last) good = rng.pick(goods);
      last = good;
      const [id, shape, w, h, d] = good;
      const each = w + 0.006;
      const many = Math.max(1, Math.round(rng.range(0.3, 0.75) / each));
      // Short things go up in stacks.
      const up = shape === 'bottle' || shape === 'bag' ? 1 : Math.floor((gap - 0.03) / h);
      const high = Math.min(up, h < 0.07 ? 4 : h < 0.15 ? 2 : 1);
      const cap = new THREE.Color(rng.pick(CAPS));
      for (let i = 0; i < many && x + w < long - 0.01; i++, x += each) {
        // Somebody's had the front one here and there.
        const back = rng.next() < 0.1 ? rng.range(0.06, 0.16) : rng.range(0, 0.012);
        const stack = back > 0.05 ? Math.max(1, high - 1) : high;
        for (let k = 0; k < stack; k++)
          this.add(id, shape, frame, {
            at: [x + w / 2, k * h, -0.012 - back - k * 0.002],
            size: [w, h, d],
            turn:
              shape === 'box' || shape === 'bag' ? rng.range(-0.05, 0.05) : rng.range(-0.35, 0.35),
            cap: shape === 'tin' ? TIN : cap,
            glow,
            shade: (k * h + h) / gap,
          });
      }
      x += rng.range(0.004, 0.03);
    }
  }

  /** Puts one thing down. */
  add(
    id: PackId,
    shape: Shape,
    frame: THREE.Matrix4,
    o: {
      at: readonly [number, number, number];
      size: readonly [number, number, number];
      turn?: number;
      lean?: number;
      cap?: THREE.Color;
      glow?: number;
      shade?: number;
    },
  ): void {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...o.at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(o.lean ?? 0, o.turn ?? 0, 0, 'YXZ')),
      new THREE.Vector3(...o.size),
    );
    this.#put[shape].push({
      m: m.premultiply(frame),
      pack: IDS.indexOf(id),
      cap: o.cap ?? TIN,
      glow: o.glow ?? 0,
      shade: o.shade ?? 0.5,
    });
  }

  /** A mesh for each shape, one at a time, once their labels have been painted a row at a time. */
  *meshes(px: number): Generator<undefined, THREE.InstancedMesh[]> {
    const mat = goodsMaterial(yield* labels(px));
    const made: THREE.InstancedMesh[] = [];
    for (const shape of Object.keys(this.#put) as Shape[]) {
      const all = this.#put[shape];
      if (!all.length) continue;
      const g = SHAPES[shape]();
      const pack = new Float32Array(all.length * 4);
      const cap = new Float32Array(all.length * 3);
      const mesh = new THREE.InstancedMesh(g, mat, all.length);
      all.forEach((one, i) => {
        mesh.setMatrixAt(i, one.m);
        const [col, row] = [one.pack % ACROSS, Math.floor(one.pack / ACROSS)];
        pack.set([col / ACROSS, 1 - (row + 1) / ROWS, one.glow, one.shade], i * 4);
        one.cap.toArray(cap, i * 3);
      });
      g.setAttribute('aPack', new THREE.InstancedBufferAttribute(pack, 4));
      g.setAttribute('aCap', new THREE.InstancedBufferAttribute(cap, 3));
      mesh.receiveShadow = true;
      made.push(mesh);
      yield;
    }
    return made;
  }
}

/** Which part of a packet a corner's on: the label, the plain packet round the side, or the lid. */
const [LABELLED, PLAIN, LID] = [0, 1, 2];

/** Collects faces for a packet: spots, which way they face, where on the label, and which part it is. */
class Faces {
  readonly #pos: number[] = [];
  readonly #norm: number[] = [];
  readonly #uv: number[] = [];
  readonly #part: number[] = [];
  readonly #index: number[] = [];

  spot(at: readonly number[], n: readonly number[], uv: readonly number[], part: number): number {
    this.#pos.push(...at);
    this.#norm.push(...n);
    this.#uv.push(...uv);
    this.#part.push(part);
    return this.#part.length - 1;
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.#index.push(a, b, c, a, c, d);
  }

  /**
   * Something turned on a lathe: each pair of rings is its own band, so parts meet in a clean line. The back
   * of it's against the shelf, where nobody sees, so only the top goes all the way round.
   */
  turned(
    bands: readonly (readonly [r0: number, y0: number, r1: number, y1: number, part: number])[],
  ) {
    for (const [r0, y0, r1, y1, part] of bands) {
      const top = r1 === 0;
      const [sides, round] = top ? [9, 1] : [6, 0.62];
      const lean = (r0 - r1) / Math.max(1e-3, Math.hypot(r0 - r1, y1 - y0));
      const out = Math.sqrt(1 - lean * lean);
      const rows = [
        [r0, y0, 0],
        [r1, y1, 1],
      ].map(([r = 0, y = 0, v = 0]) =>
        Array.from({ length: sides + 1 }, (_, i) => {
          const a = (i / sides - 0.5) * Math.PI * 2 * round;
          const [s, c] = [Math.sin(a), Math.cos(a)];
          // The label goes across the front, and the same again round the back.
          const u = 0.5 + 0.5 * Math.asin(s) * (2 / Math.PI);
          return this.spot([s * r, y, c * r - 0.5], [s * out, lean, c * out], [u, v], part);
        }),
      );
      const [low = [], high = []] = rows;
      for (let i = 0; i < sides; i++) {
        const [a = 0, b = 0, c = 0, d = 0] = [low[i], low[i + 1], high[i + 1], high[i]];
        if (top) this.#index.push(a, b, c);
        else this.quad(a, b, c, d);
      }
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.#pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.#norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.#uv, 2));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.#part, 1));
    g.setIndex(this.#index);
    return g;
  }
}

const SHAPES: Record<Shape, () => THREE.BufferGeometry> = {
  // Every side but the back and the bottom.
  box: () => {
    const f = new Faces();
    const face = (part: number, n: number[], ...at: number[][]): void => {
      const uv = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ];
      const [a = 0, b = 0, c = 0, d = 0] = at.map((p, i) => f.spot(p, n, uv[i] ?? [], part));
      f.quad(a, b, c, d);
    };
    const h = 0.5;
    face(LABELLED, [0, 0, 1], [-h, 0, 0], [h, 0, 0], [h, 1, 0], [-h, 1, 0]);
    face(PLAIN, [0, 1, 0], [-h, 1, 0], [h, 1, 0], [h, 1, -1], [-h, 1, -1]);
    face(PLAIN, [1, 0, 0], [h, 0, 0], [h, 0, -1], [h, 1, -1], [h, 1, 0]);
    face(PLAIN, [-1, 0, 0], [-h, 0, -1], [-h, 0, 0], [-h, 1, 0], [-h, 1, -1]);
    return f.geometry();
  },
  tin: () => {
    const f = new Faces();
    f.turned([
      [0.49, 0, 0.49, 0.965, LABELLED],
      [0.5, 0.965, 0.5, 1, LID],
      [0.5, 1, 0, 0.99, LID],
    ]);
    return f.geometry();
  },
  jar: () => {
    const f = new Faces();
    f.turned([
      [0.47, 0, 0.5, 0.06, PLAIN],
      [0.5, 0.06, 0.5, 0.72, LABELLED],
      [0.5, 0.72, 0.42, 0.82, PLAIN],
      [0.45, 0.82, 0.45, 1, LID],
      [0.45, 1, 0, 1, LID],
    ]);
    return f.geometry();
  },
  bottle: () => {
    const f = new Faces();
    f.turned([
      [0.5, 0, 0.5, 0.12, PLAIN],
      [0.5, 0.12, 0.5, 0.6, LABELLED],
      [0.5, 0.6, 0.38, 0.74, PLAIN],
      [0.38, 0.74, 0.17, 0.86, PLAIN],
      [0.2, 0.86, 0.2, 1, LID],
      [0.2, 1, 0, 1, LID],
    ]);
    return f.geometry();
  },
  // Puffed up in the middle, and pressed flat along the top and bottom.
  bag: () => {
    const f = new Faces();
    const n = 6;
    const puff = (u: number, v: number): number =>
      -0.5 + 0.5 * Math.sqrt(Math.max(0, (1 - (2 * u - 1) ** 4) * (1 - (2 * v - 1) ** 6)));
    const grid: number[] = [];
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const [u, v] = [i / n, j / n];
        const e = 0.02;
        // It's drawn a good deal wider than it's deep, so the lean is less than the shape's own.
        const dx = ((puff(u + e, v) - puff(u - e, v)) / (2 * e)) * 0.45;
        const dy = ((puff(u, v + e) - puff(u, v - e)) / (2 * e)) * 0.4;
        const l = Math.hypot(dx, dy, 1);
        grid.push(f.spot([u - 0.5, v, puff(u, v)], [-dx / l, -dy / l, 1 / l], [u, v], LABELLED));
      }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * (n + 1) + i;
        const [a = 0, b = 0, c = 0, d = 0] = [k, k + 1, k + n + 2, k + n + 1].map((q) => grid[q]);
        f.quad(a, b, c, d);
      }
    return f.geometry();
  },
};

/** A sheet of every label, or null where there's no page to paint it on. */
function* labels(px: number): Generator<undefined, THREE.Texture | null> {
  const canvas = (globalThis as { document?: Document }).document?.createElement('canvas');
  const ink = canvas?.getContext('2d');
  if (!canvas || !ink) return null;
  canvas.width = px * ACROSS;
  canvas.height = px * ROWS;
  for (const [i, id] of IDS.entries()) {
    ink.save();
    ink.translate((i % ACROSS) * px, Math.floor(i / ACROSS) * px);
    ink.beginPath();
    ink.rect(0, 0, px, px);
    ink.clip();
    ink.scale(px / 100, px / 100);
    label(ink, PACKS[id], i);
    ink.restore();
    if (i % ACROSS === ACROSS - 1) yield;
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** Paints one label, 100 by 100. The bottom left corner is left plain, for the sides of the packet. */
function label(ink: CanvasRenderingContext2D, pack: Pack, seed: number): void {
  const [word, base, panel, text, art, look] = pack;
  const some = (k: number): number => Math.abs(Math.sin(seed * 12.9898 + k * 78.233) * 43758.5) % 1;
  const disc = (x: number, y: number, rx: number, ry: number, colour: string): void => {
    ink.fillStyle = colour;
    ink.beginPath();
    ink.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ink.fill();
  };
  const box = (x: number, y: number, w: number, h: number, colour: string): void => {
    ink.fillStyle = colour;
    ink.fillRect(x, y, w, h);
  };
  const write = (y: number, size: number, colour: string, wide = 86): void => {
    ink.fillStyle = colour;
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    ink.font = `800 ${String(size)}px "Arial Narrow", Arial, sans-serif`;
    ink.fillText(word, 50, y, wide);
  };
  box(0, 0, 100, 100, base);
  let at: number;
  if (look === 'tray') {
    // Two cuts side by side under the film, streaked with fat, and a price stuck on the corner.
    for (const [k, x] of [30, 68].entries()) {
      disc(x, 53, 22, 38, 'rgba(0,0,0,.25)');
      disc(x, 51, 21, 38, '#ecd9c6');
      disc(x + 1, 52, 18.5, 35, art);
      ink.save();
      ink.beginPath();
      ink.ellipse(x + 1, 52, 18.5, 35, 0, 0, Math.PI * 2);
      ink.clip();
      for (let i = 0; i < 26; i++) {
        const [a, b] = [x + (some(i + k * 40) - 0.5) * 40, 18 + some(i + 70 + k * 9) * 70];
        ink.strokeStyle = i % 3 ? 'rgba(240,214,200,.55)' : 'rgba(40,4,6,.28)';
        ink.lineWidth = 0.6 + some(i + 11) * 1.8;
        ink.beginPath();
        ink.moveTo(a, b);
        ink.quadraticCurveTo(a + 5, b + 6, a + (some(i + 5) - 0.3) * 16, b + 12);
        ink.stroke();
      }
      ink.restore();
      disc(x - 6, 32, 4, 11, 'rgba(255,255,255,.22)');
    }
    box(56, 8, 38, 24, panel);
    box(56, 8, 38, 7, '#c8372d');
    for (let i = 0; i < 12; i++) box(59 + i * 2.7, 19, 0.8 + some(i) * 1.3, 10, text);
    return;
  }
  if (look === 'band') {
    box(0, 16, 100, 38, panel);
    box(0, 14, 100, 2, art);
    box(0, 54, 100, 2, art);
    at = 36;
  } else if (look === 'oval') {
    disc(50, 36, 46, 25, art);
    disc(50, 36, 43, 22, panel);
    at = 37;
  } else if (look === 'split') {
    ink.fillStyle = panel;
    ink.beginPath();
    ink.moveTo(0, 10);
    ink.lineTo(100, 0);
    ink.lineTo(100, 46);
    ink.lineTo(0, 58);
    ink.fill();
    at = 30;
  } else if (look === 'sun') {
    ink.fillStyle = panel;
    ink.beginPath();
    for (let i = 0; i < 32; i++) {
      const r = i % 2 ? 48 : 38;
      const a = (i / 32) * Math.PI * 2;
      ink.lineTo(50 + Math.cos(a) * r, 40 + Math.sin(a) * r * 0.68);
    }
    ink.fill();
    at = 40;
  } else if (look === 'stripes') {
    for (let i = 0; i < 5; i++) box(i * 22 + 4, 0, 9, 90, art);
    box(6, 22, 88, 30, panel);
    at = 37;
  } else {
    box(6, 10, 88, 32, panel);
    at = 26;
  }
  write(at, word.length > 7 ? 21 : 27, text);
  // A picture of what's in it, low down: a heap of it, lit from the upper left.
  if (look !== 'stripes') {
    const [x, y] = [56 + some(1) * 12, 75];
    if (look === 'bowl') {
      disc(x, y + 7, 31, 14, 'rgba(0,0,0,.22)');
      disc(x, y + 4, 30, 15, '#f3efe6');
    }
    for (let i = 0; i < 14; i++) {
      const [dx, dy] = [(some(i + 3) - 0.5) * 42, (some(i + 30) - 0.5) * 15];
      const r = 5 + some(i + 60) * 4;
      disc(x + dx, y + dy + 1.4, r, r * 0.85, 'rgba(0,0,0,.2)');
      disc(x + dx, y + dy, r, r * 0.85, art);
      disc(x + dx - r * 0.3, y + dy - r * 0.3, r * 0.4, r * 0.3, 'rgba(255,255,255,.35)');
    }
  }
  // The small print, too small to read.
  ink.globalAlpha = 0.6;
  for (let i = 0; i < 3; i++) box(26 + i * 2, 92 + i * 2.4, 40 - i * 9, 1.1, text);
  box(74, 91, 20, 6, panel);
  ink.globalAlpha = 1;
}

/** Card, tin and plastic, a little shiny. A label is darker toward the shelf over it, and round its edges. */
function goodsMaterial(map: THREE.Texture | null): THREE.MeshStandardMaterial {
  const plain = new THREE.DataTexture(new Uint8Array([190, 180, 165, 255]), 1, 1);
  plain.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.42, envMapIntensity: 0.55 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uLabels'] = { value: map ?? plain };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aPack; attribute vec3 aCap; attribute float aPart;
        varying vec4 vPack; varying vec3 vCap; varying float vPart; varying vec3 vOn;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPack = aPack; vCap = aCap; vPart = aPart; vOn = vec3(uv, position.y);`,
      )
      .replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\n#ifndef USE_UV\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uLabels;
        varying vec4 vPack; varying vec3 vCap; varying float vPart; varying vec3 vOn;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        const vec2 CELL = 1. / vec2(${ACROSS.toFixed(1)}, ${ROWS.toFixed(1)});
        vec3 print = texture2D(uLabels, vPack.xy + (.02 + .96 * vOn.xy) * CELL).rgb;
        vec3 plainly = textureLod(uLabels, vPack.xy + vec2(.05) * CELL, 0.).rgb;
        vec3 made = vPart < .5 ? print : vPart < 1.5 ? plainly * .92 : vCap;
        vec2 rim = min(vOn.xy, 1. - vOn.xy);
        float held = vPart < .5 ? .72 + .28 * smoothstep(0., .07, min(rim.x, rim.y * 1.5)) : 1.;
        // The shelf overhead keeps the light off the tops of things.
        held *= 1. - .5 * smoothstep(.35, 1.05, vOn.z * vPack.w) * (1. - min(1., vPack.z));
        diffuseColor.rgb = made * held;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vPack.z;',
      );
  };
  return mat;
}
