import type { GameDataInput } from './schema';

// The people who live here: who's out on their porch, what they've got on, and their manners.
export const people = {
  onPorch: [
    {
      house: 'short',
      // Off to one side of the door, behind the railing and in front of the window, framed by the posts. The way up
      // the steps and along to the door stays clear. The porch says how high.
      x: -1.42,
      z: -5.42,
      faceDeg: -10,
      says: 'Looks great, thank you!',
      // Bundled right up, with the scarf over the nose and goggles on. Nobody's modelled on anybody.
      wears: {
        coat: 0x47647b,
        hemM: 0.56,
        trousers: 0x2e2f38,
        boots: 0x3a2a1e,
        gloves: 0xe4dac2,
        scarf: 0x9a3328,
        face: {
          kind: 'goggles',
          hat: 0xe4dac2,
          bobble: 0x9a3328,
          lens: 0x4f5f72,
          rim: 0x1d1e22,
          strap: 0x24262c,
        },
      },
      build: { tall: 0.92, wide: 1.05, belly: 0.75, hair: 0xb9b4ac },
    },
  ],
  // One wave each time somebody turns up, and that's it: `restS` and a trip out past `goneM` before the next.
  manners: {
    // On foot they've turned up this near. In a car that's going past it's from further off.
    nearM: 17,
    passM: 31,
    goneM: 46,
    passMps: 2.5,
    restS: 100,
    // They look over first, and then wait until a wave would be seen: this near the middle of the view, and not
    // behind a tree. If that never comes, there isn't one.
    beforeS: { hello: 0.8, passing: 0.05 },
    seenDeg: { hello: 28, passing: 50 },
    waveS: { hello: 2.2, passing: 1.5, thanks: 3.2 },
    // A finished job: the clipboard's out of the way by now, and the card about the job hasn't come up yet.
    thanksAfterS: 1.1,
    // In between they look over now and then, and always at somebody right in front of them.
    glance: { everyS: [7, 16], forS: [2, 4] },
    greetS: 4,
    closeM: 5,
    // Snowballs. A clump off a shovel this big will do it too (m³).
    flinchS: 1.3,
    hitM3: 0.0008,
    bodyM: 0.24,
    tallM: 1.62,
  },
} satisfies GameDataInput['people'];
