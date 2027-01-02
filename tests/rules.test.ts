import { describe, expect, it } from 'vitest';
import { inHand } from '../src/core/belt';
import { buttonsFor } from '../src/core/buttons';
import type { Box } from '../src/data';
import { walkLegs } from '../src/core/ground';
import { jobAreas, progress } from '../src/core/job';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { data, must, Script } from './play';
import { clearWalk } from './walker';

const man = must(data.yard.snowman);
const shape = data.snowman.kinds[man.kind];
const down = -0.75;

/** Someone standing in open snow with a shovel in hand. */
const shoveller = (id: 'red' | 'steel'): Script => new Script().give(id).put(1.5, 3, 0, down);
const bare = (): Script => new Script().give(null);

/** Holds the button until the blade is up off the ground. */
function fill(s: Script, walk = 0): Script {
  s.run(1 / 60, { main: true, moveZ: walk });
  for (let i = 0; i < 400 && s.state.player.act.kind !== 'none'; i++) s.run(1 / 60);
  return s.run(1 / 60, { moveZ: 0 });
}

describe('shoveling with one button', () => {
  it('starts with the little red shovel in hand and no others about', () => {
    const { state } = new Script();
    expect(state.player.shovel).toBe('red');
    expect(state.shovels.filter((v) => !v.held)).toHaveLength(0);
  });

  it('hold to fill, keep holding to aim, let go to throw it there', () => {
    const s = shoveller('red');
    const total = s.state.snow.total();
    fill(s);
    const { load } = s.state.player;
    expect(load).toBeGreaterThan(data.tools.shovels.red.liftM3 * 0.75);
    expect(buttonsFor(s.state, data).main.label).toBe('Let go');
    // However long they hold it, it stays up and nothing more goes on.
    s.run(3);
    expect(s.state.player.load).toBe(load);
    const before = s.state.snow.heightAt(4, 0.6);
    s.face(4, before, 0.6).run(1 / 60, { main: false });
    s.run(1.5);
    expect(s.state.player.load).toBe(0);
    expect(s.state.snow.heightAt(4, 0.6)).toBeGreaterThan(before + 0.04);
    expect(s.state.snow.total()).toBeCloseTo(total, 2);
  });

  it('letting go mid-push throws what is on the blade, and looking up after still aims it', () => {
    const s = shoveller('red')
      .run(0.5, { main: true })
      .run(1 / 60, { main: false });
    s.face(4.5, 0.1, 1.5).run(1.4);
    expect(s.saw('lift')).toBe(1);
    expect(s.saw('toss')).toBe(1);
    expect(s.state.player.load).toBe(0);
    const at = s.state.events.find((e) => e.type === 'land');
    expect(at && Math.hypot(at.x - 4.5, at.z - 1.5)).toBeLessThan(0.7);
  });

  it('letting go while looking at your feet sets it down right there', () => {
    const s = fill(shoveller('red'));
    s.put(1.5, 3, 0, -1.3).run(1.2, { main: false });
    const e = s.state.events.filter((v) => v.type === 'land');
    expect(e.length).toBeGreaterThan(0);
    for (const at of e) expect(Math.hypot(at.x - 1.5, at.z - 3)).toBeLessThan(1.4);
    expect(s.state.events.find((v) => v.type === 'toss')?.gentle).toBeGreaterThan(0.8);
  });

  it('a quick tap still does one small scoop', () => {
    const s = shoveller('red').tap('main').run(2);
    expect(s.saw('toss')).toBe(1);
    expect(s.state.player.act.kind).toBe('none');
  });

  it('looking up mid-push lifts what is there, still held', () => {
    const s = shoveller('red').run(0.55, { main: true });
    s.run(0.6, { pitch: -0.2 });
    expect(s.state.player.act.kind).toBe('none');
    expect(s.state.player.load).toBeGreaterThan(0.005);
    expect(s.saw('toss')).toBe(0);
  });

  it('fills by pushing through snow, and never by holding still', () => {
    const s = shoveller('steel').run(0.02, { main: true });
    const { plungeS } = data.tools.shovels.steel;
    s.run(plungeS - 0.04);
    expect(s.state.player.load).toBe(0);
    let last = { load: 0, pushed: 0 };
    while (s.state.player.act.kind === 'dig') {
      s.run(1 / 60);
      const { load, scoop, act } = s.state.player;
      // As it starts to lift, it picks up a last bit of the pile it was pushing.
      if (act.kind === 'dig' && load > last.load) expect(scoop.pushed).toBeGreaterThan(last.pushed);
      last = { load, pushed: scoop.pushed };
    }
    expect(last.pushed).toBeGreaterThan(0.35);
  });

  it('a thin layer comes off in one long clean strip while they walk', () => {
    const s = new Script().put(-3, 6, 0, down);
    s.state.snow.amount.forEach((a, k, all) => (all[k] = Math.min(a, 0.035)));
    s.run(0.3, { main: true }).run(2, { moveZ: 1 });
    expect(s.saw('lift')).toBe(0);
    expect(s.state.player.scoop.pushed).toBeGreaterThan(1.8);
    for (let z = 4.6; z > s.state.player.z - 0.8; z -= 0.1) {
      expect(s.state.snow.heightAt(-3, z)).toBeLessThan(0.01);
      expect(s.state.snow.heightAt(-2.85, z)).toBeLessThan(0.01);
    }
  });

  it('digs to the ground, then says there is nothing left', () => {
    const s = shoveller('steel');
    for (let i = 0; i < 8; i++) {
      s.put(1.5, 3, 0, down).run(1.2, { main: true });
      s.face(5.5, 0.1, 3).run(0.8, { main: false });
    }
    expect(s.state.snow.heightAt(1.5, 1.8)).toBeLessThan(0.05);
    expect(s.saw('scrape')).toBeGreaterThan(0);
    expect(s.saw('lift')).toBeLessThan(8);
  });

  it('the better shovel lifts more in less time', () => {
    const go = (id: 'red' | 'steel'): { load: number; s: number } => {
      const p = shoveller(id);
      const from = p.state.elapsedS;
      fill(p, 0.6);
      return { load: p.state.player.load, s: p.state.elapsedS - from };
    };
    const red = go('red');
    const steel = go('steel');
    expect(steel.load / steel.s).toBeGreaterThan((red.load / red.s) * 1.3);
  });

  it('nobody throws snowballs while holding a shovel, and bare hands are a few presses away', () => {
    const s = shoveller('red');
    for (let i = 0; i < 6; i++) s.run(0.9, { main: true }).run(0.5, { main: false });
    expect(s.saw('throw')).toBe(0);
    s.run(1);
    while (inHand(s.state) !== 'hands') s.tap('grab');
    s.run(1.6, { main: true }).run(0.5, { main: false });
    expect(s.saw('throw')).toBe(1);
  });
});

describe('the front walk', () => {
  const area = data.yard.path;
  const flight = walkLegs(data.yard).at(-1) as Box;
  const size = (b: { w: number; d: number }): number => b.w * b.d;
  /** How much of the walk the steps are. */
  const onSteps = size(flight) / (size(flight) + size(area));

  it('counts all the snow that has gone, layer by layer, and not just bare concrete', () => {
    const s = new Script();
    restart(s.state, data, 'test', stormOf(data, 'deep'));
    s.run(0.2);
    const { snow, job } = s.state;
    const [walk] = jobAreas(s.state, data) as [Box];
    snow.wipe(flight);
    const down = (to: number): number => {
      snow.amount.forEach((v, k) => {
        const x = snow.xOf(k % snow.cols);
        const z = snow.zOf(Math.floor(k / snow.cols));
        const on = Math.abs(x - walk.x) < walk.w / 2 + 0.1 && Math.abs(z - walk.z) < walk.d / 2;
        if (on) snow.amount[k] = Math.min(v, to);
      });
      s.run(0.1);
      return job.share;
    };
    const half = down(0.2);
    expect(half).toBeGreaterThan(0.35);
    expect(snow.clearShare([walk], data.jobs[0].clearM)).toBeLessThan(0.05);
    expect(down(0.1)).toBeGreaterThan(half + 0.15);
    // A thin layer over all of it is nearly there, and not finished.
    const thin = down(0.05);
    expect(thin).toBeGreaterThan(0.75);
    expect(thin).toBeLessThan(data.jobs[0].doneShare);
    expect(job.ready).toBe(false);
    down(0);
    expect(job.ready).toBe(true);
  });

  it('snow moved along the walk is still on it, and only counts once it is off', () => {
    const s = new Script().run(0.2);
    const { snow, job } = s.state;
    const x = area.x;
    const took = snow.wipe({ x, z: area.z + 2, w: 0.8, d: 1 });
    s.run(0.1);
    const off = job.share;
    expect(off).toBeGreaterThan(0.03);
    snow.add(x, area.z - 2, took, 0.3);
    s.run(0.1);
    expect(job.share).toBeLessThan(off * 0.4);
  });

  it('never reads as finished before it is, however the snow lies', () => {
    const done = 0.95;
    for (let clear = 0; clear <= 1; clear += 0.01)
      for (let gone = -0.5; gone < 1; gone += 0.01) {
        const at = progress(clear, gone, done);
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at >= done).toBe(clear >= done);
        // More gone, or more of it clear, never sends it back.
        expect(progress(clear, gone + 0.01, done)).toBeGreaterThanOrEqual(at - 1e-9);
        if (gone > clear)
          expect(progress(Math.min(gone, clear + 0.005), gone, done)).toBeGreaterThanOrEqual(
            at - 1e-9,
          );
      }
  });

  it('starts all covered, and the share climbs as the snow goes', () => {
    const s = new Script().run(0.2);
    expect(s.state.job.share).toBeLessThan(0.02);
    s.state.snow.wipe({ ...area, d: area.d / 2, z: area.z - area.d / 4 });
    s.run(0.2);
    expect(s.state.job.share).toBeCloseTo((1 - onSteps) / 2, 1);
    // Snow thrown back on counts against you.
    s.state.snow.add(area.x, area.z - 3, 0.4, 0.2);
    s.run(1);
    expect(s.state.job.share).toBeLessThan(0.47);
  });

  it('is done at the finish share, then the last scraps blow away', () => {
    const s = new Script().run(0.2);
    s.state.job.started = true;
    s.state.snow.wipe({ ...flight, w: flight.w + 0.5 });
    s.state.snow.wipe({ ...area, d: area.d * 0.92, z: area.z - area.d * 0.04 });
    s.run(0.2);
    expect(s.state.job.ready).toBe(false);
    s.state.snow.wipe({ ...area, d: area.d * 0.97, z: area.z - area.d * 0.015 });
    s.run(3);
    // Nothing's over till it's signed for.
    expect(s.state.job.done).toBe(false);
    expect(s.state.job.share).toBeLessThan(0.99);
    s.sign().run(data.jobs[0].sweepS + 0.3);
    expect(s.saw('cleared')).toBe(1);
    expect(s.state.job.share).toBeGreaterThan(0.99);
  });

  it('a person can clear it in about six minutes, the steps first', () => {
    const s = new Script();
    const { seconds } = clearWalk(s, { turnS: 0.55, thinkS: 0.5, slopM: 0.12, early: 0.15 });
    expect(s.sign().state.job.done).toBe(true);
    expect(seconds).toBeGreaterThan(200);
    expect(seconds).toBeLessThan(420);
  });
});

describe('bare hands', () => {
  it('scoop an armful, slower and smaller than a shovel, and pack it into carried snowballs', () => {
    const s = bare().put(1.5, 3, 0, down).run(2, { second: true }).run(0.4, { second: false });
    expect(s.state.player.load).toBeGreaterThan(data.tools.hands.liftM3 * 0.8);
    s.tap('second').run(1);
    expect(s.state.player.load).toBe(0);
    expect(s.state.player.pocket).toBe(data.throwing.pocket);
  });

  it('hold and let go: grabs snow from near the feet, winds up and throws', () => {
    const s = bare().put(1.5, 3).run(1.6, { main: true });
    expect(s.state.player.power).toBe(1);
    // The arm has to come forward first: the ball leaves partway through the swing.
    s.run(0.05, { main: false });
    expect(s.saw('throw')).toBe(0);
    expect(s.state.player.ball).toBe(true);
    s.run(data.throwing.releaseS);
    expect(s.saw('throw')).toBe(1);
    expect(s.state.player.stamina).toBeLessThan(0.75);
  });

  it('a quick tap makes a ball and keeps it in hand', () => {
    const s = bare().put(1.5, 3).tap('main').run(1);
    expect(s.state.player.ball).toBe(true);
    expect(s.saw('throw')).toBe(0);
  });

  it('uses carried snow when asked, and near snow by default', () => {
    const s = bare().put(1.5, 3);
    s.state.player.pocket = 2;
    s.run(1.6, { main: true }).run(0.5, { main: false });
    expect(s.state.player.pocket).toBe(2);
    s.tap('source').run(1, { main: true }).run(0.5, { main: false });
    expect(s.state.player.pocket).toBe(1);
    expect(s.saw('throw')).toBe(2);
  });

  it('standing on bare ground, it falls back to what they carry, then says there is none', () => {
    const s = bare().put(1.5, 3);
    s.state.snow.amount.fill(0);
    s.state.player.pocket = 1;
    s.run(1, { main: true }).run(0.5, { main: false });
    expect(s.saw('throw')).toBe(1);
    s.run(0.5, { main: true });
    expect(s.saw('noSnow')).toBe(1);
  });

  it('hard throws run out of stamina, and it comes back', () => {
    const s = bare().put(1.5, 3);
    const powers: number[] = [];
    for (let i = 0; i < 5; i++) {
      s.run(1.6, { main: true });
      powers.push(s.state.player.power);
      s.run(0.48, { main: false });
    }
    expect(powers[0]).toBe(1);
    expect(powers[4]).toBeLessThan(0.9);
    s.run(6);
    expect(s.state.player.stamina).toBe(1);
  });
});

describe('snowballs', () => {
  it('fly in an arc: a soft throw drops well short of a hard one', () => {
    const land = (hold: number): number => {
      const s = bare().put(3, 7, 0, 0.05).run(hold, { main: true }).run(3, { main: false });
      const e = s.state.events.find((v) => v.type === 'splat');
      return e ? 7 - e.z : 0;
    };
    expect(land(0.7)).toBeLessThan(land(1.5) * 0.75);
  });

  it('one hard throw to the head takes it off; he rebuilds himself', () => {
    const s = bare()
      .put(man.x, man.z + 5)
      .face(man.x, shape.head.y - 0.12, man.z);
    s.run(1.5, { main: true }).run(1, { main: false });
    expect(s.state.snowman?.headHp).toBe(0);
    expect(s.saw('headOff')).toBe(1);
    s.run(data.snowman.rebuildS + 1);
    expect(s.state.snowman?.headHp).toBe(shape.head.hp);
    expect(s.state.snowman?.hatOn).toBe(true);
  });

  it('never slips through the fence, however hard', () => {
    const s = bare();
    for (let i = 0; i < 12; i++) {
      s.put(-8, -3 + i * 0.4)
        .face(-11.9, 0.75, -3 + i * 0.4)
        .run(1.5, { main: true })
        .run(1.2, { main: false });
      s.state.player.stamina = 1;
    }
    expect(s.saw('splat')).toBe(12);
    const wide = s.state.events.filter((e) => e.type === 'splat' && e.x < -12.1);
    expect(wide).toHaveLength(0);
  });
});

describe('walking', () => {
  it('a trodden trail is quicker than deep snow', () => {
    const s = bare().put(-3, 7).run(1.5, { moveZ: 1 });
    const fresh = 7 - s.state.player.z;
    s.put(-3, 7);
    for (let i = 0; i < 40; i++) s.state.snow.press(-3, 7 - i * 0.1, 0.3, 1);
    s.run(1.5, { moveZ: 1 });
    expect(7 - s.state.player.z).toBeGreaterThan(fresh * 1.1);
  });

  it('never ends up inside anything solid, or out of the yard', () => {
    const s = bare();
    const { walk, boxes } = data.yard;
    for (let i = 0; i < 60; i++) {
      s.run(1, { yaw: i * 2.4, moveZ: 1, moveX: Math.sin(i), run: i % 2 === 0 });
      const { x, z } = s.state.player;
      expect(x).toBeGreaterThanOrEqual(walk.minX);
      expect(z).toBeLessThanOrEqual(walk.maxZ);
      for (const b of Object.values(boxes).filter((o) => o !== undefined)) {
        expect(Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2).toBe(false);
      }
    }
  });

  it('the same input plays out the same way every time', () => {
    const play = (): string => {
      const s = shoveller('steel').run(1, { main: true }).run(0.5, { main: false });
      s.run(1, { moveZ: 1, moveX: 0.4 }).tap('grab').run(1.3, { main: true });
      s.run(2, { main: false });
      return JSON.stringify([s.state.player, s.state.events, s.state.snow.total()]);
    };
    expect(play()).toBe(play());
  });
});
