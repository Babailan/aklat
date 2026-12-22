import { useCallback, useEffect, useState } from 'react';

import { getRepository } from '../data/db';
import { defaultSettings, type ReaderSettings } from '../ui/theme';

/** Display settings shared by every book. Null until they are loaded. */
export function useReaderSettings() {
  const [settings, setSettings] = useState<ReaderSettings | null>(null);

  useEffect(() => {
    getRepository()
      .then((repository) => repository.getPreference<Partial<ReaderSettings>>('reader'))
      .catch((error) => (console.warn(error), null))
      .then((saved) => setSettings({ ...defaultSettings, ...saved }));
  }, []);

  const update = useCallback((next: ReaderSettings) => {
    setSettings(next);
    getRepository().then((repository) => repository.setPreference('reader', next)).catch(console.warn);
  }, []);

  return [settings, update] as const;
}
