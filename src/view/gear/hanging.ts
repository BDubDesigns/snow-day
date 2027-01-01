import * as THREE from 'three';
import type { GameData, WareId } from '../../data';
import { blowerGeometry } from './blower';
import { brushGeometry } from './brush';
import { bunchGeometry } from './firecracker';
import { saltGeometry } from './salt';
import { shovelGeometry } from './shovel';
import { snowshoesGeometry } from './snowshoes';

/**
 * A tool turned to hang from the top of its handle, showing its front to the room, clean and dry. The snowblower stands on
 * its wheels, with its mouth to the room.
 */
export function hanging(
  id: WareId,
  data: GameData,
  made?: THREE.BufferGeometry,
): THREE.BufferGeometry {
  if (id === 'blower') return clean(standing(data));
  if (id === 'salt') return clean(saltGeometry());
  if (id === 'snowshoes') return clean(snowshoesGeometry());
  if (id === 'firecracker') return clean(bunchGeometry());
  const g = made?.clone() ?? (id === 'brush' ? brushGeometry(data) : shovelGeometry(id, data));
  // Both are built lying along +z with the handle rising, so find which way that handle runs.
  const p = g.getAttribute('position');
  let far = 0;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > p.getZ(far)) far = i;
  const rise = id === 'brush' ? 0 : Math.atan2(p.getY(far), p.getZ(far));
  g.rotateX(rise - Math.PI / 2);
  g.computeBoundingBox();
  const box = g.boundingBox as THREE.Box3;
  g.translate(-(box.min.x + box.max.x) / 2, 0, 0);
  return clean(g);
}

/** The middle of it over the middle of where it stands. */
function standing(data: GameData): THREE.BufferGeometry {
  const g = blowerGeometry(data).rotateY(Math.PI);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox as THREE.Box3;
  return g.translate(0, -min.y, -(min.z + max.z) / 2);
}

/** Off the shelf, with no snow stuck to it. */
function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const surface = g.getAttribute('aGear');
  for (let i = 0; i < surface.count; i++) surface.setY(i, -1);
  return g;
}
