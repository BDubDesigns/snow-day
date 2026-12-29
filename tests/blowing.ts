import { data, type Script } from './play';

/**
 * Takes the snowblower up and down a driveway the way anybody would: round and round from the middle out, each
 * lane thrown off the nearer side. Whatever's left after that is for a shovel. Returns how long it took (s).
 */
export function blowDrive(s: Script, maxS = 1200): { seconds: number; metres: number } {
  const { state } = s;
  const { player: p, job } = state;
  const { shape } = state.car;
  const { driveway: d, apron } = s.data.yard;
  const { bladeW, blow } = data.tools.shovels.blower;
  if (!blow) throw new Error('no snowblower');
  while (p.shovel !== 'blower') s.tap('tool');
  const from = job.workedS;
  let metres = 0;
  const lap = bladeW - 0.06;
  const [x0, x1] = [d.x - d.w / 2, d.x + d.w / 2];
  const [top, end] = [d.z - d.d / 2, (apron ? apron.z + apron.d / 2 : d.z + d.d / 2) + 0.3];
  const lanes: number[] = [];
  const n = Math.ceil((x1 - x0) / lap);
  for (let i = 0; i < n; i++) lanes.push(x0 + ((i + 0.5) * (x1 - x0)) / n);
  lanes.sort((a, b) => Math.abs(a - d.x) - Math.abs(b - d.x));
  const turnTo = (yaw: number, seconds: number): void => {
    const ticks = Math.round(seconds * 60);
    const was = s.input.yaw;
    const by = Math.atan2(Math.sin(yaw - was), Math.cos(yaw - was));
    for (let i = 1; i <= ticks; i++) s.run(1 / 60, { yaw: was + (by * i) / ticks, pitch: -0.45 });
    s.run(0.3);
  };
  const goTo = (x: number, z: number): void => {
    let was = Infinity;
    for (let i = 0; i < 900; i++) {
      const [dx, dz] = [x - p.x, z - p.z];
      const far = Math.hypot(dx, dz);
      if (far < 0.08) break;
      if (i % 60 === 59) {
        if (was - far < 0.05) break;
        was = far;
      }
      const { yaw } = s.input;
      const go = Math.min(1, far * 3);
      s.run(1 / 60, {
        moveX: ((dx * Math.cos(yaw) + dz * Math.sin(yaw)) / far) * go,
        moveZ: ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far) * go,
      });
    }
    s.run(1 / 60, { moveX: 0, moveZ: 0 });
  };
  const chute = (way: number): void => {
    while (p.blow.way !== way)
      s.run(0.05, way > p.blow.way ? { chuteRight: true } : { chuteLeft: true }).run(0.05, {
        chuteLeft: false,
        chuteRight: false,
      });
  };
  let up = true;
  for (const x of lanes) {
    if (job.workedS - from > maxS || job.ready) break;
    const inWay = Math.abs(x - shape.x) < shape.halfW + bladeW / 2 + 0.04;
    const far = inWay ? shape.z + shape.halfD + 0.06 : top + 0.1;
    // Behind the car they always have to come in from the street.
    if (inWay) up = true;
    goTo(x, up ? end + 0.6 : far - blow.nearM < s.data.yard.walk.minZ ? far : far - 0.6);
    turnTo(up ? 0 : Math.PI, 0.8);
    goTo(x, p.z);
    const right = up ? x > d.x : x < d.x;
    chute(right ? 1 : -1);
    const to = up ? far : end;
    s.run(1 / 60, { main: true });
    for (let i = 0; i < 60 * 200 && p.act.kind === 'blow' && !p.act.done; i++) {
      if (up ? p.digAt.z <= to : p.digAt.z >= to) break;
      s.run(1 / 60, { yaw: (up ? 0 : Math.PI) + Math.atan((up ? 1 : -1) * (x - p.x)) * 0.8 });
    }
    metres += p.blow.wentM;
    s.run(0.2, { main: false });
    if (!inWay) up = !up;
  }
  return { seconds: job.workedS - from, metres };
}
