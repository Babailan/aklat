import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { getRepository } from '../data/db';
import type { Position } from '../data/repository';

/** Saves the reading position shortly after it settles, and at once on leaving. */
export function usePositionSaver(bookId: string) {
  const pending = useRef<Position | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const position = pending.current;
    pending.current = null;
    if (position) {
      getRepository()
        .then((repository) => repository.savePosition(bookId, position))
        .catch((error) => console.warn('Could not save the reading position', error));
    }
  }, [bookId]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
    });
    return () => {
      subscription.remove();
      flush();
    };
  }, [flush]);

  return useCallback(
    (position: Position) => {
      pending.current = position;
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 600);
    },
    [flush],
  );
}
