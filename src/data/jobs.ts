import type { GameDataInput } from './schema';

// The jobs, in order. Only the first is playable so far.
export const jobs = [
  {
    name: 'Front walk',
    area: 'path',
    shovel: 'red',
    also: ['pusher'],
    onIce: ['steel'],
    clearM: 0.03,
    insetM: 0.05,
    iceAs: 4,
    doneShare: 0.95,
    sweepS: 1.5,
    everyTicks: 6,
    stakes: { everyM: 3, outM: 0.1, highM: 0.85 },
  },
] satisfies GameDataInput['jobs'];
