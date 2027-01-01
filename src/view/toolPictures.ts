import type { ToolId, WareId } from '../data';

const PICTURES = import.meta.glob<string>('./toolPictures/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** A tool by itself, taken from the game (tools/wheel). `npm run wheel` retakes them. */
export const toolPicture = (tool: ToolId | WareId): string | undefined =>
  PICTURES[`./toolPictures/${tool}.webp`];
