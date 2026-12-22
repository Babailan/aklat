import type { LibraryBook } from '../data/repository';
import type { SyncStore } from '../data/syncStore';
import {
  type BookDocument, emptyBook, emptyLibrary, isUsable, type LibraryDocument, mergeBooks, mergeLibraries, parse, serialize,
} from './documents';
import { type Drive, DriveError } from './drive';

const LIBRARY = 'library.json';
const bookName = (id: string) => `book-${id}.json`;
const coverName = (id: string, extension: string) => `cover-${id}.${extension}`;

export type SyncOptions = {
  drive: Drive;
  store: SyncStore;
  listBooks: () => Promise<LibraryBook[]>;
  removeFile: (path: string) => void;
  /** Asked right before each book, as Wi-Fi can go away. */
  mayUploadBooks: () => Promise<boolean>;
  onUpload?: (book: LibraryBook | null, part: number) => void;
};
export type SyncReport = {
  /** Books whose place changed because another phone was further on. */
  moved: string[];
  /** Books that aren't in Drive yet, because uploading them isn't allowed now. */
  waiting: number;
};

/**
 * Brings this phone and Drive to the same state. What Drive has is merged into what's
 * here, and written back if that added something. Stopping halfway does no harm: the
 * next run finds what is left.
 */
export async function sync({
  drive, store, listBooks, removeFile, mayUploadBooks, onUpload,
}: SyncOptions): Promise<SyncReport> {
  const [stateFiles, driveBooks, known] = await Promise.all([drive.listState(), drive.listBooks(), store.listFiles()]);
  const remote = new Map(stateFiles.map((file) => [file.name, file]));
  const saved = new Map(known.map((file) => [file.name, file]));

  /** What Drive has under this name, downloaded only if it's not what we saw last. */
  async function read<T extends { version: number }>(name: string, empty: T): Promise<{ content: string | null; doc: T }> {
    const file = remote.get(name);
    if (!file) return { content: null, doc: empty };
    const last = saved.get(name);
    const content = last && last.fileId === file.id && last.checksum === file.md5Checksum
      ? last.content : await drive.readText(file.id);
    // A damaged document counts as empty and gets replaced.
    const doc = parse<T>(content);
    if (doc) await store.saveFile({ name, fileId: file.id, checksum: file.md5Checksum ?? '', content });
    return { content, doc: doc ?? empty };
  }

  async function write(name: string, content: string) {
    const file = await drive.writeText(name, content, remote.get(name)?.id);
    await store.saveFile({ name, fileId: file.id, checksum: file.md5Checksum ?? '', content });
  }

  // The library comes first: it says which books there are.
  const theirs = await read<LibraryDocument>(LIBRARY, emptyLibrary());
  theirs.doc = {
    ...emptyLibrary(), ...theirs.doc,
    books: Object.fromEntries(Object.entries(theirs.doc.books ?? {}).filter(([id, book]) => isUsable(id, book))),
  };
  const mine = await store.readLibrary();
  const library = mergeLibraries(mine, theirs.doc);
  if (serialize(library) !== serialize(mine)) {
    for (const { filePath, coverPath } of await store.applyLibrary(library)) {
      removeFile(filePath);
      if (coverPath) removeFile(coverPath);
    }
  }
  const text = serialize(library);
  if (text !== theirs.content) await write(LIBRARY, text);

  const moved: string[] = [];
  for (const id of Object.keys(library.books)) {
    const name = bookName(id);
    const before = await store.readBook(id);
    const other = await read<BookDocument>(name, emptyBook());
    const merged = mergeBooks(before, { ...emptyBook(), ...other.doc });
    if (serialize(merged) !== serialize(before)) {
      await store.applyBook(id, merged);
      if (before.progress && merged.progress?.cfi !== before.progress.cfi) moved.push(id);
    }
    const content = serialize(merged);
    if (content !== other.content && content !== serialize(emptyBook())) await write(name, content);
  }

  // Covers go along with the details, so a library looks complete before its books are here.
  for (const book of await listBooks()) {
    const extension = library.books[book.id]?.cover;
    if (!extension) continue;
    const name = coverName(book.id, extension);
    const file = remote.get(name);
    if (book.coverPath && !file) await drive.uploadHidden(book.coverPath, name);
    else if (!book.coverPath && file) {
      const path = `covers/${book.id}.${extension}`;
      await drive.download(file.id, path);
      await store.setCover(book.id, path);
    }
  }

  for (const id of Object.keys(library.removed)) {
    const file = driveBooks.get(id);
    if (file) await ignoreMissing(drive.trash(file.id));
    const hidden = stateFiles.filter(({ name }) => name === bookName(id) || name.startsWith(`cover-${id}.`));
    for (const { id: fileId } of hidden) await ignoreMissing(drive.remove(fileId));
    await store.forgetFiles(hidden.map(({ name }) => name));
  }

  // The book files last, as they can take long.
  let waiting = 0;
  let folder: string | null = null;
  for (const book of await listBooks()) {
    if (!library.books[book.id]) continue;
    const file = driveBooks.get(book.id);
    if ((file?.id ?? null) !== book.driveFileId) await store.setDriveFile(book.id, file?.id ?? null);
    if (file || !book.onDevice) continue;
    if (!(await mayUploadBooks())) {
      waiting++;
      continue;
    }
    folder ??= await drive.folder();
    onUpload?.(book, 0);
    try {
      const uploaded = await drive.uploadBook(book.filePath, book.id, driveName(book), folder, (part) => onUpload?.(book, part));
      await store.setDriveFile(book.id, uploaded.id);
    } finally {
      onUpload?.(null, 0);
    }
  }
  return { moved, waiting };
}

export class NotInDriveError extends Error {}

/** Where a book's file is in Drive. It may have arrived there after the last sync. */
export async function findInDrive(
  drive: Drive, store: SyncStore, { id, driveFileId }: Pick<LibraryBook, 'id' | 'driveFileId'>,
): Promise<string> {
  if (driveFileId) return driveFileId;
  const file = (await drive.listBooks()).get(id);
  if (!file) throw new NotInDriveError();
  await store.setDriveFile(id, file.id);
  return file.id;
}

/** Another phone may have deleted it a moment ago. */
async function ignoreMissing(request: Promise<void>) {
  try {
    await request;
  } catch (error) {
    if (!(error instanceof DriveError && error.problem === 'missing')) throw error;
  }
}

/** What the reader sees in Drive, such as "Little Prince - Antoine de Saint-Exupéry.epub". */
export const driveName = ({ title, author, format }: Pick<LibraryBook, 'title' | 'author' | 'format'>) =>
  `${[title, author].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 150)}.${format === 'fbz' ? 'fb2.zip' : format}`;
