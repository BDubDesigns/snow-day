import * as THREE from 'three';
import { atHouse } from '../../core/house';
import type { GameState } from '../../core/state';
import { placeOf, toTown, toYard } from '../../core/town';
import type { GameData, House } from '../../data';
import { glowPoints } from '../particles';
import type { Glow, Pieces } from '../propKit';
import { townFrame } from '../townView';
import { danceLights } from './danceLights';
import { Hens } from './hens';
import { mail } from './mail';
import { askSign, askSignAt } from './askSign';
import { gateLamp, shopSign, signAt } from './shopSign';

// What's changed in town for what they've done in Career: each of the gold jobs leaves something behind for good. One more of
// them is one more line in `MAKES`. Somewhere that isn't there simply has nothing to show for it yet.

const SHINE = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

/** Nobody's near enough to make any of it out past this (m). */
const SEEN_M = 75;
/** From how far off the music at the Grange can be heard (m). */
const HEARD_M = 42;

interface Left {
  group: THREE.Group;
  hens?: Hens;
  /** Something that stands in the snow, and so has to know how deep that is. */
  stands?: THREE.Object3D;
}

export class HelpedView {
  readonly group = new THREE.Group();
  readonly #data: GameData;
  readonly #prop: THREE.Material;
  readonly #made = new Map<House['id'], Left>();
  /** Whose gold jobs are done, by house. Null in Arcade, where everything's just as it's always been. */
  #on: readonly string[] | null = null;
  /** The Grange isn't always dancing: only once it's been cleared that day, and of an afternoon. */
  dancing = false;

  readonly #makes: Partial<Record<string, () => Left>> = {
    hens: () => {
      const hens = new Hens(atHouse(this.#data, 'hens'), this.#prop);
      return { group: hens.group, hens };
    },
    side: () => {
      const data = atHouse(this.#data, 'side');
      const group = new THREE.Group();
      const sign = new THREE.Mesh(shopSign().geometry(), this.#prop);
      const { x, z } = signAt(data);
      sign.position.set(x, 0.2, z);
      sign.rotation.y = -0.16;
      sign.castShadow = sign.receiveShadow = true;
      group.add(sign);
      const lamp = gateLamp(data);
      if (lamp) this.#lights(group, lamp.solid, lamp.lit, [lamp.glow]);
      return { group, stands: sign };
    },
    drive: () => {
      const sign = new THREE.Mesh(askSign().geometry(), this.#prop);
      const { x, z } = askSignAt(atHouse(this.#data, 'drive'));
      sign.position.set(x, 0, z);
      // Turned a little to whoever's looking at the house.
      sign.rotation.y = -0.16;
      sign.castShadow = sign.receiveShadow = true;
      const group = new THREE.Group();
      group.add(sign);
      return { group };
    },
    single: () => {
      const post = new THREE.Mesh(mail(atHouse(this.#data, 'single')).geometry(), this.#prop);
      post.castShadow = post.receiveShadow = true;
      const group = new THREE.Group();
      group.add(post);
      return { group };
    },
    grange: () => {
      const group = new THREE.Group();
      const { solid, lit, glows } = danceLights(atHouse(this.#data, 'grange'));
      this.#lights(group, solid, lit, glows);
      return { group };
    },
  };

  constructor(data: GameData, prop: THREE.Material) {
    this.#data = data;
    this.#prop = prop;
  }

  #lights(group: THREE.Group, solid: Pieces, lit: Pieces, glows: Glow[]): void {
    const wood = new THREE.Mesh(solid.geometry(), this.#prop);
    wood.receiveShadow = true;
    group.add(wood, new THREE.Mesh(lit.geometry(), SHINE), glowPoints(glows));
  }

  /** Everybody they've helped so far. Returns whether anything's there that wasn't, so the shadows are due. */
  set(on: readonly string[] | null): boolean {
    if (on === this.#on || (on && this.#on && on.join() === this.#on.join())) return false;
    const was = this.#on;
    this.#on = on;
    for (const { group } of this.#made.values()) group.removeFromParent();
    for (const house of on ?? []) {
      const left = this.#made.get(house) ?? this.#makes[house]?.();
      if (!left) continue;
      if (!this.#made.has(house)) {
        const frame = new THREE.Group();
        frame.matrixAutoUpdate = false;
        frame.matrix.copy(townFrame(placeOf(this.#data, house)));
        frame.add(left.group);
        this.#made.set(house, { ...left, group: frame });
      }
      this.group.add((this.#made.get(house) as Left).group);
    }
    return was !== null || on !== null;
  }

  /** One more, right now, while they're there to see it. */
  help(house: string): boolean {
    if (!this.#on || this.#on.includes(house)) return false;
    const due = this.set([...this.#on, house]);
    this.#made.get(house)?.hens?.letOut();
    return due;
  }

  /** Whether nobody's got a fire going there. The stove's out till somebody gets to the woodshed. */
  cold = (house: string): boolean =>
    this.#on !== null && house === 'shed' && !this.#on.includes(house);

  /** How loud the music at the Grange is from here (0 to 1). */
  music = 0;

  /** How many hens have complained since this was last asked. */
  clucked(): number {
    return this.#made.get('hens')?.hens?.clucked() ?? 0;
  }

  update(state: GameState, dt: number): void {
    this.music = 0;
    if (!this.#on?.length) return;
    const { player, town } = state;
    for (const house of this.#on) {
      const left = this.#made.get(house);
      if (!left) continue;
      const mine = !town || town.house === house;
      const at = mine ? player : toYard(placeOf(this.#data, house), toTown(town.place, player));
      const away = Math.hypot(at.x, at.z);
      left.group.visible = away < SEEN_M;
      if (!left.group.visible) continue;
      const snow = mine ? state.snow : town.kept.get(house)?.snow;
      const heightAt = (x: number, z: number): number => snow?.heightAt(x, z) ?? 0.2;
      left.hens?.update(dt, { heightAt, player: at });
      if (left.stands) {
        const { x, z } = left.stands.position;
        // Pushed down into it, and dug out again whenever it's been snowed on.
        left.stands.position.y = Math.max(0, heightAt(x, z) - 0.16);
      }
      if (house === 'grange' && this.dancing) {
        const { house: hall } = atHouse(this.#data, house).yard.boxes;
        const far = Math.hypot(at.x - hall.x, at.z - (hall.z + hall.d / 2));
        this.music = Math.max(0, 1 - far / HEARD_M) ** 1.6;
      }
    }
  }
}
