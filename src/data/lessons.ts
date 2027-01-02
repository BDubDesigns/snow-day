import type { GameDataInput } from './schema';

// How Career's taught, from the first morning on. There are two kinds of thing here, and neither ever goes away by itself.
//
// `cards` say what's going on and why. One takes up the screen till they've put it away, and that takes a hold of its
// button, begun after it's been up long enough to read, so a stray tap can't. Each comes up once in a career. What makes one
// due is `when`, and that's looked up in src/core/lessons.ts.
//
// `steps` say how. One's a line beside the thing it's about, with the button for whatever they're using, and it stays till
// they've done it, or they hide it. What each waits for, and what counts as doing it, is in src/core/coach.ts.
export const lessons = {
  /** How long a card's up before it can be put away (s), and how long its button has to be held then (s). */
  waitS: 3,
  holdS: 0.6,
  ok: 'Hold to close',
  /** For somebody who's played before: on the first card of all. */
  skip: 'Hold to skip the lessons',
  /** And what that asks first. Keeping them is a press, and takes them back to the card. Skipping them is one more hold. */
  sure: {
    title: 'First time playing?',
    says: 'The lessons are short, and skipping them also turns off the steps that show you what to press. You can bring them back in Settings.',
    keep: 'Keep the lessons',
    skip: 'Hold to skip them all',
  },
  /** How long they've got to look round the garage before the first one (s). */
  lookS: 3.2,
  /** A step they've just done says so for this long (s). */
  wellS: 0.8,
  // `at` is where they are when it comes up: in the garage, at the board, in the yard they've just got to, once they've had a
  // moment to look round (career.ts, `told`), or just paid. When two are due, the one that's first here goes up, and there's
  // never a second one in the same place before they've been out on a job. `shows` is what's in the picture: some yards off
  // the job cards, in whatever fell last night or the snow it names, or a tool.
  cards: [
    {
      id: 'start',
      name: 'Why you shovel',
      at: ['garage', 'board'],
      when: 'firstMorning',
      title: 'It snowed all night',
      says: "Your neighbors can't get out their doors, and they'll pay you to dig them out. Save up, buy better tools, and take on bigger jobs.",
      shows: [{ yard: 'single' }],
      skips: true,
    },
    {
      id: 'walk',
      name: 'What a job is',
      at: ['yard'],
      when: 'firstWalk',
      title: "This is {who}'s walk",
      says: "Clear all the snow between the orange stakes, down to the concrete. Throw it on the lawn, and it's done when the clipboard says so.",
      shows: [{ yard: 'single' }],
    },
    {
      id: 'paid',
      name: 'Getting paid',
      at: ['paid'],
      when: 'firstPay',
      title: '{who} paid you {pay}!',
      says: "That's yours to spend. Better tools get you through more snow, and the first one worth saving for is the {tool}, for {price}.",
      shows: [{ tool: 'pusher' }],
    },
    {
      id: 'evening',
      name: 'The end of a day',
      at: ['board'],
      when: 'dayDone',
      title: "That's a full day",
      says: "Go to bed, and it snows again tonight. Every walk fills back in, so there's fresh work in the morning, and your money's safe.",
      shows: [{ yard: 'ring' }],
    },
    {
      id: 'few',
      name: 'Three jobs a day',
      at: ['board'],
      when: 'fewCall',
      title: 'Two more neighbors called',
      says: "A day's long enough for three jobs, so there's time for both of these, in either order. The next gold job comes in tomorrow morning.",
      shows: [{ yard: 'short' }, { yard: 'brick' }],
    },
    {
      id: 'gold',
      name: 'Gold jobs',
      at: ['board'],
      when: 'goldDue',
      title: 'The town hall needs you',
      says: "Gold jobs pay double the first time you finish them. This one's due by {by}, so make it today's first job, or it's back tomorrow.",
      shows: [{ yard: 'hall' }],
    },
    {
      id: 'everybody',
      name: 'Picking your jobs',
      at: ['board'],
      when: 'everybodyCalls',
      title: "Now everybody's calling",
      says: "There's more work than you have time for, so take the jobs you like best. A new lot of neighbors calls every morning.",
      shows: [{ yard: 'ring' }, { yard: 'hens' }, { yard: 'side' }],
    },
    {
      id: 'doctor',
      name: 'Urgent jobs',
      at: ['board'],
      when: 'urgent',
      title: "{who} can't wait",
      says: "Urgent jobs pay extra, but they're gone if you're late. This one is due by {by}.",
      shows: [{ yard: 'steps' }],
    },
    {
      id: 'store',
      name: 'Buying the pusher',
      at: ['board'],
      when: 'firstTool',
      title: 'You can afford the {tool}!',
      says: "It shoves a wide strip at once, so long walks go much quicker. It's {price}, and the card on top of the board takes you to the store.",
      shows: [{ tool: 'pusher' }],
    },
    {
      id: 'trunk',
      name: 'What fits in the trunk',
      at: ['garage'],
      when: 'fullTrunk',
      title: 'The trunk only holds three',
      says: "You've got more tools than that now, so load what the job needs and leave the rest on the wall. The job's card says what to bring.",
      shows: [{ tool: 'steel' }, { tool: 'pusher' }],
    },
    {
      id: 'longWalk',
      name: 'Using the pusher',
      at: ['yard'],
      when: 'longWalk',
      title: 'This is what the pusher is for',
      says: 'Shove a strip right off the edge, then start the next one beside it. If a pile gets stuck, take it down with your red shovel.',
      shows: [{ yard: 'side' }],
    },
    {
      id: 'driveway',
      name: 'Using the snowblower',
      at: ['yard'],
      when: 'driveway',
      title: 'Time for the snowblower',
      says: 'Swing the chute so the snow lands on the lawn. After the first tank, every minute it runs costs $5, so the more you use, the more you pay.',
      shows: [{ tool: 'blower' }],
    },
    {
      id: 'wet',
      name: 'Wet snow',
      at: ['yard'],
      when: 'storm',
      storm: 'wet',
      title: 'Wet snow is heavy',
      says: 'It weighs three times what fresh snow does, so take small scoops. Everybody pays a bit more for it.',
      shows: [{ yard: 'short', storm: 'wet' }],
    },
    {
      id: 'deep',
      name: 'Deep snow',
      at: ['yard'],
      when: 'storm',
      storm: 'deep',
      title: 'This is the deep stuff',
      says: 'Take it down in layers, the top off first and then the rest. It takes longer, so everybody pays a lot more.',
      shows: [{ yard: 'brick', storm: 'deep' }],
    },
  ],
  // In the order they're come across. `beside` is what the line sits next to, and lights up. In the words, `{main}` is
  // whatever works the tool in their hands, and the rest are buttons too: the HUD fills them in (view/hud.ts).
  steps: [
    // The first thing they buy is theirs to load. Ahead of finding who called, since that can wait.
    {
      id: 'open',
      beside: 'trunk',
      say: {
        touch: "Tap here to see what's in the car, and what isn't",
        keys: "Press {board} to see what's in the car, and what isn't",
        pad: "Press {tool} to see what's in the car, and what isn't",
      },
    },
    { id: 'stow', beside: 'row', say: 'Load it, and it rides along to every job from now on' },
    {
      id: 'calls',
      beside: 'board',
      say: {
        touch: 'Look round with your right thumb, to the board: who called?',
        keys: 'Look round with the mouse, to the board: who called?',
        pad: 'Look round with the right stick, to the board: who called?',
      },
      found: 'There it is! Have a look at who called',
    },
    {
      id: 'pick',
      beside: 'call',
      say: "Take the job. The number's what it pays, and gold pays double the first time",
    },
    {
      id: 'go',
      beside: 'stick',
      say: {
        touch: 'Left thumb drives: up to go, sideways to steer, down to brake',
        keys: '{gas} goes, {brake} brakes, {turnLeft} and {turnRight} steer',
        pad: '{gas} goes, {brake} brakes, and the left stick steers',
      },
    },
    // Once they're nearly there, so it goes ahead of the line. `{line}` is what colour the job's in: green or orange.
    { id: 'spot', beside: 'spot', say: 'Stop in the {line} spot to start the job' },
    { id: 'line', beside: 'nav', say: 'Follow the {line} line to {who}' },
    {
      id: 'stop',
      beside: 'grab',
      say: {
        touch: "You're here! Stop, and tap {grab}",
        keys: "You're here! Stop, and press {grab} to get out",
        pad: "You're here! Stop, and press {grab} to get out",
      },
    },
    // On foot, and a drive from wherever they're going. It's the same for a job and for the store.
    {
      id: 'ride',
      beside: 'ride',
      say: {
        touch: "It's a drive from here. Go up to the {ride} and get in",
        keys: "It's a drive from here. Go up to the {ride}, and press {grab} to get in",
        pad: "It's a drive from here. Go up to the {ride}, and press {grab} to get in",
      },
    },
    {
      id: 'over',
      beside: 'stick',
      say: {
        touch: 'Left thumb walks, right thumb looks. Go up to the orange stakes',
        keys: '{walk} walks, and the mouse looks. Go up to the orange stakes',
        pad: 'Left stick walks, right stick looks. Go up to the orange stakes',
      },
    },
    {
      id: 'fill',
      beside: 'main',
      say: 'Look down at the snow, and hold {main} to fill up',
      onSteps: 'On steps, start at the top and push down',
    },
    {
      id: 'throw',
      beside: 'main',
      say: {
        touch: 'Keep holding, slide to aim at the lawn, and let go to throw',
        keys: 'Keep holding, look at the lawn, and let go to throw',
        pad: 'Keep holding, look at the lawn, and let go to throw',
      },
    },
    // After their first few throws, and ahead of the one below for as long as it takes.
    {
      id: 'look',
      beside: 'clip',
      say: {
        touch: "Tap the clipboard, and the snow that's left lights up",
        keys: "Press {board} for the clipboard, and the snow that's left lights up",
        pad: "Press {board} for the clipboard, and the snow that's left lights up",
      },
    },
    { id: 'more', beside: 'clip', say: "That's it! Keep going, and it adds up here" },
    { id: 'push', beside: 'main', say: 'Hold {main}, walk it along, and let go off the edge' },
    { id: 'swap', beside: 'tool', say: 'Press {tool} to swap to your shovel for the edges' },
    {
      id: 'ready',
      beside: 'clip',
      say: {
        touch: 'All checked! Tap the clipboard to sign it',
        keys: 'All checked! Press {board} to bring up the clipboard',
        pad: 'All checked! Press {board} to bring up the clipboard',
      },
    },
    {
      id: 'sign',
      beside: 'main',
      say: {
        touch: 'Hold {main}, or write on the line, to get paid',
        keys: 'Hold {main} to sign, and get paid',
        pad: 'Hold {main} to sign, and get paid',
      },
    },
    { id: 'home', beside: 'again', say: 'Go home to pick your next job' },
    {
      id: 'park',
      beside: 'grab',
      say: {
        touch: 'This is the store. Stop, and tap {grab}',
        keys: 'This is the store. Stop, and press {grab} to get out',
        pad: 'This is the store. Stop, and press {grab} to get out',
      },
    },
    { id: 'inside', beside: 'doors', say: 'This is the store. Walk in at the glowing doors' },
    { id: 'ware', beside: 'news', say: 'Walk up to the {ware}, on the board straight ahead' },
    { id: 'buy', beside: 'buy', say: "This is the one! Once it's yours, it waits in your garage" },
    {
      id: 'back',
      beside: 'toBoard',
      say: {
        touch: "Tap this when you're ready for the next job",
        keys: "Press {quit} to go home when you're ready for the next job",
        pad: "Press {menu} and go home when you're ready for the next job",
      },
    },
    { id: 'load', beside: 'go', say: 'Load what the job needs, and then head out' },
    { id: 'bed', beside: 'bed', say: "Go to sleep, and it's a new day" },
  ],
} satisfies GameDataInput['lessons'];
