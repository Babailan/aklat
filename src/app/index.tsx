import { useNavigation, useRouter } from 'expo-router';
import {
  ArrowDownAZ, BookOpen, CalendarPlus, ChevronDown, Clock, Cloud, Ellipsis, FolderOpen, type LucideIcon,
  Pencil, Plus, Search, Settings, Trash2, UserRound, X,
} from 'lucide-react-native';
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler, FlatList, Pressable, ScrollView, StyleSheet, Text, type TextInput, useWindowDimensions, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getRepository } from '../data/db';
import type { Collection, LibraryBook, Repository } from '../data/repository';
import { type ReadingStatus, statusOf } from '../data/status';
import { type ImportState, useImport } from '../services/ImportProvider';
import { confirmDownloadRemoval, confirmRemoval } from '../services/removeBook';
import { type LibrarySort, searchBooks, sortBooks } from '../services/shelf';
import { useLibrary } from '../services/useLibrary';
import { useLibrarySort } from '../services/useLibrarySort';
import { NotInDriveError } from '../sync/sync';
import { useSync } from '../sync/SyncProvider';
import { AlertDialog, type DialogContent } from '../ui/AlertDialog';
import { BookCover } from '../ui/BookCover';
import { BookSheet } from '../ui/BookSheet';
import { CollectionsSheet, countOf } from '../ui/CollectionsSheet';
import { Chips, ProgressBar } from '../ui/controls';
import { OptionRow } from '../ui/OptionRow';
import { SearchBar } from '../ui/SearchBar';
import { afterSheet, Sheet } from '../ui/Sheet';
import { TextDialog } from '../ui/TextDialog';
import { colors, type } from '../ui/theme';

/** Which books are shown: by how far they are read, or one collection. */
type Filter = 'all' | ReadingStatus | `collection:${string}`;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'reading', label: 'Reading' },
  { key: 'unread', label: 'Unread' },
  { key: 'finished', label: 'Finished' },
];
const SORTS: { key: LibrarySort; label: string; icon: LucideIcon }[] = [
  { key: 'recent', label: 'Recently read', icon: Clock },
  { key: 'added', label: 'Recently added', icon: CalendarPlus },
  { key: 'title', label: 'Title', icon: ArrowDownAZ },
  { key: 'author', label: 'Author', icon: UserRound },
];
const inCollection = (id: string): Filter => `collection:${id}`;
const PADDING = 20;
const GAP = 16;

const percent = (book: LibraryBook) => `${Math.round((book.fraction ?? 0) * 100)}%`;

/** A collection being named. A new one can start with the book it was made for. */
type Naming = { collection?: Collection; book?: LibraryBook };

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const navigation = useNavigation();
  const { account, status: syncStatus, downloads, download, removeDownload } = useSync();
  const { books, collections, error } = useLibrary();
  const [sort, setSort] = useLibrarySort();
  const { state, ready, pickAndImport, dismiss } = useImport();
  const [filter, setFilter] = useState<Filter>('all');
  const [adding, setAdding] = useState(false);
  const [held, setHeld] = useState<LibraryBook | null>(null);
  const [holding, setHolding] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [shelving, setShelving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [naming, setNaming] = useState<Naming | null>(null);
  /** Null while the library isn't being searched. */
  const [query, setQuery] = useState<string | null>(null);
  const searchInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [dialog, setDialog] = useState<DialogContent | null>(null);

  const columns = Math.max(3, Math.floor((width - PADDING * 2 + GAP) / (150 + GAP)));
  const cell = Math.floor((width - PADDING * 2 - GAP * (columns - 1)) / columns);
  const read = (book: LibraryBook) => router.push({ pathname: '/reader/[id]', params: { id: book.id } });
  const open = (book: LibraryBook) => {
    if (book.onDevice) return read(book);
    if (book.id in downloads) return;
    download(book)
      // Unless they went on to something else in the meantime.
      .then(() => navigation.isFocused() && read(book))
      .catch((e) => {
        console.warn(e);
        setDialog(e instanceof NotInDriveError
          ? { title: 'Still uploading', message: 'This book isn’t in your Google Drive yet. Open Aklat on the device you added it with, and leave it open on Wi-Fi until it has synced.' }
          : { title: 'Couldn’t download the book', message: 'Check your connection and try again.' });
      });
  };
  const current = books?.find((book) => statusOf(book) === 'reading' && book.lastOpenedAt);
  const searching = query != null;
  const collection = collections.find(({ id }) => filter === inCollection(id));
  const sorted = useMemo(() => sortBooks(books ?? [], sort), [books, sort]);
  const shown = useMemo(() => {
    if (query != null) return searchBooks(sorted, query);
    if (collection) return sorted.filter(({ id }) => collection.bookIds.includes(id));
    // Also what's left when a collection is gone.
    if (filter === 'all' || filter.startsWith('collection:')) return sorted;
    return sorted.filter((book) => statusOf(book) === filter);
  }, [sorted, query, collection, filter]);
  const status = FILTERS.find(({ key }) => key === filter && key !== 'all');
  const heading = collection?.name ?? status?.label ?? 'All books';
  const busy = state.phase === 'running';
  const place = !account ? 'On this device'
    : syncStatus.phase === 'running' ? 'Syncing…'
    : syncStatus.phase === 'failed' ? 'Couldn’t sync' : 'In your Google Drive';

  // Back leaves the search before it leaves the app.
  useEffect(() => {
    if (!searching) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setQuery(null);
      return true;
    });
    return () => back.remove();
  }, [searching]);

  const change = (edit: (repository: Repository) => Promise<unknown>) =>
    getRepository().then(edit).catch((e) => {
      console.warn(e);
      setDialog({ title: 'Couldn’t save the change', message: 'Try again in a moment.' });
    });

  const saveName = ({ collection: renamed, book }: Naming, name: string) => {
    setNaming(null);
    change(async (repository) => {
      if (renamed) return repository.renameCollection(renamed.id, name);
      const id = await repository.addCollection(name);
      if (book) await repository.setInCollection(id, book.id, true);
      else setFilter(inCollection(id));
    });
  };

  const checkName = (name: string) => {
    if (!name) return 'Give the collection a name.';
    const same = collections.some((other) =>
      other.id !== naming?.collection?.id && other.name.toLowerCase() === name.toLowerCase());
    return same ? 'You already have a collection with this name.' : null;
  };

  const confirmDeleteCollection = ({ id, name }: Collection) =>
    setDialog({
      title: `Delete “${name}”?`,
      message: 'Its books stay in your library.',
      action: { label: 'Delete', destructive: true, onPress: () => change((repository) => repository.deleteCollection(id)) },
    });

  const importFiles = () => {
    setAdding(false);
    afterSheet(() => {
      pickAndImport().catch((e) => {
        console.warn(e);
        setDialog({ title: 'Couldn’t open the file picker', message: 'Try again in a moment.' });
      });
    });
  };

  const markFinished = (book: LibraryBook, finished: boolean) => {
    setHolding(false);
    change((repository) => repository.setFinished(book.id, finished));
  };

  if (error) return <Centered><Text style={[type.body, styles.center]}>{error}</Text></Centered>;
  if (!books || (!ready && !books.length)) return <Centered />;

  return (
    <View style={[styles.screen, searching && { paddingTop: insets.top + 6 }]}>
      {searching ? (
        <SearchBar
          ref={searchInput}
          value={query}
          onChange={setQuery}
          placeholder="Search by title or author"
          autoFocus
          backLabel="Back to library"
          onBack={() => setQuery(null)}
        />
      ) : null}
      <FlatList
        // A new list for the search, so that both start at the top.
        key={`${columns}${searching}`}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        data={shown}
        numColumns={columns}
        keyExtractor={(book) => book.id}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{
          paddingTop: searching ? 0 : insets.top + 20, paddingHorizontal: PADDING, paddingBottom: insets.bottom + 110, flexGrow: 1,
        }}
        ListHeaderComponent={searching ? (
          <Text style={[type.caption, styles.results]} accessibilityLiveRegion="polite">
            {!query.trim() ? 'Searches your whole library' : shown.length ? countOf(shown.length) : 'No books found'}
          </Text>
        ) : (
          <View>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Text style={type.display} accessibilityRole="header">Library</Text>
                <Text style={type.caption}>{countOf(books.length)} · {place}</Text>
              </View>
              {books.length ? (
                <Pressable style={styles.icon} onPress={() => setQuery('')} accessibilityRole="button"
                  accessibilityLabel="Search your library">
                  <Search size={20} color={colors.text} />
                </Pressable>
              ) : null}
              <Pressable style={styles.icon} onPress={() => router.push('/settings')} accessibilityRole="button"
                accessibilityLabel="Settings">
                <Settings size={20} color={colors.text} />
              </Pressable>
            </View>
            {current ? (
              <>
                <Text style={[type.caption, styles.section]}>Continue reading</Text>
                <Pressable style={styles.current} onPress={() => open(current)} accessibilityRole="button"
                  accessibilityLabel={`Continue reading ${current.title}`}>
                  <View style={styles.currentCover}><BookCover book={current} small /></View>
                  <View style={styles.currentText}>
                    <Text style={type.title} numberOfLines={2}>{current.title}</Text>
                    <Text style={type.caption} numberOfLines={1}>{current.author}</Text>
                    <View style={styles.currentProgress}>
                      <View style={styles.row}>
                        <Text style={[type.caption, styles.grow]} numberOfLines={1}>{current.chapter}</Text>
                        <Text style={[type.caption, { color: colors.text }]}>{percent(current)}</Text>
                      </View>
                      <ProgressBar value={current.fraction ?? 0} />
                    </View>
                  </View>
                </Pressable>
              </>
            ) : null}
            {books.length ? (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters}
                  contentContainerStyle={styles.filterRow}>
                  <Chips<Filter>
                    options={[...FILTERS, ...collections.map(({ id, name }) => ({ key: inCollection(id), label: name }))]}
                    value={collection || status ? filter : 'all'}
                    onChange={setFilter}
                  />
                  <Pressable style={styles.newCollection} onPress={() => setNaming({})} accessibilityRole="button"
                    accessibilityLabel="New collection">
                    <Plus size={14} color={colors.textMuted} />
                    <Text style={[type.label, styles.newLabel]}>Collection</Text>
                  </Pressable>
                </ScrollView>
                <View style={[styles.row, styles.listHeading]}>
                  <Text style={[type.heading, styles.grow]} numberOfLines={1}>{heading}</Text>
                  {collection ? (
                    <Pressable style={styles.icon} onPress={() => setEditing(true)} accessibilityRole="button"
                      accessibilityLabel={`Edit ${collection.name}`}>
                      <Ellipsis size={18} color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                  <Pressable style={styles.sort} onPress={() => setSorting(true)} hitSlop={8} accessibilityRole="button"
                    accessibilityHint="Changes the order">
                    <Text style={type.caption}>{SORTS.find(({ key }) => key === sort)?.label}</Text>
                    <ChevronDown size={14} color={colors.textMuted} />
                  </Pressable>
                </View>
              </>
            ) : null}
          </View>
        )}
        ListEmptyComponent={
          searching ? undefined : books.length ? (
            <Text style={[type.body, styles.nothing]}>
              {collection
                ? 'This collection is empty. To add a book, hold its cover in your library and choose Collections.'
                : 'No books here yet.'}
            </Text>
          ) : (
            <View style={styles.empty}>
              <BookOpen size={32} color={colors.textMuted} strokeWidth={1.5} />
              <Text style={type.heading}>No books yet</Text>
              <Text style={[type.body, styles.center, { color: colors.textMuted }]}>
                Import a book, PDF or comic from your phone to start reading.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            style={{ width: cell, marginBottom: 24 }}
            onPress={() => open(item)}
            onLongPress={() => {
              setHeld(item);
              setHolding(true);
            }}
            accessibilityRole="button"
            accessibilityHint="Hold for more options"
          >
            <View>
              <BookCover book={item} />
              {item.onDevice ? null : (
                <View style={styles.cloud} accessibilityLabel="Only in Google Drive"><Cloud size={14} color={colors.text} /></View>
              )}
            </View>
            <Text style={[type.label, styles.bookTitle]} numberOfLines={2}>{item.title}</Text>
            <View style={styles.row}>
              <Text style={[type.caption, styles.grow]} numberOfLines={1}>{item.author}</Text>
              {statusOf(item) === 'unread' ? null : (
                <Text style={type.caption}>{statusOf(item) === 'finished' ? 'Done' : percent(item)}</Text>
              )}
            </View>
            {item.id in downloads ? (
              <View style={styles.bookProgress}><ProgressBar value={downloads[item.id]} /></View>
            ) : statusOf(item) === 'unread' ? null : (
              <View style={styles.bookProgress}><ProgressBar value={statusOf(item) === 'finished' ? 1 : item.fraction ?? 0} /></View>
            )}
          </Pressable>
        )}
      />

      <View style={[styles.bottom, { bottom: insets.bottom + 20 }]} pointerEvents="box-none">
        <ImportStatus state={state} onDismiss={dismiss} />
        {busy || searching ? null : (
          <Pressable style={styles.import} onPress={() => setAdding(true)} accessibilityRole="button">
            <Plus size={16} color={colors.onPrimary} />
            <Text style={[type.label, { color: colors.onPrimary }]}>Import</Text>
          </Pressable>
        )}
      </View>

      <Sheet visible={adding} title="Add books" subtitle={account ? 'Books are copied into the app and backed up to your Google Drive.' : 'Books are copied into the app and stay on this device.'}
        onClose={() => setAdding(false)}>
        <OptionRow icon={FolderOpen} label="Choose files" detail="EPUB, PDF, MOBI, AZW3, FB2 and CBZ" onPress={importFiles} />
        <Text style={[type.caption, styles.note]}>
          Books with DRM (from Kindle or Adobe stores) can’t be opened.
        </Text>
      </Sheet>
      <Sheet visible={sorting} title="Sort by" onClose={() => setSorting(false)}>
        <View style={styles.options}>
          {SORTS.map(({ key, label, icon }) => (
            <OptionRow key={key} icon={icon} label={label} selected={key === sort} onPress={() => {
              setSort(key);
              setSorting(false);
            }} />
          ))}
        </View>
      </Sheet>
      {collection ? (
        <Sheet visible={editing} title={collection.name} subtitle={countOf(collection.bookIds.length)}
          onClose={() => setEditing(false)}>
          <View style={styles.options}>
            <OptionRow icon={Pencil} label="Rename" onPress={() => {
              setEditing(false);
              afterSheet(() => setNaming({ collection }));
            }} />
            <OptionRow icon={Trash2} label="Delete collection" detail="Its books stay in your library" destructive
              onPress={() => {
                setEditing(false);
                afterSheet(() => confirmDeleteCollection(collection));
              }} />
          </View>
        </Sheet>
      ) : null}
      <BookSheet
        book={held}
        collections={collections}
        visible={holding}
        onClose={() => setHolding(false)}
        onRead={(book) => {
          setHolding(false);
          open(book);
        }}
        onFinished={markFinished}
        onRemoveDownload={account && held?.onDevice && held.driveFileId ? (book) => {
          setHolding(false);
          afterSheet(() => confirmDownloadRemoval(book, removeDownload, setDialog));
        } : undefined}
        onRemove={(book) => {
          setHolding(false);
          afterSheet(() => confirmRemoval(book, account != null, setDialog));
        }}
        onCollections={() => {
          setHolding(false);
          afterSheet(() => setShelving(true));
        }}
      />
      <CollectionsSheet
        book={held}
        collections={collections}
        visible={shelving}
        onClose={() => setShelving(false)}
        onChange={(to, book, included) => change((repository) => repository.setInCollection(to.id, book.id, included))}
        onNew={() => {
          setShelving(false);
          afterSheet(() => setNaming({ book: held ?? undefined }));
        }}
      />
      {naming ? (
        <TextDialog
          title={naming.collection ? 'Rename collection' : 'New collection'}
          quote={naming.book && `For “${naming.book.title}”`}
          label="Collection name"
          placeholder="Such as School or Favorites"
          value={naming.collection?.name ?? ''}
          maxLength={40}
          check={checkName}
          onSave={(name) => saveName(naming, name)}
          onClose={() => setNaming(null)}
        />
      ) : null}
      <AlertDialog content={dialog} onClose={() => setDialog(null)} />
    </View>
  );
}

function ImportStatus({ state, onDismiss }: { state: ImportState; onDismiss: () => void }) {
  if (state.phase === 'idle') return null;
  if (state.phase === 'running') {
    return (
      <View style={styles.status} accessibilityLiveRegion="polite">
        <Text style={type.label}>Importing {state.current} of {state.total}</Text>
        <Text style={type.caption} numberOfLines={1}>{state.name}</Text>
        <ProgressBar value={(state.current - 1) / state.total} />
      </View>
    );
  }
  const { added, duplicates, failed } = state.report;
  return (
    <View style={styles.status} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <Text style={[type.label, styles.grow]}>
          {added === 1 ? '1 book added' : added ? `${added} books added` : 'No books added'}
        </Text>
        <Pressable onPress={onDismiss} hitSlop={14} accessibilityRole="button" accessibilityLabel="Dismiss">
          <X size={16} color={colors.textMuted} />
        </Pressable>
      </View>
      {duplicates ? <Text style={type.caption}>{duplicates} skipped: already in your library</Text> : null}
      {failed.slice(0, 3).map(({ name, reason }, index) => (
        <Text key={index} style={type.caption}>
          <Text style={{ color: colors.destructive }}>{name}</Text>: {reason}
        </Text>
      ))}
      {failed.length > 3 ? <Text style={type.caption}>and {failed.length - 3} more failed</Text> : null}
    </View>
  );
}

const Centered = ({ children }: { children?: React.ReactNode }) => (
  <View style={[styles.screen, styles.centered]}>{children}</View>
);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  centered: { alignItems: 'center', justifyContent: 'center', padding: 32 },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  section: { marginTop: 24, marginBottom: 10 },
  current: {
    flexDirection: 'row', gap: 14, padding: 12, borderRadius: 12,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
  currentCover: { width: 60 },
  currentText: { flex: 1, gap: 2 },
  currentProgress: { flex: 1, justifyContent: 'flex-end', gap: 6 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  results: { paddingVertical: 12 },
  // Runs to the edges of the screen, so names that don't fit slide out of view.
  filters: { marginTop: 20, marginHorizontal: -PADDING },
  filterRow: { gap: 8, paddingHorizontal: PADDING },
  newCollection: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 6,
    borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border,
  },
  newLabel: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  listHeading: { height: 40, marginTop: 12, marginBottom: 12 },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 },
  options: { gap: 10 },
  nothing: { color: colors.textMuted },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 40 },
  bookTitle: { marginTop: 8, marginBottom: 2, fontSize: 13, lineHeight: 17 },
  cloud: {
    position: 'absolute', right: 6, top: 6, padding: 5, borderRadius: 6, backgroundColor: colors.scrim,
  },
  bookProgress: { marginTop: 6 },
  bottom: { position: 'absolute', left: PADDING, right: PADDING, alignItems: 'flex-end', gap: 12 },
  import: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 16,
    borderRadius: 8, backgroundColor: colors.primary,
  },
  status: {
    alignSelf: 'stretch', gap: 6, padding: 14, borderRadius: 10,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
  note: { marginTop: 14 },
});
