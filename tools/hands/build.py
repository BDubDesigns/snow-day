"""Turns the WebXR generic right hand (MIT) into a small, smooth glove mesh the game can bend.

  python3 -I tools/hands/build.py <right.glb> src/assets/hand.json

Welds it, turns it so fingers point along -z with the back of the hand up, subdivides once, smooths,
and puffs it out to glove thickness. The left hand is this one mirrored, in code.
"""
import base64, json, struct, sys
import numpy as np

src, out = sys.argv[1], sys.argv[2]
raw = open(src, 'rb').read()
n = struct.unpack('<I', raw[12:16])[0]
doc = json.loads(raw[20:20 + n])
blob = raw[20 + n + 8:]
KIND = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
WIDE = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'VEC2': 2, 'MAT4': 16}


def read(i):
    a = doc['accessors'][i]
    v = doc['bufferViews'][a['bufferView']]
    at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    w = WIDE[a['type']]
    return np.frombuffer(blob, '<' + KIND[a['componentType']], a['count'] * w, at).reshape(-1, w)


prim = doc['meshes'][0]['primitives'][0]
at = prim['attributes']
turn = lambda p: np.stack([p[:, 2], p[:, 0], p[:, 1]], 1).astype(float)
pos = turn(read(at['POSITION']))
idx = read(prim['indices']).reshape(-1, 3).astype(int)
skin = doc['skins'][0]
joints = skin['joints']
wts = np.zeros((len(pos), len(joints)))
w4 = read(at['WEIGHTS_0']).astype(float)
if w4.max() > 1:
    w4 = w4 / w4.max()
for k in range(4):
    np.add.at(wts, (np.arange(len(pos)), read(at['JOINTS_0'])[:, k]), w4[:, k])
names = [doc['nodes'][j]['name'] for j in joints]
jp = turn(np.array([doc['nodes'][j]['translation'] for j in joints]))
wrist = jp[names.index('wrist')].copy()
pos -= wrist
jp -= wrist

key = np.round(pos * 1e5).astype(int)
_, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
back = back.reshape(-1)
pos, wts, idx = pos[first], wts[first], back[idx]
idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]


def edges(ix):
    e = np.sort(np.concatenate([ix[:, [0, 1]], ix[:, [1, 2]], ix[:, [2, 0]]]), 1)
    return np.unique(e, axis=0, return_inverse=True, return_counts=True)


def smooth(p, ix, rounds):
    e, _, c = edges(ix)
    rim = np.zeros(len(p), bool)
    rim[e[c == 1].ravel()] = True
    for r in range(rounds * 2):
        s = np.zeros_like(p)
        d = np.zeros(len(p))
        for a, b in ((0, 1), (1, 0)):
            np.add.at(s, e[:, a], p[e[:, b]])
            np.add.at(d, e[:, a], 1)
        step = (s / d[:, None] - p) * (0.5 if r % 2 == 0 else -0.52)
        step[rim] = 0
        p = p + step
    return p


e, inv, _ = edges(idx)
inv = inv.reshape(3, -1).T + len(pos)
pos = np.concatenate([pos, pos[e].mean(1)])
wts = np.concatenate([wts, wts[e].mean(1)])
a, b, c = idx.T
ab, bc, ca = inv.T
idx = np.concatenate([np.stack(t, 1) for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
pos = smooth(pos, idx, 4)


def normals(p, ix):
    f = np.cross(p[ix[:, 1]] - p[ix[:, 0]], p[ix[:, 2]] - p[ix[:, 0]])
    m = np.zeros_like(p)
    for k in range(3):
        np.add.at(m, ix[:, k], f)
    return m / np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-12)


nor = normals(pos, idx)
if (nor[:, 1] * pos[:, 1]).mean() < 0 and (nor * (pos - pos.mean(0))).sum(1).mean() < 0:
    idx = idx[:, ::-1]
    nor = -nor
pos = pos + nor * 0.0032
pos = smooth(pos, idx, 2)
nor = normals(pos, idx)
# Soft shade in the creases: how much of the hand itself each spot faces, close by.
shade = np.zeros(len(pos))
area = np.zeros(len(pos))
f = np.linalg.norm(np.cross(pos[idx[:, 1]] - pos[idx[:, 0]], pos[idx[:, 2]] - pos[idx[:, 0]]), axis=1) / 2
for k in range(3):
    np.add.at(area, idx[:, k], f / 3)
for i in range(len(pos)):
    d = pos - pos[i]
    r2 = (d ** 2).sum(1) + 1e-5
    u = d / np.sqrt(r2)[:, None]
    face = np.maximum(u @ nor[i], 0) * np.maximum(-(u * nor).sum(1), 0)
    shade[i] = (area * face / (np.pi * r2))[r2 < 0.05 ** 2].sum()
shade = np.clip(shade * 1.15, 0, 0.85)
order = np.argsort(-wts, 1)[:, :4]
top = np.take_along_axis(wts, order, 1)
top /= top.sum(1, keepdims=True)
b64 = lambda x, t: base64.b64encode(np.ascontiguousarray(x).astype(t).tobytes()).decode()
json.dump({
    'credit': 'WebXR Input Profiles generic-hand, MIT License, https://github.com/immersive-web/webxr-input-profiles',
    'scale': 8000,
    'joints': {nm: [round(float(v), 5) for v in p] for nm, p in zip(names, jp)},
    'position': b64(np.round(pos * 8000), '<i2'),
    'normal': b64(np.round(nor * 127), 'i1'),
    'shade': b64(np.round(shade * 255), 'u1'),
    'skinIndex': b64(order, 'u1'),
    'skinWeight': b64(np.round(top * 255), 'u1'),
    'index': b64(idx, '<u2'),
}, open(out, 'w'))
print(len(pos), len(idx), pos.min(0), pos.max(0))
print({k: np.round(v, 3).tolist() for k, v in zip(names, jp)})
