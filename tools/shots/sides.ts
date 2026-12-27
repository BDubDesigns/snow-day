// The red shovel going along the edge of what's been cleared, so only part of the blade catches snow.
// node sides.mjs [left|right|even] [share of the blade] [shovel] [storm]
import type { StormId } from '../../src/data';
import { Rig } from './rig';

const [side = 'left', share = '0.3', tool = 'red', storm = 'fresh'] = process.argv.slice(2);
const id = tool === 'steel' ? 'steel' : 'red';
const r = new Rig(760, 460, 'phone', storm as StormId, 'single');
const { player: p, snow } = r.state;
p.shovel = id;
r.put(-1.4, 6).look(0, -46).run(0.4);
const w = r.data.tools.shovels[id].bladeW;
// Bare ground everywhere but on that side of the line.
const line = (Number(share) - 0.5) * w;
if (side !== 'even') {
  const way = side === 'left' ? 1 : -1;
  snow.wipe({ x: p.x + way * (line + 1), z: p.z, w: 2, d: 8 });
}
const full = r.data.tools.shovels[id].liftM3;
for (let i = 0; i < 14; i++) {
  r.run(0.12, { main: true, moveZ: 1 });
  if (i % 3 === 2) r.save(`sides-${side}-${String(i)}`);
  console.log(p.act.kind, (p.load / full).toFixed(2), p.lean.toFixed(2));
}
