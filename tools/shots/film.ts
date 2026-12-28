// Pushing toward a walk that's been cleared but for a few scraps, to see that nothing spreads out ahead.
// node film.mjs <storm> <house> <picture name>
import { walkLegs } from '../../src/core/ground';
import { Rig } from './rig';

const [id, house, as] = [process.argv[2] ?? 'fresh', process.argv[3] ?? 'brick', process.argv[4]];
const r = new Rig(443, 828, 'phone', id, house);
const { snow, player: p } = r.state;
const leg = walkLegs(r.data.yard)[0] as { x: number; z: number; w: number; d: number };
const start = leg.z + leg.d / 2;
snow.amount.forEach((_, k) => {
  const [x, z] = [snow.xOf(k % snow.cols) - leg.x, start - snow.zOf(Math.floor(k / snow.cols))];
  if (Math.abs(x) > leg.w / 2 || z < 1 || z > leg.d) return;
  const lumpy = Math.sin(z * 9) * Math.sin(Math.abs(x) * 14 + z * 3);
  snow.amount[k] = 0.05 * Math.max(0, lumpy + (Math.abs(x) > 0.3 ? 0.4 : -0.55));
  snow.churn[k] = 0.8;
  snow.pack[k] = 0;
});
r.put(leg.x, start + 0.5)
  .run(0.05, { tool: true })
  .run(0.6, { tool: false });
r.look(0, -30).run(0.3).run(0.3, { main: true });
r.save(`film-${as ?? id}-0`);
r.run(1, { moveZ: 1 }).save(`film-${as ?? id}-1`);
r.run(0.5).save(`film-${as ?? id}-2`);
console.log(p.shove.wentM);
