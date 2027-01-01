import * as THREE from 'three';

/** Where something was, and what it was in, when its matrix was last worked out. */
interface Was {
  in: THREE.Object3D | null;
  px: number;
  py: number;
  pz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  sx: number;
  sy: number;
  sz: number;
}

type Kept = THREE.Object3D & { was?: Was; set?: { in: THREE.Object3D | null; m: number[] } };

/** Whether it's moved, turned, grown or changed hands since last time. */
function moved(o: Kept): boolean {
  const { position: p, quaternion: q, scale: s, parent } = o;
  const w = o.was;
  if (!w) {
    o.was = {
      ...{ in: parent, px: p.x, py: p.y, pz: p.z },
      ...{ qx: q.x, qy: q.y, qz: q.z, qw: q.w, sx: s.x, sy: s.y, sz: s.z },
    };
    return true;
  }
  if (
    w.px === p.x &&
    w.py === p.y &&
    w.pz === p.z &&
    w.qx === q.x &&
    w.qy === q.y &&
    w.qz === q.z &&
    w.qw === q.w &&
    w.sx === s.x &&
    w.sy === s.y &&
    w.sz === s.z &&
    w.in === parent
  )
    return false;
  w.in = parent;
  [w.px, w.py, w.pz] = [p.x, p.y, p.z];
  [w.qx, w.qy, w.qz, w.qw] = [q.x, q.y, q.z, q.w];
  [w.sx, w.sy, w.sz] = [s.x, s.y, s.z];
  return true;
}

/** The same for one whose matrix is put there by hand. */
function reset(o: Kept): boolean {
  const { elements } = o.matrix;
  const { set } = o;
  if (!set) {
    o.set = { in: o.parent, m: [...elements] };
    return true;
  }
  let same = set.in === o.parent;
  for (let i = 0; i < 16; i++) {
    if (set.m[i] === elements[i]) continue;
    set.m[i] = elements[i] as number;
    same = false;
  }
  set.in = o.parent;
  return !same;
}

/**
 * Has three.js leave whatever's standing still alone. It works out where every single thing in a scene is before each
 * frame, seen or not, and a town has well over a thousand that never move. What's moved comes out just the same, and so
 * does all that's in it.
 */
export function leaveStill(): void {
  THREE.Object3D.prototype.updateMatrixWorld = function (this: Kept, force = false): void {
    // By hand first, since what sets one needn't say so.
    const due = this.matrixAutoUpdate ? moved(this) : reset(this);
    if (due && this.matrixAutoUpdate) this.updateMatrix();
    let all = force;
    if (due || this.matrixWorldNeedsUpdate || force) {
      if (this.matrixWorldAutoUpdate) {
        if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
        else this.matrixWorld.copy(this.matrix);
      }
      this.matrixWorldNeedsUpdate = false;
      all = true;
    }
    for (const child of this.children) child.updateMatrixWorld(all);
  };
}
