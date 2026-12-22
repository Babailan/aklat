import { useEffect, useState } from 'react';

import { getRepository } from '../data/db';
import type { LibraryBook } from '../data/repository';

/** The library, kept current as books are added, read or removed. Null while loading. */
export function useLibrary() {
  const [books, setBooks] = useState<LibraryBook[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    (async () => {
      const repository = await getRepository();
      let latest = 0;
      const load = async () => {
        const request = ++latest;
        const next = await repository.listBooks();
        if (active && request === latest) setBooks(next);
      };
      await load();
      if (active) unsubscribe = repository.subscribe(() => void load().catch(console.warn));
    })().catch((e) => {
      console.warn(e);
      if (active) setError('Your library couldn’t be loaded. Restart the app to try again.');
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return { books, error };
}
