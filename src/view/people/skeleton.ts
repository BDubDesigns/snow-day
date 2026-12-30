import * as THREE from 'three';
import people from '../../assets/people.json';

interface Clip {
  /** When each pose is (s). The last is the first again, so it goes round and round. */
  keys: readonly number[];
  /** How every bone's turned in each, four numbers to a bone. */
  turns: readonly (readonly number[])[];
}

const CLIPS: Readonly<Record<'idle' | 'hit', Clip>> = people.clips;

const DOWN = new THREE.Vector3(0, -1, 0);

/**
 * One person's own bones. At rest they stand with their arms straight out, 1.8 m tall, facing +z. Each frame starts
 * from a clip, and then single bones are turned from there.
 */
export class Skeleton {
  readonly bones: THREE.Bone[];
  readonly #ids = new Map<string, number>();
  /** Where the hips rest. */
  readonly #hips: THREE.Vector3;
  readonly #q = new THREE.Quaternion();
  readonly #above = new THREE.Quaternion();
  readonly #v = new THREE.Vector3();
  /** Which way is the inside of the arm, in each bone of it. At rest, arms out, that's down. */
  readonly #palms = new Map<string, THREE.Vector3>();

  constructor() {
    this.bones = people.bones.map(({ name, at, turn }, i) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.fromArray(at);
      bone.quaternion.fromArray(turn);
      this.#ids.set(name, i);
      return bone;
    });
    people.bones.forEach(({ parent }, i) => {
      if (parent >= 0) this.bones[parent]?.add(this.bones[i] as THREE.Bone);
    });
    this.#hips = this.bone('pelvis').position.clone();
    this.root.updateMatrixWorld(true);
    for (const bone of this.bones)
      if (/^(lowerarm|hand)/.test(bone.name)) {
        const back = this.#facing(bone, new THREE.Quaternion()).invert();
        this.#palms.set(bone.name, DOWN.clone().applyQuaternion(back));
      }
  }

  get root(): THREE.Bone {
    return this.bones[0] as THREE.Bone;
  }

  id(name: string): number {
    const id = this.#ids.get(name);
    if (id === undefined) throw new Error(`There is no bone called ${name}`);
    return id;
  }

  bone(name: string): THREE.Bone {
    return this.bones[this.id(name)] as THREE.Bone;
  }

  /** Where every joint is right now, before anybody's moved them. For building a body round them. */
  joints(): Map<string, THREE.Vector3> {
    return new Map(this.bones.map((b) => [b.name, b.getWorldPosition(new THREE.Vector3())]));
  }

  /** Takes up a clip, this far into it (s), as much as `share` says over whatever they were doing. */
  pose(name: keyof typeof CLIPS, s: number, share = 1): void {
    const { keys, turns } = CLIPS[name];
    const at = s % (keys.at(-1) as number);
    const next = Math.max(
      1,
      keys.findIndex((k) => k > at),
    );
    const [a, b] = [keys[next - 1] as number, keys[next] as number];
    const t = (at - a) / (b - a);
    const [from, to] = [turns[next - 1] as readonly number[], turns[next] as readonly number[]];
    const other = this.#above;
    this.bones.forEach((bone, i) => {
      this.#q.fromArray(from, i * 4).slerp(other.fromArray(to, i * 4), t);
      if (share < 1) bone.quaternion.slerp(this.#q, share);
      else bone.quaternion.copy(this.#q);
    });
  }

  /** Turns a bone about one of the whole body's own ways, whatever the bones above it are doing. */
  turn(name: string, way: THREE.Vector3, rad: number): this {
    const bone = this.bone(name);
    const above = this.#above.identity();
    for (let b = bone.parent; b instanceof THREE.Bone; b = b.parent)
      above.premultiply(b.quaternion);
    // By that much in the body's own space, put in the terms of the bone it hangs from.
    this.#v.copy(way).applyQuaternion(this.#q.copy(above).invert());
    bone.quaternion.premultiply(this.#q.setFromAxisAngle(this.#v, rad));
    return this;
  }

  /** Which way a bone's turned as a whole, out from under everything above it. */
  #facing(bone: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion {
    out.identity();
    for (let b: THREE.Object3D | null = bone; b instanceof THREE.Bone; b = b.parent)
      out.premultiply(b.quaternion);
    return out;
  }

  /**
   * Points a bone some way, as much as `share` says. `palm` turns it over too, so the inside of the hand on the end
   * of it faces that way.
   */
  aim(name: string, next: string, way: THREE.Vector3, share: number, palm?: THREE.Vector3): this {
    const bone = this.bone(name);
    const now = this.#facing(bone, new THREE.Quaternion());
    const to = way.clone().normalize();
    const along = this.bone(next).position.clone().normalize().applyQuaternion(now);
    const all = now.clone().premultiply(this.#q.setFromUnitVectors(along, to));
    if (palm) {
      const inside = (this.#palms.get(name) ?? DOWN).clone().applyQuaternion(all);
      const flat = (v: THREE.Vector3): THREE.Vector3 => v.projectOnPlane(to).normalize();
      const [from, want] = [flat(inside), flat(palm.clone())];
      const turn = Math.atan2(from.clone().cross(want).dot(to), from.dot(want));
      all.premultiply(this.#q.setFromAxisAngle(to, turn));
    }
    const above = bone.parent ? this.#facing(bone.parent, this.#above) : this.#above.identity();
    bone.quaternion.slerp(all.premultiply(above.invert()), share);
    return this;
  }

  /** Puts the hips this far across, up or along from where they rest (m), and everything with them. */
  shift(by: THREE.Vector3): void {
    this.#v.copy(by).applyQuaternion(this.#q.copy(this.root.quaternion).invert());
    this.bone('pelvis').position.copy(this.#hips).add(this.#v);
  }
}
