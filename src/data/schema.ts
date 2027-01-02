import { z } from 'zod';

const positive = z.number().positive();
const share = z.number().min(0).max(1);
const count = z.number().int().positive();
/** A colour as a 0xRRGGBB number. */
const colour = z.number().int().min(0).max(0xffffff);

/** The snow grid: a height for every spot, dug down and piled up. */
export const snowSchema = z.object({
  cols: count,
  rows: count,
  /** How far south of the yard's middle the middle of the grid lies (m). */
  midZM: z.number(),
  /** The size of one grid square. Smaller is crisper digging and more work. */
  cellM: positive,
  /** How deep it fell, how much that varies, and how quickly it varies across the ground. */
  depthM: positive,
  varyM: z.number().min(0),
  varyPerM: positive,
  /** Snow blown up against walls and fences: how much more, and how far out it reaches. */
  drift: z.object({ extraM: z.number().min(0), reachM: positive }),
  /** How much height packed-down snow loses (its amount never changes). */
  packSquash: z.number().min(0).max(0.9),
  /** The steepest slope (rise over run) that holds: untouched snow, and snow that's been dug. */
  slopeFresh: positive,
  slopeLoose: positive,
  /** How much the slope that holds varies from square to square, so piles look tumbled. */
  slopeCrag: share,
  /** How much steeper dug-up snow stands once it's packed right down. */
  slopePacked: z.number().min(0),
  settle: z.object({ passes: count, share: z.number().positive().max(0.25), minM: positive }),
  /**
   * How a scoop out of a pile that a pusher packed brings its rim down: the size of the blocks it breaks
   * into (m), how far from the cut they go, how high over the floor of it they have to stand, how many of
   * those do go, and how long each one hangs on, least and most (s).
   */
  crumble: z.object({
    blockM: positive,
    rimM: positive,
    standM: positive,
    share,
    waitS: z.tuple([positive, positive]),
  }),
  /**
   * Packed snow and broken ice landing on loose snow: how fast a metre of it squashes what's under it, how
   * many times that for ice, how packed that can get (0 to 1), and how knobbly it lies.
   */
  sinks: z.object({
    perM: z.number().min(0),
    iceTimes: positive,
    most: share,
    lumps: z.number().min(0),
    rolls: z.number().min(0),
    holds: share,
  }),
  /** How "dug up" snow looks and behaves after each thing that touches it (0 fresh, 1 loose). */
  churn: z.object({ byCut: share, byShave: share, byAdd: share }),
});

/** Everything with a blade and a handle. */
const shovelId = z.enum(['red', 'steel', 'pusher', 'blower']);
/** Things nobody needs, for the fun of it. Each has its numbers in toys.ts. */
const toyId = z.enum(['firecracker']);
/** The snowmen there are, and there's one of each (data/play.ts). */
const snowmanKind = z.enum(['tall', 'crooked', 'round', 'tiny', 'melted']);
/** Anything they can have in hand. */
const toolId = z.enum([...shovelId.options, 'salt', 'hands', 'brush', ...toyId.options]);

const stormId = z.enum(['fresh', 'powder', 'deep', 'wet']);

const spot = z.object({ x: z.number(), z: z.number() });
/** Where something's for sale: by one of the town's landmarks, from the middle of that. */
const stands = spot.extend({ at: z.string().min(1), noseDeg: z.number() });
/** A box standing on the ground: its middle, its size, and its height. */
export const boxSchema = spot.extend({ w: positive, d: positive, h: positive });
const patch = spot.extend({ w: positive, d: positive });

/** A flight of steps up to a porch, going north from `z`. The last one is the landing, `topM` deep. */
const stepsSchema = spot.extend({
  w: positive,
  rises: z.number().int().min(1),
  riseM: positive,
  treadM: positive,
  topM: positive,
  /** Which sides have a handrail. */
  rails: z.enum(['none', 'west', 'both']).default('west'),
});

export const yardSchema = z.object({
  seed: z.string().min(1),
  /** Which way the view builds the house. */
  style: z
    .enum([
      ...([
        'gold',
        'blue',
        'single',
        'red',
        'hall',
        'brick',
        'sage',
        'white',
        'butter',
        'manor',
      ] as const),
      ...(['grange', 'slate', 'cedar', 'farm', 'inn'] as const),
    ])
    .default('gold'),
  /** Where the player can walk. */
  walk: z.object({ minX: z.number(), maxX: z.number(), minZ: z.number(), maxZ: z.number() }),
  spawn: spot.extend({ yawDeg: z.number(), pitchDeg: z.number() }),
  boxes: z.object({
    house: boxSchema,
    /** One that's `open` has steps up to it and boards to walk on, with a railing along its front either side of them. */
    porch: boxSchema.extend({ open: z.boolean().optional() }).optional(),
    /** A small lot may have no garage, and be open to the street. */
    garage: boxSchema.optional(),
    car: boxSchema,
    fenceWest: boxSchema.optional(),
    fenceEast: boxSchema.optional(),
    fenceSouthWest: boxSchema.optional(),
    fenceSouth: boxSchema.optional(),
    fenceSouthEast: boxSchema.optional(),
  }),
  /** What the fences are: wooden pickets and boards, or low chain link. */
  fence: z.enum(['wood', 'wire']).default('wood'),
  /**
   * Whatever else is solid: the rest of a big building, or a bench. `is` says what to draw there. Without it,
   * the house's own style draws it.
   */
  blocks: z
    .array(
      boxSchema.extend({
        on: z.enum(['wall', 'wood']),
        is: z
          .enum([
            ...([
              'hedge',
              'gate',
              'bench',
              'coop',
              'woodpile',
              'woodshed',
              'bins',
              'barn',
            ] as const),
            // Somebody's car, with the snow packed in round it. It drives off once it's been dug out (leavers.ts).
            'stuck',
          ])
          .optional(),
      }),
    )
    .default([]),
  /** Raised floors with a roof over them, open at the sides. You can walk on them, and no snow falls there. */
  decks: z.array(boxSchema).default([]),
  /** Nobody has parked here today. The `car` box is still where it would be. */
  noCar: z.boolean().default(false),
  posts: z.array(
    spot.extend({
      kind: z.enum([
        'pine',
        'bare',
        'mailbox',
        'birch',
        'bush',
        'maple',
        'oldMaple',
        'barrel',
        'birdhouse',
        'column',
        'flagpole',
        'marker',
        'fountain',
        'lantern',
        'topiary',
      ]),
      r: positive,
      h: positive,
    }),
  ),
  driveway: patch.extend({ lessM: z.number().min(0) }),
  /**
   * The front walk, from the street. It can turn: `legs` are the rest of it, in order, and then `steps`. One with a
   * `line` goes off somewhere else, and gets a check of its own on the clipboard.
   */
  path: patch,
  legs: z
    .array(
      patch.extend({
        line: z.enum(['shed', 'bins', 'doors', 'right', 'second', 'third']).optional(),
      }),
    )
    .default([]),
  /** The snow on it lies just as the town's does (core/townSnow.ts), sidewalks and plowed-in cars and all, with nothing of its own. */
  asTown: z.boolean().default(false),
  /** Somewhere to dig a way through to, over the lawn from the walk: just outside a door. */
  trail: z.object({ x: z.number(), z: z.number() }).optional(),
  /**
   * A round trampoline standing on the lawn: `r` is out to the edge of its frame, `matR` how much of that is the mat, and
   * `h` how high it stands. The snow has drifted in round it, up to `driftM` out, and what's on the mat is a `share` of what
   * fell, up to `mostM`.
   */
  trampoline: spot
    .extend({ r: positive, matR: positive, h: positive, driftM: positive, share, mostM: positive })
    .optional(),
  /** What the walk is laid in. */
  paving: z.enum(['concrete', 'worn', 'road']).default('concrete'),
  steps: stepsSchema.optional(),
  /** A public sidewalk along the street, cleared already but for a few scraps this deep. No job counts it. */
  sidewalk: patch.extend({ leftM: z.number().min(0) }).optional(),
  /**
   * The end of the driveway, from the sidewalk to the road, cleared already but for a few scraps this
   * deep. The plough's bank along the road stops either side of it, so they can walk out onto the road, up to `toZ`.
   */
  apron: patch.extend({ leftM: z.number().min(0), toZ: z.number() }).optional(),
  /** How far along the road they can go each way, once they're out there past the end of the driveway. */
  onRoad: z.object({ minX: z.number(), maxX: z.number() }).optional(),
  /** The bank the snowplough left across the end of the driveway. */
  plowBank: patch.extend({ extraM: positive }).optional(),
  shovelSpots: z.array(spot.extend({ shovel: shovelId, yawDeg: z.number() })),
  /** Somebody in this house has made one, and which of them it is. Most yards haven't got one. */
  snowman: spot.extend({ yawDeg: z.number(), kind: snowmanKind }).optional(),
});

/** The ploughed road past every yard, and the snow the plough threw up along both sides of it. */
export const streetSchema = z.object({
  /** Its middle at the first house (the town has the others'), and how far to each side it's ploughed flat (m). */
  z: z.number(),
  halfM: positive,
  /** How far out the snow beside it takes to come up to its usual depth. */
  shoulderM: positive,
  /** The snow left on it, packed hard. */
  leftM: positive,
  /** How far past its edge the top of a bank is, how wide a bank, and how much it adds. */
  bank: z.object({ offM: positive, wideM: positive, extraM: positive }),
});

const compass = z.enum(['north', 'south', 'east', 'west']);

/** A spot along a street, on one side of it and facing it. `at` is how far east (or south) that is. */
const lotSchema = z.object({
  street: z.string().min(1),
  side: compass,
  at: z.number(),
});

const rowSchema = z.object({
  street: z.string().min(1),
  side: compass,
  offM: positive,
  highM: positive,
  at: z.array(z.number()).min(1),
});

/** The land between the roads: fields, the fences round them, and what stands about on a farm. All of it's in the town's metres. */
const farmsSchema = z.object({
  /** What decides where each bale was dropped, and how it's turned. */
  seed: z.string().min(1),
  /**
   * Three boards on a row of posts, `everyM` apart. Anything with an engine goes through them, from `fromMps` up, and each thing that
   * breaks takes this share of its speed (`slows`). On foot they're in the way, but there are gates, `gateM` wide, and they're open.
   */
  fence: z.object({
    highM: positive,
    everyM: positive,
    gateM: positive,
    thickM: positive,
    postM: positive,
    fromMps: positive,
    slows: share,
  }),
  /** A round bale on its side: how big round, how long, and how far they keep from the edge of a field. */
  bale: z.object({ r: positive, wideM: positive, edgeM: positive }),
  /** How far apart the rows of cut corn are, and the stalks along them. */
  corn: z.object({ rowM: positive, stalkM: positive }),
  fields: z.array(
    patch.extend({
      /** Corn leaves rows of stalks behind, which run east. */
      grows: z.enum(['corn', 'hay']),
      /** How far apart the rows they were dropped in are, and how far it is from one to the next. */
      bales: z.object({ rowM: positive, everyM: positive }).optional(),
    }),
  ),
  /** Each straight run of fence, and where along it the middles of its gates are. */
  lines: z.array(
    z.object({
      runs: z.enum(['east', 'south']),
      at: z.number(),
      from: z.number(),
      to: z.number(),
      gates: z.array(z.number()).default([]),
    }),
  ),
  /** Bales put away for the winter: how many `long` the bottom row is, with one less on top of that. */
  stacks: z
    .array(spot.extend({ runs: z.enum(['east', 'south']), long: z.int().min(2) }))
    .default([]),
  /** `w` is across the front of it. */
  buildings: z.array(
    boxSchema.extend({ is: z.enum(['barn', 'silo', 'shed', 'tractor']), faces: compass }),
  ),
});

/**
 * The town every yard is in, in metres: x runs east and z south, and the main street crosses the middle one
 * at 0, 0. A yard's own floor plan stays in its own metres, and this says where that is.
 */
export const townSchema = z.object({
  /** What the lie of the snow all over town comes from. */
  seed: z.string().min(1),
  name: z.string().min(1),
  /** The square of it that's on the map. */
  map: z.object({ minX: z.number(), minZ: z.number(), sideM: positive }),
  /** As far as anybody can walk. */
  walk: z.object({ minX: z.number(), maxX: z.number(), minZ: z.number(), maxZ: z.number() }),
  streets: z
    .array(
      z.object({
        id: z.string().min(1),
        /** Which way it runs, where its middle is the other way, and where it starts and ends. */
        runs: z.enum(['east', 'south']),
        at: z.number(),
        from: z.number(),
        to: z.number(),
        /** How far to each side of its middle it's ploughed. */
        halfM: positive,
        /** Which sides have a sidewalk. */
        walks: z.array(compass).default([]),
        /** It's there under the snow, but no plough has been along it. */
        snowed: z.boolean().default(false),
        /** A side street, that the town pays somebody with a plow of their own to do. It does the rest itself. */
        hired: z.boolean().default(false),
      }),
    )
    .min(1),
  /**
   * Piles too deep for a car or a person, where a road is shut. `faces` is the side you'd come up to it from. One that
   * `gives` is a long drift, which a truck blower can eat its way through.
   */
  closed: z
    .array(patch.extend({ h: positive, faces: compass, gives: z.boolean().default(false) }))
    .default([]),
  /** From a street's edge to the middle of its sidewalks, and how wide those are. */
  sidewalk: z.object({ offM: positive, wideM: positive }),
  /** Where each of the houses is. `frontM` is from the middle of its yard to the middle of its street. */
  homes: z.array(
    lotSchema.extend({
      house: z.string().min(1),
      frontM: positive,
      /** It's only the ground in front of this landmark, which stands in it just as it is. */
      before: z.string().min(1).optional(),
    }),
  ),
  /** Everybody else's: plain houses with no yard to play in. `frontM` is to the middle of the house. */
  others: z.array(
    lotSchema.extend({
      frontM: positive,
      w: positive,
      d: positive,
      h: positive,
      wall: colour,
      door: colour,
      roof: colour,
      /** A great big one: two tall floors in stone under a steep roof, that shows from a long way off. */
      grand: z.boolean().default(false),
      /** A farmhouse: two floors under a steep roof, with a porch all along the front. */
      farm: z.boolean().default(false),
    }),
  ),
  /**
   * Grounds with an iron fence all round them, and a tall clipped hedge inside that. `x`, `z`, `w` and `d` are where the
   * hedge runs. There's one gate, across the `street` that goes in, `gapM` wide between its posts, with the `name` over it.
   */
  grounds: z
    .array(
      patch.extend({
        name: z.string().min(1),
        street: z.string().min(1),
        gapM: positive,
        hedge: z.object({ highM: positive, wideM: positive, everyM: positive }),
        fence: z.object({ highM: positive, outM: positive }),
        posts: z.object({ sideM: positive, highM: positive }),
      }),
    )
    .default([]),
  /** Buildings with a look of their own, and no yard to play in. `w` is along the street. */
  landmarks: z.array(
    lotSchema.extend({
      id: z.enum(['bar', 'station', 'store', 'welcome', 'home']),
      /** What the map calls it, if it's a place to go to. */
      name: z.string().min(1).optional(),
      /** Where a car stops for it, from its own middle, if that isn't by the road out front. `nose` is facing it, or backed up to it. */
      stop: spot.extend({ nose: z.enum(['in', 'out', 'along']).default('along') }).optional(),
      frontM: positive,
      w: positive,
      d: positive,
      h: positive,
      /** What stands out in front of it, from its own middle. `is` says what, where that's more than a post. */
      posts: z
        .array(
          z.object({
            x: z.number(),
            z: z.number(),
            r: positive,
            is: z.enum(['pump', 'leg', 'thing']).optional(),
          }),
        )
        .default([]),
    }),
  ),
  /**
   * Concrete somebody keeps clear, out as far as the road, and how high the snow off it is heaped round the edge.
   * With `tar` it's a parking lot, and any concrete lies over that.
   */
  pads: z
    .array(
      patch.extend({
        tar: z.boolean().default(false),
        heapM: z.number().min(0).default(0),
        /** It's by a road that's still under the snow, so it is too, till that's been plowed. */
        snowed: z.boolean().default(false),
      }),
    )
    .default([]),
  /** Hills that rise straight up out of the flat, past where anybody can walk: `h` is how high, all along the middle. */
  hills: z.array(patch.extend({ h: positive })).default([]),
  /**
   * Cars left at the side of a street when the plough came. Their middles are `inM` in from its edge, and it
   * went round them, `roundM` further in than usual, with this much more of a bank up against them.
   */
  parked: z
    .array(
      lotSchema.omit({ at: true }).extend({
        at: z.array(z.number()).min(1),
        inM: positive,
        roundM: positive,
        heapM: positive,
      }),
    )
    .default([]),
  /** What stands in a row between a road's edge and its sidewalk, `offM` out, at each of these places. */
  poles: rowSchema,
  /** More poles, out along other roads. */
  lines: z.array(rowSchema).default([]),
  /** The last pole of a row is tied in to another row that's this near (m). */
  tieM: positive,
  lamps: rowSchema,
  /** The trees. `clearM` is how far they keep from a road's edge. */
  woods: z.object({
    seed: z.string().min(1),
    /** Where they grow, and how many to a hectare. Past `beltZ` there are more of them. */
    areas: z
      .array(
        patch.extend({
          perHa: positive,
          beltZ: z.number().optional(),
          beltPerHa: positive.optional(),
          /** How much taller than usual they are. */
          tall: positive.default(1),
        }),
      )
      .min(1),
    clearM: positive,
    /** Open ground, with nothing growing on it. */
    lawns: z.array(patch).default([]),
  }),
  farms: farmsSchema.optional(),
  /** How far out from the yard they're in anything is drawn. The haze has most of it by then. */
  seenM: positive,
});

export const playerSchema = z.object({
  radiusM: positive,
  eyeM: positive,
  walkMps: positive,
  runMps: positive,
  accelPerS: positive,
  /** How much slower deep snow makes you with a blade at work, and how far you must sink for the full slowdown. */
  deepSlow: share,
  deepM: positive,
  /** The most that any snow slows just walking. */
  wadeMost: share,
  /** The tallest rise you can step up within `probeM`, and how much a climb slows you. */
  climbM: positive,
  probeM: positive,
  climbSlow: share,
  heightPerS: positive,
  pitchMinDeg: z.number().min(-89).max(0),
  pitchMaxDeg: z.number().min(0).max(89),
  /** Footprints: how far apart, how far to each side, how big, and how hard they pack. */
  step: z.object({
    strideM: positive,
    runStrideM: positive,
    sideM: positive,
    radiusM: positive,
    pack: share,
  }),
  /** A hop: how fast they leave the ground, what pulls them back, and how much of that very deep snow takes (0 to 1). */
  hop: z.object({ upMps: positive, gravity: positive, deepTakes: share }),
  /** A trampoline. `sagPerS` is how quickly the mat gives and comes back: higher is stiffer. */
  bounce: z.object({
    /** Snow thinner than this on it doesn't matter, and this much of the mat has to be that clear before it springs. */
    thinM: positive,
    clearShare: share,
    sagPerS: positive,
    /** Off a mat at rest, what each bounce adds with the button down, and the most there ever is (m/s). */
    firstMps: positive,
    gainMps: positive,
    mostMps: positive,
    /** How much of it's left with the button up, and through snow, and slower than this it's over. */
    keeps: share,
    muffled: share,
    restMps: positive,
    /** How far the mat gives under somebody standing on it (m), and how much of the last of the snow each landing shakes off. */
    standsM: positive,
    shakes: share,
    /** How fast they get about in the air over it, as a share of walking. */
    walkShare: share,
  }),
  /** Stamina runs from 0 to 1. */
  stamina: z.object({
    regenPerS: positive,
    regenDelayS: z.number().min(0),
    runPerS: positive,
    throwSoft: share,
    throwHard: share,
  }),
});

/** A digging tool. Quality is how fast it cuts and how much it lifts. */
export const toolSchema = z.object({
  name: z.string().min(1),
  /** For a button, where there's no room for all of it. */
  short: z.string().optional(),
  bladeW: positive,
  bladeL: positive,
  /** How deep under the surface it bites (m). */
  biteM: positive,
  /** How far one scoop pushes, on top of any walking (m). Negative pulls toward you. */
  strokeM: z.number(),
  /** How fast it pushes when empty (m/s). A full blade goes at about half that. */
  pushMps: positive,
  /** The share of walking speed they keep while it's in the snow and empty. Full, it's a third less. */
  digWalk: share.default(0.6),
  /** Getting it into the snow, and getting the load up. */
  plungeS: positive,
  liftS: positive,
  /** The most it lifts in one scoop (cubic metres). */
  liftM3: positive,
  /** A tool that shoves snow along the ground instead of lifting it. */
  push: z
    .object({
      /** How far ahead it goes down, and how much snow behind its edge it sweeps along (m). */
      nearM: positive,
      thickM: positive,
      /** How suddenly the pile that sticks it does so: higher is easy going until near the end. */
      hardness: positive,
      /** Swerving sheds snow, but a push stays as heavy as it got. It takes this many metres to ease right off. */
      easeM: positive,
      /** How much harder it gets for every metre the blade swings sideways, times how loaded it is. */
      swingPerM: z.number().min(0),
      /** Walking speed behind an empty one: a slow, heavy walk. */
      walkShare: share,
      /**
       * Nearly too heavy, it goes in short shoves. From how hard it pushes back (0 to 1), how far the
       * body walks up behind the blade before the arms shove it on (m), how long a shove takes, the
       * longest wait for one, and how much the blade still creeps in between.
       */
      /** Creeping along slower than this between shoves, it makes no sound and throws up no powder (m/s). */
      quietMps: positive,
      heft: z.object({
        from: share,
        gapM: positive,
        shoveS: positive,
        waitS: positive,
        creep: share,
      }),
      /**
       * Turned to one side: how far round, how quickly, and how much of a light pile slides along it and off the end (0 to
       * 1). The heavier that gets the more of it holds together and goes on ahead, so it still sticks in the end.
       */
      angle: z.object({
        deg: positive.max(45),
        swingDegPerS: positive,
        slides: share,
      }),
      /** How far ahead of the edge the snow it moves comes to rest, and how much a big pile sheds sideways. */
      leanM: positive,
      rollM: z.number().min(0),
      /** How far above what fell the pile stands before the top of it tumbles down the front (m). */
      crestM: positive,
      /** How far out its ends press the snow on either side into a wall, and how firm that is. */
      wall: z.object({ wide: positive, pack: share, churn: share }),
      /**
       * The pile gets squeezed as it's pushed: how fast (a metre), how far ahead of the blade that
       * reaches (m), and how packed it can get. It rolls over itself on the way, which evens out the
       * top of it this fast (a metre). Snow thinner than `thinM` isn't part of it.
       */
      firm: z.object({
        perM: positive,
        reachM: positive,
        most: share,
        evens: z.number().min(0),
        thinM: positive,
      }),
      /** A pile this much deeper than what fell, all across the blade, has nowhere to go (m): it's up against a wall. */
      jamM: positive,
      /** Coming down on snow this much deeper than what fell means landing behind a pile (m). */
      pileM: positive,
      /** Letting go: how long the pusher takes to come up (s). */
      doneS: positive,
      /** It pats the pile's near face as it leaves, so it stands instead of sliding back. */
      patM: positive,
      patPack: share,
      patChurn: share,
    })
    .optional(),
  /** A machine on wheels that eats its way along, and throws what it eats out of a chute. */
  blow: z
    .object({
      /** How far ahead of their feet its mouth is, and how close it gets when there's something in the way (m). */
      nearM: positive,
      closeM: positive,
      /** Up against something, it pulls this much closer before it stops them (m), and eases back out this fast. */
      givesM: positive,
      easeMps: positive,
      /** How fast it pulls itself along with nothing in front of it, and how fast it can be dragged back (m/s). */
      paceMps: positive,
      backMps: positive,
      /**
       * The snow in a metre of its way that brings it down to half pace (kg), how suddenly that comes on, and
       * the least it ever goes, so it's never stuck.
       */
      halfKg: positive,
      hardness: positive,
      creepMps: positive,
      /** How long it takes to get up to speed, and to come to rest (s). */
      startS: positive,
      stopS: positive,
      /** The thin film it can't get down to (m). */
      filmM: positive,
      /** How quickly it can be swung round while it's working, and while it's only being wheeled about. */
      turnDegPerS: positive,
      wheelDegPerS: positive,
      /** The share of walking speed they keep, wheeling it about, and of that going sideways behind it. */
      walkShare: share,
      asideShare: share,
      /** The biggest step its wheels will take (m). */
      stepM: positive,
      /** The chute: how far behind the mouth and how high it is (m), how far round it goes and how quickly. */
      chute: z.object({
        backM: positive,
        upM: positive,
        aroundDeg: positive,
        swingDegPerS: positive,
        /** Which way it points to begin with: left (-1), straight on or right (1). */
        starts: z.number().int().min(-1).max(1),
      }),
      /**
       * What comes out of it: how far it goes (m), and how heavy a cubic metre has to be to go only half as
       * far (kg). It comes in a lump every `everyS`, that lands up to `scatterM` out and `spreadM` wide.
       */
      out: z.object({
        farM: positive,
        halfKgPerM3: positive,
        everyS: positive,
        scatterM: positive,
        spreadM: positive,
        flightS: positive,
        flightPerM: positive,
        pieceM: positive,
        /** How far short of a fence it's kept, so it piles up on this side of it (m). */
        fenceM: positive,
      }),
    })
    .optional(),
});

export const toolsSchema = z.object({
  minReachM: positive,
  reachM: positive,
  hands: toolSchema,
  shovels: z.object({
    red: toolSchema,
    steel: toolSchema,
    pusher: toolSchema,
    blower: toolSchema,
  }),
  /** The car brush. Its head follows where you look while the button's held. */
  brush: z.object({
    name: z.string().min(1),
    /** The head: how wide a swath it clears, and how thick the bristles are front to back. */
    headW: positive,
    headM: positive,
    /** From the head to the end of the handle. */
    longM: positive,
    reachM: positive,
    /** Tilting the view this far up (radians) carries it from the near edge of the roof to the far one. */
    roofTilt: positive,
    /** How fast the head goes at most, how quickly it gets going, and how closely it follows the view. */
    moveMps: positive,
    speedUpMps2: positive,
    followPerS: positive,
    /** Turning to lie across a stroke: at most this quickly (radians a second), over about `1 / turnPerM`. */
    turnPerS: positive,
    turnPerM: positive,
    /** The snow in front that slows it right down (m³). */
    heavyM3: positive,
    /** Lifting off one side of the car and coming down on another. */
    hopS: positive,
    /** How thick the snow clinging to a window is. */
    clingM: positive,
  }),
  /** How soft the edge of a cut is. */
  edgeM: positive,
  /** Hold the button and the blade stays down until it's full, you look away, or you rest this long. */
  restS: positive,
  lookUpDeg: positive,
  turnDeg: positive,
  /** Once it's in, a scoop always goes at least this share of its stroke, so a tap still digs. */
  leastStroke: share,
  /** A shovel goes in at a slant, and cuts a ramp this long behind its edge. */
  entryM: positive,
  /** What it cut on the way in rides up onto it over this much of the push (m). */
  slideOnM: positive,
  /** The share of the snow that rolls off the sides instead of riding the blade. */
  spill: share,
  /** How quickly the blade's level follows the ground, up and down (rise over run). */
  /** How far ahead of a shovel the snow it bunches up lies (m), and the pile that all but stops one (kg). */
  bunchM: positive,
  bunchKg: positive,
  followUp: positive,
  followDown: positive,
  /** Tossing a load: it lands where you aim, up to reachM away. Nearer than gentleM it's tipped out. */
  toss: z.object({
    /** The share of a lift that has to happen before the snow can be thrown. */
    afterLift: share,
    releaseS: positive,
    /** When the next scoop can start, and when the arms are back. */
    againS: positive,
    totalS: positive,
    gentleM: positive,
    reachM: positive,
    minM: positive,
    /** The tallest thing to throw over, from right up against it (m). What hits anything taller drops at its foot. */
    overM: positive,
    flightS: positive,
    flightPerM: positive,
  }),
  /** Tipping a load out to one side: when it leaves, when the
   * next scoop can start and the arms are back, and how far beside and ahead of them it lands. */
  dump: z.object({
    tipS: positive,
    againS: positive,
    totalS: positive,
    asideM: positive,
    aheadM: positive,
  }),
  /**
   * Pushing snow down a flight of steps, one at a time: how far off a step can be (m), and how far to either side they can
   * aim along it. A strip up to `trimM` wide by a rail or the end of it goes too. A step is worth a push while more than
   * `worth` of it has over `leaveM` of snow, though under `crumbs` of it can wait till the ones below are done. `mostDrag`
   * is the most the pile within `feelM` ahead slows it, and it goes over in lumps of `tellM3`. They stay at least `walkM`
   * behind the blade.
   */
  steps: z.object({
    reachM: positive,
    asideM: positive,
    trimM: positive,
    leaveM: positive,
    worth: share,
    crumbs: share,
    feelM: positive,
    mostDrag: share,
    tellM3: positive,
    walkM: positive,
    /**
     * Where it comes to rest: up to `leanM` ahead of the blade, `bunchM` deep while it's on the step, and `crestM` below
     * it. Away from the step it can stand `risesPerM` higher, and it goes no further than `farM`. A ridge up to `ridgeM`
     * beside the blade and `ridgeHighM` deep, left by the push before, comes along.
     */
    pile: z.object({
      leanM: positive,
      crestM: positive,
      bunchM: positive,
      risesPerM: positive,
      ridgeM: positive,
      ridgeHighM: positive,
      farM: positive,
    }),
  }),
  /** A pile the pusher is stuck in: the share of its weight left when it will push again, and how near
   * a blade has to be, over how much of its width, to be up against it. What's within `frontM` ahead can be let
   * go by itself, once it's cut off from the rest by snow under `apartM` deeper than what fell (m) and
   * weighs under `cutShare` of what sticks. */
  stuckPile: z.object({
    lightShare: share,
    cutShare: share,
    touchM: positive,
    touch: share,
    frontM: positive,
    apartM: positive,
  }),
  /**
   * A tossed load flies as clumps of about m3Each, and each lands as a mound spreadM wide. Packed snow and
   * broken ice fly apart `heavyScatter` times as far and come to rest `heavySpread` times as wide.
   */
  clump: z.object({
    m3Each: positive,
    max: count,
    scatterM: positive,
    spreadM: positive,
    heavyScatter: positive,
    heavySpread: positive,
  }),
  grabM: positive,
  putDownM: positive,
  /** Whether a shovel can be put down and picked up again. If not, that button changes tools. */
  putsDown: z.boolean(),
});

export const throwingSchema = z.object({
  ballR: positive,
  ballM3: positive,
  /** Scooping up a handful near you, how far in front, and how far it looks for snow. */
  gatherS: positive,
  /** When, in a gather, the hand closes on the snow. */
  scoopS: positive,
  nearM: positive,
  nearSearchM: positive,
  /** Taking out one you carry. */
  drawS: positive,
  /** A full windup. Then, from letting go of the button: when the ball leaves, and when the arm is back. */
  windS: positive,
  releaseS: positive,
  recoverS: positive,
  slowMps: positive,
  fastMps: positive,
  /** A throw leaves a little above where you look, as an arm does. */
  liftDeg: z.number(),
  handM: z.object({ right: z.number(), up: z.number(), ahead: z.number() }),
  gravity: positive,
  lifeS: positive,
  /** Snowballs you can carry with no container, and the time to pack an armful into them. */
  pocket: count,
  packS: positive,
  /** A throw at or over this much power is a hard one. */
  hardPower: share,
});

/** Something to light and throw (core/toys.ts). */
const toySchema = z.object({
  name: z.string().min(1),
  /** What it goes by on a button. */
  short: z.string().min(1),
  /** How long it takes to light, and how long it burns from then. Held on to, it's thrown with `dropS` left. */
  lightS: positive,
  fuseS: positive,
  dropS: positive,
  /** How fast a tap tosses it, and a full windup throws it. */
  slowMps: positive,
  fastMps: positive,
  /** Half of how long it is (m), and how much of its speed it keeps off something hard. */
  r: positive,
  bounce: share,
  blast: z.object({
    /** The hole it makes in the snow: how far across from the middle, and the most it digs down (m). */
    r: positive,
    digM: positive,
    /** Past the hole it only takes the top off: this much (m), out to this many times as far. */
    dusts: z.object({ by: z.number().min(1), m: z.number().nonnegative() }),
    /** Ice breaks up this far out, as a share of the hole. */
    cracks: share,
    /** This share of what was in there is a cloud of powder from then on, and blows away. */
    mist: share,
    /** How many lumps the rest goes up as. This share of them comes straight back down in the hole. */
    clumps: count,
    back: share,
    /** How far out the rest come down (m), and how fast they go up (m/s). */
    outM: z.tuple([positive, positive]),
    upMps: z.tuple([positive, positive]),
    /** It shakes the snow off a car this near, this share of it. */
    car: z.object({ m: positive, share }),
    /** This far or nearer from it to the side of a snowman, his head comes off, or there's nothing left of him but a stump. */
    snowman: z.object({ headM: positive, allM: positive }),
    /** Anybody on a porch this near jumps. */
    startlesM: positive,
    /** It shoves whoever's standing this near, this hard right beside it (m/s). */
    shove: z.object({ m: positive, mps: positive }),
  }),
});
export const toysSchema = z.record(toyId, toySchema);

/** How high its middle is, and how far that is to his left and out in front, for one who leans (m). */
const manPart = z.object({
  r: positive,
  y: positive,
  x: z.number().optional(),
  z: z.number().optional(),
});
const ballPart = manPart.extend({ hp: z.number().int().min(0) });
/** What he looks like besides is in view/snowmanView.ts. With no middle he's two balls high. */
const snowmanKindSchema = z.object({
  base: ballPart,
  middle: ballPart.optional(),
  head: ballPart,
  hat: manPart,
  /** The snow there is in him to fly about, next to the biggest (1). */
  snow: positive,
});
export const snowmanSchema = z.object({
  kinds: z.record(snowmanKind, snowmanKindSchema),
  /** Hits a hard throw is worth. A regular one is worth 1. */
  hardDamage: count,
  spillM3: z.object({ head: positive, middle: positive, base: positive }),
  /** How many lumps he goes up in when something blows him to bits. */
  bits: count,
  rebuildS: positive,
  /** And after he's been blown to bits. */
  blownS: positive,
  rebuildClearM: positive,
});

/** A place to clear. Pay, supplies and more jobs can hang off this later. */
export const jobSchema = z.object({
  name: z.string().min(1),
  /** Which paved part of the yard, and the shovel you start with. */
  area: z.enum(['path', 'driveway']),
  shovel: shovelId,
  /** Others they bring along, to switch to. */
  also: z.array(shovelId),
  /** And when there's ice about. */
  onIce: z.array(shovelId),
  /** A spot counts as clear with less snow than this. The outermost edge isn't counted. */
  clearM: positive,
  insetM: z.number().min(0),
  /** Ice still on it counts like this many times as much snow. */
  iceAs: positive,
  /** The share that finishes it, and how long the last scraps take to blow away. */
  doneShare: share,
  /** The clipboard. jobs.ts says what each one does. */
  eraseShare: share,
  signS: positive,
  awayS: positive,
  lines: z.object({
    path: z.string().min(1),
    driveway: z.string().min(1),
    car: z.string().min(1),
    trail: z.string().min(1),
    /** Walks that go off somewhere else in the yard (`line` on a leg of it). */
    shed: z.string().min(1),
    bins: z.string().min(1),
    /** The way out of a barn: its doors, and the other wheel's track. And the second and third of three cars in a row. */
    doors: z.string().min(1),
    right: z.string().min(1),
    second: z.string().min(1),
    third: z.string().min(1),
  }),
  /** The only lines they want done, if it isn't all of them. */
  only: z
    .array(z.enum(['path', 'driveway', 'car', 'trail', 'shed', 'bins']))
    .min(1)
    .optional(),
  trail: z.object({
    wideM: positive,
    openM: positive,
    shutM: positive,
    endM: positive,
    everyNth: count,
  }),
  car: z.boolean(),
  carCounts: positive,
  out: z.object({
    spareM: z.number().min(0),
    tailM: z.number().min(0),
    steerM: positive,
    crumbM: z.number().min(0),
    openM: positive,
    shutM: positive,
    intoM: z.number(),
  }),
  sweepS: positive,
  /** How often it's measured (ticks). */
  everyTicks: count,
  /** The orange markers along both edges: how far apart, how far out, how tall. */
  stakes: z.object({ everyM: positive, outM: z.number().min(0), highM: positive }),
  /** Where they start on it, and where its icy patch is, if that isn't where the yard says. */
  spawn: yardSchema.shape.spawn.optional(),
  iceAt: patch
    .partial({ w: true, d: true })
    /** The most snow there is on it (m), where it's the whole walk that froze and nothing much has fallen since. */
    .extend({ dustM: z.number().min(0).optional() })
    .optional(),
});

/** What can go on the front of a truck. Only one of them's on it at a time. */
const fitted = z.enum(['plow', 'thrower']);

/** Roads to clear as a job. routes.ts says what each one does. */
export const routeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** What it's called where they pick it. */
  pick: z.string().min(1),
  /** What has to be on the front of the truck for it. */
  needs: fitted,
  streets: z.array(z.string().min(1)).min(1),
  house: z.string().min(1),
  start: spot.extend({ yawDeg: z.number() }),
  /** The road itself, if that's to be cleared from one end to the other. */
  road: z
    .object({
      label: z.string().min(1),
      wideM: positive,
      clearM: positive,
      cornerM: z.number().min(0),
      doneShare: share,
    })
    .optional(),
  /** Or the drift that shuts it off, if that's the job. */
  gate: z
    .object({
      label: z.string().min(1),
      wideM: positive,
      laneM: positive,
      leastM: positive,
      overM: positive,
      doneShare: share,
    })
    .optional(),
  everyTicks: count,
  /** Something to say to anybody who digs through what shuts it off by hand. routes.ts says more. */
  dugByHand: z.string(),
});

/** Everything they can drive that isn't the little car. */
const vehicleId = z.enum(['truck']);

/** The time of day, as far as the sky goes. */
const hour = z.enum(['morning', 'midday', 'afternoon', 'evening']);
/** The same, and what it's like as the garage door goes up. Nobody works by that. */
const skyHour = z.enum([...hour.options, 'sunrise']);

/**
 * One go at a job, as either mode hands it to the yard: where, what fell, and what they've got with
 * them. The first shovel is the one in hand. The yard plays it and never knows which mode wrote it.
 */
export const recipeSchema = z.object({
  house: z.string().min(1),
  storm: stormId,
  icy: z.boolean(),
  tools: z.array(toolId).min(1),
  /** It's only the front walk they're here for (houses.ts, `walk`), and not the driveway. */
  walk: z.boolean().optional(),
  /** It's only the one thing that can't wait they're here for (houses.ts, `errand`), and not the whole yard. */
  errand: z.boolean().optional(),
  /** Nobody has plowed the roads yet, and there's something with a blade on it out front. */
  plow: z.boolean().optional(),
  /** What's on the front of what they drive, whatever the job is. The town plows for itself, all but the loop. */
  fitted: fitted.optional(),
  /** They've been through the drift that shut the loop off, so there isn't one any more. */
  opened: z.boolean().optional(),
  /** The road they're to plow, if that's the job and not the yard. */
  route: z.string().min(1).optional(),
  /** What the sky's like. Without one it's the look's own, a winter afternoon. */
  hour: hour.optional(),
  /** What they've come in, and anything else of theirs, left out front in this order. */
  rides: z.array(z.enum(['car', ...vehicleId.options])).optional(),
});

const line = z.string().min(1);

/** Everything on a clipboard that can get a check of its own. */
const lineId = z.enum([
  ...(['path', 'driveway', 'car', 'trail', 'shed', 'bins', 'doors', 'right'] as const),
  ...(['second', 'third'] as const),
]);

/** Career: who calls, what they pay, and what falls each night. career.ts says what each one does. */
export const careerSchema = z.object({
  tools: z.array(toolId).min(1),
  parts: z.array(hour.exclude(['evening'])).min(1),
  quitPays: share,
  roundTo: count,
  carPays: count,
  /** How many more jobs call each day than there's time for, and the most there ever are, as many as fit across a phone. */
  spare: count,
  most: count,
  /** The hours by which a job that can't wait has to be done, as somebody would say them. */
  dueBy: z.object({ morning: z.string().min(1), midday: z.string().min(1) }),
  missions: z.object({
    /** How many are on the board at once. */
    atOnce: count,
    list: z.array(z.string().min(1)),
  }),
  /** The parts of the story: how each one opens, after the first, and where it ends. career.ts says how that goes. */
  chapters: z.array(
    z.object({
      title: line,
      opens: z
        .object({
          ...{ says: line, next: line, about: z.string().min(1) },
          saving: z.object({ text: line, jar: line }),
          ready: z.object({ text: line, jar: line }),
        })
        .optional(),
      /** With this mission done, and everything before it, the first time they drive off in that. */
      ends: z
        .object({ says: line, next: line, last: z.string().min(1), ride: vehicleId })
        .optional(),
    }),
  ),
  /** Who calls in the first days, by neighbor. career.ts says how it goes. */
  firstDays: z.object({
    opens: z.string().min(1),
    few: z.array(z.string().min(1)).min(1),
    longWalks: z.array(z.string().min(1)).min(1),
  }),
  /** What anybody's first finished job for somebody pays, times over, and anything with a time it's due by. Never both. */
  double: positive,
  /** Somebody in a rush, who they've been to before. career.ts says how the days are picked. */
  urgent: z.object({
    who: z
      .array(
        z.object({
          id: z.string().min(1),
          /** What its card says instead, that day. */
          says: z.string().min(1),
          by: z.array(hour.extract(['morning', 'midday'])).min(1),
        }),
      )
      .min(1),
    first: count,
    everyDays: z.tuple([count, count]),
  }),
  /** It freezes now and then, once they've done the mission `after` is. career.ts says how. */
  ice: z.object({ after: z.string().min(1), everyDays: count, pays: count, lbPerDollar: positive }),
  gasPerMin: positive,
  firstTank: z.number().nonnegative(),
  neighbors: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        says: z.string().min(1),
        house: z.string().min(1),
        /** It's this road they want plowed (routes.ts), and not a yard. The house is only the nearest one. */
        route: z.string().min(1).optional(),
        /** They only want the front walk done, and not the driveway. */
        walk: z.boolean().default(false),
        pays: count,
        /** They call every day that they can. The rest take turns. */
        steady: z.boolean().default(false),
        /** They only call somebody who has one of these. */
        needs: z.enum([...toolId.options, ...fitted.options]).optional(),
        /** They only call till that's theirs, when there's something bigger to do at the same house. */
        until: toolId.optional(),
        /** They only call somebody who's finished this one. */
        after: z.string().min(1).optional(),
        /** They only call before there's a way through to the loop, or only after. */
        loop: z.enum(['shut', 'open']).optional(),
        /** They pay when it's finished, and nothing at all for some of it. */
        whole: z.boolean().default(false),
        /** What's different about it the first time, for one that's gold then. Only for those (career.ts, `missions`). */
        mission: z
          .object({
            /** What a link calls it (?day=hens). */
            id: z.string().min(1),
            /** What its card says, what they're told once they've got there, and what they hear once it's signed for. */
            says: line,
            asks: line,
            thanks: line,
            /** It's no use any later in the day than this, and it's back in the morning. */
            by: hour.extract(['morning', 'midday']).optional(),
            /** It waits for a night like this. Once it's called, it goes on calling. */
            snow: stormId.optional(),
            /**
             * It's on TV the morning before, so there's a day to get ready: what they say to have for it, and what falls
             * that night. Everybody's ground is frozen solid on the day.
             */
            freeze: z
              .object({
                buy: z.enum([...shovelId.options, 'salt', 'brush', 'snowshoes']),
                storm: stormId,
              })
              .optional(),
            /** What somebody has to say as each thing on the clipboard gets its check. */
            grumbles: z.partialRecord(lineId, line).optional(),
            /**
             * It's what they're selling that it pays for, and nothing else. This much (`takes`, whole dollars) comes off the price
             * of that, or somebody who's bought it already gets that much back, and then its card says `theirs`. They call once
             * somebody's saved this share of the price.
             */
            off: z.object({ ride: vehicleId, from: share, takes: count, theirs: line }).optional(),
          })
          .optional(),
        /** They only ever call about this the once, so after that it's no regular job. */
        once: z.boolean().default(false),
        /** They don't call every day: the first day they might, how many days apart, and never after these. */
        comes: z
          .object({
            from: count.default(1),
            every: count.default(1),
            notAfter: z.array(stormId).default([]),
          })
          .optional(),
      }),
    )
    .min(1),
  weather: z.object({
    /** What each storm does to the pay. */
    pays: z.record(stormId, positive),
    told: z.object({ afterS: positive, forS: positive }),
    /** The first nights, the same for everybody, and what's said about each by whoever they turn up for first. */
    first: z
      .array(z.object({ storm: stormId, says: z.object({ red: line, pusher: line }) }))
      .min(1),
    /** After that these are shuffled, and shuffled again once they've all fallen. The same for everybody, too. */
    deck: z.array(stormId).min(2),
    /** One that never falls till they own that. Till then it's one of the others. */
    waits: z.object({
      storm: stormId,
      needs: toolId,
      /** And till this mission's done. */
      done: z.string().min(1),
      meanwhile: z.array(stormId).min(2),
    }),
  }),
  shop: z.array(
    z.object({
      /** Snowshoes are worn, so they're never in hand or in the back of anything. */
      tool: z.enum([...shovelId.options, 'salt', 'brush', 'snowshoes', ...toyId.options]),
      says: z.string().min(1),
      price: count,
      /** It's no use to them before they own this: another tool, or something big enough to carry it. */
      needs: z.enum([...toolId.options, ...vehicleId.options]).optional(),
      /** The price is for one. They can buy as many as they like, this many at a time, and each is gone once it's used. */
      each: z.array(count).min(1).optional(),
    }),
  ),
});

/** Whoever's snowed in, and drives off once they've been dug out. leavers.ts says what each one does. */
const nose = spot.extend({ noseDeg: z.number() });
export const leaversSchema = z.object({
  pullMps2: positive,
  topMps: positive,
  turnM: positive,
  lookM: positive,
  waitM: positive,
  honkS: positive,
  doorsS: positive,
  who: z.array(
    z.object({
      id: z.string().min(1),
      /** Whose yard it's in, and which line on the clipboard it goes by: its engine starts once that's checked. */
      house: z.string().min(1),
      line: lineId.optional(),
      look: z.discriminatedUnion('is', [
        /** `tag` is what's on its aerial. */
        z.object({ is: z.literal('car'), paint: colour, tag: colour.optional() }),
        z.object({ is: z.literal('camper') }),
      ]),
      size: z.object({ w: positive, d: positive }),
      /** Where it stands till then, in that yard's metres. `noseDeg` is how far round from facing the road it's turned. */
      stands: nose,
      /** Where it drives to, one spot after another, in the town's. */
      goes: z.array(z.tuple([z.number(), z.number()])).min(2),
      /** How long after it's all been signed for (s). */
      afterS: z.number().min(0),
      /** Where it's left from the next morning on, if they ever come back. */
      later: nose.optional(),
      /** Something they'll sell out of the trunk of it there. */
      sells: toyId.optional(),
    }),
  ),
});

const lessonWhen = z.enum([
  'firstMorning',
  'firstWalk',
  'firstPay',
  'dayDone',
  'fullTrunk',
  'fewCall',
  'mission',
  'everybodyCalls',
  'urgent',
  'firstTool',
  'longWalk',
  'driveway',
  'storm',
]);

/** Every step there is to teach. When each is up, and what's done it, is in core/coach.ts. */
// prettier-ignore
const stepId = z.enum([
  'calls', 'pick', 'go', 'line', 'stop', 'over', 'fill', 'throw', 'look', 'more',
  'push', 'swap', 'ready', 'sign', 'home', 'inside', 'ware', 'buy', 'back', 'load', 'bed', 'open', 'stow',
  'park', 'ride', 'spot',
]);

/** What on the screen a step can sit beside. */
// prettier-ignore
const besideWhat = z.enum([
  'go', 'call', 'stick', 'nav', 'grab', 'main', 'clip', 'tool', 'again', 'news', 'buy', 'toBoard', 'bed',
  'trunk', 'row', 'board', 'doors', 'ride', 'spot',
]);

/** The cards about something new, and the steps. lessons.ts says what each part is for. */
export const lessonsSchema = z.object({
  waitS: positive,
  holdS: positive,
  ok: line,
  skip: line,
  sure: z.object({ title: line, says: line, keep: line, skip: line }),
  lookS: positive,
  wellS: positive,
  cards: z
    .array(
      z.object({
        id: line,
        /** What it's called in the list of them, for reading it again. */
        name: line,
        at: z.array(z.enum(['garage', 'board', 'yard', 'paid'])).min(1),
        when: lessonWhen,
        /** For one about the snow: which. */
        storm: stormId.optional(),
        title: line,
        says: line,
        shows: z
          .array(
            z.union([
              z.object({ yard: line, storm: stormId.optional() }),
              z.object({ tool: toolId }),
            ]),
          )
          .min(1)
          .max(3),
        /** Somebody who's played before can say so on it, and that's all of them. */
        skips: z.boolean().optional(),
      }),
    )
    .min(1),
  steps: z
    .array(
      z.object({
        id: stepId,
        beside: besideWhat,
        say: z.union([line, z.object({ touch: line, keys: line, pad: line })]),
        /** Said instead while there's a flight of steps below them to push clear. */
        onSteps: line.optional(),
        /** Said instead once they've found what it has them look for, and there's a button for it. */
        found: line.optional(),
      }),
    )
    .min(1),
});

/** The alarm that Career starts with. opening.ts says what each number is. */
export const openingSchema = z.object({
  beforeS: positive,
  before: line,
  at: line,
  buzz: z.object({ onS: positive, offS: positive }),
  shake: z.object({ deg: positive, m: positive, hz: positive }),
  upS: positive,
  dawnS: positive,
  look: z.object({ yawDeg: z.number(), pitchDeg: z.number() }),
  /** What day it is when they start, and the ones after that. */
  week: z.array(line).length(7),
  alarm: line,
  jar: line,
  note: z.object({ from: line, says: line }),
  says: line,
});

/** The weather on TV, the morning before the first freeze. news.ts says what each part of it is. */
export const newsSchema = z.object({
  beforeS: positive,
  lines: z
    .array(
      z.object({ says: line, ready: line.optional(), s: positive, low: z.boolean().optional() }),
    )
    .min(1),
  banner: z.object({ title: line, under: line, tag: line }),
  low: z.object({ title: line, temp: line }),
  offS: positive,
});

/** When a demo is over: one of these. editions.ts says what each one means. */
const demoEnd = z.discriminatedUnion('at', [
  z.object({ at: z.literal('afford'), tool: toolId }),
  z.object({ at: z.literal('job'), neighbor: z.string().min(1) }),
  z.object({ at: z.literal('day'), day: count }),
]);

/** What's in one edition of the game. */
const editionSchema = z.object({
  /** The name on the main screen, and what's under it. */
  title: z.string().min(1),
  under: z.string().min(1).optional(),
  arcade: z.boolean(),
  /** Two players in one yard. */
  friends: z.boolean(),
  /** The owner's own tools: live tuning. */
  workshop: z.boolean(),
  /** What its career is saved as, and the save a new one carries on from. */
  save: z.string().min(1),
  from: z.string().min(1).optional(),
  /** Only a demo has one. */
  ends: demoEnd.optional(),
  /** And it's over by the end of this day whatever they did, or nobody would have to reach `ends`. */
  lastDay: count.optional(),
});
export const editionsSchema = z.object({
  web: editionSchema,
  demo: editionSchema,
  full: editionSchema,
});

const savedKind = z.enum(['neighbors', 'tools', 'toys', 'rides', 'places', 'lessons', 'storms']);
/** What's become of ids that old saves still have in them. */
export const savesSchema = z.object({
  renamed: z.partialRecord(savedKind, z.record(z.string().min(1), z.string().min(1))),
  /** Whole dollars back for each. */
  gone: z.partialRecord(savedKind, z.record(z.string().min(1), z.number().int().min(0))),
});

/** Something Steam keeps, and what a career has to have for it: any one of these. */
export const achievementSchema = z.object({
  id: z.string().regex(/^[A-Z_]+$/),
  name: z.string().min(1),
  says: z.string().min(1),
  has: z.union([
    /** This many jobs finished in one day. */
    z.strictObject({ jobs: count }),
    z.strictObject({ own: z.union([toolId, vehicleId]) }),
    z.strictObject({ day: count }),
    /** A whole job finished with this and nothing else, ever. */
    z.strictObject({ only: toyId }),
  ]),
  /** Nobody hears of it till they have it. */
  hidden: z.boolean().default(false),
});

/** Something on the store's floor: its middle, and how far it runs each way (m). */
const solid = z.object({ x: z.number(), z: z.number(), w: positive, d: positive });
/** A peg, and where the middle of its price tag is from there. */
const slot = z.object({
  x: z.number(),
  y: positive,
  tag: z.object({ x: z.number(), y: z.number() }).default({ x: 0.33, y: -0.3 }),
});
const peg = z.object({ z: z.number(), y: positive });

/** The store they buy tools in. store.ts says what each one does. */
export const storeSchema = z.object({
  name: z.string().min(1),
  /** The doors out front, in the metres of the store as it stands in the town. store.ts says what each number is. */
  way: z.object({
    x: z.number(),
    w: positive,
    h: positive,
    senseM: positive,
    slideS: positive,
    passAt: share,
    inM: positive,
    throughM: positive,
    outM: positive,
  }),
  /** What the front of it is painted, out of the looks it can have. */
  paint: z.string().min(1),
  paints: z.record(
    z.string(),
    z.object({ boards: colour, walls: colour, shaded: colour, posts: colour, edge: colour }),
  ),
  room: z.object({ x: z.number(), w: positive, d: positive, h: positive }),
  start: z.object({ x: z.number(), z: z.number(), yawDeg: z.number(), pitchDeg: z.number() }),
  door: z.object({ x: z.number(), w: positive, leaveM: positive }),
  rack: z.object({ z: z.number() }),
  slots: z.tuple([slot]).rest(slot),
  /** Where whatever's too big to hang stands instead. */
  floor: z.object({ blower: spot.extend({ yawDeg: z.number() }) }),
  look: z.object({
    reachM: positive,
    withinDeg: positive,
    outM: z.number().min(0),
    easeS: positive,
  }),
  takeS: positive,
  againS: positive,
  newsS: positive,
  solids: z.object({
    rack: solid,
    counter: solid,
    backBar: solid,
    gate: solid,
    farGate: solid,
    coffee: solid,
    salt: solid,
    freezer: solid,
    dry: solid,
    produce: solid,
    dairy: solid,
    drinks: solid,
    endWall: solid,
    sideWall: solid,
  }),
  tills: z.array(z.number()).min(1),
  runs: z.array(solid),
});

/** What one of the things they drive has room for. */
const holds = z.object({
  /** What it's called on the button for picking it. */
  of: z.string().min(1),
  room: count,
  /** What the back of it is called. */
  name: z.string().min(1),
  tooBig: z.array(toolId),
});

/** Home, and the garage their tools hang in. garage.ts says what each one does. */
export const garageSchema = z.object({
  holds: z.object({ car: holds, truck: holds }),
  lifts: z.array(toolId).min(1),
  starts: z.literal('car'),
  way: storeSchema.shape.way,
  room: storeSchema.shape.room,
  opening: z.object({ x: z.number(), w: positive }),
  button: z.object({
    reachM: positive,
    openerM: positive,
    stopMps: positive,
    shutM: positive,
    wakeS: positive,
  }),
  bumperM: positive,
  start: storeSchema.shape.start,
  door: storeSchema.shape.door,
  wall: z.object({
    x: z.number(),
    from: z.number(),
    to: z.number(),
    low: positive,
    high: positive,
  }),
  slots: z.record(z.enum(['red', 'pusher', 'steel', 'brush', 'salt']), peg),
  parks: solid,
  calls: z.object({ x: z.number(), y: positive, w: positive, h: positive }),
  look: storeSchema.shape.look,
  stowS: positive,
  nextS: positive,
  newsS: positive,
  solids: z.object({ bench: solid, step: solid, shelves: solid, bay: solid }),
});

/** ice.ts says what each one does. */
export const iceSchema = z.object({
  patch: patch.extend({ thickM: positive, ragged: z.number().min(0) }),
  plateM: positive,
  chop: z.object({
    raiseS: positive,
    hitS: positive,
    doneS: positive,
    missM: positive,
    steel: z.object({ r: positive, takesM: positive }),
    red: z.object({ r: positive, takesM: positive }),
  }),
  cracks: z.object({
    reachM: positive,
    by: z.object({ steel: share, red: share }),
    givesAt: share,
    moreM: positive,
  }),
  pry: z.object({
    slabM: positive,
    s: z.object({ steel: positive, red: positive }),
    openSaves: share,
    least: share,
    hz: z.object({ steel: positive, red: positive }),
    liftM: positive,
    walkShare: share,
    nearM: positive,
    seesM: positive,
    bulk: positive,
  }),
  salt: z.object({
    /** What the shop calls it. */
    name: z.string().min(1),
    nearM: positive,
    farM: positive,
    r: positive,
    perS: positive,
    needs: positive,
    lbPerS: positive,
    tellLb: count,
  }),
  onSnow: z.object({
    perKg: positive,
    most: positive,
    kgPerS: positive,
    greys: positive,
    slushKg: positive,
  }),
  melt: z.object({ mPerS: positive, perM: positive, everyTicks: count }),
  slush: z.object({ pack: share, runs: share, soaksM: positive, eats: share }),
  clearM: positive,
});

/** A house to shovel at. Without a `yard` it's the one in yard.ts. */
export const houseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  yard: yardSchema.optional(),
  /** What the job is here, if it isn't the front walk. */
  job: jobSchema
    .pick({ name: true, area: true, insetM: true })
    .extend({
      car: z.boolean().default(false),
      /** What its line on the clipboard says, if that isn't the usual thing. */
      line: z.string().min(1).optional(),
    })
    .optional(),
  /** The front walk as a job of its own, at a house where the job's usually something else: where that starts and freezes. */
  walk: jobSchema.pick({ spawn: true, iceAt: true }).required().optional(),
  /** One thing here that can't wait, as a job of its own: what it's called, and the only lines there are on its clipboard. */
  errand: jobSchema
    .pick({ name: true, only: true, iceAt: true })
    .required({ name: true, only: true })
    .optional(),
  /** Whether it's one to pick in Arcade. */
  arcade: z.boolean().default(true),
  /** Where its icy patch is, and how big, if it isn't the usual size. */
  iceAt: patch.partial({ w: true, d: true }).optional(),
});

const curve = z.array(z.tuple([z.number(), z.number()])).min(2);
/** The parked car: a shape everything can bump into, and the snow on it. It stands in the yard's `car` box. */
export const carSchema = z.object({
  shape: z.object({
    /** How rounded its corners are, seen from above, and how high its floor is. */
    cornerM: positive,
    clearM: positive,
    /** How softly its top rounds over into its sides. */
    shoulderM: positive,
    /** How high the bumpers come, and how far the body stands back behind them at each end. */
    bumper: z.object({ y: positive, noseM: z.number().min(0), tailM: z.number().min(0) }),
    /** Heights along the middle, back to front: the body, then the cabin that rises out of it. */
    deck: curve,
    cabin: curve,
    /** Half the width of the roof and the glass, back to front. The middle stands `crownM` higher. */
    rail: curve,
    crownM: positive,
    axles: z.tuple([z.number(), z.number()]),
    /** A tyre's size, and how far in from the car's side it sits. */
    tyre: z.object({ r: positive, w: positive, inM: z.number().min(0) }),
    archM: positive,
    mirror: z.object({ z: z.number(), y: positive, outM: positive, w: positive, h: positive }),
  }),
  /** How close a body gets to it, and how far a blade's edge slips in under it. */
  standoffM: positive,
  tuckM: z.number().min(0),
  under: z.object({ driftM: z.number().min(0), blownM: positive }),
  snow: z.object({
    cellM: positive,
    depthM: positive,
    /** The deepest it ever lies: past this it would have slid off by itself. */
    mostM: positive,
    varyM: z.number().min(0),
    /** How far in from an edge the snow takes to reach its full depth. */
    lipM: positive,
    /** The steepest slope loose snow holds, on paint and on glass. */
    slopeLoose: positive,
    slopeGlass: positive,
    /** Loose snow deeper than this at an edge falls off. */
    shedM: positive,
    /** A spot is clear with less snow than this, and with less than this much still clinging. */
    clearM: positive,
    clearFilm: share,
    doneShare: share,
    /** How often it's measured (ticks). */
    everyTicks: count,
    settle: z.object({ passes: count, share: z.number().positive().max(0.25), minM: positive }),
    /** How it packs, slides and breaks when it's brushed. car.ts says what each one does. */
    slab: z.object({
      rises: z.number().min(1),
      reachM: positive,
      climbs: z.number().min(0),
      frays: share,
      crumbles: share,
      chunkM3: positive,
      givesM: z.number().min(0),
      runs: positive,
      sinksM: positive,
    }),
    /** The little that rides along in front of the brush, and the scraps it catches. car.ts says more. */
    ride: z.object({
      deepM: positive,
      squares: count,
      bankM: positive,
      crumbM: positive,
      tidyM: positive,
      flickM: positive,
    }),
    /** The little cap on each mirror. */
    mirrorM3: positive,
  }),
});

/** How something with an engine goes. drive.ts says what each number does. */
const goesSchema = z.object({
  frontM: positive,
  rearM: positive,
  twist: positive,
  settles: positive,
  topMps: positive,
  pullMps2: positive,
  brakeMps2: positive,
  backMps: positive,
  rollMps2: positive,
  windPerM: positive,
  steer: z.object({
    mostRad: positive,
    perS: positive,
    halfAtMps: positive,
    catches: share,
    nudge: positive,
  }),
  grip: z.object({
    front: positive,
    rear: positive,
    onSnow: positive,
    onBare: positive,
    stiff: positive,
    pullTakes: share,
    slideLeaves: share,
  }),
  slideMps2: positive,
  deep: z.object({
    fromM: positive,
    perM: positive,
    creepMps2: positive,
    creepMps: positive,
  }),
  sinks: share,
  ridePerS: positive,
  leans: positive,
  bounce: share,
  /** It bumps into things as three circles in a row. */
  round: z.object({ r: positive, alongM: positive }),
  /** Its engine next to the little car's: how high it sounds, and how loud. */
  sound: z.object({ pitch: positive, loud: positive }),
  camera: z.object({
    backM: positive,
    lookUpM: positive,
    easePerS: positive,
    idleS: positive,
    fovMore: positive,
    pitchDeg: z.number(),
  }),
});

/**
 * Where a blade goes on something they drive: how far ahead of its middle, how high up the front the post that lifts it
 * stands, and how heavy the whole thing is to stop next to the car.
 */
const plowMount = z.object({ aheadM: positive, postM: positive, heavy: positive });

/** A snowplow's blade, and the road snow it pushes. plow.ts says what each number does. */
export const plowSchema = z.object({
  cellM: positive,
  chunk: count,
  blade: z.object({
    w: positive,
    h: positive,
    angleDeg: z.number().min(5).max(60),
    swingDegPerS: positive,
    liftS: positive,
    liftsM: positive,
    pieces: z.number().int().min(3).max(41),
    leavesM: z.number().min(0),
  }),
  packs: share,
  rolls: positive,
  slope: positive,
  spillsAt: positive,
  spillPerS: positive,
  off: z.object({
    pastM: z.number().min(0),
    perMps: z.number().min(0),
    wideM: positive,
    bankM: positive,
    overM: z.number().min(0),
    leanM: positive,
    cut: positive,
    stands: positive,
  }),
  drag: z.object({
    per100kg: z.number().min(0),
    throwing: z.number().min(0),
    fullKg: positive,
    angledEases: z.number().min(0).max(1),
    scrape: z.number().min(0),
  }),
  stuck: z.object({ mps: positive, s: positive }),
  mounts: z.partialRecord(z.enum(['car', ...vehicleId.options]), plowMount),
  /** Who's selling one, and where it stands till it's sold, the same way something to drive does. */
  sale: z.object({
    name: z.string().min(1),
    says: z.string().min(1),
    price: count,
    stands,
  }),
});

/** The big blower for the front of a truck. thrower.ts says what each number does. */
export const throwerSchema = z.object({
  name: z.string().min(1),
  w: positive,
  h: positive,
  leavesM: z.number().min(0),
  liftS: positive,
  liftsM: positive,
  pace: z.object({
    mps: positive,
    halfKg: positive,
    hardness: positive,
    creepMps: positive,
    easeS: positive,
  }),
  drift: z.object({ kgPerM3: positive, fresh: share }),
  chute: z.object({
    aroundDeg: z.number().min(30).max(120),
    swingDegPerS: positive,
    upM: positive,
    backM: positive,
  }),
  out: z.object({
    farM: positive,
    halfKgPerM3: positive,
    scatterM: z.number().min(0),
    wideM: positive,
    everyS: positive,
    flightS: positive,
    flightPerM: z.number().min(0),
    packs: share,
  }),
  stands: positive,
  mounts: z.partialRecord(z.enum(['car', ...vehicleId.options]), plowMount.omit({ heavy: true })),
  sale: z.object({
    name: z.string().min(1),
    says: z.string().min(1),
    price: count,
    stands,
  }),
});

/** Their little car, and what's the same for whatever they're driving. */
export const driveSchema = goesSchema.extend({
  paint: colour,
  reachM: positive,
  outMps: positive,
  parked: z.object({ x: z.number(), offM: positive, nextM: positive }),
  thereM: positive,
});

/** A pickup's bodywork, in metres. vehicles.ts says what each number is. */
const pickupSchema = z.object({
  is: z.literal('pickup'),
  paint: colour,
  band: colour,
  odd: colour,
  tyre: z.object({ r: positive, w: positive, inM: z.number().min(0) }),
  archM: positive,
  sillM: positive,
  waistM: positive,
  beltM: positive,
  roofM: positive,
  noseM: positive,
  cowlZ: z.number(),
  cabZ: z.number(),
  bed: z.object({ from: z.number(), to: z.number(), w: positive, floorM: positive }),
});

/** Something to buy and drive. vehicles.ts says what each part is. */
export const vehicleSchema = z.object({
  name: z.string().min(1),
  says: z.string().min(1),
  price: count,
  /** Where it's for sale: by one of the town's landmarks, from the middle of that. */
  stands,
  size: z.object({ w: positive, d: positive }),
  body: pickupSchema,
  drive: goesSchema,
});

/** The way to wherever they're off to, on a small map and on the road (gps.ts). */
const gpsSchema = z.object({
  stepM: positive,
  asideShare: share,
  asideM: positive,
  roundM: positive,
  joinM: positive,
  offM: positive,
  againS: positive,
  slow: z.number().min(1),
  thereM: positive,
  stillMps: positive,
  stopMps: positive,
  stopS: positive,
  nearM: positive,
  dye: z.object({
    wideM: positive,
    aheadM: positive,
    fadeM: positive,
    fromM: positive,
    /** For a mission, and for a regular job. */
    colour,
    regular: colour,
    strong: share,
    glow: share,
    own: z.object({ colour, leftM: positive, dashM: positive, glow: share }),
  }),
  small: z.object({ acrossM: positive, downShare: share, hz: positive }),
  shows: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        map: z.boolean(),
        road: z.boolean(),
      }),
    )
    .min(1),
});

/** Where they pull up for a job, and where nobody drives (parking.ts). */
const parkingSchema = z.object({
  spot: z.object({ w: positive, d: positive }),
  room: z.object({ acrossM: positive, alongM: positive, footM: positive }),
  stopS: positive,
  stillMps: positive,
  light: z.object({ highM: positive, perM: positive, mostM: positive }),
  house: z.object({ thick: share, seenM: positive }),
  lawn: z.object({
    vergeM: positive,
    snowedM: positive,
    besideM: positive,
    mouthM: positive,
    roundM: positive,
    easeS: positive,
    mostMps2: positive,
  }),
  tellS: positive,
  againS: positive,
});

/** Live tuning (src/tuning): what can be turned while the game runs, and how a change gets here. */
export const tuningSchema = z.object({
  /** This game's name in the database every game shares. */
  game: z.string().regex(/^[a-z][a-z-]*$/),
  /** Where it asks, how often, and the longest it waits when there's no answer (s). */
  url: z.string().min(1),
  everyS: positive,
  slowestS: positive,
  /** How many changes it remembers, for undoing and going back. */
  keep: count.min(2),
  /** How long word of a change from away stays on the screen (s). */
  newsS: positive,
  /** A device's code is one of these and two figures, so it's easy to say on a call. */
  words: z.array(z.string().regex(/^[a-z]{2,12}$/)).min(2),
  title: z.string().min(1),
  groups: z
    .array(
      z.object({
        name: z.string().min(1),
        dials: z
          .array(
            z.object({
              id: z.string().min(1),
              name: z.string().min(1),
              says: z.string().min(1),
              min: z.number(),
              max: z.number(),
              step: positive,
              unit: z.string().default(''),
              times: z.number().default(1),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

export const timingSchema = z.object({
  /** Longest frame step the rules accept (s): a hitch or a backgrounded tab can't jump the game. */
  maxStepS: positive,
  /** The rules always run in steps of this length, so the same input plays out the same way. */
  tickS: positive,
  /**
   * How much of each frame goes on getting other yards ready to walk into (ms). When frames come slowly
   * it's this much of one (0 to 1) instead, or it would take forever.
   */
  readyMs: z.object({ playing: positive, waiting: positive, still: positive, share }),
});

const reportPicture = z.object({
  longPx: count,
  qualities: z.array(share).min(1),
  maxBytes: count,
});

/** The playtest log, kept on the player's device (src/view/playtest.ts). */
export const logsSchema = z.object({
  /** The device's database for it, and how many lines it keeps (the oldest go first). */
  dbName: z.string().min(1),
  keepEvents: count,
  /** A saved log is called `<filePrefix>-<time>.json.txt`. */
  filePrefix: z.string().min(1),
  /** How often a job says how far along it is (s of work). */
  progressS: positive,
  /** Sending one: qc-kit's UploadRules, then how many the site takes a day and how close together. */
  upload: z.object({
    maxBytes: count,
    keepDays: count,
    codeLength: z.number().int().min(4),
    branchChars: count,
    perDay: count.max(1000),
    byItselfPerDay: count,
    waitS: count,
  }),
  /** Report a problem (src/report). What each number does is beside it in logs.ts. */
  report: z.object({
    picture: reportPicture,
    small: reportPicture,
    noteChars: count,
    holdS: positive,
    againS: positive,
    waiting: count,
    retryS: positive,
    saysS: positive,
    site: z.string().min(1),
    byItself: z.object({ most: count, everyS: positive }),
    stutter: z.object({
      lateMs: positive,
      lateBy: z.number().min(1),
      lateFrames: count,
      leastFps: positive,
      badS: count,
      ofS: count,
      calmS: count,
      settleS: count,
      usualS: count,
    }),
  }),
  /** Driving: how often a drive gets a line, and how far round, how fast and how long makes a slide. */
  drive: z.object({
    everyS: positive,
    slideDeg: positive,
    slideMps: positive,
    slideS: positive,
  }),
  /** A line for a frame that's lateMs late but not goneMs, at most every everyS and no more than `most` a visit. */
  hitch: z.object({ lateMs: positive, goneMs: positive, everyS: positive, most: count }),
  /** A look at the sound every everyS, unless the page was away for goneS, and a line if it's lost gapMs of it. */
  sound: z.object({ everyS: positive, gapMs: positive, goneS: positive, most: count }),
  /** Frame rates (qc-kit's RecorderRules): a line at most every sampleS, skipping gaps over pauseMs. */
  frames: z.object({ sampleS: positive, minS: positive, slowMs: positive, pauseMs: positive }),
});

const tier = z.object({
  maxPixelRatio: z.number().min(1).max(4),
  shadowPx: count,
  /** Shadows are redrawn at most this many times a second while something moves. */
  shadowHz: positive,
  /** The same behind a snowblower and brushing a car, where something always moves, but slowly. */
  slowHz: positive,
  /** Whether what they drive throws the sun's shadow, drawn again every frame it moves, or only a soft one under it. */
  rideShade: z.boolean(),
  /** Snow away from the player is drawn at every 2nd or 3rd grid square. */
  snowStep: z.union([z.literal(2), z.literal(3)]),
  flakes: count,
  farPines: count,
  /** Out on the farms: how far out the cut corn stands up (m), and how many halves of broken boards lie about. */
  farm: z.object({ stubbleM: positive, bits: count }),
  antialias: z.boolean(),
  /**
   * How a plow throws snow: the most crumbs and puffs of powder there ever are, how thick that is, the widest a puff
   * is drawn (px), how many lumps tumble down the banks and lie there, and whether the banks throw a shadow.
   */
  plow: z.object({
    puffs: count,
    powder: positive,
    puffPx: positive,
    lumps: z.number().int().min(0),
    banksShade: z.boolean(),
  }),
  /** A bang (view/toysView.ts): the most sparks, puffs of smoke and scraps of paper there ever are. */
  toys: z.object({ sparks: count, smoke: count, scraps: count }),
  /** How soft the picture may go at this level, before the level itself gives way. */
  softest: positive,
  /** How closely the snow's drawn: without its glitter and grit, as usual, or down to the grains up close. */
  snow: z.enum(['plain', 'usual', 'fine']),
  /** A second shadow map, over the whole street: how big, how far each way (m), and how often it's drawn again (s). */
  farShade: z.object({ px: count, reachM: positive, everyS: positive }).nullable(),
  /** The light that can't get into corners and under things. src/quality/finish.ts says what each is. */
  finish: z
    .object({
      samples: z.number().int().min(0).max(8),
      nearM: positive,
      wideM: positive,
      dark: share,
      darkInside: share,
      spots: z.number().int().min(4).max(32),
      handsM: positive,
      farM: positive,
    })
    .nullable(),
});

const thrown = z.object({
  max: z.number().int().min(1),
  perM3: z.number().min(0),
  smallM: positive,
  bigM: positive,
  wideM: positive,
  sits: z.tuple([z.number(), z.number()]),
});

/**
 * How much is drawn, the plainest first. `start` is where a phone and a computer begin, and `top` as far as each goes
 * by itself. `ladder` is how it picks: src/quality/ladder.ts says what each is.
 */
const graphicsSchema = z.object({
  start: z.object({ touch: z.string().min(1), desk: z.string().min(1) }),
  top: z.object({ touch: z.string().min(1), desk: z.string().min(1) }),
  levels: z.array(z.object({ id: z.string().min(1), name: z.string().min(1), tier })).min(1),
  ladder: z.object({
    version: z.number().int().positive(),
    settle: z.object({ frames: count, ms: positive, firstMs: positive }),
    frames: z.number().int().min(3),
    room: share,
    poorFps: positive,
    fine: z.object({ fps: positive, again: count }),
    aimFps: z.object({ touch: positive, desk: positive }),
    againS: positive,
    backS: positive,
    idleS: positive,
    quicker: share,
    strikes: z.number().int().positive(),
    again: z.object({ days: count, most: count }),
    otherScreen: z.number().min(1),
  }),
  /** What's extra in a level comes and goes over this long (s). */
  fadeS: positive,
});

export const lookSchema = z.object({
  sun: z.object({ x: z.number(), y: positive, z: z.number(), colour, strength: positive }),
  /** `clear` is how much of the sun itself shows through (0 is solid cloud). */
  sky: z.object({ top: colour, middle: colour, low: colour, glow: colour, clear: share }),
  ambient: z.object({ sky: colour, ground: colour, strength: positive }),
  /** The light at each time of day, laid over whatever fell. look.ts says how. */
  hours: z.record(
    skyHour,
    z.object({
      sun: z.object({ x: z.number(), y: positive, z: z.number(), colour, strength: positive }),
      sky: z.object({ top: colour, middle: colour, low: colour, glow: colour }),
      ambient: z.object({ sky: colour, ground: colour, strength: positive }),
      fog: colour,
    }),
  ),
  /** The least of an hour's colours that gets through solid cloud. */
  hourInCloud: share,
  fog: z.object({ colour, nearM: positive, farM: positive }),
  exposure: positive,
  /** `chunky` is how much a pile that's been pushed looks broken up into clods. */
  snow: z.object({
    fresh: colour,
    churned: colour,
    deep: colour,
    sparkle: z.number().min(0),
    chunky: z.number().min(0),
  }),
  /**
   * Loose lumps on a pile that's being pushed: the most there ever are, how many break out for every
   * metre, their size (m, half across), and the share that goes off the ends of the blade.
   */
  clods: z.object({
    max: z.number().int().min(1),
    perM: z.number().min(0),
    smallM: positive,
    bigM: positive,
    offEnds: share,
  }),
  /**
   * Lumps of packed snow and pieces of ice lying where they were thrown: the most there ever are, how many
   * come down with a cubic metre, their size (m, half across), how far round the spot they lie (m), how far
   * out of the snow they stand (a share of their size), and the furthest a piece of ice tips (radians).
   */
  thrown: z.object({
    packed: thrown,
    ice: thrown.extend({ tips: z.number().min(0) }),
  }),
  car: z.object({ paint: colour }),
  ground: z.object({
    grass: colour,
    grassDark: colour,
    drive: colour,
    path: colour,
    brick: colour,
  }),
  /** What's still coming down: the share of a tier's flakes, how big, and how fast. */
  flakes: z.object({ share, size: positive, fall: positive }),
  /**
   * The breeze: which way it blows (0 is to the east, 90 to the south), how far it
   * swings each way, how long a gust takes to come round again (s), and how many ripples run off a flag's
   * end each second.
   */
  wind: z.object({
    headingDeg: z.number(),
    swingDeg: z.number().min(0),
    gustS: positive,
    ripplesPerS: z.number().min(0),
  }),
  /**
   * Up-and-down field of view: a phone upright, a phone on its side, and a PC. The side-to-side view
   * never passes `acrossDeg`.
   */
  fov: z.object({
    uprightDeg: positive,
    sidewaysDeg: positive,
    wideDeg: positive,
    acrossDeg: positive,
  }),
  /** Tiers change only what's drawn, never the rules. */
  tiers: z.object({ phone: tier, pc: tier }),
  /** How the picture softens when frames come slowly, and sharpens again. src/view/sharpness.ts uses these. */
  sharp: z.object({
    /** Slower than this for `slowS` seconds and it goes down by `step`, never below `least`. */
    slowFps: positive,
    slowS: z.number().int().positive(),
    least: positive,
    step: z.number().min(0.5).max(0.95),
    /** Faster than this for `afterS` seconds and it goes back up a step, to try for `trialS`. */
    easyFps: positive,
    /** What counts as a fast screen, and the shares of what it can show that are late and easy there. */
    fast: z.object({ fps: positive, late: share, easy: share, least: positive }),
    /** A second's even if this `share` of its frames are `within` this much of the middle one, and the page was `busy` no more. */
    pace: z.object({ within: share, share, busy: share }),
    /**
     * A slow pace that's `same`, give or take, however sharp it is (over `lookS` seconds) is all this device is let
     * show, and that's so for as long as it `holds` this much of it.
     */
    cap: z.object({ same: share, holds: share, lookS: z.number().int().positive() }),
    afterS: positive,
    trialS: z.number().int().min(2),
    /** The share of the frame rate that has to be left for it to stay, and the longest wait between tries. */
    keeps: share,
    longestS: positive,
  }),
  /** The light on what's left to clear: its colour, how long it lasts (s), and how much shows through things. */
  left: z.object({ colour, lingerS: positive, fadeS: positive, through: share }),
  screen: z.object({
    /** The progress ring: how long it lingers (s), the least change that counts, and when it stays. */
    ringS: positive,
    ringMove: share,
    ringStaysAt: share,
    /** How long a hint stays up (s). */
    hintS: positive,
    /** A button's label goes once it's been used this often, or has been up this long (s). */
    labelUses: z.number().int().min(1),
    labelS: positive,
  }),
  pages: z.object({
    /** How long a page in Settings takes to slide over, and how far behind the one before it sets off (s). */
    slideS: positive,
    fanS: z.number().min(0),
    /** A swipe past this share of the way turns the page, and so does a shorter one at this speed (px a ms). */
    turnAt: share,
    flickPxPerMs: positive,
    /** How long a controller's button that's being changed waits for a press (s). */
    learnS: positive,
  }),
});

export const controlsSchema = z.object({
  touch: z.object({
    radPerPx: positive,
    perShortSidePx: positive,
    aimBoost: positive,
    reachPx: positive,
  }),
  mouseRadPerPx: positive,
  wheelMs: positive,
  keyRadPerS: positive,
  /** Turning slows to this share while digging or winding up, for a steadier aim. */
  busySlow: share,
  edge: z.object({ fromPx: positive, px: positive, radPerS: positive }),
  /** Within `snapDeg` of straight ahead, back or sideways, walking goes dead straight. */
  stick: z.object({
    dead: share,
    curve: positive,
    snapDeg: z.number().min(0).max(40),
    /** Pushing the stick this far runs. */
    runAt: share,
  }),
  pad: z.object({
    /** A thumbstick's dead middle, and the least it's expected to reach at the rim (it learns more). */
    dead: share,
    reach: share,
    curve: positive,
    turnRadPerS: positive,
    tiltRadPerS: positive,
    /** Held hard over for `swingS`, turning speeds up this many times. */
    swing: z.number().min(1),
    swingS: positive,
    /** How far in a trigger counts as pressed, and how far out as let go. */
    pressAt: share,
    letGoAt: share,
  }),
  /**
   * The wheel of tools. Its button held for `holdS` opens it, and a push past `pushAt` of the way points at a tool.
   * One that's been let go of stays picked for `lingerS`, so a flick counts.
   */
  toolWheel: z.object({
    holdS: positive,
    pushAt: share,
    lingerS: positive,
    /** It points at the nearest tool within `withinDeg`, and another has to be nearer by `stickyDeg` to take over. */
    withinDeg: z.number().min(23).max(90),
    stickyDeg: z.number().min(0).max(20),
    /** On glass: a slide this long opens it at once, and how far a full push is. The same for a mouse (px). */
    slidePx: positive,
    reachPx: positive,
    mousePx: positive,
    /** A stick that was pointing is no use for walking or looking till it's let go, or for this long (s). */
    settleS: positive,
    /** Where each tool always is: degrees round from the top, clockwise. */
    at: z.record(toolId, z.number().min(0).max(359)),
  }),
  /** How long a tap on a small button stays pressed (s). */
  tapS: positive,
  /** The same for the buttons that work a plow (s). */
  bladeTapS: positive,
  /** The shortest a press on a big button counts for (s). */
  pressS: positive,
  sensitivity: z.object({ min: positive, max: positive, start: positive }),
});

/** One night's snow, as what it changes. */
export const stormSchema = z.object({
  id: stormId,
  name: z.string().min(1),
  says: z.string().min(1),
  /** What to call it in a sentence. */
  snowName: z.string().min(1),
  /** How heavy it is, for the pounds on the finish card (kg a cubic metre). */
  kgPerM3: positive,
  /** How heavy a pile of it gets before the wide pusher sticks (kg). */
  stickKg: positive,
  /** How much slower it is to walk through untouched, without snowshoes, and how far a boot sinks in it then (m). */
  wade: z.object({ slow: share, sinkM: positive }),
  /** Laid over the snow's own numbers. */
  snow: snowSchema
    .omit({ cols: true, rows: true, midZM: true, cellM: true, settle: true, churn: true })
    .partial(),
  /** On a blade, as multiples: how fast it pushes, how deep it bites, the most it lifts, and how long
   *  getting it up takes. `fullSlow` is the share of its speed a full blade loses. */
  dig: z.object({
    push: positive,
    fullSlow: share,
    bite: positive,
    lift: positive,
    liftS: positive,
    spill: z.number().min(0),
    /** The share of what a shovel cuts that gets shoved along in front instead of riding up onto it. */
    bunch: share,
    /** How much a pile being pushed sheds round the ends of the blade, as a multiple. */
    roll: z.number().min(0),
    /** How readily it slides along a pusher that's turned to one side, as a multiple. */
    slides: z.number().min(0),
    /** How quickly a pile being pushed packs down, as a multiple. */
    firm: z.number().min(0),
  }),
  /** Under the brush, as multiples of the car snow's own `slab` numbers. */
  slab: z.object({
    rises: positive,
    reachM: positive,
    frays: z.number().min(0),
    crumbles: z.number().min(0),
    chunkM3: positive,
  }),
  /** Thrown, as multiples. `lost` is the share that blows away as powder and never
   *  lands, and `lumps` how knobbly a pile it makes. */
  toss: z.object({
    reach: positive,
    flight: positive,
    clump: positive,
    scatter: positive,
    spread: positive,
    lost: share,
    lumps: z.number().min(0),
  }),
  /** What flies off it, as multiples: hanging powder, falling crumbs, and the pieces of a thrown load. */
  air: z.object({
    mist: z.number().min(0),
    crumbs: z.number().min(0),
    crumbSize: positive,
    pieces: positive,
  }),
  /** How it sounds: the pitch and loudness of every crunch, and how much a load thumps down. */
  sound: z.object({ pitch: positive, loud: positive, thud: z.number().min(0) }),
  /** Laid over the look. */
  look: z.object({
    sun: lookSchema.shape.sun.partial().optional(),
    sky: lookSchema.shape.sky.optional(),
    ambient: lookSchema.shape.ambient.optional(),
    fog: lookSchema.shape.fog.optional(),
    snow: lookSchema.shape.snow.optional(),
    flakes: lookSchema.shape.flakes.optional(),
  }),
});

/** Two players sharing a yard (src/coop). */
const coopSchema = z.object({
  /** Where a page asks to meet another, and how long one waits there (s): the host, asking who's come, and a friend, asking if they're in. */
  url: z.string().min(1),
  look: z.object({ hostS: positive, busyS: positive, friendS: positive, waitS: positive }),
  /** Finding a way straight to each other: who tells each phone its own address, and how long to try (s). */
  stun: z.array(z.string()).min(1),
  gatherS: positive,
  connectS: positive,
  /** How many times a second changes to the snow and the players' moves go across. */
  snowHz: positive,
  movesHz: positive,
  jobS: positive,
  /** The finest change to the snow worth sending (m). */
  stepM: positive,
  /** Bytes in one message, and how many may be waiting to go before snow holds off. */
  messageB: count,
  waitingB: count,
  /** How far behind the other player is drawn, so they move smoothly (s). */
  behindS: positive,
  /** Nothing heard for this long and it says so, and then for this long and they've gone (s). `awayS` is for one who's looking at something else on their phone. */
  quietS: positive,
  goneS: positive,
  awayS: positive,
  /** How long a friend who dropped out keeps trying to get back in by themselves (s). */
  retryS: positive,
  /** How loud the other player's work is, right beside them, and how far off it's half that (m). */
  loud: z.object({ near: positive.max(1), halfM: positive }),
  /** The other player: as wide as a throw at them needs, as tall, and how much room they take up to walk past. */
  friend: z.object({ bodyM: positive, tallM: positive, radiusM: positive, besideM: positive }),
  /** The meeting place: letters in a code, how long a code lasts (s), and how much it holds. */
  rooms: z.object({
    codeLength: count.min(6),
    lastsS: count,
    knockS: count,
    knocks: count,
    open: count,
    maxBytes: count,
  }),
});

/** From and to, for something that takes a different while each time (s). */
const between = z.tuple([positive, positive]);

/** The people who live here. */
const peopleSchema = z.object({
  /** Who's out on their porch: whose it is, where on it (m), which way they face (0 is the street), and what they say to thank somebody. */
  onPorch: z.array(
    z.object({
      house: z.string(),
      x: z.number(),
      z: z.number(),
      faceDeg: z.number(),
      says: z.string().min(1).max(40),
      /** The colour of each thing they've got on, and how far off the ground the coat stops (m). */
      wears: z.object({
        coat: colour,
        hemM: positive,
        trousers: colour,
        boots: colour,
        gloves: colour,
        scarf: colour,
        /** What covers the rest of their face, since nobody's shows: goggles over a hat, or the coat's hood pulled low. */
        face: z.discriminatedUnion('kind', [
          z.object({
            kind: z.literal('goggles'),
            hat: colour,
            bobble: colour,
            lens: colour,
            rim: colour,
            strap: colour,
          }),
          z.object({ kind: z.literal('hood'), trim: colour }),
        ]),
      }),
      /** How tall and wide they are, as multiples, and how round (0 to 1). */
      build: z.object({ tall: positive, wide: positive, belly: share, hair: colour }),
    }),
  ),
  manners: z.object({
    /** How near somebody has to be to have turned up (m): on foot, and going past in a car this fast (m/s). Past `goneM` they've left. */
    nearM: positive,
    passM: positive,
    goneM: positive,
    passMps: positive,
    /** How long after one wave before there's another (s). */
    restS: positive,
    /** They look over for this long first (s), and wave once they're this near the middle of the player's view. */
    beforeS: z.object({ hello: positive, passing: positive }),
    seenDeg: z.object({ hello: positive.max(90), passing: positive.max(90) }),
    waveS: z.object({ hello: positive, passing: positive, thanks: positive }),
    /** How long after a job's signed for they say thank you (s). */
    thanksAfterS: positive,
    /** How often they look over while somebody works, and for how long. They look at a new face for `greetS`, and always from `closeM`. */
    glance: z.object({ everyS: between, forS: between }),
    greetS: positive,
    closeM: positive,
    /** Hit by a snowball: how long they duck (s), how little snow will do it (m³), and how wide and tall they are to hit (m). */
    flinchS: positive,
    hitM3: positive,
    bodyM: positive,
    tallM: positive,
  }),
});

/** A spot: how far right and toward the street, or east and south in the town, with how high up in between (m). */
const spotIn = z.tuple([z.number(), z.number().positive(), z.number()]);

const tourSchema = z.object({
  /** How long each place is on (s), and how long it takes to melt into the next (s). */
  holdS: positive,
  meltS: positive,
  /** The first waits this long at most for everything to be got ready before it moves off (s). */
  waitS: positive,
  /** The last of the old one stays put this long at most, while the one after next is got ready (s). */
  underS: positive,
  /** How much of a frame that may take (ms). */
  workMs: positive,
  /** Whether only the yards on show and the next ones are kept, on a phone and on a computer. */
  lean: z.object({ touch: z.boolean(), desk: z.boolean() }),
  /** How much of the left of the screen is behind the menu (px), and the most of it that's ever allowed for. */
  menu: z.object({ px: positive, most: share }),
  /** In the order they come. The first is there before anything's been got ready, so it's one with nothing `near`. */
  places: z
    .array(
      z.object({
        id: z.string().min(1),
        /** Whose yard, or which landmark, the rest is measured from. Without one it's the town's own metres. */
        at: z.string().optional(),
        /** Where a truck stands with its plow on, and which way it points (degrees, 0 is away from the street). */
        truck: z.object({ x: z.number(), z: z.number(), yawDeg: z.number() }).optional(),
        /** Yards that are close enough to have to be drawn close up. */
        near: z.array(z.string()).max(2).default([]),
        hour,
        fovDeg: z.number().min(15).max(80),
        /** The eyes go from the first to the last, bending toward the one in the middle. */
        eye: z.tuple([spotIn, spotIn, spotIn]),
        /** What's looked at, from first to last. The sun's shadows are drawn round the middle of that. */
        to: z.tuple([spotIn, spotIn]),
      }),
    )
    .min(1),
});

export const gameDataShape = z.object({
  coop: coopSchema,
  snow: snowSchema,
  storms: z.tuple([stormSchema]).rest(stormSchema),
  yard: yardSchema,
  street: streetSchema,
  town: townSchema,
  houses: z.tuple([houseSchema]).rest(houseSchema),
  ice: iceSchema,
  car: carSchema,
  drive: driveSchema,
  plow: plowSchema,
  thrower: throwerSchema,
  vehicles: z.record(vehicleId, vehicleSchema),
  tuning: tuningSchema,
  player: playerSchema,
  tools: toolsSchema,
  throwing: throwingSchema,
  toys: toysSchema,
  snowman: snowmanSchema,
  jobs: z.tuple([jobSchema]).rest(jobSchema),
  routes: z.array(routeSchema),
  career: careerSchema,
  leavers: leaversSchema,
  lessons: lessonsSchema,
  opening: openingSchema,
  news: newsSchema,
  people: peopleSchema,
  editions: editionsSchema,
  saves: savesSchema,
  achievements: z.array(achievementSchema),
  store: storeSchema,
  garage: garageSchema,
  timing: timingSchema,
  logs: logsSchema,
  look: lookSchema,
  gps: gpsSchema,
  parking: parkingSchema,
  graphics: graphicsSchema,
  tour: tourSchema,
  controls: controlsSchema,
});

/** The data as written in src/data (before validation). */
export type GameDataInput = z.input<typeof gameDataShape>;
/** The validated data the game reads. */
export type GameData = z.output<typeof gameDataShape>;
export type Box = z.output<typeof boxSchema>;
export type Tool = z.output<typeof toolSchema>;
export type Storm = z.output<typeof stormSchema>;
export type StormId = Storm['id'];
export type House = z.output<typeof houseSchema>;
export type Hour = z.output<typeof hour>;
export type SkyHour = z.infer<typeof skyHour>;
export type Recipe = z.output<typeof recipeSchema>;
export type Lesson = GameData['lessons']['cards'][number];
export type Step = GameData['lessons']['steps'][number];
export type LessonWhen = Lesson['when'];
export type Neighbor = GameData['career']['neighbors'][number];
export type Ware = GameData['career']['shop'][number];
export type EditionId = keyof GameData['editions'];
export type Edition = z.output<typeof editionSchema>;
export type Achievement = z.output<typeof achievementSchema>;
export type WareId = Ware['tool'];
/** Somebody out on their porch, as the data has them. */
export type Porch = GameData['people']['onPorch'][number];
export type Town = z.output<typeof townSchema>;
export type Home = Town['homes'][number];
export type Farms = NonNullable<Town['farms']>;
export type Yard = z.output<typeof yardSchema>;
export type Steps = NonNullable<Yard['steps']>;
export type Look = z.output<typeof lookSchema>;
export type Vehicle = z.output<typeof vehicleSchema>;
export type VehicleId = z.output<typeof vehicleId>;
/** Anything they can be at the wheel of. */
export type RideId = 'car' | VehicleId;
/** How one of them goes. */
export type Goes = Vehicle['drive'];
/** Somebody who's snowed in, as the data has them. */
export type Leaver = GameData['leavers']['who'][number];
export type Pickup = Vehicle['body'];
export type ShovelId = keyof GameData['tools']['shovels'];
export type ToolId = z.output<typeof toolId>;
export type ToyId = z.output<typeof toyId>;
export type SnowmanKind = z.output<typeof snowmanKind>;
/** What costs money for as long as it's being used (core/purse.ts). */
export type Fuel = 'melt' | 'gas';
export type Toy = GameData['toys'][ToyId];
/** What a line on the clipboard is about. */
export type LineId = keyof GameData['jobs'][number]['lines'] | 'gate' | 'road';
export type Route = GameData['routes'][number];
export type Tier = z.output<typeof tier>;
/** One of the places the main screen shows. */
export type TourPlace = GameData['tour']['places'][number];
export type PlowMount = z.output<typeof plowMount>;
/** What's on the front of their truck. */
export type Fitted = z.output<typeof fitted>;
