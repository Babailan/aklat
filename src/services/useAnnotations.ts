import { useEffect, useState } from 'react';

import { getRepository } from '../data/db';
import type { Annotation, Repository } from '../data/repository';

/** A book's bookmarks and highlights. `change` runs an edit, then loads them again. */
export function useAnnotations(bookId: string, onError: () => void) {
  const [annotations, setAnnotations] = useState<Annotation[]>([]);

  useEffect(() => {
    getRepository()
      .then((repository) => repository.listAnnotations(bookId))
      .then(setAnnotations)
      .catch(console.warn);
  }, [bookId]);

  const change = async (edit: (repository: Repository) => Promise<void>) => {
    try {
      const repository = await getRepository();
      await edit(repository);
      setAnnotations(await repository.listAnnotations(bookId));
    } catch (error) {
      console.warn(error);
      onError();
    }
  };
  return { annotations, change };
}
