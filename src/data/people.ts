import type { GameDataInput } from './schema';

// The people who live here: who's out on their porch, or out in the cold selling something, what they've got on, and their manners.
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
    {
      // Dr. Rowan, with a morning off at last, from the day after the car's been dug out. To the right of the steps, in
      // front of the window and clear of the door.
      house: 'steps',
      since: 'clinic',
      x: -4.62,
      z: -6.72,
      faceDeg: 12,
      says: 'You again! I owe you a house call.',
      wears: {
        coat: 0x7a3b4a,
        hemM: 0.62,
        trousers: 0x31363d,
        boots: 0x2b2420,
        gloves: 0x2f5d50,
        scarf: 0xe4dac2,
        face: { kind: 'hood', trim: 0xcbbd9f },
      },
      build: { tall: 1, wide: 0.95, belly: 0.3, hair: 0x4a3a2c },
    },
    {
      // Mr. Larch, standing by whatever he's selling and looking out at whoever pulls in. What he `says` is once it's sold.
      house: 'bar',
      sells: true,
      x: 10.95,
      z: 0.65,
      faceDeg: 32,
      says: 'You look after her, now.',
      wears: {
        coat: 0x8a5a2b,
        hemM: 0.72,
        trousers: 0x3a4048,
        boots: 0x2a211a,
        gloves: 0x5b3b22,
        scarf: 0x3f5a45,
        face: {
          kind: 'goggles',
          hat: 0x9a3328,
          bobble: 0x2b2b2e,
          lens: 0x39434c,
          rim: 0x23252a,
          strap: 0x3a3d42,
        },
      },
      build: { tall: 1.03, wide: 1.12, belly: 0.9, hair: 0xdedbd4 },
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
