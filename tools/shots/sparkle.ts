// Sparkle from a few places a small step apart, looking the same way.
import { Rig } from './rig';

const r = new Rig(912, 411, 'phone', process.argv[2] ?? 'fresh', 'single');
r.put(-4, 6.5).look(-50, -24).run(0.3);
for (let i = 0; i < 6; i++) {
  r.save(`sparkle-${String(i)}`);
  r.put(-4 - (i + 1) * 0.04, 6.5).run(1 / 60);
}
