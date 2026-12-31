const line = (d: string): string =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

/** What's at the top of each page's edge in Settings. */
export const PAGE_ICONS = {
  /** A mitten. */
  game: line(
    '<path d="M15 34V17a8 8 0 0 1 16 0v7l3-3a4 4 0 0 1 6 5l-8 10" fill="currentColor" fill-opacity=".2"/><path d="M14 34h18v8H14z"/>',
  ),
  /** A window with hills in it. */
  graphics: line(
    '<rect x="6" y="10" width="36" height="28" rx="4"/><path d="M7 33l10-11 8 8 5-5 11 10" fill="currentColor" fill-opacity=".2"/><circle cx="32" cy="18" r="2.6"/>',
  ),
  /** A controller. */
  controls: line(
    '<path d="M15 14h18c7 0 10 7 10 15 0 9-6 9-10 3l-2-2H17l-2 2c-4 6-10 6-10-3 0-8 3-15 10-15z" fill="currentColor" fill-opacity=".2"/><path d="M16 19v7M12.5 22.5h7M31 20v.1M34 25v.1"/>',
  ),
  /** A speech bubble with a question in it. */
  help: line(
    '<path d="M9 8h30a4 4 0 0 1 4 4v19a4 4 0 0 1-4 4H26l-10 8v-8H9a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4z" fill="currentColor" fill-opacity=".2"/><path d="M20 17c0-6 9-6 9 0 0 4-4.5 3.5-4.5 7M24.5 28.700v.1"/>',
  ),
};
