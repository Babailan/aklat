// What Aklat keeps in Drive's hidden app folder, and how two copies become one.
// Merging gives the same result on every phone and in any order, so it doesn't
// matter who syncs first.
import type { Annotation } from '../data/repository';
import type { BookFormat } from '../formats/detect';

export type CloudBook = {
  title: string;
  author: string | null;
  language: string | null;
  format: BookFormat;
  fileSize: number;
  addedAt: number;
  lastOpenedAt: number | null;
  /** The cover's file extension, if it has one. */
  cover: string | null;
};
export type CloudCollection = {
  id: string;
  name: string;
  bookIds: string[];
  updatedAt: number;
  deletedAt: number | null;
};
export type LibraryDocument = {
  version: 1;
  books: Record<string, CloudBook>;
  /** When books were deleted, so that other phones delete them too. */
  removed: Record<string, number>;
  collections: CloudCollection[];
};

export type CloudProgress = { cfi: string; fraction: number; chapter: string | null; updatedAt: number };
export type CloudAnnotation = Omit<Annotation, 'bookId'>;
export type BookDocument = {
  version: 1;
  progress: CloudProgress | null;
  /** What the reader said about being finished, and when. */
  finished: { value: boolean | null; updatedAt: number } | null;
  annotations: CloudAnnotation[];
};

/**
 * When the sample book counts as added. Every phone has its own, which may differ between
 * versions of Aklat, so it isn't synced.
 */
export const SAMPLE_ADDED_AT = 1;
export const isSample = ({ addedAt }: { addedAt: number }) => addedAt <= SAMPLE_ADDED_AT;

export const emptyLibrary = (): LibraryDocument => ({ version: 1, books: {}, removed: {}, collections: [] });
export const emptyBook = (): BookDocument => ({ version: 1, progress: null, finished: null, annotations: [] });

/** The same content always gives the same text, whatever order it was put together in. */
export function serialize(value: unknown): string {
  return JSON.stringify(value, (_, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item);
}

type Dated = { updatedAt: number };

/** The newer one. Made at the same moment, any fixed choice will do. */
function newer<T extends Dated>(a: T | null, b: T | null): T | null {
  if (!a || !b) return a ?? b;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return serialize(a) > serialize(b) ? a : b;
}

function mergeById<T extends Dated & { id: string }>(a: T[], b: T[]): T[] {
  const merged = new Map<string, T>();
  for (const item of [...a, ...b]) merged.set(item.id, newer(merged.get(item.id) ?? null, item)!);
  return [...merged.values()].sort((x, y) => (x.id < y.id ? -1 : 1));
}

const later = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : Math.max(a, b));

export function mergeLibraries(a: LibraryDocument, b: LibraryDocument): LibraryDocument {
  const books: LibraryDocument['books'] = {};
  const removed: LibraryDocument['removed'] = {};
  for (const id of new Set([a, b].flatMap((doc) => [...Object.keys(doc.books), ...Object.keys(doc.removed)]))) {
    const [mine, other] = [a.books[id], b.books[id]];
    const removedAt = later(a.removed[id] ?? null, b.removed[id] ?? null);
    const addedAt = later(mine?.addedAt ?? null, other?.addedAt ?? null);
    // Adding a book again after it was deleted brings it back.
    if (addedAt == null || (removedAt != null && removedAt >= addedAt)) {
      removed[id] = removedAt!;
      continue;
    }
    const base = mine && other ? (serialize(mine) > serialize(other) ? mine : other) : (mine ?? other);
    books[id] = {
      ...base,
      addedAt,
      lastOpenedAt: later(mine?.lastOpenedAt ?? null, other?.lastOpenedAt ?? null),
      cover: base.cover ?? mine?.cover ?? other?.cover ?? null,
    };
  }
  const collections = mergeById(a.collections, b.collections)
    .map((collection) => ({ ...collection, bookIds: collection.bookIds.filter((id) => id in books) }));
  return { version: 1, books, removed, collections };
}

export const mergeBooks = (a: BookDocument, b: BookDocument): BookDocument => ({
  version: 1,
  progress: newer(a.progress, b.progress),
  finished: newer(a.finished, b.finished),
  annotations: mergeById(a.annotations, b.annotations),
});

export class NewerVersionError extends Error {}

/** Null if the text isn't a document. A document of a newer Aklat must not be overwritten. */
export function parse<T extends { version: number }>(text: string): T | null {
  let value: T;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value?.version !== 'number') return null;
  if (value.version > 1) throw new NewerVersionError();
  return value;
}

const FORMATS: readonly string[] = ['epub', 'pdf', 'mobi', 'fb2', 'fbz', 'cbz'] satisfies BookFormat[];

/** Ids and formats become file names, so anything unexpected is left alone. */
export const isUsable = (id: string, { format, cover, addedAt }: CloudBook) =>
  /^[0-9a-f]{32}$/.test(id) && !isSample({ addedAt }) && FORMATS.includes(format) && (!cover || /^[a-z0-9]{2,5}$/.test(cover));
