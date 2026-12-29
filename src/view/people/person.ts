import * as THREE from 'three';
import type { Porch } from '../../data';
import { CHUNKY, KNIT, LENSED, NYLON, PLASTIC, WOOL } from '../gear/material';
import { blend, Body, type Cloth, ease, type Goes, profile, type Ring } from './body';
import type { Skeleton } from './skeleton';

// Somebody dressed for the snow, made to measure round their own bones: a long wool coat, gloves, a scarf up over
// the nose, and goggles or a low hood over the rest. A face that's nearly real looks wrong up close, so there's
// never any showing. All of it in metres, on somebody 1.8 m tall with their arms straight out.

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const SOLE = 0x1a1a1c;
const BUTTON = 0x2a221c;
const LINER = 0x1b1c21;
const SIDES = [
  ['l', 1],
  ['r', -1],
] as const;

/** Where a coat's collar is, and how thick the wool is (m). */
const NECK_Y = 1.545;
const THICK = 0.012;
/** The middle of the head. */
const HEAD = new THREE.Vector3(0, 1.695, 0);
const HEAD_GOES: Goes = [['Head', 1]];

const v3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const darker = (colour: number, by: number): number =>
  new THREE.Color(colour).multiplyScalar(by).getHex();

/** The shape under the coat, by height: half as wide, half as deep, how far the belly's out, and where the middle is. */
interface Trunk {
  wide: (y: number) => number;
  deep: (y: number) => number;
  belly: (y: number) => number;
  mid: (y: number) => number;
}

const trunkOf = (fat: number): Trunk => ({
  wide: profile([
    [0.5, 0.215],
    [0.75, 0.2 + 0.02 * fat],
    [0.95, 0.183 + 0.035 * fat],
    [1.1, 0.165 + 0.05 * fat],
    [1.28, 0.168 + 0.02 * fat],
    [1.4, 0.166],
    [1.465, 0.128],
    [1.515, 0.095],
    [NECK_Y, 0.082],
  ]),
  deep: profile([
    [0.5, 0.17],
    [0.75, 0.155 + 0.03 * fat],
    [0.95, 0.135 + 0.05 * fat],
    [1.1, 0.122 + 0.07 * fat],
    [1.28, 0.128 + 0.025 * fat],
    [1.4, 0.115],
    [1.47, 0.1],
    [1.515, 0.085],
    [NECK_Y, 0.08],
  ]),
  belly: profile([
    [0.6, 0],
    [0.95, 0.03 * fat],
    [1.08, 0.065 * fat],
    [1.25, 0.02 * fat],
    [1.45, 0],
  ]),
  mid: profile([
    [0.5, -0.035],
    [0.95, -0.03],
    [1.18, -0.01],
    [1.35, -0.015],
    [1.45, -0.03],
    [NECK_Y, -0.03],
  ]),
});

const SPINE = [
  [0.95, 'pelvis'],
  [1.072, 'spine_01'],
  [1.178, 'spine_02'],
  [1.33, 'spine_03'],
  [1.55, 'neck_01'],
] as const;

/** Which part of the back a height goes with. */
function spine(y: number): Goes {
  const next = SPINE.findIndex(([at]) => at >= y);
  if (next === 0) return [['pelvis', 1]];
  if (next < 0) return [['neck_01', 1]];
  const [a, from] = SPINE[next - 1] as (typeof SPINE)[number];
  const [b, to] = SPINE[next] as (typeof SPINE)[number];
  // The collar stays with the chest till the very top.
  return blend(from, to, to === 'neck_01' ? ease(1.42, 1.56, y) : ease(a, b, y));
}

/** Below the hips a coat goes with the legs, more the lower it is, and round the shoulders a little with the arms. */
function drape(at: THREE.Vector3, goes: Goes): Goes {
  if (at.y < 0.98) {
    const legs = (1 - ease(0.62, 0.98, at.y)) * 0.72;
    const left = ease(-0.12, 0.12, at.x);
    return [
      ['pelvis', 1 - legs],
      ['thigh_l', legs * left],
      ['thigh_r', legs * (1 - left)],
    ];
  }
  const out = Math.abs(at.x);
  if (at.y < 1.3 || out < 0.1) return goes;
  const arm = ease(0.1, 0.2, out) * ease(1.3, 1.42, at.y) * 0.5;
  const rest = goes.map(([bone, share]) => [bone, share * (1 - arm)] as const);
  return [...rest, [at.x > 0 ? 'clavicle_l' : 'clavicle_r', arm]];
}

function coat(b: Body, trunk: Trunk, cloth: Cloth, hem: number): void {
  const { wide, deep, belly, mid } = trunk;
  const ys: number[] = [];
  for (let y = hem; y < NECK_Y; y += 0.03) ys.push(y);
  ys.push(NECK_Y);
  const ring = (y: number, i: number): Ring => {
    const more = THICK - (i === 0 ? 0.012 : 0);
    const size = { rx: wide(y) + more, rz: deep(y) + more, front: belly(y), square: 0.86 };
    return { at: v3(0, y, mid(y)), x: X, z: Z, goes: spine(y), ...size };
  };
  b.loft(ys.map(ring), 28, cloth, {
    drape,
    shut: [true, false],
    snow: (i) => ease(1.36, 1.5, ys[i] as number) * 0.55,
    shade: (i) => 0.35 * (1 - ease(hem, hem + 0.05, ys[i] as number)),
  });
  const front = (y: number): number => mid(y) + deep(y) + THICK + belly(y);
  // It buttons up the middle, one side over the other.
  const strip = ys
    .filter((y) => y > hem + 0.01 && y < 1.5)
    .map((y) => {
      const at = v3(0, y, front(y) + 0.001);
      return { at, x: X, z: Z, rx: 0.026, rz: 0.0035, square: 0.6, goes: spine(y) };
    });
  b.loft(strip, 6, { ...cloth, colour: darker(cloth.colour, 0.88) }, { drape });
  for (let y = hem + 0.1; y < 1.42; y += 0.115) {
    const button = new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 10).rotateX(Math.PI / 2);
    const at = v3(0.008, y, front(y) + 0.006);
    b.stick(button, at, drape(at, spine(y)), { kind: PLASTIC, colour: BUTTON });
  }
  // A flap over each pocket.
  const y = 0.985;
  for (const [, side] of SIDES) {
    const flap = new THREE.BoxGeometry(0.115, 0.035, 0.012, 3, 1, 1);
    flap.rotateX(-0.08).rotateY(side * 0.62);
    const deepAt = (deep(y) + THICK) * 0.86 + belly(y) * 0.6 + 0.002;
    const at = v3(side * (wide(y) + THICK) * 0.62, y, mid(y) + deepAt);
    const own = { ...cloth, colour: darker(cloth.colour, 0.8) };
    b.stick(flap, at, drape(at, spine(y)), own, 0, 0.1);
  }
}

type Joint = (name: string) => THREE.Vector3;

const SLEEVE = profile([
  [0, 0.066],
  [0.1, 0.076],
  [0.3, 0.07],
  [0.55, 0.062],
  [0.8, 0.052],
  [0.97, 0.046],
  [1, 0.043],
]);

function arm(b: Body, joint: Joint, s: 'l' | 'r', side: number, cloth: Cloth, knit: Cloth): void {
  const shoulder = joint(`upperarm_${s}`);
  const elbow = joint(`lowerarm_${s}`);
  const wrist = joint(`hand_${s}`);
  const from = shoulder.clone().add(v3(-side * 0.095, -0.028, 0.03));
  const to = wrist.clone().add(v3(side * 0.012, 0, 0));
  const rings = Array.from({ length: 23 }, (_, i): Ring => {
    const t = i / 22;
    const at = from.clone().lerp(to, Math.min(1, t * 3));
    at.x = from.x + (to.x - from.x) * t;
    const out = Math.abs(at.x);
    const [high, low] = [Math.abs(shoulder.x), Math.abs(elbow.x)];
    const goes =
      out < high + 0.03
        ? blend(`clavicle_${s}`, `upperarm_${s}`, ease(high - 0.09, high + 0.03, out))
        : blend(`upperarm_${s}`, `lowerarm_${s}`, ease(low - 0.055, low + 0.055, out));
    const r = SLEEVE(t) + THICK * 0.8;
    return { at, x: Y, z: Z, rx: r, rz: r * 0.96, goes };
  });
  b.loft(rings, 16, cloth, {
    shut: [false, true],
    snow: (i, a) => 0.4 * Math.max(0, Math.cos(a)) * (1 - ease(2, 12, i)),
  });
  const hand: Goes = [[`hand_${s}`, 1]];
  const both: Goes = [
    [`lowerarm_${s}`, 0.6],
    [`hand_${s}`, 0.4],
  ];
  const out = (t: number, y = 0, z = 0): THREE.Vector3 => wrist.clone().add(v3(side * t, y, z));
  const cuff = [0, 0.4, 0.8, 1].map((t): Ring => {
    const thin = 0.006 * Math.abs(t - 0.4);
    const size = { rx: 0.045 - thin, rz: 0.046 - thin };
    return { at: out(0.075 * t - 0.02), x: Y, z: Z, ...size, goes: t < 0.3 ? both : hand };
  });
  b.loft(cuff, 14, knit);
  const palm = (
    [
      [0, 0.03, 0.027],
      [0.035, 0.037, 0.024],
      [0.075, 0.045, 0.024],
      [0.108, 0.045, 0.02],
      [0.122, 0.035, 0.013],
    ] as const
  ).map(([t, rx, rz]) => ({
    at: out(t, -0.004, 0.004),
    x: Z,
    z: Y,
    rx,
    rz,
    goes: hand,
    square: 0.8,
  }));
  b.loft(palm, 12, knit);
  for (const name of ['index', 'middle', 'ring', 'pinky', 'thumb']) finger(b, joint, name, s, knit);
}

/** A finger of a glove, on its own three bones. */
function finger(b: Body, joint: Joint, name: string, s: 'l' | 'r', knit: Cloth): void {
  const bones = [1, 2, 3].map((i) => `${name}_0${i}_${s}`) as [string, string, string];
  const [p1, p2, p3] = bones.map(joint) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const thumb = name === 'thumb';
  const thick = thumb ? 0.0155 : name === 'pinky' ? 0.0125 : 0.0145;
  const tip = p3.clone().add(p3.clone().sub(p2).multiplyScalar(0.85));
  const along = tip.clone().sub(p1).normalize();
  const x = thumb ? Y.clone().cross(along).normalize() : Z;
  const z = along.clone().cross(x).normalize();
  const [one, two, three] = bones;
  const root: Goes = thumb
    ? [
        [`hand_${s}`, 0.6],
        [one, 0.4],
      ]
    : [[`hand_${s}`, 1]];
  const rings = [
    [p1.clone().addScaledVector(along, -0.012), root, 1],
    [p1.clone().lerp(p2, 0.5), [[one, 1]], 1],
    [p2, blend(one, two, 0.5), 1],
    [p2.clone().lerp(p3, 0.6), [[two, 1]], 0.97],
    [p3, blend(two, three, 0.5), 0.94],
    [tip.clone().lerp(p3, 0.3), [[three, 1]], 0.85],
    [tip, [[three, 1]], 0.45],
  ] as const;
  b.loft(
    rings.map(([at, goes, r]) => ({ at, x, z, rx: thick * r, rz: thick * r, goes })),
    7,
    knit,
  );
}

const LEG = profile([
  [0.18, 0.062],
  [0.3, 0.066],
  [0.42, 0.068],
  [0.54, 0.07],
  [0.75, 0.084],
  [0.93, 0.098],
  [1, 0.09],
]);

function leg(b: Body, joint: Joint, s: 'l' | 'r', cloth: Cloth, boot: Cloth): void {
  const [hip, knee] = [joint(`thigh_${s}`), joint(`calf_${s}`)];
  const [foot, ball] = [joint(`foot_${s}`), joint(`ball_${s}`)];
  const rings = Array.from({ length: 27 }, (_, i): Ring => {
    const y = 0.2 + (0.8 * i) / 26;
    // It bunches up where it goes into the boot.
    const r = LEG(y) + 0.003 * Math.sin(y * 70) * (1 - ease(0.25, 0.45, y));
    const goes =
      y > 0.9
        ? blend(`thigh_${s}`, 'pelvis', ease(0.9, 1.02, y) * 0.6)
        : blend(`calf_${s}`, `thigh_${s}`, ease(knee.y - 0.06, knee.y + 0.06, y));
    const z = THREE.MathUtils.lerp(foot.z + 0.02, hip.z, ease(0.1, 0.5, y));
    return { at: v3(hip.x, y, z), x: X, z: Z, rx: r, rz: r * 1.05, goes };
  });
  b.loft(rings, 14, cloth, { snow: (i) => (1 - ease(0, 6, i)) * 0.6 });
  const shaft = [
    [0.03, 0.058],
    [0.09, 0.057],
    [0.15, 0.063],
    [0.22, 0.07],
    [0.27, 0.074],
    [0.285, 0.068],
  ] as const;
  b.loft(
    shaft.map(([y, r]) => {
      const goes = blend(`foot_${s}`, `calf_${s}`, ease(0.1, 0.2, y));
      return { at: v3(foot.x, y, foot.z + 0.022), x: X, z: Z, rx: r, rz: r * 1.08, goes };
    }),
    14,
    boot,
    { snow: () => 0.3 },
  );
  // From the heel to the toe: how far along, how high, and half as wide.
  const toe = ball.z + 0.085;
  const last = [
    [foot.z - 0.062, 0.05, 0.025],
    [foot.z - 0.045, 0.085, 0.043],
    [foot.z, 0.112, 0.049],
    [foot.z + 0.06, 0.105, 0.047],
    [ball.z - 0.01, 0.082, 0.053],
    [ball.z + 0.035, 0.072, 0.053],
    [toe - 0.018, 0.056, 0.042],
    [toe, 0.025, 0.016],
  ] as const;
  const bends = (z: number): Goes =>
    blend(`foot_${s}`, `ball_${s}`, ease(ball.z - 0.03, ball.z + 0.02, z));
  b.loft(
    last.map(([z, h, w]) => {
      const at = v3(foot.x, h / 2 + 0.012, z);
      return { at, x: X, z: Y, rx: w, rz: h / 2, square: 0.8, goes: bends(z) };
    }),
    14,
    boot,
    { snow: (_, a) => 0.6 * Math.max(0, Math.sin(a)) },
  );
  b.loft(
    last.map(([z, , w]) => {
      const at = v3(foot.x, 0.008, z);
      return { at, x: X, z: Y, rx: w + 0.006, rz: 0.014, square: 0.7, goes: bends(z) };
    }),
    14,
    { kind: PLASTIC, colour: SOLE },
  );
}

const onHead = (x: number, y: number, z: number): THREE.Vector3 => HEAD.clone().add(v3(x, y, z));

/** From the chin up: how high, half as wide, half as deep, and how far forward. */
const SKULL = [
  [-0.13, 0.03, 0.03, 0.02],
  [-0.09, 0.056, 0.062, 0.016],
  [-0.045, 0.067, 0.078, 0.008],
  [0.015, 0.073, 0.082, 0.002],
  [0.06, 0.07, 0.08, -0.002],
  [0.1, 0.05, 0.06, -0.006],
] as const;

/** Which way round somebody a share of the way is (0 to 1): nought's the nose, and it goes by their left. */
const about = (u: number): number => (u - 0.5) * Math.PI * 2;

/** What's under it all: a dark knitted balaclava, so there's no bare face however they're looked at, and hair. */
function head(b: Body, hair?: number): void {
  const rings = SKULL.map(([y, rx, rz, z]) => {
    return { at: onHead(0, y, z), x: X, z: Z, rx, rz, square: 0.92, goes: HEAD_GOES };
  });
  b.loft(rings, 18, { kind: WOOL, colour: LINER });
  if (hair === undefined) return;
  // Down inside the scarf at the back.
  const long = [
    [0.05, 0.076, 0.036],
    [0, 0.077, 0.036],
    [-0.05, 0.068, 0.032],
    [-0.1, 0.05, 0.024],
  ] as const;
  b.loft(
    long.map(([y, rx, rz]) => {
      const goes = y < -0.1 ? blend('Head', 'neck_01', 0.4) : HEAD_GOES;
      return { at: onHead(0, y, -0.052), x: X, z: Z, rx, rz, goes };
    }),
    16,
    { kind: WOOL, colour: hair },
  );
}

type Goggles = Extract<Porch['wears']['face'], { kind: 'goggles' }>;

/** How far round the lens goes to each side (radians), and half as high (m). */
const LENS = { round: 1.08, high: 0.037 };

/** A spot on the lens or its rim: `a` is how far round the outline, `k` how far out from the middle (0 to 1). */
function onLens(a: number, k: number, proud = 0): THREE.Vector3 {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  // Squarer than an oval, with a notch for the nose.
  const u = Math.sign(c) * Math.abs(c) ** 0.62 * k;
  let y = Math.sign(s) * Math.abs(s) ** 0.62 * LENS.high * k;
  if (s < 0) y += 0.013 * k * Math.exp(-((u / 0.2) ** 2));
  const turn = u * LENS.round;
  const out = 0.104 + proud - 0.35 * (y / LENS.high) ** 2 * 0.012;
  return onHead(Math.sin(turn) * out * 0.9, 0.012 + y, 0.016 + Math.cos(turn) * out);
}

/** Ski goggles, on over the hat: one big curved lens with the sky in it, a padded rim, and the strap. */
function goggles(b: Body, { lens, rim, strap }: Goggles): void {
  const goes = (): Goes => HEAD_GOES;
  const round = (u: number): number => u * Math.PI * 2;
  b.sheet(
    (u, v) => onLens(round(u), 1 - v, 0.002),
    [40, 5],
    [true, false],
    { kind: LENSED, colour: lens },
    goes,
  );
  // Round the outline, and round the thickness of it.
  b.sheet(
    (u, v) => {
      const t = v * Math.PI * 2;
      return onLens(round(u), 1.05 + 0.1 * Math.cos(t), -0.002 + 0.009 * Math.sin(t));
    },
    [36, 6],
    [true, true],
    { kind: PLASTIC, colour: rim },
    goes,
  );
  // Foam, from the back of the rim in to the face.
  b.sheet(
    (u, v) => onLens(round(u), 1.12 - 0.12 * v, -0.004 - 0.028 * v),
    [40, 2],
    [true, false],
    { kind: WOOL, colour: LINER },
    goes,
  );
  const half = 0.0135;
  b.sheet(
    (u, v) => {
      const a = about(u) + Math.PI;
      const behind = (1 - Math.cos(a)) / 2;
      const t = v * Math.PI * 2;
      // Over the turn-up of the hat, and higher at the back.
      const out = 1.012 + 0.03 * ease(0.2, 0.5, behind) + 0.02 * Math.cos(t);
      const y = 0.014 + 0.05 * ease(0.15, 0.85, behind) + half * Math.sin(t);
      const front = Math.abs(a) < LENS.round || Math.abs(a - Math.PI * 2) < LENS.round;
      const k = front ? 0.86 : 1;
      return onHead(Math.sin(a) * 0.094 * out * k, y, 0.002 + Math.cos(a) * 0.1 * out * k);
    },
    [40, 6],
    [true, true],
    { kind: NYLON, colour: strap },
    goes,
  );
}

type Hood = Extract<Porch['wears']['face'], { kind: 'hood' }>;

/** The coat's own hood, pulled right down, with fluff round the edge. */
function hood(b: Body, coat: Cloth, { trim }: Hood): void {
  // Each a loop round their head: the opening, low over the brow, and the widest part, over the crown.
  const edge = (u: number): THREE.Vector3 => {
    const [c, x] = [Math.cos(u * Math.PI * 2), Math.sin(u * Math.PI * 2)];
    return onHead(x * 0.1, -0.034 + 0.08 * c, 0.09 + 0.03 * c);
  };
  const crown = (u: number): THREE.Vector3 => {
    const [c, x] = [Math.cos(u * Math.PI * 2), Math.sin(u * Math.PI * 2)];
    return onHead(x * 0.112, 0.002 + 0.13 * c, -0.01);
  };
  const goes = (at: THREE.Vector3): Goes =>
    blend('neck_01', 'Head', ease(1.55, 1.63, at.y + at.z * 0.2));
  b.sheet(
    (u, v) => {
      const wide = crown(u);
      if (v < 0.4) {
        const t = v / 0.4;
        const at = edge(u).lerp(wide, Math.sin((t * Math.PI) / 2));
        at.z = THREE.MathUtils.lerp(edge(u).z, wide.z, t);
        return at;
      }
      // Round to the back of the head.
      const t = ((v - 0.4) / 0.6) * (Math.PI / 2);
      const back = onHead(0, 0.02, -0.01);
      return back
        .clone()
        .lerp(wide, Math.cos(t))
        .add(v3(0, 0, -0.125 * Math.sin(t)));
    },
    [28, 12],
    [true, false],
    coat,
    goes,
    { snow: (u) => 0.4 * Math.max(0, Math.cos(u * Math.PI * 2)) },
  );
  // The lining, dark enough that there's nothing to make out.
  b.sheet(
    (u, v) => edge(1 - u).lerp(crown(1 - u), v * 0.9),
    [28, 1],
    [true, false],
    { kind: WOOL, colour: LINER },
    goes,
  );
  b.sheet(
    (u, v) => {
      const at = edge(u);
      const t = -v * Math.PI * 2;
      const fluff = 0.017 * (1 + 0.13 * Math.sin(u * 190) * Math.sin(v * 25 + u * 90));
      const away = at
        .clone()
        .sub(onHead(0, -0.034, at.z))
        .normalize();
      return at.addScaledVector(away, Math.cos(t) * fluff).add(v3(0, 0, Math.sin(t) * fluff));
    },
    [56, 8],
    [true, true],
    { kind: WOOL, colour: trim },
    goes,
    { snow: () => 0.25 },
  );
}

function hat(b: Body, colour: number, bobble: number): void {
  const knitted = [
    [0.079, 0.038],
    [0.0905, 0.032],
    [0.0935, 0.05],
    [0.0925, 0.076],
    [0.086, 0.081],
    [0.088, 0.1],
    [0.081, 0.125],
    [0.062, 0.15],
    [0.034, 0.166],
    [0, 0.17],
  ] as const;
  const points = knitted.map(([r, y]) => new THREE.Vector2(r, y));
  const dome = new THREE.LatheGeometry(points, 26).scale(0.95, 1, 1.08).rotateX(-0.1);
  // Pulled down over the ears.
  const wool = dome.getAttribute('position');
  for (let i = 0; i < wool.count; i++) {
    const [x, y, z] = [wool.getX(i), wool.getY(i), wool.getZ(i)];
    const down = 0.042 * (1 - ease(0.03, 0.085, y)) * (1 - ease(-0.01, 0.055, z));
    wool.setXYZ(i, x, y - down, z);
  }
  b.stick(dome, onHead(0, 0, -0.004), HEAD_GOES, { kind: CHUNKY, colour }, 0.1);
  // Yarn ends, so it's not a perfect ball.
  const yarn = new THREE.IcosahedronGeometry(0.03, 3);
  const at = yarn.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const k = 1 + 0.1 * Math.sin(x * 900) * Math.sin(y * 1100) * Math.sin(z * 1000 + 1);
    at.setXYZ(i, x * k, y * k, z * k);
  }
  b.stick(yarn, onHead(0, 0.185, -0.03), HEAD_GOES, { kind: WOOL, colour: bobble }, 0.2);
}

/** One turn of a scarf: how high its middle is, how much higher on their left, how big round, how far forward, and half as tall and thick (m). */
const WRAPS = [
  { y: 1.545, tilt: -0.012, rx: 0.1, rz: 0.098, z: -0.006, tall: 0.042, thick: 0.017, crease: 1.3 },
  { y: 1.602, tilt: 0.009, rx: 0.092, rz: 0.1, z: 0.001, tall: 0.041, thick: 0.014, crease: 4.1 },
  {
    y: 1.655,
    tilt: -0.007,
    rx: 0.083,
    rz: 0.097,
    z: 0.002,
    tall: 0.036,
    thick: 0.011,
    crease: 0.4,
  },
] as const;

const onNeck = (y: number): Goes =>
  y < 1.52
    ? blend('spine_03', 'neck_01', ease(1.46, 1.54, y))
    : blend('neck_01', 'Head', ease(1.53, 1.61, y));

/** A thick soft one, wound round flat and tucked down into the coat, with the top turn up over the nose. */
function scarf(b: Body, colour: number): void {
  for (const w of WRAPS) {
    b.sheet(
      (u, v) => {
        const a = about(u);
        const t = v * Math.PI * 2;
        const [c, s] = [Math.cos(t), Math.sin(t)];
        // Flat, with a rolled edge, and creased on the slant where it's pulled round.
        const up = Math.sign(s) * Math.abs(s) ** 0.7 * w.tall;
        const pull = Math.sin(a * 3 + up * 70 + w.crease) * Math.sin(a * 1.5 + w.crease * 2);
        const out = Math.sign(c) * Math.abs(c) ** 0.8 * w.thick + 0.0035 * pull;
        const nose = w.y > 1.64 ? 0.009 * Math.exp(-((a / 0.3) ** 2)) * ease(-0.02, 0.03, up) : 0;
        const y = w.y + up + w.tilt * Math.sin(a) + 0.004 * Math.sin(a * 2 + w.crease);
        return v3(Math.sin(a) * (w.rx + out), y, w.z + Math.cos(a) * (w.rz + out + nose));
      },
      [32, 10],
      [true, true],
      { kind: CHUNKY, colour },
      ({ y }) => onNeck(y),
      { shade: (_, v) => 0.45 * Math.max(0, -Math.sin(v * Math.PI * 2)) ** 3 },
    );
  }
}

/** The coat's collar, turned up round the scarf. */
function collar(b: Body, cloth: Cloth): void {
  b.sheet(
    (u, v) => {
      const a = about(u);
      const t = v * Math.PI * 2;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      const front = Math.exp(-((a / 0.55) ** 2));
      const tall = 0.036 - 0.014 * front;
      const up = s * tall;
      const y = 1.512 - 0.022 * front + up;
      const out = 0.118 + 0.008 * c + 0.16 * up;
      return v3(Math.sin(a) * out, y, -0.018 + Math.cos(a) * out);
    },
    [32, 10],
    [true, true],
    cloth,
    ({ y }) => blend('spine_03', 'neck_01', ease(1.44, 1.6, y) * 0.6),
    { snow: (_, v) => 0.5 * Math.max(0, Math.sin(v * Math.PI * 2)) },
  );
}

/** Somebody's whole self in one skin, dressed the way the data says. The bones have to be at rest. */
export function dress(bones: Skeleton, { wears, build }: Porch): THREE.BufferGeometry {
  const joints = bones.joints();
  const joint: Joint = (name) => joints.get(name) as THREE.Vector3;
  const b = new Body((name) => bones.id(name));
  const trunk = trunkOf(build.belly);
  const wool = { kind: WOOL, colour: wears.coat };
  const knit = { kind: KNIT, colour: wears.gloves };
  coat(b, trunk, wool, wears.hemM);
  for (const [s, side] of SIDES) {
    arm(b, joint, s, side, wool, knit);
    const boot = { kind: PLASTIC, colour: wears.boots };
    leg(b, joint, s, { kind: WOOL, colour: wears.trousers }, boot);
  }
  if (wears.face.kind === 'goggles') {
    head(b, build.hair);
    hat(b, wears.face.hat, wears.face.bobble);
    goggles(b, wears.face);
  } else {
    head(b);
    hood(b, wool, wears.face);
  }
  scarf(b, wears.scarf);
  collar(b, { ...wool, colour: darker(wears.coat, 0.86) });
  return b.geometry();
}
