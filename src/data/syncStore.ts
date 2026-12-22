import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';

import { type BookDocument, isSample, type LibraryDocument } from '../sync/documents';
import type { Database } from './repository';
import { annotations, books, collectionBooks, collections, progress, removedBooks, syncFiles } from './schema';

export type SyncedFile = typeof syncFiles.$inferSelect;

/** Puts the library in the shape it has in Drive, and takes changes from there. */
export function createSyncStore(db: Database, changed: () => void) {
  return {
    async readLibrary(): Promise<LibraryDocument> {
      const [bookRows, removedRows, collectionRows, memberRows] = await Promise.all([
        db.select().from(books), db.select().from(removedBooks), db.select().from(collections),
        db.select().from(collectionBooks),
      ]);
      return {
        version: 1,
        books: Object.fromEntries(bookRows.filter((book) => !isSample(book)).map((book) => [book.id, {
          title: book.title, author: book.author, language: book.language, format: book.format,
          fileSize: book.fileSize, addedAt: book.addedAt, lastOpenedAt: book.lastOpenedAt,
          cover: book.coverPath?.split('.').pop() ?? null,
        }])),
        removed: Object.fromEntries(removedRows.map(({ id, removedAt }) => [id, removedAt])),
        collections: collectionRows
          .map((row) => ({
            ...row,
            bookIds: memberRows.filter(({ collectionId }) => collectionId === row.id).map(({ bookId }) => bookId)
              .filter((bookId) => bookRows.some((book) => book.id === bookId && !isSample(book))).sort(),
          }))
          .sort((a, b) => (a.id < b.id ? -1 : 1)),
      };
    },

    /** Returns the books that were deleted on another phone, whose files can go. */
    async applyLibrary(merged: LibraryDocument): Promise<{ filePath: string; coverPath: string | null }[]> {
      const gone: { filePath: string; coverPath: string | null }[] = [];
      for (const [id, removedAt] of Object.entries(merged.removed)) {
        const [book] = await db.select().from(books).where(and(eq(books.id, id), sql`${books.addedAt} <= ${removedAt}`));
        if (book) {
          await db.delete(books).where(eq(books.id, id));
          gone.push({ filePath: book.filePath, coverPath: book.coverPath });
        }
        await db.insert(removedBooks).values({ id, removedAt })
          .onConflictDoUpdate({ target: removedBooks.id, set: { removedAt } });
      }
      for (const [id, { cover: _, ...book }] of Object.entries(merged.books)) {
        await db.delete(removedBooks).where(and(eq(removedBooks.id, id), lt(removedBooks.removedAt, book.addedAt)));
        await db.insert(books)
          .values({ id, ...book, filePath: `books/${id}.${book.format}`, onDevice: false })
          .onConflictDoUpdate({
            target: books.id,
            set: {
              addedAt: book.addedAt,
              // It may have been opened since the library was read.
              lastOpenedAt: sql`nullif(max(coalesce(${books.lastOpenedAt}, 0), ${book.lastOpenedAt ?? 0}), 0)`,
            },
          });
      }
      const known = new Set((await db.select({ id: books.id }).from(books)).map(({ id }) => id));
      for (const { bookIds, ...collection } of merged.collections) {
        const [mine] = await db.select().from(collections).where(eq(collections.id, collection.id));
        if (mine && mine.updatedAt > collection.updatedAt) continue;
        await db.insert(collections).values(collection)
          .onConflictDoUpdate({ target: collections.id, set: collection });
        await db.delete(collectionBooks).where(eq(collectionBooks.collectionId, collection.id));
        const members = bookIds.filter((bookId) => known.has(bookId));
        if (members.length) {
          await db.insert(collectionBooks).values(members.map((bookId) => ({ collectionId: collection.id, bookId })));
        }
      }
      changed();
      return gone;
    },

    async readBook(bookId: string): Promise<BookDocument> {
      const [[book], [place], marks] = await Promise.all([
        db.select().from(books).where(eq(books.id, bookId)),
        db.select().from(progress).where(eq(progress.bookId, bookId)),
        db.select().from(annotations).where(eq(annotations.bookId, bookId)),
      ]);
      return {
        version: 1,
        progress: place
          ? { cfi: place.cfi, fraction: place.fraction, chapter: place.chapter, updatedAt: place.updatedAt } : null,
        finished: book?.finishedAt ? { value: book.finished, updatedAt: book.finishedAt } : null,
        annotations: marks.map(({ bookId: _, ...mark }) => mark).sort((a, b) => (a.id < b.id ? -1 : 1)),
      };
    },

    /** Anything changed here in the meantime is newer, and stays. */
    async applyBook(bookId: string, merged: BookDocument) {
      if (merged.progress) {
        await db.insert(progress).values({ bookId, ...merged.progress }).onConflictDoUpdate({
          target: progress.bookId, set: merged.progress, setWhere: lt(progress.updatedAt, merged.progress.updatedAt),
        });
      }
      if (merged.finished) {
        const { value, updatedAt } = merged.finished;
        await db.update(books).set({ finished: value, finishedAt: updatedAt })
          .where(and(eq(books.id, bookId), or(isNull(books.finishedAt), lt(books.finishedAt, updatedAt))));
      }
      for (const { id, ...mark } of merged.annotations) {
        await db.insert(annotations).values({ id, bookId, ...mark }).onConflictDoUpdate({
          target: annotations.id, set: mark, setWhere: lt(annotations.updatedAt, mark.updatedAt),
        });
      }
      changed();
    },

    listFiles: (): Promise<SyncedFile[]> => db.select().from(syncFiles),

    async saveFile(file: SyncedFile) {
      const { name, ...values } = file;
      await db.insert(syncFiles).values(file).onConflictDoUpdate({ target: syncFiles.name, set: values });
    },

    async forgetFiles(names: string[]) {
      if (names.length) await db.delete(syncFiles).where(inArray(syncFiles.name, names));
    },

    async setDriveFile(bookId: string, driveFileId: string | null) {
      await db.update(books).set({ driveFileId }).where(eq(books.id, bookId));
    },

    async setCover(bookId: string, coverPath: string) {
      await db.update(books).set({ coverPath }).where(eq(books.id, bookId));
      changed();
    },

    async setOnDevice(bookId: string, onDevice: boolean) {
      await db.update(books).set({ onDevice }).where(eq(books.id, bookId));
      changed();
    },

    /**
     * After signing out. Books that are only in Drive can't be opened any more, so they
     * go too; signing in again brings them back.
     */
    async disconnect(): Promise<{ filePath: string; coverPath: string | null }[]> {
      const cloudOnly = await db.select({ filePath: books.filePath, coverPath: books.coverPath })
        .from(books).where(eq(books.onDevice, false));
      await db.delete(books).where(eq(books.onDevice, false));
      await db.update(books).set({ driveFileId: null });
      await db.delete(syncFiles);
      await db.delete(removedBooks);
      changed();
      return cloudOnly;
    },
  };
}

export type SyncStore = ReturnType<typeof createSyncStore>;
