import type { BookFormat } from '../formats/detect';
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const books = sqliteTable('books', {
  /** MD5 of the file, so the same book can't be added twice. */
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  author: text('author'),
  language: text('language'),
  format: text('format').$type<BookFormat>().notNull(),
  fileSize: integer('file_size').notNull(),
  /** Relative to the app's document folder, whose absolute path changes on iOS. */
  filePath: text('file_path').notNull(),
  coverPath: text('cover_path'),
  addedAt: integer('added_at').notNull(),
  lastOpenedAt: integer('last_opened_at'),
  /** Set by the reader. Null means it follows from the progress. */
  finished: integer('finished', { mode: 'boolean' }),
});

export const progress = sqliteTable('progress', {
  bookId: text('book_id')
    .primaryKey()
    .references(() => books.id, { onDelete: 'cascade' }),
  cfi: text('cfi').notNull(),
  fraction: real('fraction').notNull(),
  chapter: text('chapter'),
  updatedAt: integer('updated_at').notNull(),
});

export const preferences = sqliteTable('preferences', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/** Each entry upgrades the database by one version. Append only, never edit. */
export const migrations = [
  `CREATE TABLE books (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    author TEXT,
    language TEXT,
    format TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    cover_path TEXT,
    added_at INTEGER NOT NULL,
    last_opened_at INTEGER
  );
  CREATE TABLE progress (
    book_id TEXT PRIMARY KEY NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    cfi TEXT NOT NULL,
    fraction REAL NOT NULL,
    chapter TEXT,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE preferences (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`,
  'ALTER TABLE books ADD COLUMN finished INTEGER',
];
