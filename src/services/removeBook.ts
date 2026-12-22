import { getRepository } from '../data/db';
import { removeFile } from '../data/files';
import type { LibraryBook } from '../data/repository';
import type { DialogContent } from '../ui/AlertDialog';

/** Asks first, then deletes the book with its file, cover, place and notes. */
export function confirmRemoval(book: LibraryBook, show: (dialog: DialogContent) => void) {
  const remove = async () => {
    await (await getRepository()).deleteBook(book.id);
    removeFile(book.filePath);
    if (book.coverPath) removeFile(book.coverPath);
  };
  show({
    title: `Remove “${book.title}”?`,
    message: 'This deletes the copy in Aklat, with your place, bookmarks and notes. The original file isn’t touched.',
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
