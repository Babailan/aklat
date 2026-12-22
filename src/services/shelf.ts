import type { LibraryBook } from '../data/repository';

export type LibrarySort = 'recent' | 'added' | 'title' | 'author';

const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Books without an author go last when sorting by author. */
export function sortBooks(books: LibraryBook[], sort: LibrarySort): LibraryBook[] {
  const byTitle = (a: LibraryBook, b: LibraryBook) => compare(a.title, b.title);
  const orders: Record<LibrarySort, typeof byTitle> = {
    recent: (a, b) => (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt),
    added: (a, b) => b.addedAt - a.addedAt,
    title: byTitle,
    author: (a, b) =>
      Number(!a.author) - Number(!b.author) || compare(a.author ?? '', b.author ?? '') || byTitle(a, b),
  };
  return [...books].sort(orders[sort]);
}

const plain = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[‘’]/g, "'").toLowerCase();

/** Every word has to be somewhere in the title or the author's name. */
export function searchBooks(books: LibraryBook[], query: string): LibraryBook[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return books.filter(({ title, author }) => {
    const text = plain(`${title} ${author ?? ''}`);
    return words.every((word) => text.includes(word));
  });
}

/** Like "3.4 MB", counted the way Android and iOS do. */
export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  let size = bytes;
  let unit = -1;
  do {
    size /= 1000;
    unit++;
  } while (size >= 999.5 && unit < 3);
  return `${size < 9.95 && unit > 0 ? size.toFixed(1) : Math.round(size)} ${['KB', 'MB', 'GB', 'TB'][unit]}`;
}
