import type { GameDataInput } from './schema';

// The jobs, in order. Only the first is playable so far.
export const jobs = [
  {
    name: 'Front walk',
    area: 'path',
    shovel: 'red',
    also: ['pusher', 'blower'],
    onIce: ['steel'],
    clearM: 0.03,
    insetM: 0.05,
    iceAs: 4,
    // The clipboard: a line gets its check at `doneShare` clear, and loses it again under `eraseShare`.
    // Signing for the whole job takes a hold of `signS`, and then it goes away by itself after `awayS`.
    doneShare: 0.95,
    eraseShare: 0.93,
    signS: 1,
    awayS: 0.9,
    lines: {
      ...{ path: 'Walkway', driveway: 'Driveway', car: 'Car', trail: 'Path to hens' },
      ...{ shed: 'To the woodshed', bins: 'To the bins' },
      ...{ doors: 'Barn doors', right: 'Right wheel track' },
      ...{ second: 'The yellow car', third: 'The red car' },
      ...{ door: "The driver's door", wall: "The plow's wall" },
    },
    // A yard can want a way through as well (`trail` in its plan): from the walk to a door across the lawn,
    // by any way they like. It's clear with less than `openM` of snow for `wideM` across, and once it's had its check it
    // takes `shutM` to lose it. The last `endM` is what lights up, and it's looked at every `everyNth` time.
    trail: { wideM: 0.3, openM: 0.06, shutM: 0.12, endM: 1.1, everyNth: 4 },
    // A house with a car to do says so (houses.ts). It counts this much next to the ground's 1.
    car: false,
    carCounts: 0.25,
    // Before a driveway is done, the car has to be able to get out to the road: its own width and
    // `spareM` to each side, from `tailM` behind it, swinging over by up to `steerM` for each metre. Snow over `openM` deep is in
    // its way, all but `crumbM` of it across, and once it's had its check it takes `shutM` to lose it. The way out
    // ends `intoM` past the near edge of the road, which is most of the way over: a pile right behind it is in the way.
    out: {
      spareM: 0.05,
      tailM: 0.35,
      steerM: 0.5,
      crumbM: 0.2,
      openM: 0.08,
      shutM: 0.16,
      intoM: 5.2,
    },
    sweepS: 1.5,
    everyTicks: 6,
    stakes: { everyM: 3, outM: 0.1, highM: 0.85 },
  },
] satisfies GameDataInput['jobs'];
