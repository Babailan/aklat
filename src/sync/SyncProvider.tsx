import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Network from 'expo-network';
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { getRepository } from '../data/db';
import { downloadFile, md5Of, removeFile, uploadFile } from '../data/files';
import type { LibraryBook } from '../data/repository';
import { useImport } from '../services/ImportProvider';
import { type Account, auth, canSignIn, currentAccount, signIn, signOut } from './account';
import { NewerVersionError } from './documents';
import { createDrive, DriveError } from './drive';
import { findInDrive, sync } from './sync';

export type SyncOptions = { backUpBooks: boolean; wifiOnly: boolean };
export type SyncStatus =
  | { phase: 'idle' }
  | { phase: 'running'; uploading: { title: string; part: number } | null }
  | { phase: 'offline' }
  | { phase: 'failed'; reason: string };

type Syncing = {
  /** False in builds without Google sign-in. */
  available: boolean;
  account: Account | null;
  status: SyncStatus;
  lastSynced: number | null;
  /** Books that aren't in Drive yet because uploading isn't allowed now. */
  waiting: number;
  options: SyncOptions;
  /** How far each download is, by book id. */
  downloads: Record<string, number>;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  syncNow: () => void;
  setOptions: (options: SyncOptions) => void;
  /** Resolves once the book can be opened. */
  download: (book: LibraryBook) => Promise<void>;
  removeDownload: (book: LibraryBook) => Promise<void>;
  /** Calls back when another phone was further on in a book. Returns how to stop. */
  onMoved: (listener: (bookId: string) => void) => () => void;
};
const SyncContext = createContext<Syncing | null>(null);

export function useSync() {
  const value = use(SyncContext);
  if (!value) throw new Error('useSync needs a SyncProvider');
  return value;
}

const drive = createDrive({ fetch: (url, init) => fetch(url, init), upload: uploadFile, download: downloadFile }, auth);
const DEFAULTS: SyncOptions = { backUpBooks: true, wifiOnly: true };
/** Long enough that reading doesn't sync at every page. */
const SETTLE = 30_000;

function reasonOf(error: unknown): string {
  if (error instanceof NewerVersionError) return 'Another phone uses a newer Aklat. Update this one to sync.';
  if (error instanceof DriveError) {
    if (error.problem === 'full') return 'Your Google Drive is full.';
    if (error.problem === 'signIn') return 'Aklat no longer has access to your Drive. Sign out and in again.';
    if (error.problem === 'busy') return 'Google Drive is busy. Aklat will try again later.';
  }
  return 'Couldn’t sync with Google Drive. Aklat will try again later.';
}

export function SyncProvider({ children }: { children: ReactNode }) {
  const { ready } = useImport();
  const [account, setAccount] = useState(currentAccount);
  const [status, setStatus] = useState<SyncStatus>({ phase: 'idle' });
  const [lastSynced, setLastSynced] = useState<number | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [options, saveOptions] = useState<SyncOptions | null>(null);
  const [downloads, setDownloads] = useState<Record<string, number>>({});
  const listeners = useRef(new Set<(bookId: string) => void>());
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const latestOptions = useRef(DEFAULTS);

  useEffect(() => {
    getRepository()
      .then(async (repository) => {
        const saved = { ...DEFAULTS, ...(await repository.getPreference<Partial<SyncOptions>>('sync')) };
        latestOptions.current = saved;
        saveOptions(saved);
        setLastSynced(await repository.getPreference<number>('lastSynced'));
      })
      .catch((error) => {
        console.warn(error);
        saveOptions(DEFAULTS);
      });
  }, []);

  const runOnce = useCallback(async () => {
    try {
      if ((await Network.getNetworkStateAsync()).isConnected === false) return setStatus({ phase: 'offline' });
      setStatus({ phase: 'running', uploading: null });
      const repository = await getRepository();
      const { moved, waiting: left } = await sync({
        drive, store: repository.sync, listBooks: repository.listBooks, removeFile,
        async mayUploadBooks() {
          const { backUpBooks, wifiOnly } = latestOptions.current;
          if (!backUpBooks) return false;
          const { type } = await Network.getNetworkStateAsync();
          return !wifiOnly || type === Network.NetworkStateType.WIFI || type === Network.NetworkStateType.ETHERNET;
        },
        onUpload: (book, part) =>
          setStatus({ phase: 'running', uploading: book && { title: book.title, part } }),
      });
      const now = Date.now();
      await repository.setPreference('lastSynced', now);
      setLastSynced(now);
      setWaiting(left);
      setStatus({ phase: 'idle' });
      moved.forEach((id) => listeners.current.forEach((listener) => listener(id)));
    } catch (error) {
      console.warn('Sync failed', error);
      const { isConnected } = await Network.getNetworkStateAsync().catch(() => ({ isConnected: true }));
      setStatus(isConnected === false ? { phase: 'offline' } : { phase: 'failed', reason: reasonOf(error) });
    }
  }, []);

  /** One at a time. A request during a sync runs another one after it. */
  const run = useCallback(() => {
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = (async () => {
      do {
        again.current = false;
        await runOnce();
      } while (again.current);
      running.current = null;
    })();
  }, [runOnce]);

  // Android stops the app's network soon after the screen turns off.
  const uploading = status.phase === 'running' && status.uploading != null;
  useEffect(() => {
    if (!uploading) return;
    activateKeepAwakeAsync('upload').catch(console.warn);
    return () => void deactivateKeepAwake('upload').catch(console.warn);
  }, [uploading]);

  const active = account != null && ready && options != null;
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    let stopped = false;
    let unsubscribe = () => {};
    const start = () => {
      clearTimeout(timer);
      timer = undefined;
      last = Date.now();
      run();
    };
    start();
    getRepository().then((repository) => {
      if (stopped) return;
      unsubscribe = repository.subscribe(() => {
        clearTimeout(timer);
        timer = setTimeout(start, SETTLE);
      });
    }).catch(console.warn);
    const state = AppState.addEventListener('change', (next) => {
      // Leaving: send what's waiting. Coming back: see what other phones did.
      if (next === 'background' ? timer != null : next === 'active' && Date.now() - last > 60_000) start();
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
      state.remove();
    };
  }, [active, run]);

  const value = useMemo<Syncing>(() => ({
    available: canSignIn, account, status, lastSynced, waiting, downloads,
    options: options ?? DEFAULTS,
    syncNow: run,
    async connect() {
      const next = await signIn();
      if (next) setAccount(next);
    },
    async disconnect() {
      setAccount(null);
      again.current = false;
      await running.current;
      await signOut();
      const repository = await getRepository();
      for (const { filePath, coverPath } of await repository.sync.disconnect()) {
        removeFile(filePath);
        if (coverPath) removeFile(coverPath);
      }
      await repository.setPreference('lastSynced', null);
      setLastSynced(null);
      setWaiting(0);
      setStatus({ phase: 'idle' });
    },
    setOptions(next) {
      latestOptions.current = next;
      saveOptions(next);
      getRepository().then((repository) => repository.setPreference('sync', next)).catch(console.warn);
      run();
    },
    async download(book) {
      const report = (part: number | null) =>
        setDownloads(({ [book.id]: _, ...others }) => (part == null ? others : { ...others, [book.id]: part }));
      report(0);
      try {
        const { sync: store } = await getRepository();
        await drive.download(await findInDrive(drive, store, book), book.filePath, report);
        if ((await md5Of(book.filePath)) !== book.id) {
          removeFile(book.filePath);
          throw new Error('The download was damaged');
        }
        await store.setOnDevice(book.id, true);
      } finally {
        report(null);
      }
    },
    async removeDownload(book) {
      await (await getRepository()).sync.setOnDevice(book.id, false);
      removeFile(book.filePath);
    },
    onMoved(listener) {
      listeners.current.add(listener);
      return () => void listeners.current.delete(listener);
    },
  }), [account, status, lastSynced, waiting, downloads, options, run]);

  return <SyncContext value={value}>{children}</SyncContext>;
}
