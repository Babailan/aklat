import { useEffect, useState } from 'react';

import { getRepository } from '../data/db';
import type { Collection, LibraryBook } from '../data/repository';

/** The books and collections, kept current as books are added, read or removed. Null while loading. */
export function useLibrary() {
  const [books, setBooks] = useState<LibraryBook[] | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    (async () => {
      const repository = await getRepository();
      let latest = 0;
      const load = async () => {
        const request = ++latest;
        const [nextBooks, nextCollections] = await Promise.all([repository.listBooks(), repository.listCollections()]);
        if (!active || request !== latest) return;
        setBooks(nextBooks);
        setCollections(nextCollections);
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

  return { books, collections, error };
}
