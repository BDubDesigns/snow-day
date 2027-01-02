# Saves from every version there's been

What the game really saved at each of these commits: its own rules, played through by themselves, a few times along the way.
`tests/saves.test.ts` opens every one in the game as it is now, so a change that would cost anybody what they've done
fails there first.

- **Never change or delete one.** Once the game's out, somebody has a save just like it
- **To add today's:** `npm run saves`. It only ever adds a file, named for the day and the commit. The tests say when it's
  needed: there's something new to have that no save here has in it yet. Do it for each version that goes on sale, too
- **The ones up to Jan 1, 2027** were made by running the code at each commit. Dec 27 to 30 were live on the web page, and the
  rest went out as previews
