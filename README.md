# Snow Day

A cozy first-person snow shoveling game. One front walk, one little red shovel, one button: hold to
push in and fill, aim, let go to throw. Clear it to the concrete. Based on game-starter. Design and status live in Notion (QC Failed, Snow Day).

- `src/data/` every number: snow, yard plan, tools, throws, snowman, look, controls
- `src/data/town.ts` the town from above: the streets, and which street, side and spot every house is on. Each
  yard keeps its own metres, with its house to the north, and `src/core/town.ts` turns those into the town's and
  back. `src/view/townView.ts` builds the whole town once, simply, and turns it so the yard they're in is in the
  middle. The sun and the wind are the town's too, so they come from the same way at every house
- `src/core/roam.ts` walking out of one yard and into another: the rules play one yard at a time, and the rest keep
  what was done to them. `src/yards.ts` gets the next ones ready a sliver of each frame at a time, `src/view/yardView.ts`
  is one yard close up, and `src/view/groundView.ts` the snow everywhere in between
- `src/core/drive.ts` their own car, with its numbers in `src/data/drive.ts`: two axles that each hold on sideways only so
  hard, so it slides. It's always in the town's metres, whichever yard they're in. `src/view/driving.ts` draws it, its
  tracks and the snow it throws up, and swings the view out behind it
- `src/core/plow.ts` a snowplow's blade, with its numbers in `src/data/plow.ts`: it takes what's in its way, rolls it off to
  the side and gets heavier as it does. To put one on something else they drive, add where it goes to `mounts` there. `src/core/roadSnow.ts` is the snow on the roads, kept only where a blade has been and handed to a yard's
  own snow at its edge. `src/view/plowView.ts` and `src/view/roadView.ts` draw them. In Arcade, **Plow the roads** leaves last
  night's snow on the streets and parks the pickup out front with the plow on it, and a link with `/?plow` comes with that on
- `src/data/vehicles.ts` everything else to drive, one entry each: the old pickup's price, where it's for sale, its size
  and how it goes, in the same numbers the car has. One more is one more entry. `src/view/rideView.ts` draws any of them,
  and `src/view/pickup/` is what a pickup is built of: its panels, its paint and rust, and the signs on it
- `src/core/places.ts` everywhere on the map, and where the car stops for it. `src/view/map/` is the map itself. Its
  picture is taken from the game by `tools/shots/map.ts` and `map.py`, so retake it when the town changes
- `src/core/` the rules, with no drawing code: the snow grid, digging, sliding, throwing, hits. They
  run in fixed ticks from one `Input` per tick, so a bot or a server could drive them later
- `src/core/carShape.ts` the parked car as one shape, which both the drawing and the bumping use.
  `carSnow.ts` is the snow on it, and `brush.ts` what the snow brush does to that
- `src/view/` three.js: draws the state, plus touch, mouse and keyboard, buttons and sound
- `src/data/storms.ts` what can fall overnight, as what each storm changes. `src/data/houses.ts` the
  houses to pick from, and `src/data/ice.ts` the icy patch. Each can be taken out by itself
- `src/core/pusher.ts` the wide pusher (`snowField.ts` packs what it pushes; `src/view/clods.ts` is the loose lumps on the
  pile and `src/view/ride.ts` keeps how far each bit of it has been pushed, so its clods stay put in it), `src/core/stuckPiles.ts` the piles it got stuck in,
  `src/core/ice.ts` chopping, prying and salting
- `src/data/jobs.ts` the job, and `src/core/job.ts` how one is measured, checked off and signed for. Each part
  of it is a line on the clipboard, with its check at 95% clear and gone again under 93%. `src/core/wayOut.ts` is
  the rule that a car has to be able to get out of a finished driveway
- `src/view/clipboard/` the clipboard: the paper, the pencil, the little one at the side of the screen, and signing
  with a finger. `src/view/leftover.ts` is the orange light on what's still to clear
- `src/core/recipe.ts` one go at a job, as a recipe: house, storm, ice and tools. Arcade fills it in from
  the cards, and Career from whichever neighbor they take. The yard plays the recipe and never knows
  which mode wrote it. `src/view/mainScreen.ts` picks the mode
- `src/data/career.ts` who calls, what they pay and what falls each night. `src/core/career.ts` Career's
  own rules (the day, pay, sleeping, the save's shape), with no drawing. `src/view/desk.ts` keeps it on the
  device, apart from Settings, and `src/view/jobBoard.ts` draws the board and the night. The shop is `shop` in the same
  data: one more thing to buy is one more line. A neighbor with `needs` only calls once that's been bought, and opening
  `/?with=pusher`, `/?with=brush` or `/?with=truck` with no save starts a career right there, for playtests, and `/?money=65`
  starts one with that much saved. The sky for each
  part of the day is `hours` in `src/data/look.ts`
- `src/data/store.ts` the store they buy tools in: its name, its size, where the pegs are, the runs of shelves and
  what else is in the way. `src/core/store.ts` walks them round it and knows what they're looking at. `src/view/store/` builds the
  room (`room.ts`), what it's made of (`surface.ts`), what's on the shelves and its made-up labels (`goods.ts`),
  the signs and the words over it. Its doors and windows are the ones out front, so move them there and both agree.
  The yard waits meanwhile. `storeView.ts` gets it all ready a sliver of a frame at a time while they're on their way
  (`src/yards.ts` says when), and looking out of it draws the real lot, from where they'd be standing
- `src/view/storeFront.ts` the outside of that store, out on the highway: the front, the roof, the lot, and what shows
  through the glass. Its paint is one word, `paint` in `src/data/store.ts`. `src/core/storeDoor.ts` slides its doors open for
  anybody on foot, takes them in and brings them back out, `src/core/threshold.ts` keeps them walking as they go
  through, and `src/view/storeShell.ts` draws those doors and the walls round them
- `src/view/input/` one file per way to play: touch, mouse and keyboard, game controller. Each turns
  into the same `Moves`, `src/view/controls.ts` adds them up, and the rules never know which it was
- `src/view/car/` the car, its glass and its snow. `src/view/held.ts` keeps whatever's in hand out of it
- `src/view/wideScreen.ts` a tap goes full screen and turns the phone wide. Where the page can't turn
  it (iPhones), it asks them to
- `src/view/install.ts`, `public/manifest.webmanifest` and `public/sw.js` make it installable, and let
  an installed copy open with no signal. The newest build always wins when there is one
- `src/view/quiet.ts` when hints, button labels and the progress ring show, and when they get out of
  the way. The ring itself is drawn by `src/view/snowRing.js`, kept whole so a new version can replace it
- `public/icon.svg` is the icon. `tools/icon.mjs` draws the PNG sizes from it
- `src/view/cards/` the pictures on Career's job cards, taken from the game. `npm run cards` retakes them
  all (`tools/cards/`), so run it after changing a house, the snow or the light. `npm run cards -- drive` does one house
- `tests/` Vitest rules tests. `tests/walker.ts` clears the walk and the car like a person would, to time it,
  and `tests/driver.ts` does the driveway
- `tools/shots/` draws the game with no browser (needs the `gl` package, not installed by default). `town.ts` looks all
  round from a yard, and `cards.ts` retakes the job cards' pictures where there's no Chromium
- `e2e/` Playwright tests on a phone-sized screen: the main screen and both modes, a Career day, the yard loads, the big
  button scoops and throws, and Settings saves the playtest log

Everything you see and hear is made in code, except the shape of the hands (see `CREDITS.md`).

## Playtest log

The game keeps a log on the player's own device: which controls, each scoop and throw, how far along
the walk is every 10 seconds, how long it took, how each drive went (speeds, road and snow, slides), the
frame rate, and the browser and screen size. It never leaves by itself. `src/view/playLog.ts` writes the lines, and `src/data/logs.ts` has its numbers.

Settings has two buttons for it:

- **Send it** posts the log to this site's `/api/logs` and shows a four-letter code to quote. The
  newest 512 KB goes, about ten walks. It's kept in Cloudflare KV for 30 days, then deleted. The site
  takes 20 a day, and one every 15 seconds from the same address
- **Save to a file** shares or downloads it

The site can't read a log back. With a Cloudflare token that has **Workers KV Storage: Read**, kept in
the environment and never in this repo:

```bash
CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… LOGS_NAMESPACE_ID=… npx qc-read-log K7QX
```

## Live tuning

Settings, **Live tuning** turns on sliders for the car that change it while the game runs, and lets somebody
else change it from away. It's off for everyone until they switch it on. Off, the game is just as it shipped
and asks nobody for anything.

- **By thumb:** press the sign with the device's code on it (or G), or Settings, Car tuning. Undo takes back
  one change, whoever made it
- **From away:** the game asks `/api/tuning` for changes to its code every 5 seconds while the page is
  showing, and right away with **Load the latest**, L, or both sticks pressed in on a controller
- **Every change is a row of its own** in the D1 table in `src/tuning/tuning.sql`, bound to the Pages project
  as `TUNING`. No row is ever changed. The site can only read it, so nobody can turn a dial through the site
- **Every change is in the playtest log** (`tune.change`), and `tune.drive` says how the car was set each time
  they got in
- **To keep some numbers,** put them in `src/data/drive.ts`. Copy, in the panel, writes them out both ways

`src/tuning/` knows nothing about this game, so it can move into qc-kit. A game needs a list of dials
(`src/data/tuning.ts`), a place for the panel (`src/view/tuning.ts`) and one endpoint
(`functions/api/tuning.ts`). To add a dial, add a line to the list: its id is where the number lives in the data.

A change is sent with Cloudflare's API, never through the site. `code` is what the device shows, in lower case
with a dash (Moose 42 is `moose-42`), and `value` is in the units on the screen:

```sql
INSERT INTO tuning (game, code, what, value, why) VALUES ('snow-day', 'moose-42', 'drive.twist', 1.1, 'turns late');
INSERT INTO tuning (game, code, what) VALUES ('snow-day', 'moose-42', 'undo');        -- the last change
INSERT INTO tuning (game, code, what, value) VALUES ('snow-day', 'moose-42', 'back', 5); -- 5 minutes ago
INSERT INTO tuning (game, code, what) VALUES ('snow-day', 'moose-42', 'reset');       -- the game's own numbers
```

A `value` of NULL puts one dial back. Several rows in one statement are one change, so one undo takes them all
back.

## Build and deploy

A static Vite and TypeScript site, deployed on Cloudflare Pages. `npm ci`, then:

- **Build:** `npm run build`, which outputs to `dist`. The page there works from any folder
- **Check first:** `npm run format:check && npm run lint && npm run typecheck && npm test`
- **Checked again by GitHub:** `.github/workflows/ci.yml` runs all of that, the build and the browser
  tests on every pull request and on `main`. It's free
- **Uploaded by GitHub too, once it's switched on:** when all of that passes, the `deploy` job sends the
  finished files to Cloudflare, so Cloudflare runs no builds and its free 500 a month aren't spent.
  `main` goes to the live site, and each pull request gets a preview, linked in a comment on it. The
  switch is the repo's `CLOUDFLARE_PAGES_PROJECT` variable (`snow-day`), set after the
  `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` secrets. The token never goes in a file or a chat
- **Until then, Cloudflare builds** every push to every branch. Its builds are turned off last, in the
  Pages project's Settings, Build, Branch control. While they're on, a commit that players won't see
  (docs, tests, CI) starts with `[CF-Pages-Skip]`
