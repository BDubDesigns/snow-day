import * as THREE from 'three';

const FONT = 'Fredoka, sans-serif';

/** Something flat with words painted on it. Null where there's no page to make a canvas on. */
function painted(
  w: number,
  h: number,
  pxPerM: number,
  paint: (ink: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.Mesh | null {
  const canvas = (globalThis as { document?: Document }).document?.createElement('canvas');
  const ink = canvas?.getContext('2d');
  if (!canvas || !ink) return null;
  canvas.width = Math.round(w * pxPerM);
  canvas.height = Math.round(h * pxPerM);
  paint(ink, canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const face = new THREE.MeshStandardMaterial({ map, roughness: 0.8 });
  const edge = new THREE.MeshStandardMaterial({ color: 0x3a281a, roughness: 0.8 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), [
    edge,
    edge,
    edge,
    edge,
    face,
    edge,
  ]);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** The biggest letters that fit the room there is. */
function fit(
  ink: CanvasRenderingContext2D,
  text: string,
  weight: number,
  px: number,
  room: number,
): void {
  ink.font = `${String(weight)} ${String(px)}px ${FONT}`;
  const wide = ink.measureText(text).width;
  if (wide > room)
    ink.font = `${String(weight)} ${String(Math.floor((px * room) / wide))}px ${FONT}`;
}

/** The price tag that hangs by a tool: what it is, and what it costs. */
export const tag = (what: string, price: string): THREE.Mesh | null =>
  painted(0.36, 0.22, 900, (ink, w, h) => {
    ink.fillStyle = '#efe4c8';
    ink.fillRect(0, 0, w, h);
    ink.strokeStyle = '#a3372b';
    ink.lineWidth = 5;
    ink.strokeRect(9, 9, w - 18, h - 18);
    ink.fillStyle = '#17335c';
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    fit(ink, what, 600, 54, w - 44);
    ink.fillText(what, w / 2, h * 0.28);
    fit(ink, price, 600, 108, w - 44);
    ink.fillText(price, w / 2, h * 0.67);
  });

/** The store's own name, painted on a long board. */
export const sign = (name: string): THREE.Mesh | null =>
  painted(2.5, 0.36, 420, (ink, w, h) => {
    ink.fillStyle = '#22392f';
    ink.fillRect(0, 0, w, h);
    ink.strokeStyle = '#d9b566';
    ink.lineWidth = 4;
    ink.strokeRect(12, 12, w - 24, h - 24);
    ink.fillStyle = '#f0e3c2';
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    fit(ink, name, 600, 100, w - 90);
    ink.fillText(name, w / 2, h * 0.54);
  });
