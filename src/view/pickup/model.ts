import * as THREE from 'three';
import type { Vehicle } from '../../data';
import { Shell } from '../car/body';
import { wheel } from '../car/parts';
import type { Model } from '../rideView';
import { pickupBody } from './body';
import { pickupGlass, pickupMaterial } from './paint';
import { saleSigns } from './sign';

/** The whole pickup, ready to be put on its wheels. */
export function pickupModel(
  vehicle: Vehicle,
  noise: THREE.Texture,
  brake: THREE.IUniform<number>,
): Model {
  const { solid, glass, plan } = pickupBody(vehicle);
  const { r, w, inM } = vehicle.body.tyre;
  return {
    solid,
    glass,
    skin: pickupMaterial(vehicle, noise, brake),
    panes: pickupGlass(noise),
    wheels: plan.axles.flatMap((z) =>
      [1, -1].map((side) => {
        const at: [number, number, number] = [side * (plan.hw - inM - w / 2), r, z];
        const shell = new Shell();
        wheel(shell, r, w, at, side);
        return { geo: shell.geometry(), at };
      }),
    ),
    tyreM: r,
    halfW: plan.hw,
    halfD: plan.hd,
    sign: saleSigns(vehicle),
  };
}
