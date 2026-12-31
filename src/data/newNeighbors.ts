import type { GameDataInput } from './schema';

// Three more yards for the job board, not on it yet. To put them up, import this in career.ts and end its `neighbors`
// with `...newNeighbors`. Who they are, what they say, what they pay and when they call are all just lines here.
//
// Pay is a SUGGESTION, by how long each takes in fresh snow next to one that's already there: the hall takes about as long
// as Dr. Rowan's, the woodshed a little longer, and the driveway getting on for twice what Mr. Linden's does. They call
// on days nobody else takes a turn, and none of them on a deep night.
export const newNeighbors = [
  {
    id: 'grange',
    name: 'The Grange',
    says: 'Big front steps, and a dance tonight',
    house: 'grange',
    pays: 45,
    firstCalls: 0,
    comes: { from: 5, every: 12, notAfter: ['deep'] },
  },
  {
    id: 'hawthorn',
    name: 'Mr. Hawthorn',
    says: 'The walk, the woodshed and the bins',
    house: 'shed',
    pays: 50,
    firstCalls: 0,
    comes: { from: 9, every: 12, notAfter: ['deep'] },
  },
  {
    // Room for two cars is a lot of snow, so they wait to call till there's a pusher. The red shovel alone takes a while.
    id: 'sorrel',
    name: 'The Sorrels',
    says: 'Room for two cars. Bring the pusher',
    house: 'double',
    pays: 90,
    firstCalls: 0,
    needs: 'pusher',
    comes: { from: 13, every: 12, notAfter: ['deep'] },
  },
] satisfies GameDataInput['career']['neighbors'];
