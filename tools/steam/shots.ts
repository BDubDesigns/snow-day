import { standing } from '../../src/core/drive';
import { lotAt, toTown, toYard } from '../../src/core/town';
import type { ToolId } from '../../src/data';
import { clearWalk } from '../../tests/walker';
import type { Actor, Scene } from './stage';

export interface Shot {
  id: string;
  kind: 'picture' | 'clip';
  /** In px, where it isn't the usual. */
  size?: [w: number, h: number];
  scene: Scene;
  play: (s: Actor) => void;
}

const PACE = { turnS: 0.55, thinkS: 0.3, slopM: 0.05 };

/** Gets a tool out, the way they would: one after another till it comes up. */
const take = (s: Actor, id: ToolId): void => {
  const p = s.state.player;
  const has = (): boolean =>
    id === 'brush'
      ? p.brush
      : id === 'salt'
        ? p.salting
        : !p.brush && !p.salting && p.shovel === id;
  for (let i = 0; i < 9 && !has(); i++) s.tap('tool').run(0.3);
};
const look = (s: Actor, x: number, y: number, z: number, seconds = 0.5): Actor =>
  s.turn(...s.toward(x, y, z), seconds);

/** Where a spot on somewhere in town's own ground is, in the metres of the yard they're in. */
const spotAt = (s: Actor, mark: string, x: number, z: number): { x: number; z: number } => {
  const lot = s.at.town.landmarks.find((m) => m.id === mark);
  if (!lot || !s.state.town) throw new Error(`No ${mark}`);
  return toYard(s.state.town.place, toTown(lotAt(s.at.town, lot), { x, z }));
};

/** Stands them somewhere in town, looking at something there. */
const standAt = (
  s: Actor,
  mark: string,
  [x, z]: [number, number],
  [tx, ty, tz]: [number, number, number],
): void => {
  const at = spotAt(s, mark, x, z);
  s.put(at.x, at.z);
  const to = spotAt(s, mark, tx, tz);
  look(s, to.x, ty, to.z, 0.1);
};

/** Gets a shovelful from right in front of them, and holds on to it. */
const fill = (s: Actor): void => {
  const p = s.state.player;
  s.turn(0, -48, 0.4).run(1 / 60, { main: true });
  for (let i = 0; i < 170 && p.act.kind === 'dig'; i++)
    s.run(1 / 60, { moveZ: p.scoop.arm > 0.55 ? 0.8 : 0 });
  s.run(0.12, { moveZ: 0 });
};

/** One shovelful: into the snow, up, round, and away. `to` is which way it's thrown (degrees), and how far up. */
const scoop = (s: Actor, at: [number, number], to: [number, number], restS = 0.45): void => {
  const p = s.state.player;
  s.turn(...at, 0.45).run(1 / 60, { main: true });
  for (let i = 0; i < 170 && p.act.kind === 'dig'; i++)
    s.run(1 / 60, { moveZ: p.scoop.arm > 0.55 ? 0.8 : 0 });
  s.run(0.12, { moveZ: 0 })
    .turn(...to, 0.6)
    .run(0.08)
    .run(restS, { main: false });
};

/** Lines up on a spot and pushes till it's gone this far (m), or won't go any more. */
const push = (s: Actor, x: number, z: number, yaw: number, pitch: number, metres: number): void => {
  const p = s.state.player;
  s.turn(yaw, pitch, 0.4).walkTo(x, z).run(0.3, { main: true });
  const from = { x: p.x, z: p.z };
  for (let i = 0; i < 480 && !p.shove.stuck && Math.hypot(p.x - from.x, p.z - from.z) < metres; i++)
    s.run(1 / 60, { moveZ: 1 });
};

const ICY: Shot['scene'] = {
  storm: 'fresh',
  house: 'short',
  hour: 'midday',
  icy: true,
  tools: ['steel'],
};

/** The way in to the loop, with the big blower on the truck. */
const DRIFT: Shot['scene'] = {
  storm: 'fresh',
  house: 'drive',
  hour: 'afternoon',
  rides: ['truck', 'car'],
  unplowed: 'loop',
  front: 'thrower',
  route: 'drift',
  readyS: 10,
};
const DRIFT_X = 338.9;

/** Two chops at the ice, and the pieces up onto the shovel. On camera for this long (s). */
const pry = (s: Actor, onS: number): void => {
  const { patch } = s.data.ice;
  const { player: p } = s.state;
  s.unseen(() => clearWalk(s, PACE, 60));
  s.run(0.4, { main: false });
  s.unseen(() => s.turn(0, -40, 0.3).walkTo(patch.x + 0.1, patch.z + 1.95));
  look(s, patch.x, 0, patch.z + 0.75, 0.3).run(0.3);
  if (onS) s.roll(onS);
  s.run(0.62, { second: true }).run(0.62, { second: true }).run(0.15, { second: false });
  look(s, patch.x, 0, patch.z + 0.5, 0.25).run(1 / 60, { main: true });
  for (let i = 0; i < 260 && p.act.kind === 'dig'; i++) s.run(1 / 60, { moveZ: 0.6 });
  s.run(0.5, { moveZ: 0 });
};

export const SHOTS: Shot[] = [
  {
    id: 'p1-walk',
    kind: 'picture',
    scene: { storm: 'fresh', house: 'single', hour: 'morning' },
    play: (s) => {
      s.unseen(() => clearWalk(s, PACE, 400));
      s.run(0.6, { main: false }).walkTo(-1.35, 8.35);
      s.turn(1, -17, 0.4).run(0.6).snap('p1-walk-a');
      s.walkTo(-1.7, 7.6).turn(6, -19, 0.4).run(0.6).snap('p1-walk-b');
    },
  },
  {
    id: 'p2-pusher',
    kind: 'picture',
    scene: { storm: 'fresh', house: 'drive', hour: 'afternoon', tools: ['red', 'pusher'] },
    play: (s) => {
      take(s, 'pusher');
      s.unseen(() => {
        for (const z of [6.7, 5.8, 4.9]) {
          push(s, 8.7, z, -90, -36, 2.7);
          s.run(0.4, { main: false, moveZ: 0 });
        }
      });
      push(s, 8.7, 4, -88, -29, 1.5);
      s.snap('p2-pusher-a');
      s.turn(-72, -23, 0.45, { main: true, moveZ: 0.6 }).snap('p2-pusher-b');
    },
  },
  {
    id: 'p3-car',
    kind: 'picture',
    scene: { storm: 'fresh', house: 'drive', hour: 'afternoon', tools: ['red', 'pusher', 'brush'] },
    play: (s) => {
      take(s, 'brush');
      const { shape } = s.state.car;
      const x = shape.x - shape.halfW - s.data.car.standoffM;
      // The windows and the front half, with the rest still buried.
      s.unseen(() => {
        for (const [z, yaw, top, low] of [
          [-0.9, 88, 12, -44],
          [-0.35, 86, 12, -42],
          [0.25, 92, 10, -44],
          [0.8, 88, -4, -46],
          [1.3, 84, -12, -50],
        ] as const) {
          s.walkTo(x, shape.z + z, 1, 2).turn(yaw, top, 0.2, { main: false });
          s.turn(yaw + 8, low, 1.1, { main: true }).run(0.1, { main: false });
        }
      });
      s.run(0.6, { main: false }).walkTo(shape.x - 1.95, shape.z + 1.35);
      s.turn(...s.toward(shape.x - 0.1, 1.15, shape.z - 0.1), 0.3).run(0.3, { main: true });
      s.turn(...s.toward(shape.x - 0.3, 0.9, shape.z + 0.45), 0.35).snap('p3-car-a');
      s.run(0.4, { main: false }).walkTo(shape.x - 1.7, shape.z + 3);
      look(s, shape.x + 0.1, 0.7, shape.z - 0.4, 0.4)
        .run(0.4)
        .snap('p3-car-b');
    },
  },
  {
    id: 'p4-plow',
    kind: 'picture',
    scene: {
      storm: 'fresh',
      house: 'hall',
      hour: 'morning',
      rides: ['truck'],
      unplowed: true,
      readyS: 25,
    },
    play: (s) => {
      s.state.motor = { ...standing({ x: 2.6, z: 62 }, 0, 'truck'), on: true };
      s.drive(0.8, {}).drive(0.05, { blade: true }).drive(4.6, { gas: 1 }, { x: 2.6 });
      s.drive(1.6, { gas: 1 }, { x: 2.6 }, { yaw: 142, pitch: -7 }).snap('p4-plow-a');
      s.drive(1.2, { gas: 1 }, { x: 2.6 }, { yaw: 108, pitch: -8 }).snap('p4-plow-b');
      s.drive(1.4, { gas: 1 }, { x: 2.6 }, { yaw: 160, pitch: -5 }).snap('p4-plow-c');
    },
  },
  {
    id: 'p5-drift',
    kind: 'picture',
    scene: DRIFT,
    play: (s) => {
      const road = { x: DRIFT_X };
      s.unseen(() => s.drive(14, { gas: 1 }, road, { yaw: 0, pitch: -11 }));
      s.drive(1.2, { gas: 1 }, road, { yaw: 9, pitch: -12 }).snap('p5-drift-a');
      s.drive(0.8, { gas: 1 }, road, { yaw: 30, pitch: -13 }).snap('p5-drift-b');
    },
  },
  {
    id: 'p6-sale',
    kind: 'picture',
    scene: { storm: 'fresh', house: 'single', hour: 'morning', readyS: 3 },
    play: (s) => {
      const { x, z } = s.data.vehicles.truck.stands;
      standAt(s, 'store', [x - 6.6, z + 2], [x - 0.6, 0.55, z]);
      s.run(0.4).snap('p6-sale-a');
      standAt(s, 'store', [x - 6, z + 2.9], [x - 0.8, 0.45, z]);
      s.run(0.4).snap('p6-sale-b');
    },
  },
  {
    id: 'p7-hall',
    kind: 'picture',
    scene: { storm: 'fresh', house: 'hall', hour: 'evening' },
    play: (s) => {
      s.unseen(() => clearWalk(s, PACE, 190));
      s.run(0.5, { main: false }).walkTo(-0.8, 5.2);
      s.turn(4, -11, 0.4).run(0.5).snap('p7-hall-a');
      s.walkTo(-0.9, 6.6).turn(-4, -14, 0.4).run(0.5).snap('p7-hall-b');
      s.walkTo(-0.6, 3.6).turn(9, -6, 0.4).run(0.5).snap('p7-hall-c');
    },
  },
  {
    id: 'p8-toss',
    kind: 'picture',
    scene: { storm: 'fresh', house: 'ring', hour: 'midday' },
    play: (s) => {
      const p = s.state.player;
      s.unseen(() => clearWalk(s, PACE, 40));
      s.run(0.5, { main: false }).walkTo(-0.2, p.z + 0.3);
      fill(s);
      s.turn(56, -9, 0.6).run(0.2).snap('p8-toss-0').run(0.12, { main: false });
      for (const n of [1, 2, 3, 4]) s.run(0.09).snap(`p8-toss-${String(n)}`);
    },
  },
  {
    id: 'p9-blower',
    kind: 'picture',
    scene: { storm: 'deep', house: 'drive', hour: 'afternoon', tools: ['red', 'blower'] },
    play: (s) => {
      take(s, 'blower');
      s.put(5.6, 8.4).turn(0, -20, 0.2).run(0.6);
      s.run(3, { main: true }).snap('p9-blower-a');
      s.turn(-12, -12, 0.5, { main: true }).run(0.6).snap('p9-blower-b');
    },
  },
  {
    id: 'p10-ice',
    kind: 'picture',
    scene: ICY,
    play: (s) => {
      pry(s, 0);
      s.snap('p10-ice');
    },
  },
  {
    // The picture under the name, everywhere the name goes.
    id: 'a1-art',
    kind: 'picture',
    size: [3840, 2160],
    scene: { storm: 'fresh', house: 'single', hour: 'morning' },
    play: (s) => {
      s.unseen(() => clearWalk(s, PACE, 60));
      s.run(0.5, { main: false });
      s.unseen(() => s.walkTo(-3.6, 8.2));
      fill(s);
      s.turn(24, -9, 0.6).run(0.4).snap('a1-art-a');
      s.turn(14, -6, 0.6).run(0.4).snap('a1-art-b');
    },
  },
  {
    // Taller than it's wide, with sky at the top for the name.
    id: 'a2-tall',
    kind: 'picture',
    size: [1500, 2250],
    scene: { storm: 'fresh', house: 'single', hour: 'morning' },
    play: (s) => {
      s.unseen(() => clearWalk(s, PACE, 60));
      s.run(0.5, { main: false });
      s.unseen(() => s.walkTo(-3.2, 8.4));
      fill(s);
      s.turn(20, 0, 0.6).run(0.4).snap('a2-tall-a');
      s.turn(26, -5, 0.6).run(0.4).snap('a2-tall-b');
    },
  },
  {
    // Across the top of their library page. What matters is in the middle.
    id: 'a3-hero',
    kind: 'picture',
    size: [3840, 1240],
    scene: { storm: 'fresh', house: 'single', hour: 'morning' },
    play: (s) => {
      s.unseen(() => clearWalk(s, PACE, 60));
      s.run(0.5, { main: false });
      s.unseen(() => s.walkTo(-3.4, 8.3));
      fill(s);
      s.turn(20, -11, 0.6).run(0.4).snap('a3-hero');
    },
  },
  // What the trailer's cut from, in order.
  {
    id: 'c1-first-scoop',
    kind: 'clip',
    scene: { storm: 'fresh', house: 'single', hour: 'morning' },
    play: (s) => {
      s.put(-1.4, 8.55).turn(0, -9, 0.1).run(0.5);
      s.roll().run(0.7);
      scoop(s, [0, -50], [62, -20], 0.9);
      s.run(0.6).cut();
    },
  },
  {
    id: 'c2-clean-walk',
    kind: 'clip',
    scene: { storm: 'fresh', house: 'single', hour: 'morning' },
    play: (s) => {
      const p = s.state.player;
      s.unseen(() => clearWalk(s, PACE, 88));
      s.run(0.5, { main: false });
      s.unseen(() => s.turn(0, -40, 0.2).walkTo(-1.4, p.z + 0.5));
      s.roll();
      scoop(s, [-4, -48], [-66, -22], 0.5);
      s.turn(0, -16, 0.7, { moveZ: -0.7 }).run(1.6, { moveZ: -0.7 }).cut();
    },
  },
  {
    id: 'c3-pusher',
    kind: 'clip',
    scene: { storm: 'fresh', house: 'drive', hour: 'afternoon', tools: ['red', 'pusher'] },
    play: (s) => {
      take(s, 'pusher');
      s.unseen(() => {
        for (const z of [6.7, 5.85]) {
          push(s, 8.7, z, -90, -36, 3.2);
          s.run(0.4, { main: false, moveZ: 0 });
        }
      });
      s.unseen(() => s.turn(-90, -33, 0.3).walkTo(8.75, 5));
      s.run(0.5).roll(4.2);
      push(s, 8.75, 5, -90, -33, 3.3);
      s.run(0.6, { main: false, moveZ: 0 }).cut();
    },
  },
  {
    id: 'c4-stuck',
    kind: 'clip',
    scene: { storm: 'deep', house: 'drive', hour: 'afternoon', tools: ['red', 'pusher'] },
    play: (s) => {
      take(s, 'pusher');
      s.put(6, 8.6).turn(0, -26, 0.1).run(0.5);
      s.unseen(() => push(s, 6, 8.6, 0, -26, 0.5));
      s.roll(4.1);
      push(s, 6, s.state.player.z, 0, -24, 7);
      s.run(1, { moveZ: 1 }).run(0.5, { main: false, moveZ: 0 }).cut();
    },
  },
  {
    id: 'c5-brush',
    kind: 'clip',
    scene: { storm: 'fresh', house: 'drive', hour: 'afternoon', tools: ['red', 'pusher', 'brush'] },
    play: (s) => {
      take(s, 'brush');
      const { shape } = s.state.car;
      const x = shape.x - shape.halfW - s.data.car.standoffM - 0.05;
      s.unseen(() => s.walkTo(x, shape.z - 0.3).turn(80, 8, 0.2));
      s.run(0.4).roll(4.9);
      // Roof, windows and hood, a pull at a time.
      for (const [z, yaw, top, low] of [
        [-0.35, 86, 10, -40],
        [0.3, 92, 8, -42],
        [1.05, 84, -14, -48],
        [1.6, 78, -16, -50],
      ] as const) {
        s.walkTo(x, shape.z + z, 1, 1.2).turn(yaw, top, 0.22, { main: false });
        s.turn(yaw + 6, low, 0.75, { main: true });
      }
      s.run(0.4, { main: false }).cut();
    },
  },
  {
    id: 'c6-ice',
    kind: 'clip',
    scene: ICY,
    play: (s) => {
      pry(s, 5.6);
      s.turn(66, -20, 0.6).run(0.7, { main: false }).cut();
    },
  },
  {
    id: 'c7-snowball',
    kind: 'clip',
    scene: { storm: 'fresh', house: 'ring', hour: 'midday', tools: ['red', 'hands'] },
    play: (s) => {
      take(s, 'hands');
      const { snowman: man } = s.data.yard;
      if (!man) return;
      const { head } = s.data.snowman.kinds[man.kind];
      s.put(man.x - 1.6, man.z + 4.6);
      look(s, man.x, head.y - 0.4, man.z, 0.1).run(0.4);
      s.tap('main').run(0.8);
      s.roll().run(0.5);
      look(s, man.x, head.y - 0.1, man.z, 0.4);
      s.run(1.35, { main: true }).run(1.7, { main: false }).cut();
    },
  },
  {
    id: 'c8-blower',
    kind: 'clip',
    scene: { storm: 'deep', house: 'drive', hour: 'afternoon', tools: ['red', 'blower'] },
    play: (s) => {
      take(s, 'blower');
      s.put(5.6, 8.6).turn(0, -20, 0.1).run(0.6);
      s.unseen(() => s.run(0.8, { main: true }));
      s.run(0.6).roll().run(1.6).turn(10, -13, 1.4).cut();
      s.run(0.1, { main: false });
    },
  },
  {
    id: 'c9-sign',
    kind: 'clip',
    scene: { storm: 'fresh', house: 'single', hour: 'midday' },
    play: (s) => {
      s.unseen(() => clearWalk(s, PACE, 400));
      s.run(1, { main: false });
      s.unseen(() => s.walkTo(-1.4, 7.8).turn(0, -12, 0.3));
      s.run(0.3).run(0.05, { board: true }).run(0.35, { board: false });
      s.roll()
        .run(0.7)
        .run(s.data.jobs[0].signS + 0.9, { main: true })
        .run(0.8, { main: false })
        .cut();
    },
  },
  {
    id: 'c10-for-sale',
    kind: 'clip',
    scene: { storm: 'fresh', house: 'single', hour: 'morning', readyS: 3 },
    play: (s) => {
      const { x, z } = s.data.vehicles.truck.stands;
      standAt(s, 'store', [x - 8.6, z + 2.6], [x - 1, 0.8, z]);
      const near = s.toward(
        ...((q) => [q.x, 0.75, q.z] as const)(spotAt(s, 'store', x - 2.7, z + 0.2)),
      );
      s.run(0.3)
        .roll()
        .turn(...near, 2.2, { moveZ: 0.62 })
        .run(0.8, { moveZ: 0 })
        .cut();
    },
  },
  {
    id: 'c11-drive',
    kind: 'clip',
    scene: { storm: 'powder', house: 'hall', hour: 'midday', rides: ['truck'], readyS: 20 },
    play: (s) => {
      s.state.motor = { ...standing({ x: 1.6, z: 84 }, 0, 'truck'), on: true };
      s.drive(4.1, { gas: 1 }, { x: 1.6 }).roll().drive(0.8, { gas: 1 }, { x: 1.6 });
      s.drive(1.5, { gas: 0.8, slide: true, moveX: 1 }).drive(1, { gas: 1 }).cut();
    },
  },
  {
    id: 'c12-plow',
    kind: 'clip',
    scene: {
      storm: 'fresh',
      house: 'hall',
      hour: 'morning',
      rides: ['truck'],
      unplowed: true,
      readyS: 25,
    },
    play: (s) => {
      s.state.motor = { ...standing({ x: 2.6, z: 72 }, 0, 'truck'), on: true };
      s.drive(0.8, {}).drive(0.05, { blade: true }).drive(3, { gas: 1 }, { x: 2.6 });
      s.drive(1.6, { gas: 1 }, { x: 2.6 }, { yaw: 150, pitch: -7 });
      s.roll().drive(2.6, { gas: 1 }, { x: 2.6 }, { yaw: 146, pitch: -7 });
      s.drive(2.8, { gas: 1 }, { x: 2.6 }, { yaw: 100, pitch: -9 }).cut();
    },
  },
  {
    id: 'c13-drift',
    kind: 'clip',
    scene: DRIFT,
    play: (s) => {
      const road = { x: DRIFT_X };
      s.unseen(() => s.drive(11, { gas: 1 }, road, { yaw: 0, pitch: -11 }));
      s.drive(0.8, { gas: 1 }, road, { yaw: 2, pitch: -11 }).roll();
      s.drive(1.2, { gas: 1 }, road, { yaw: 6, pitch: -11 });
      s.drive(2.1, { gas: 1 }, road, { yaw: 24, pitch: -12 }).cut();
    },
  },
  {
    id: 'c14-end',
    kind: 'clip',
    scene: { storm: 'fresh', house: 'single', hour: 'evening' },
    play: (s) => {
      s.unseen(() => clearWalk(s, PACE, 400));
      s.run(0.6, { main: false });
      s.unseen(() => s.walkTo(-1.4, 8.4).turn(0, -7, 0.4));
      s.run(0.6).roll().run(3.8).cut();
    },
  },
];
