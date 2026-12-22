import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { getRepository } from '../data/db';
import { fromBase64 } from '../data/base64';
import * as files from '../data/files';
import { welcomeFile } from '../data/welcomeFile';
import { BookInspector, type Inspection } from '../engines/BookInspector';
import { damagedError, ImportError } from '../formats/errors';
import { type BookFile, importBooks, type ImportReport, type Inspect } from './importer';
import { onIncoming } from './incoming';
import { addWelcomeBook } from './welcome';

export type ImportState =
  | { phase: 'idle' }
  | { phase: 'running'; current: number; total: number; name: string }
  | { phase: 'done'; report: ImportReport };

type Importing = {
  state: ImportState;
  /** False while a new library is still getting its sample book. */
  ready: boolean;
  pickAndImport: () => Promise<void>;
  dismiss: () => void;
};
const ImportContext = createContext<Importing | null>(null);

export function useImport() {
  const value = use(ImportContext);
  if (!value) throw new Error('useImport needs an ImportProvider');
  return value;
}

export function ImportProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<ImportState>({ phase: 'idle' });
  const [ready, setReady] = useState(false);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  // Another app can send a book while an import is still running; it waits its turn.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const inspect = useCallback<Inspect>(
    (source, format) =>
      new Promise((resolve, reject) => {
        const onDone: Inspection['onDone'] = (result) => {
          setInspection(null);
          if (result === 'damaged') return reject(damagedError());
          if (result === 'password') {
            return reject(new ImportError('This file needs a password, which Aklat doesn’t support yet.'));
          }
          // Slow to read, but it may well open: add it under its file name.
          if (result === 'timeout') return resolve({ title: null, author: null, language: null, cover: null });
          const { title, author, language, cover } = result;
          resolve({
            title, author, language,
            cover: cover ? { bytes: fromBase64(cover), extension: 'jpg' } : null,
          });
        };
        setInspection({ source, format, onDone });
      }),
    [],
  );

  const run = useCallback((picked: BookFile[]) => {
    const job = queue.current.then(async (): Promise<ImportReport> => {
      let report: ImportReport;
      try {
        report = await importBooks(picked, await getRepository(), files, inspect, (current, name) =>
          setState({ phase: 'running', current, total: picked.length, name }),
        );
      } catch (error) {
        console.warn(error);
        const reason = 'The library couldn’t be opened.';
        report = { added: 0, duplicates: 0, failed: [{ name: 'Import', reason }], bookIds: [] };
      }
      setState({ phase: 'done', report });
      return report;
    });
    queue.current = job;
    return job;
  }, [inspect]);

  // First in the queue, before a book that another app opened Aklat with.
  useEffect(() => {
    queue.current = queue.current
      .then(async () => {
        const repository = await getRepository();
        await addWelcomeBook(repository, welcomeFile, (file) =>
          importBooks([file], repository, files, inspect),
        );
      })
      .catch((error) => console.warn('Could not add the sample book', error))
      .finally(() => setReady(true));
  }, [inspect]);

  const pickAndImport = useCallback(async () => {
    // Android often reports downloaded books as plain binary, so every type is
    // allowed here and the importer checks the contents.
    const picked = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      multiple: true,
      // Android can read the original directly. The picker's copy would be a waste of
      // space, and Expo Go puts it where the app isn't allowed to read it.
      copyToCacheDirectory: Platform.OS !== 'android',
    });
    if (!picked.canceled) await run(picked.assets);
  }, [run]);

  const dismiss = useCallback(() => setState({ phase: 'idle' }), []);

  useEffect(
    () =>
      onIncoming(async (incoming) => {
        // Leave the book being read, so the import is visible in the library.
        if (router.canDismiss()) router.dismissAll();
        const { bookIds } = await run(incoming);
        // Someone who opens one book wants to read it, even if it was here already.
        if (incoming.length !== 1 || bookIds.length !== 1) return;
        dismiss();
        router.push({ pathname: '/reader/[id]', params: { id: bookIds[0] } });
      }),
    [router, run, dismiss],
  );

  const value = useMemo(() => ({ state, ready, pickAndImport, dismiss }), [state, ready, pickAndImport, dismiss]);
  return (
    <ImportContext value={value}>
      {children}
      {inspection ? <BookInspector {...inspection} /> : null}
    </ImportContext>
  );
}
