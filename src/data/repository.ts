import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import type { SqliteRemoteResult } from 'drizzle-orm/sqlite-proxy';

import { comparePositions } from './position';
import { annotations, books, collectionBooks, collections, preferences, progress, removedBooks } from './schema';
import { FINISHED_FROM } from './status';
import { createSyncStore } from './syncStore';

export type Database = BaseSQLiteDatabase<'async', SqliteRemoteResult>;
export type NewBook = typeof books.$inferInsert;
export type Annotation = typeof annotations.$inferSelect;
export type NewAnnotation = Pick<Annotation, 'type' | 'position' | 'text' | 'chapter'>
  & Partial<Pick<Annotation, 'note' | 'color'>>;
export type Position = { cfi: string; fraction: number; chapter: string | null };
export type LibraryBook = typeof books.$inferSelect & {
  cfi: string | null;
  fraction: number | null;
  chapter: string | null;
};

/** A shelf the reader made. A book can be in any number of them. */
export type Collection = { id: string; name: string; bookIds: string[] };

export function createRepository(db: Database) {
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());

  const selectBooks = () =>
    db
      .select({
        id: books.id,
        title: books.title,
        author: books.author,
        language: books.language,
        format: books.format,
        fileSize: books.fileSize,
        filePath: books.filePath,
        coverPath: books.coverPath,
        addedAt: books.addedAt,
        lastOpenedAt: books.lastOpenedAt,
        finished: books.finished,
        finishedAt: books.finishedAt,
        onDevice: books.onDevice,
        driveFileId: books.driveFileId,
        cfi: progress.cfi,
        fraction: progress.fraction,
        chapter: progress.chapter,
      })
      .from(books)
      .leftJoin(progress, eq(progress.bookId, books.id));

  return {
    sync: createSyncStore(db, changed),

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** Most recently read or added first. */
    listBooks: async (): Promise<LibraryBook[]> =>
      selectBooks().orderBy(desc(sql`coalesce(${books.lastOpenedAt}, ${books.addedAt})`)),

    getBook: async (id: string): Promise<LibraryBook | null> =>
      (await selectBooks().where(eq(books.id, id)))[0] ?? null,

    async addBook(book: NewBook) {
      await db.insert(books).values(book);
      changed();
    },

    /** `everywhere` also deletes it from Drive and other phones, at the next sync. */
    async deleteBook(id: string, everywhere = false, at = Date.now()) {
      if (everywhere) {
        await db.insert(removedBooks).values({ id, removedAt: at })
          .onConflictDoUpdate({ target: removedBooks.id, set: { removedAt: at } });
      }
      await db.delete(books).where(eq(books.id, id));
      changed();
    },

    async markOpened(id: string, at = Date.now()) {
      await db.update(books).set({ lastOpenedAt: at }).where(eq(books.id, id));
      changed();
    },

    async setFinished(id: string, finished: boolean, at = Date.now()) {
      await db.update(books).set({ finished, finishedAt: at }).where(eq(books.id, id));
      changed();
    },

    async savePosition(bookId: string, position: Position, at = Date.now()) {
      const values = { ...position, updatedAt: at };
      await db
        .insert(progress)
        .values({ bookId, ...values })
        .onConflictDoUpdate({ target: progress.bookId, set: values });
      // "Not finished" has done its work once they read an earlier part again, so
      // reaching the end counts from here on.
      if (position.fraction < FINISHED_FROM) {
        await db.update(books).set({ finished: null, finishedAt: at })
          .where(and(eq(books.id, bookId), eq(books.finished, false)));
      }
      changed();
    },

    async listCollections(): Promise<Collection[]> {
      const rows = await db
        .select({ id: collections.id, name: collections.name, bookId: collectionBooks.bookId })
        .from(collections)
        .leftJoin(collectionBooks, eq(collectionBooks.collectionId, collections.id))
        .where(isNull(collections.deletedAt))
        .orderBy(sql`${collections.name} COLLATE NOCASE`, collections.id);
      const found = new Map<string, Collection>();
      for (const { id, name, bookId } of rows) {
        const collection = found.get(id) ?? { id, name, bookIds: [] };
        if (bookId) collection.bookIds.push(bookId);
        found.set(id, collection);
      }
      return [...found.values()];
    },

    /** Returns the new collection's id. */
    async addCollection(name: string, at = Date.now()): Promise<string> {
      const [{ id }] = await db.insert(collections).values({ name, updatedAt: at }).returning({ id: collections.id });
      changed();
      return id;
    },

    async renameCollection(id: string, name: string, at = Date.now()) {
      await db.update(collections).set({ name, updatedAt: at }).where(eq(collections.id, id));
      changed();
    },

    /** The books in it stay in the library. */
    async deleteCollection(id: string, at = Date.now()) {
      await db.delete(collectionBooks).where(eq(collectionBooks.collectionId, id));
      await db.update(collections).set({ deletedAt: at, updatedAt: at }).where(eq(collections.id, id));
      changed();
    },

    async setInCollection(collectionId: string, bookId: string, included: boolean, at = Date.now()) {
      if (included) await db.insert(collectionBooks).values({ collectionId, bookId }).onConflictDoNothing();
      else {
        await db.delete(collectionBooks)
          .where(and(eq(collectionBooks.collectionId, collectionId), eq(collectionBooks.bookId, bookId)));
      }
      await db.update(collections).set({ updatedAt: at }).where(eq(collections.id, collectionId));
      changed();
    },

    /** In the order they appear in the book. */
    listAnnotations: async (bookId: string): Promise<Annotation[]> =>
      (await db.select().from(annotations).where(and(eq(annotations.bookId, bookId), isNull(annotations.deletedAt))))
        .sort((a, b) => comparePositions(a.position, b.position)),

    async addAnnotation(bookId: string, annotation: NewAnnotation, at = Date.now()) {
      await db.insert(annotations).values({ ...annotation, bookId, createdAt: at, updatedAt: at });
      changed();
    },

    async updateAnnotation(id: string, changes: Partial<Pick<Annotation, 'note' | 'color'>>, at = Date.now()) {
      await db.update(annotations).set({ ...changes, updatedAt: at }).where(eq(annotations.id, id));
      changed();
    },

    async deleteAnnotation(id: string, at = Date.now()) {
      await db.update(annotations).set({ text: null, note: null, deletedAt: at, updatedAt: at }).where(eq(annotations.id, id));
      changed();
    },

    async getPreference<T>(key: string): Promise<T | null> {
      const [row] = await db.select().from(preferences).where(eq(preferences.key, key));
      return row ? (JSON.parse(row.value) as T) : null;
    },

    async setPreference(key: string, value: unknown) {
      const json = JSON.stringify(value);
      await db
        .insert(preferences)
        .values({ key, value: json })
        .onConflictDoUpdate({ target: preferences.key, set: { value: json } });
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
