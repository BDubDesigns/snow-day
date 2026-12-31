import * as THREE from 'three';

/**
 * A soft dark patch on the snow under something that moves, lying flat round its own middle. It goes along with
 * whatever it's under, so the sun's own shadows don't have to be drawn again for it. `soft` is how far in from its edge
 * it's as dark as it gets (1 is right at the edge), and `dark` how dark that is.
 */
export function softShade(
  w: number,
  d: number,
  soft: number,
  dark: number,
): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x1c2a48,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vOn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = uv * 2. - 1.;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vOn;')
      .replace(
        '#include <color_fragment>',
        `vec2 q = abs(vOn);
        diffuseColor.a *= ${dark.toFixed(2)} * smoothstep(1., ${soft.toFixed(2)}, q.x) * smoothstep(1., ${(1 - (1 - soft) * 0.45).toFixed(2)}, q.y);`,
      );
  };
  mat.customProgramCacheKey = () => `under${String(soft)}${String(dark)}`;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat);
  mesh.renderOrder = 1;
  return mesh;
}
