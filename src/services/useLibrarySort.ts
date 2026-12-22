import { useCallback, useEffect, useState } from 'react';

import { getRepository } from '../data/db';
import type { LibrarySort } from './shelf';

/** The library's order, kept for next time. */
export function useLibrarySort() {
  const [sort, setSort] = useState<LibrarySort>('recent');

  useEffect(() => {
    getRepository()
      .then((repository) => repository.getPreference<LibrarySort>('librarySort'))
      .then((saved) => saved && setSort(saved))
      .catch(console.warn);
  }, []);

  const change = useCallback((next: LibrarySort) => {
    setSort(next);
    getRepository().then((repository) => repository.setPreference('librarySort', next)).catch(console.warn);
  }, []);

  return [sort, change] as const;
}
