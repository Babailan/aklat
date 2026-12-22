import { getRepository } from '../data/db';
import { removeFile } from '../data/files';
import type { LibraryBook } from '../data/repository';
import type { DialogContent } from '../ui/AlertDialog';

/** Asks first, then deletes the book with its file, cover, place and notes. When signed in, that's everywhere. */
export function confirmRemoval(book: LibraryBook, signedIn: boolean, show: (dialog: DialogContent) => void) {
  const remove = async () => {
    await (await getRepository()).deleteBook(book.id, signedIn);
    removeFile(book.filePath);
    if (book.coverPath) removeFile(book.coverPath);
  };
  show({
    title: `Remove “${book.title}”?`,
    message: signedIn
      ? 'This deletes the book from Aklat on all your devices, with your place, bookmarks and notes. Its file moves to the bin in your Google Drive.'
      : 'This deletes the copy in Aklat, with your place, bookmarks and notes. The original file isn’t touched.',
    action: {
      label: 'Remove',
      destructive: true,
      onPress: () =>
        remove().catch((e) => {
          console.warn(e);
          show({ title: 'Couldn’t remove the book', message: 'Try again in a moment.' });
        }),
    },
  });
}

/** For a book that's also in Drive, where it stays. */
export function confirmDownloadRemoval(
  book: LibraryBook, removeDownload: (book: LibraryBook) => Promise<void>, show: (dialog: DialogContent) => void,
) {
  show({
    title: `Remove the download of “${book.title}”?`,
    message: 'The book stays in your library and your Google Drive. Tap it to download it again.',
    action: {
      label: 'Remove',
      onPress: () =>
        removeDownload(book).catch((e) => {
          console.warn(e);
          show({ title: 'Couldn’t remove the download', message: 'Try again in a moment.' });
        }),
    },
  });
}
