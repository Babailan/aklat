import type { LibraryBook } from './repository';

export type ReadingStatus = 'reading' | 'unread' | 'finished';

/** At this point only the last lines or the back cover are left. */
export const FINISHED_FROM = 0.99;

/** What the reader said about the book wins over how far they got. */
export function statusOf({ finished, fraction }: Pick<LibraryBook, 'finished' | 'fraction'>): ReadingStatus {
  if (finished ?? (fraction ?? 0) >= FINISHED_FROM) return 'finished';
  return fraction == null ? 'unread' : 'reading';
}
