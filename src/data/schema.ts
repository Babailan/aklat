import type { BookFormat } from '../formats/detect';
import { sql } from 'drizzle-orm';
import { integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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
  /** When `finished` was last set or cleared. */
  finishedAt: integer('finished_at'),
  /** False for books that are only in Google Drive. */
  onDevice: integer('on_device', { mode: 'boolean' }).notNull().default(true),
  /** The book's file in Google Drive, if it's there. */
  driveFileId: text('drive_file_id'),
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

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';

/** Bookmarks and highlights. A note belongs to a highlight. */
export const annotations = sqliteTable('annotations', {
  /** Random, so that marks made on two phones never clash. */
  id: text('id').primaryKey().default(sql`(lower(hex(randomblob(16))))`),
  bookId: text('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  type: text('type').$type<'bookmark' | 'highlight'>().notNull(),
  /** As in `progress.cfi`. A highlight's covers all of its text. */
  position: text('position').notNull(),
  /** The highlighted text, or the first words of a bookmarked page. */
  text: text('text'),
  note: text('note'),
  color: text('color').$type<HighlightColor>(),
  chapter: text('chapter'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  /** Kept after deleting, so that other phones delete it too. */
  deletedAt: integer('deleted_at'),
});

export const collections = sqliteTable('collections', {
  /** Random, like an annotation's. */
  id: text('id').primaryKey().default(sql`(lower(hex(randomblob(16))))`),
  name: text('name').notNull(),
  updatedAt: integer('updated_at').notNull(),
  /** As in `annotations`. */
  deletedAt: integer('deleted_at'),
});

export const collectionBooks = sqliteTable('collection_books', {
  collectionId: text('collection_id').notNull().references(() => collections.id, { onDelete: 'cascade' }),
  bookId: text('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
}, (table) => [primaryKey({ columns: [table.collectionId, table.bookId] })]);

/** Books deleted while signed in, so that they go from Drive and other phones as well. */
export const removedBooks = sqliteTable('removed_books', {
  id: text('id').primaryKey(),
  removedAt: integer('removed_at').notNull(),
});

/** The documents in Drive as this phone last saw them. */
export const syncFiles = sqliteTable('sync_files', {
  name: text('name').primaryKey(),
  fileId: text('file_id').notNull(),
  checksum: text('checksum').notNull(),
  content: text('content').notNull(),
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
  `CREATE TABLE annotations (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    position TEXT NOT NULL,
    text TEXT,
    note TEXT,
    color TEXT,
    chapter TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX annotations_book ON annotations (book_id);`,
  `CREATE TABLE collections (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
    name TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE collection_books (
    collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    PRIMARY KEY (collection_id, book_id)
  );
  CREATE INDEX collection_books_book ON collection_books (book_id);`,
  `ALTER TABLE books ADD COLUMN finished_at INTEGER;
  ALTER TABLE books ADD COLUMN on_device INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE books ADD COLUMN drive_file_id TEXT;
  UPDATE books SET finished_at = coalesce(last_opened_at, added_at) WHERE finished IS NOT NULL;
  ALTER TABLE annotations ADD COLUMN deleted_at INTEGER;
  ALTER TABLE collections ADD COLUMN deleted_at INTEGER;
  CREATE TABLE removed_books (id TEXT PRIMARY KEY NOT NULL, removed_at INTEGER NOT NULL);
  CREATE TABLE sync_files (
    name TEXT PRIMARY KEY NOT NULL, file_id TEXT NOT NULL, checksum TEXT NOT NULL, content TEXT NOT NULL
  );`,
];
