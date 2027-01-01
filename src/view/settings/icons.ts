/** One of the set: navy lines, packed snow inside them, and one thing picked out in the orange of the stakes. */
const icon = (d: string): string =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" fill="#fff" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ORANGE = '#f26a1b';

/** What's at the top of each page's edge in Settings. Seen at about 34 px, so there's no more in them than it takes. */
export const PAGE_ICONS = {
  /** A snowman. */
  game: icon(
    `<circle cx="24" cy="33" r="11.8"/><circle cx="24" cy="17.5" r="8.2"/><path d="M14 11h20M18 10.5V3.5h12v7z" fill="currentColor"/><path d="M24 18l9.5 1.5-9.5 1.8z" fill="${ORANGE}" stroke="${ORANGE}" stroke-width="1.6"/><path d="M24 30.5v.1M24 36.5v.1" stroke-width="4.2"/>`,
  ),
  /** A picture, of a hill with the sun over it. */
  graphics: icon(
    `<rect x="4" y="8" width="40" height="32" rx="5"/><path d="M6 38.5V36l12-14.5 8 9 5-5.5 11 11v2.5z" fill="currentColor" stroke-width="2"/><circle cx="32" cy="17" r="4.2" fill="${ORANGE}" stroke="none"/>`,
  ),
  /** A controller, with its cross and two of its buttons. */
  controls: icon(
    `<path d="M15 11h18c8 0 12 9 12 18 0 10-7 11-11 4l-2.5-3h-15L14 33c-4 7-11 6-11-4 0-9 4-18 12-18z"/><path d="M15.5 16.5v8M11.5 20.5h8"/><g fill="${ORANGE}" stroke="none"><circle cx="30" cy="23.5" r="3.1"/><circle cx="35.5" cy="17.5" r="3.1"/></g>`,
  ),
  /** Somebody asking. */
  help: icon(
    `<path d="M24 4c11.5 0 20 7 20 16.5S35.5 37 24 37c-1.8 0-3.5-.2-5-.5L9.5 43.5l1.3-10.3C6.5 30.2 4 25.7 4 20.5 4 11 12.5 4 24 4z"/><path d="M18.5 16c0-7.5 11-7.3 11 0 0 4.5-5.5 4.3-5.5 8.5" stroke="${ORANGE}" stroke-width="4.4" fill="none"/><path d="M24 30.5v.1" stroke="${ORANGE}" stroke-width="5.2"/>`,
  ),
};

/** The way out of Settings. */
export const BACK_ARROW =
  '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round"><path d="M39 24H10M22 11L9 24l13 13"/></svg>';
