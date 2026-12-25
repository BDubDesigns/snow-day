import * as THREE from 'three';

export type V3 = readonly [number, number, number];

/** Where something is and how it's turned, in the player's own space: right, up, and back (−z is ahead). */
export interface Pose {
  p: THREE.Vector3;
  q: THREE.Quaternion;
}

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const smooth = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export const newPose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() });
export const copyPose = (a: Pose): Pose => ({ p: a.p.clone(), q: a.q.clone() });

export function blend(a: Pose, b: Pose, t: number): Pose {
  return { p: a.p.clone().lerp(b.p, t), q: a.q.clone().slerp(b.q, t) };
}

/** A hand: where its palm is, the way the fingers point, and the way the back of the hand faces. */
export function handPose(at: V3, fingers: V3, back: V3): Pose {
  const z = new THREE.Vector3(...fingers).negate().normalize();
  const x = new THREE.Vector3(...back).cross(z).normalize();
  const y = z.clone().cross(x);
  return {
    p: new THREE.Vector3(...at),
    q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)),
  };
}

/** The same pose for the other hand. */
export function mirrored(a: Pose): Pose {
  return {
    p: new THREE.Vector3(-a.p.x, a.p.y, a.p.z),
    q: new THREE.Quaternion(a.q.x, -a.q.y, -a.q.z, a.q.w),
  };
}

const RAD = Math.PI / 180;

/** A shovel: where its front edge is, then in degrees how far it points down, turns right, and leans. */
export function shovelPose(at: V3, down: number, turn: number, lean = 0): Pose {
  return {
    p: new THREE.Vector3(...at),
    q: new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-down * RAD, turn * RAD, lean * RAD, 'YXZ'),
    ),
  };
}

/** Tips a pose up or down with the player's view. */
export function tipped(a: Pose, angle: number): Pose {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle);
  return { p: a.p.clone().applyQuaternion(turn), q: turn.multiply(a.q) };
}

/** Plays through poses at set times on a smooth curve, so a swing has no corners in it. */
export function track(keys: readonly (readonly [number, Pose])[], t: number): Pose {
  const last = keys.length - 1;
  const first = keys[0] as readonly [number, Pose];
  if (t <= first[0]) return copyPose(first[1]);
  if (t >= (keys[last] as readonly [number, Pose])[0])
    return copyPose((keys[last] as readonly [number, Pose])[1]);
  let i = 0;
  while (t > (keys[i + 1] as readonly [number, Pose])[0]) i++;
  const [ta, a] = keys[i] as readonly [number, Pose];
  const [tb, b] = keys[i + 1] as readonly [number, Pose];
  const span = tb - ta;
  const u = (t - ta) / span;
  const slope = (k: number): THREE.Vector3 => {
    if (k <= 0 || k >= last) return new THREE.Vector3();
    const [t0, p0] = keys[k - 1] as readonly [number, Pose];
    const [t1, p1] = keys[k + 1] as readonly [number, Pose];
    return p1.p
      .clone()
      .sub(p0.p)
      .divideScalar(t1 - t0);
  };
  const m0 = slope(i).multiplyScalar(span);
  const m1 = slope(i + 1).multiplyScalar(span);
  const u2 = u * u;
  const u3 = u2 * u;
  const p = a.p
    .clone()
    .multiplyScalar(2 * u3 - 3 * u2 + 1)
    .addScaledVector(m0, u3 - 2 * u2 + u)
    .addScaledVector(b.p, -2 * u3 + 3 * u2)
    .addScaledVector(m1, u3 - u2);
  const ends = i === 0 || i === last - 1;
  return { p, q: a.q.clone().slerp(b.q, ends ? smooth(u) * 0.5 + u * 0.5 : u) };
}
