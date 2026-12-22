import { Directory, File, FileMode, Paths, UploadType } from 'expo-file-system';

import type { ByteSource } from '../formats/source';
import type { BookFile, StagedFile } from '../services/importer';

export type OpenBook = ByteSource & { close(): void };

const inDocuments = (path: string) => new File(Paths.document, path);

async function write(folder: string, name: string, bytes: Uint8Array) {
  new Directory(Paths.document, folder).create({ intermediates: true, idempotent: true });
  const file = new File(Paths.document, folder, name);
  await file.write(bytes);
  return `${folder}/${name}`;
}

function open(file: File): OpenBook {
  const handle = file.open(FileMode.ReadOnly);
  let closed = false;
  return {
    size: file.size,
    read(offset, length) {
      handle.offset = offset;
      return handle.readBytesSync(length);
    },
    close() {
      if (!closed) handle.close();
      closed = true;
    },
  };
}

/** Copies a picked file into the app, where any part of it can be read. */
export async function stage(asset: BookFile): Promise<StagedFile> {
  // In the books folder, so keeping the book is a rename. One left by a crash is replaced.
  const folder = new Directory(Paths.document, 'books');
  folder.create({ intermediates: true, idempotent: true });
  const file = new File(folder, 'incoming.tmp');
  await new File(asset.uri).copy(file, { overwrite: true });
  const md5 = await file.digest('MD5');
  const book = open(file);
  return {
    ...book,
    md5: md5.toLowerCase(),
    async keep(name) {
      book.close();
      await file.move(new File(folder, name), { overwrite: true });
      return `books/${name}`;
    },
    discard() {
      book.close();
      const left = new File(folder, 'incoming.tmp');
      if (left.exists) left.delete();
    },
  };
}

/**
 * The iOS picker and "Share" leave a copy in the cache, and iOS puts "Open with" files
 * in Documents/Inbox. We keep our own copy, so those can go. Originals are never touched.
 */
export function discardPicked(asset: BookFile) {
  const file = new File(asset.uri);
  const copies = [Paths.cache.uri, new Directory(Paths.document, 'Inbox').uri];
  if (copies.some((folder) => file.uri.startsWith(folder)) && file.exists) file.delete();
}

export const saveCover = (name: string, bytes: Uint8Array) => write('covers', name, bytes);

/** Null if the device doesn't say. */
export const freeSpace = (): number | null => Paths.availableDiskSpace || null;

export const fileUri = (path: string) => inDocuments(path).uri;

export function removeFile(path: string) {
  const file = inDocuments(path);
  if (file.exists) file.delete();
}

export const md5Of = async (path: string) => (await inDocuments(path).digest('MD5')).toLowerCase();

const partOf = (done: number, total: number) => (total > 0 ? Math.min(done / total, 1) : 0);

export async function uploadFile(
  path: string, url: string, headers: Record<string, string>, onProgress?: (part: number) => void,
) {
  return inDocuments(path).upload(url, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
    headers,
    onProgress: ({ bytesSent, totalBytes }) => onProgress?.(partOf(bytesSent, totalBytes)),
  });
}

export async function downloadFile(
  url: string, path: string, headers: Record<string, string>, onProgress?: (part: number) => void,
) {
  const file = inDocuments(path);
  file.parentDirectory.create({ intermediates: true, idempotent: true });
  // Under another name until it's complete.
  const partial = inDocuments(`${path}.part`);
  if (partial.exists) partial.delete();
  try {
    await File.downloadFileAsync(url, partial, {
      headers, onProgress: ({ bytesWritten, totalBytes }) => onProgress?.(partOf(bytesWritten, totalBytes)),
    });
    await partial.move(file, { overwrite: true });
  } finally {
    const left = inDocuments(`${path}.part`);
    if (left.exists) left.delete();
  }
}

export async function openBook(path: string): Promise<OpenBook> {
  const file = inDocuments(path);
  if (!file.exists) throw new Error('The book file is missing from this device.');
  return open(file);
}
