import type { GameDataInput } from './schema';

// Career: who calls, what they pay, and what falls each night. Pay is in whole dollars.
export const career = {
  /** What they own on the first morning. */
  tools: ['red'],
  /** One job for each part of the day, and then it's evening and time for bed. No clock. */
  parts: ['morning', 'midday', 'afternoon'],
  /** Leave a job early and it pays the share they've done, times this. */
  quitPays: 0.75,
  /** A night's rate rounds each job to a whole number of these. */
  roundTo: 5,
  /** What a car to clear adds to a job, for somebody with a brush. The same every night. */
  carPays: 15,
  // Every yard's snowed under again each morning, and a new lot of people call. There are always more of them than there's
  // time for, so there's something to choose: this many more than the parts of the day, and never more than fit across a phone.
  spare: 2,
  most: 6,
  /** When a job that can't wait has to be done: in time for one of these. There's no clock, so it's only ever said. */
  dueBy: { morning: '9 AM', midday: '1 PM' },
  // What a job pays, times over, the first time it's finished, whoever it's for, and what anything with a time it's due by
  // pays, always. Never both at once. It's gold wherever it's shown, with a star and the word (Brandon, Jan 1). Each job counts
  // by itself, so Mr. Linden's walk and his driveway are one each.
  double: 2,
  // The story's own jobs, in order, and only so many of them on the board at once. They're green wherever they're shown, and say
  // they're missions. Finished once, each is one of the regular jobs. Missed, or quit, it's back the next morning. None ever runs out.
  // Each one calls the morning after the one before it's done, or after they've bought what it takes. The firewood waits for
  // the first deep night, which waits for the dance (`weather`). Chapter two's first waits till there's a snowblower to do it with.
  missions: {
    atOnce: 1,
    list: [
      ...['alder', 'hall', 'juniper', 'pruitt', 'rink', 'grange', 'tamarack', 'mill', 'laurel'],
      // Chapter two, as far as it goes yet.
      ...['linden', 'clinic', 'sides'],
    ],
  },
  // Each part of the story `ends` on the road: with this mission done, and all the ones before it, the first time they drive
  // off in that. It makes no odds whether they bought it before they did the job or after. The next one `opens` the morning
  // after, in bed, with a text on the phone from whoever its first mission is `about`. What that says, and what's written on
  // the jar they save up in, goes by whether they've got what the job needs already (`ready`).
  chapters: [
    {
      title: 'Chapter one',
      ends: {
        says: 'You dug out half the town, and now you have a truck.',
        next: 'Next: driveways, and something with an engine.',
        last: 'laurel',
        ride: 'truck',
      },
    },
    {
      // How it ends is still to come.
      title: 'Chapter two',
      opens: {
        says: 'The truck',
        next: 'Bigger jobs, and bigger machines to do them with.',
        about: 'linden',
        saving: {
          text: "Nice truck! Put a snowblower in the back of it and my whole driveway's yours.",
          jar: 'BLOWER',
        },
        ready: {
          text: 'I hear you bought a snowblower. Can you come and do my whole driveway?',
          jar: 'PLOW',
        },
      },
    },
  ],
  // The first days bring everything in a bit at a time. While a mission's waiting it has the board to itself. After the very
  // first there are only the `few`, which between them pay for the pusher. Going out to the one that `opens` the board,
  // finished or not, is when everybody starts calling. The `longWalks` are what the pusher's card is about, the first time they bring it to one.
  firstDays: {
    opens: 'hall',
    few: ['birch', 'hawthorn'],
    longWalks: ['pruitt', 'halloran', 'tamarack'],
  },
  // Now and then somebody's in a rush. It's on the board first thing, with when it's due, and gone by night, and it pays double
  // for that. Only ever somebody they've finished a job for before, so that's the one reason it does (Brandon, Jan 1). The first is
  // the first of these, from day `first` on, and that's when rush jobs get explained. Each one after that is so many days on.
  urgent: {
    first: 4,
    everyDays: [2, 5],
    who: [
      { id: 'hall', says: 'The doors open at nine', by: ['morning'] },
      { id: 'rowan', says: 'On call today', by: ['midday', 'morning'] },
    ],
  },
  // Ice under the snow. There's none till the first freeze, which is a mission of its own (`after`, and its `freeze`).
  // From then on every so many days it freezes hard, and everybody's job has some and pays this much more.
  // A dollar buys this much ice melt (lb), and it goes as it's shaken out (core/purse.ts). Brandon, Jan 1: a dollar for
  // every half pound, so nobody's ever charged for two at once.
  ice: { after: 'rink', everyDays: 3, pays: 10, lbPerDollar: 0.5 },
  // Gas for the snowblower is charged the same way, for as long as it's running (dollars a minute). Mr. Linden's
  // driveway burns about $13 of it and the Sorrels' about $20, so those still pay well. The littlest walk pays more by hand.
  // It comes with this much in the tank (dollars), so nobody who's spent their last on it gets to their first driveway
  // and can't start it.
  gasPerMin: 5,
  firstTank: 15,
  // The usual pay for a walk, by about how long it takes with the red shovel. On the first morning there's only the first
  // of the missions, and what the first two jobs come to is enough for the first upgrade. Anybody who `needs` a tool waits to call until it's theirs, and then they're ahead of the rest. The
  // `steady` ones call every day they can, and everybody else takes turns.
  neighbors: [
    {
      id: 'alder',
      name: 'Mrs. Alder',
      says: 'One little walk',
      house: 'single',
      pays: 15,
    },
    {
      id: 'hall',
      name: 'Town hall',
      says: 'The long walk, up to the big doors',
      house: 'hall',
      pays: 40,
    },
    {
      id: 'birch',
      name: 'The Birches',
      says: 'A front walk by a tall hedge',
      house: 'short',
      pays: 30,
    },
    {
      id: 'hawthorn',
      name: 'The Hawthorns',
      says: 'The walk up to the brick porch',
      house: 'brick',
      pays: 20,
    },
    {
      // An ordinary call till they've been there once, and now and then a rush after that (`urgent`).
      id: 'rowan',
      name: 'Dr. Rowan',
      says: 'The walk, and up the front steps',
      house: 'steps',
      pays: 45,
      comes: { from: 5 },
    },
    {
      // The doctor again, in a worse spot. The town plow cleared the road and left all of it across the end of the driveway,
      // with the car behind it. Any tool will do. It's due first thing, so it's the first job of the day or it waits.
      id: 'clinic',
      name: 'Dr. Rowan',
      says: 'A car walled in by the town plow',
      house: 'steps',
      pays: 50,
      once: true,
      mission: {
        id: 'doctor',
        says: 'Walled in by the town plow! Dig the car out',
        asks: 'The clinic opens at nine, and the town plow just walled my car in! Dig me out to the road!',
        thanks: "You're a lifesaver, and I don't say that lightly. Got to run!",
        by: 'morning',
      },
    },
    {
      // Only the front walk, for as long as they've no snowblower. A driveway's way too much for a shovel, and no fun with
      // the pusher either (Brandon's playtest, Dec 31).
      id: 'lindenWalk',
      name: 'Mr. Linden',
      says: 'Just the front walk, for now',
      house: 'drive',
      walk: true,
      pays: 25,
      until: 'blower',
    },
    {
      // What the snowblower's for, and the first job they'll do with it.
      id: 'linden',
      name: 'Mr. Linden',
      says: 'The driveway. Bring the snowblower',
      house: 'drive',
      pays: 60,
      needs: 'blower',
      mission: {
        id: 'driveway',
        says: 'His whole driveway! Bring the snowblower',
        asks: "That car hasn't moved in two weeks! Clear it all the way down. Just don't bury my mailbox.",
        thanks:
          "I've got a driveway again! I'm putting a sign out, so the whole street knows who to call.",
      },
    },
    {
      // The old plow guy, who sells them his plow at the Plowed Inn (people.ts), and then has them take over the route he did
      // with it for thirty winters. From then on it's theirs: he's the one who calls, every other day, and it takes turns with
      // the loop once there's a way in to that. What these three pay is a PLACEHOLDER till Brandon has settled it, like the
      // prices (plow.ts, thrower.ts).
      id: 'sides',
      name: 'Mr. Larch',
      says: 'His old route, two side streets. Bring the truck and plow',
      house: 'drive',
      route: 'sides',
      pays: 100,
      needs: 'plow',
      steady: true,
      comes: { every: 2 },
      mission: {
        id: 'route',
        says: "Take over his old route. You've got his plow now",
        asks: "I plowed these two streets for thirty winters. Up one side and back down the other, and don't be shy with her!",
        thanks: "Would you look at that! It's your route now. I'm going back to bed.",
      },
    },
    {
      // The big blower's own job, and it's only there once. After that there's a way in.
      id: 'drift',
      name: 'Rosewater Ln',
      says: 'Buried! Bring the truck and its blower',
      house: 'drive',
      route: 'drift',
      pays: 300,
      needs: 'thrower',
      steady: true,
      loop: 'shut',
      // Half a way through is no use to anybody, and by morning it's blown in again.
      whole: true,
    },
    {
      id: 'loop',
      name: 'Rosewater Ln',
      says: 'All the way around. Bring the truck and plow',
      house: 'drive',
      route: 'loop',
      pays: 150,
      needs: 'plow',
      loop: 'open',
      steady: true,
      comes: { from: 2, every: 2 },
    },
    {
      // The big money, and what it's all for: only once there's a way in, and the road to it's been plowed. The court's as
      // much snow as the Sorrels' driveway (75 square metres), so it waits for the snowblower the same way.
      id: 'manor',
      name: 'Mrs. Whitlock',
      says: 'The court at the big stone house. Bring the snowblower',
      house: 'manor',
      pays: 140,
      steady: true,
      needs: 'blower',
      loop: 'open',
    },
    {
      // Long and straight, which is what the pusher's for. They call from the day after it's bought, and never after a deep
      // night: there's nowhere to throw it down there, so that would be all carrying.
      id: 'pruitt',
      name: 'Mr. Pruitt',
      says: 'A long walk down the side. Bring the pusher',
      house: 'side',
      pays: 50,
      needs: 'pusher',
      comes: { from: 2, notAfter: ['deep'] },
      mission: {
        id: 'shop',
        says: 'Nobody can get to the fix-it shop. Bring the pusher',
        asks: "My fix-it shop's around back, and nobody can get to it. Push it clear, right to the gate.",
        thanks: "Well, that's me open again! I'll put the sign out.",
      },
    },
    {
      // The first ice of the winter. It's on TV the morning after Mr. Pruitt's, there's that day to get some ice melt in, and
      // it comes that night whether they have or not: a shovel gets it up too, only slower. She's Mrs. Alder from the first
      // morning, and her little walk's the right size for solid ice (houses.ts, `errand`).
      id: 'rink',
      name: 'Mrs. Alder',
      says: 'Her walk, frozen solid',
      house: 'single',
      pays: 20,
      once: true,
      mission: {
        id: 'ice',
        says: 'Solid ice! Melt it or chop it',
        asks: "It's a skating rink, and the mail won't come up it! Melt it, chop it, I don't mind how.",
        thanks: 'Would you look at that, my mail! And nobody had to slide for it.',
        freeze: { buy: 'salt', storm: 'powder' },
      },
    },
    {
      id: 'halloran',
      name: 'The Hallorans',
      says: 'Both ways around the old maple',
      house: 'ring',
      pays: 45,
      comes: { notAfter: ['deep'] },
    },
    {
      id: 'juniper',
      name: 'Miss Juniper',
      says: 'The walk, and a way to the hens',
      house: 'hens',
      pays: 40,
      comes: { notAfter: ['deep'] },
      // Only the way out to them (houses.ts, `errand`).
      mission: {
        id: 'hens',
        says: 'The hens are buried! Dig a way out to them',
        asks: "Never mind the walk, my hens are buried! Dig me a way out to them, whichever way's quickest.",
        thanks: "Listen to them! Not one of them's hurt, and they're all cross with me.",
      },
    },
    {
      // Five steps as wide as a road, and nothing but a shovel gets all of it off them.
      id: 'grange',
      name: 'The Grange',
      says: 'Big front steps, and a dance tonight',
      house: 'grange',
      pays: 45,
      comes: { notAfter: ['deep'] },
      mission: {
        id: 'dance',
        says: "The band's coming for the dance",
        asks: "Dance tonight, and the band's here at one! They'll never get a piano up those steps like that.",
        thanks: "Hear that? They're tuning up already!",
        by: 'midday',
      },
    },
    {
      id: 'tamarack',
      name: 'Mr. Tamarack',
      says: 'The walk, the woodshed and the bins',
      house: 'shed',
      pays: 50,
      comes: { notAfter: ['deep'] },
      // Only the way to the woodshed, since all three after a deep night is a long haul.
      mission: {
        id: 'firewood',
        says: 'Out of firewood! Dig a way to the woodshed',
        asks: "Stove's out, and my wood's in the shed across the yard. Leave the rest, just get me a way to it.",
        thanks: "There's smoke coming out of that chimney already. I can feel my fingers again!",
        snow: 'deep',
      },
    },
    {
      // Down the road from town, and nobody's turned up for work (Brandon's idea, Jan 1). They were having too good a time.
      id: 'mill',
      name: 'The mill',
      says: 'Three cars stuck at the Plowed Inn',
      house: 'bar',
      pays: 60,
      once: true,
      mission: {
        id: 'inn',
        says: "Nobody's at work! Dig their cars out at the Plowed Inn",
        asks: "My whole crew's snowed in at the Plowed Inn, and they aren't even sorry. Dig their cars out!",
        thanks: "That's them on their way. I'll have the coffee on, and a word or two ready.",
        grumbles: {
          path: 'Aw, already? They were just bringing out the pancakes.',
          second: 'You missed a bit. No, really. Take all day.',
          third: "You couldn't have been any slower about it, could you?",
        },
      },
    },
    {
      // Whoever's selling the truck. She `takes` that much off the price of it for a favor, and she's in no hurry to sell till
      // somebody's got half of that together. If they've bought it already, they get that much back. What she `pays` is only for
      // somebody who leaves it half done.
      id: 'laurel',
      name: 'Mrs. Laurel',
      says: 'A camper to get out of the barn',
      house: 'barn',
      pays: 75,
      once: true,
      mission: {
        id: 'sale',
        says: "It's her truck that's for sale. Dig out her camper",
        asks: "I'm off somewhere warm, if that camper ever gets out of the barn. Clear its doors, and a track for each wheel!",
        thanks: 'Sunshine, here I come! You look after that old truck.',
        off: {
          ride: 'truck',
          from: 0.5,
          takes: 300,
          theirs: 'You bought her truck. Dig out her camper, for {takes} of it back',
        },
      },
    },
    {
      id: 'sorrelWalk',
      name: 'The Sorrels',
      says: 'Just the walk to the porch, for now',
      house: 'double',
      walk: true,
      pays: 25,
      until: 'blower',
    },
    {
      // Room for two cars, so it's even more of it. They let Mr. Linden go first, and never call when it's heavy.
      id: 'sorrel',
      name: 'The Sorrels',
      says: 'Room for two cars. Bring the snowblower',
      house: 'double',
      pays: 90,
      needs: 'blower',
      after: 'linden',
      comes: { notAfter: ['wet', 'deep'] },
    },
  ],
  // What falls each night, and what that does to the pay. The first ones are the same for everybody, easiest first, and
  // whoever's job they turn up for first says what it's like to shovel: one thing with only a red shovel in the back, and
  // another with a pusher. After that it's `deck`, shuffled, with never the same twice running. That's the same for everybody
  // as well. The ice under it is `ice`, up above.
  weather: {
    pays: { powder: 1, fresh: 1, wet: 1.2, deep: 1.7 },
    // They've a moment to look round before it's said, and then it stays up this long (s).
    told: { afterS: 1.6, forS: 5.5 },
    first: [
      {
        storm: 'powder',
        says: {
          red: "That powder's light as anything. Toss it as far as you like.",
          pusher: "That powder's light as anything. Push all you want.",
        },
      },
      {
        storm: 'fresh',
        says: {
          red: 'Fresh snow today. Full scoops will do fine.',
          pusher: 'Fresh snow today. Run that pusher right down the middle.',
        },
      },
      {
        storm: 'wet',
        says: {
          red: "That's heavy stuff today. Small scoops, and mind your back.",
          pusher: "That's heavy stuff today. Don't try to push it all at once.",
        },
      },
      {
        storm: 'fresh',
        says: {
          red: "Back to the easy stuff. You'll fly through it.",
          pusher: 'Back to the easy stuff. That pusher will fly.',
        },
      },
      {
        storm: 'deep',
        says: {
          red: 'Would you look at it all! Take it down in layers.',
          pusher: 'Would you look at it all! Take the top off with a shovel first.',
        },
      },
    ],
    deck: ['powder', 'fresh', 'wet', 'deep'],
    // Nobody has to face the worst of it with only the red shovel. Till they own this it's one of the others that falls, and
    // till the dance is over too, so the first of it is what the firewood's about.
    waits: {
      storm: 'deep',
      needs: 'pusher',
      done: 'grange',
      meanwhile: ['powder', 'fresh', 'wet'],
    },
  },
  // What the shop sells, in order. Each is bought once and theirs for good, and one that `needs` another is
  // no use without it, so it waits till that's theirs. The name and the model are the
  // tool's own, so one more thing to buy is one more line here.
  shop: [
    {
      tool: 'pusher',
      says: 'Shoves a wide strip clear in one go. Steps and heavy piles still need your red shovel.',
      price: 45,
    },
    {
      tool: 'brush',
      says: 'Clears a parked car without a scratch. Jobs with a car pay $15 more once you own it.',
      price: 20,
    },
    {
      // Worn, not carried: they take up no room in the back, and there's nothing to get out or put away.
      tool: 'snowshoes',
      says: 'Walk at full speed through any snow, however deep or heavy. You wear them, so they take no room.',
      price: 50,
    },
    {
      tool: 'steel',
      says: 'Breaks up ice in half the time. Icy jobs pay $10 more once you own it.',
      price: 60,
    },
    {
      // A PLACEHOLDER price, till Brandon's played it. It won't go in a car, so it waits for the truck.
      tool: 'blower',
      says: "Eats deep snow and throws it clear. It can't climb steps. The first tank's free, then every minute it runs costs $5, so the more you use, the more you pay.",
      price: 300,
      needs: 'truck',
    },
    {
      tool: 'salt',
      says: 'Melts ice while you shovel. Every half pound you shake out costs $1, so the more you use, the more you pay.',
      price: 15,
    },
    {
      // The store only has these till one of the mill guys takes over (Brandon, Jan 1): from the night after he's been dug out
      // he sells them out of his trunk, and only once it's dark (`sells` in leavers.ts, core/trunk.ts).
      tool: 'firecracker',
      says: 'Light one, throw it, stand back. Blows a hole in the snow and a mess everywhere else.',
      price: 1,
      each: [1, 10, 25],
    },
  ],
} satisfies GameDataInput['career'];
