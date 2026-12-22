import type { BookFile } from './importer';

/** Books another app sent to Aklat, waiting for the import to pick them up. */
let waiting: BookFile[][] = [];
let listener: ((files: BookFile[]) => void) | null = null;

/** The files of one "Open with" or "Share", imported together. */
export function deliver(files: BookFile[]) {
  if (!files.length) return;
  if (listener) listener(files);
  else waiting.push(files);
}

/** Also hands over whatever arrived while the app was still starting. */
export function onIncoming(next: (files: BookFile[]) => void) {
  listener = next;
  const early = waiting;
  waiting = [];
  early.forEach(next);
  return () => {
    if (listener === next) listener = null;
  };
}

/** "Open with" gives the app a link to the file itself. */
export function fileFromLink(link: string): BookFile | null {
  if (!/^(content|file):\/\//i.test(link)) return null;
  // Many apps put an internal id here instead of the file's name.
  let name = link.split(/[?#]/)[0].split('/').pop() ?? '';
  try {
    name = decodeURIComponent(name).split('/').pop() ?? '';
  } catch {
    // Not valid percent-encoding: use it as it is.
  }
  return { uri: link, name: /\.\w{2,5}$/.test(name) ? name : 'Untitled book' };
}

/** "Share" arrives as this link; the files are fetched separately. */
export const isShareLink = (link: string) => /^[\w.+-]+:\/\/expo-sharing(?:[/?#]|$)/i.test(link);
