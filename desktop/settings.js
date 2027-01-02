// Everything the app is told rather than works out.

/** Which edition this is. package.js writes edition.json as it builds one, and without it this is the demo. */
export const NAMES = { demo: "It's Sticking! Demo", full: "It's Sticking!" };

/** The folder both editions keep their saves in, so the full game finds the demo's. Changing it loses everybody's. */
export const FOLDER = 'Its Sticking';

/** The page is laid out about this tall (CSS px) and scaled up to the screen, so its words are as big on any of them. */
export const PAGE_TALL = 720;

/** Reports and playtest logs go to the game's own site, when somebody presses Send. Nothing else goes anywhere. */
export const SITE = 'https://snow-day-847.pages.dev';

/** What Steam calls each edition. Null until the owner has a Steamworks account, and with null nothing of Steam's runs. */
export const STEAM = { demo: null, full: null };
