// The bones everybody in town is built round, and the few moves they make, out of Quaternius's animation
// packs (CC0). Run from the repo:
//   node tools/people/build.mjs <clips.glb> src/assets/people.json
// The pack's idle is a fighter's, side on with one foot back. So they stand up straight and square on their own two
// feet instead, and only how the clip moves their back and head from there is kept. Their arms are the clip's own.
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';

const [, , src, out] = process.argv;
const raw = readFileSync(src);
const n = raw.readUInt32LE(12);
const doc = JSON.parse(raw.subarray(20, 20 + n).toString());
const blob = raw.subarray(20 + n + 8);
/** How many poses of each are kept. Between them it's a straight line, and nobody sees the difference. */
const CLIPS = { idle: 12, hit: 6 };
const TOES_OUT = 0.14;
const ELBOWS_IN = 0.16;

const read = (i) => {
  const a = doc.accessors[i];
  const v = doc.bufferViews[a.bufferView];
  // Turns are kept as whole numbers out of 32767, and everything else as floats.
  const short = a.componentType === 5122;
  if (!short && a.componentType !== 5126) throw new Error('Those numbers are of another kind');
  const size = short ? 2 : 4;
  const wide = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count }, (_, k) =>
    Array.from({ length: wide }, (_, j) => {
      const b = at + k * (v.byteStride ?? wide * size) + j * size;
      return short ? Math.max(-1, blob.readInt16LE(b) / 32767) : blob.readFloatLE(b);
    }),
  );
};
const round = (list, places) => list.map((v) => Number(v.toFixed(places)) + 0);

// Every bone, parents first.
const bones = [];
const walk = (i, parent) => {
  const node = doc.nodes[i];
  bones.push({
    node: i,
    name: node.name,
    parent,
    at: node.translation ?? [0, 0, 0],
    turn: node.rotation ?? [0, 0, 0, 1],
  });
  const me = bones.length - 1;
  for (const c of node.children ?? []) walk(c, me);
};
walk(
  doc.nodes.findIndex((d) => d.name === 'root'),
  -1,
);

const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
/** What stays put, and what only keeps its movement. */
const STILL = /^(root|pelvis|thigh|calf|foot|ball)/;
const SQUARE = /^(spine|neck|Head|clavicle)/;
let stance = null;
/** Turns a bone about the way the whole body faces, whatever its parents are doing. */
function turn(pose, name, way, rad) {
  const me = bones.findIndex((b) => b.name === name);
  const above = new THREE.Quaternion();
  for (let i = bones[me].parent; i >= 0; i = bones[i].parent) above.premultiply(pose[i]);
  const by = new THREE.Quaternion().setFromAxisAngle(way, rad);
  pose[me].premultiply(above.clone().invert().multiply(by).multiply(above));
}

const clips = {};
for (const [name, many] of Object.entries(CLIPS)) {
  const clip = doc.animations.find((a) => a.name === name);
  const track = (node, path) => {
    const c = clip.channels.find((h) => h.target.node === node && h.target.path === path);
    if (!c) return null;
    const s = clip.samplers[c.sampler];
    return { keys: read(s.input).flat(), values: read(s.output) };
  };
  const all = bones.map((b) => track(b.node, 'rotation'));
  const long = Math.max(...all.flatMap((t) => t?.keys ?? []));
  const keys = Array.from({ length: many }, (_, i) => (long * i) / (many - 1));
  const at = (t, key) => {
    const k = Math.max(
      0,
      t.keys.findLastIndex((v) => v <= key + 1e-6),
    );
    const to = Math.min(t.keys.length - 1, k + 1);
    const span = t.keys[to] - t.keys[k];
    const share = span > 0 ? Math.min(1, Math.max(0, (key - t.keys[k]) / span)) : 0;
    return [t.values[k], t.values[to], share];
  };
  const poses = keys.map((key) => {
    const pose = bones.map((b, i) => {
      if (!all[i]) return new THREE.Quaternion(...b.turn);
      const [a, c, share] = at(all[i], key);
      return new THREE.Quaternion(...a).slerp(new THREE.Quaternion(...c), share);
    });
    stance ??= pose.map((q) => q.clone());
    bones.forEach(({ name: bone, turn: rest }, i) => {
      const own = new THREE.Quaternion(...rest);
      if (STILL.test(bone)) pose[i].copy(own);
      if (SQUARE.test(bone)) pose[i].premultiply(stance[i].clone().invert()).premultiply(own);
    });
    for (const [side, way] of [
      ['l', 1],
      ['r', -1],
    ]) {
      turn(pose, `thigh_${side}`, Y, way * TOES_OUT);
      turn(pose, `upperarm_${side}`, Z, -way * ELBOWS_IN);
    }
    return pose;
  });
  clips[name] = {
    keys: round(keys, 4),
    turns: poses.map((pose) =>
      round(
        pose.flatMap((q) => q.toArray()),
        4,
      ),
    ),
  };
}

writeFileSync(
  out,
  JSON.stringify({
    credit:
      'Skeleton and clips (Idle_Loop, Hit_Chest) from Universal Animation Library by Quaternius, CC0, https://quaternius.com',
    bones: bones.map(({ name, parent, at, turn: q }) => ({
      name,
      parent,
      at: round(at, 5),
      turn: round(q, 5),
    })),
    clips,
  }),
);
console.log(
  bones.length,
  'bones',
  Object.entries(clips).map(([k, c]) => `${k} ${c.keys.length}`),
);
