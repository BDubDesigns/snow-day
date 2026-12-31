import * as THREE from 'three';

/** Two faces this near to each other fight over which is in front (m). */
const NEAR_M = 0.0004;
/** Less than this much of them shared is too little to see (m²). */
const LEAST_M2 = 6e-6;

interface Face {
  points: THREE.Vector3[];
  normal: THREE.Vector3;
  colour: string;
}

/** One place where two faces of different colours lie in the same plane, looking the same way. */
export interface Fight {
  at: THREE.Vector3;
  normal: THREE.Vector3;
  colours: string;
  area: number;
}

function facesOf(all: readonly THREE.BufferGeometry[]): Face[] {
  const faces: Face[] = [];
  for (const geo of all) {
    const [pos, col, index] = [geo.getAttribute('position'), geo.getAttribute('color'), geo.index];
    if (!index) throw new Error('No index');
    for (let i = 0; i < index.count; i += 3) {
      const at = [0, 1, 2].map((k) => index.getX(i + k));
      const points = at.map((k) => new THREE.Vector3().fromBufferAttribute(pos, k));
      const [a, b, c] = points as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      if (normal.length() < LEAST_M2) continue;
      const colour = new THREE.Color().fromBufferAttribute(col, at[0] as number).getHexString();
      faces.push({ points, normal: normal.normalize(), colour });
    }
  }
  return faces;
}

/** What two triangles have in common, laid flat: one cut down by each side of the other. */
function shared(a: Face, b: Face): THREE.Vector3[] {
  let left = a.points;
  for (let i = 0; i < 3 && left.length; i++) {
    const [from, to] = [b.points[i], b.points[(i + 1) % 3]] as [THREE.Vector3, THREE.Vector3];
    const inward = b.normal.clone().cross(to.clone().sub(from));
    const side = (p: THREE.Vector3): number => p.clone().sub(from).dot(inward);
    const next: THREE.Vector3[] = [];
    left.forEach((p, n) => {
      const q = left[(n + 1) % left.length] as THREE.Vector3;
      const [sp, sq] = [side(p), side(q)];
      if (sp >= 0) next.push(p);
      if (sp > 0 !== sq > 0 && sp !== sq) next.push(p.clone().lerp(q, sp / (sp - sq)));
    });
    left = next;
  }
  return left;
}

/** Everywhere that two colours fight over the same spot, but for what's shut away inside something. */
export function fights(all: readonly THREE.BufferGeometry[], hiddenM = 0.02): Fight[] {
  const faces = facesOf(all);
  const by = new Map<string, Face[]>();
  for (const f of faces) {
    const n = f.normal;
    const far = (f.points[0] as THREE.Vector3).dot(n);
    // In with everything that faces the same way about as far out, and with the next ones over.
    for (const step of [0, 1]) {
      const key = `${[n.x, n.y, n.z].map((v) => Math.round(v * 200)).join()} ${String(Math.floor(far / 0.002 + step / 2))} ${String(step)}`;
      const there = by.get(key);
      if (there) there.push(f);
      else by.set(key, [f]);
    }
  }
  const mesh = all.map(
    (geo) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })),
  );
  const out: Fight[] = [];
  const seen = new Set<string>();
  for (const same of by.values())
    for (let i = 0; i < same.length; i++)
      for (let j = i + 1; j < same.length; j++) {
        const [a, b] = [same[i], same[j]] as [Face, Face];
        if (a.colour === b.colour || a.normal.dot(b.normal) < 0.9999) continue;
        const off = (b.points[0] as THREE.Vector3).clone().sub(a.points[0] as THREE.Vector3);
        if (Math.abs(off.dot(a.normal)) > NEAR_M) continue;
        const both = shared(a, b);
        if (both.length < 3) continue;
        const area = new THREE.Vector3();
        both.forEach((p, n) => {
          area.add(p.clone().cross(both[(n + 1) % both.length] as THREE.Vector3));
        });
        const size = Math.abs(area.dot(a.normal)) / 2;
        if (size < LEAST_M2) continue;
        const at = both
          .reduce((sum, p) => sum.add(p), new THREE.Vector3())
          .divideScalar(both.length);
        const key =
          at
            .toArray()
            .map((v) => v.toFixed(3))
            .join() + [a.colour, b.colour].sort().join();
        if (seen.has(key)) continue;
        seen.add(key);
        // With something right in front of it, nobody can see.
        const ray = new THREE.Raycaster(
          at.clone().addScaledVector(a.normal, 0.0006),
          a.normal,
          0,
          hiddenM,
        );
        if (ray.intersectObjects(mesh, false).length) continue;
        out.push({ at, normal: a.normal, colours: `${a.colour} ${b.colour}`, area: size });
      }
  return out.sort((a, b) => b.area - a.area);
}
