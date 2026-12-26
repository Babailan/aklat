/** Where text is on the screen, from its first line's top to its last line's bottom. */
export type Span = { top: number; bottom: number };

const GAP = 10;
/** Android's selection handles hang below the last line. */
const HANDLES = 32;

/** The top of a bar beside the text: above it, or below it if there's no room above. */
export function placeBar(text: Span, height: number, area: Span, hasHandles: boolean): number {
  const above = text.top - GAP - height;
  if (above >= area.top) return above;
  const below = text.bottom + (hasHandles ? HANDLES : GAP);
  if (below + height <= area.bottom) return below;
  // Text this tall gets covered, so the bar goes where it covers less of it.
  return text.top - area.top > area.bottom - text.bottom ? area.top : area.bottom - height;
}
