// The ends of the hedges, where you can look right along inside one if it isn't closed.
import { Rig } from './rig';
// The big house's trampoline weaves its mat on a canvas, and there isn't one here.
const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => pen }) } });
const as = process.argv[2] ?? 'now';
const short = new Rig(900, 506, 'phone', 'fresh', 'short');
short.put(-4.25, 9.79).face(-4.2, 0.7, 8).run(0.2).save(`hedge-${as}-street`);
short.put(-3.2, 9.6).face(-4.2, 0.8, 7.9).run(0.2).save(`hedge-${as}-corner`);
short.put(-4.6, -5.6).face(-4.2, 0.8, -4.2).run(0.2).save(`hedge-${as}-house`);
short.put(-2.9, 3).face(-4.2, 0.9, 1.5).run(0.2).save(`hedge-${as}-side`);
const big = new Rig(900, 506, 'phone', 'fresh', 'manor');
big.put(-1.6, 5.9).face(-4, 0.6, 5.9).run(0.2).save(`hedge-${as}-court`);
big.put(6, 1.0).face(6, 0.6, 3).run(0.2).save(`hedge-${as}-court2`);
