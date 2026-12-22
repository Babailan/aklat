import { useRouter } from 'expo-router';
import { BookOpen, FolderOpen, Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getRepository } from '../data/db';
import { removeFile } from '../data/files';
import type { LibraryBook } from '../data/repository';
import { type ReadingStatus, statusOf } from '../data/status';
import { type ImportState, useImport } from '../services/ImportProvider';
import { useLibrary } from '../services/useLibrary';
import { AlertDialog, type DialogContent } from '../ui/AlertDialog';
import { BookCover } from '../ui/BookCover';
import { BookSheet } from '../ui/BookSheet';
import { Chips, ProgressBar } from '../ui/controls';
import { OptionRow } from '../ui/OptionRow';
import { Sheet } from '../ui/Sheet';
import { colors, type } from '../ui/theme';

type Filter = 'all' | ReadingStatus;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'reading', label: 'Reading' },
  { key: 'unread', label: 'Unread' },
  { key: 'finished', label: 'Finished' },
];
const HEADINGS: Record<Filter, string> = {
  all: 'All books', reading: 'Reading', unread: 'Unread', finished: 'Finished',
};
const PADDING = 20;
const GAP = 16;

const percent = (book: LibraryBook) => `${Math.round((book.fraction ?? 0) * 100)}%`;

// iOS can't show another window while a sheet is still closing.
const afterSheet = (action: () => void) => void setTimeout(action, Platform.OS === 'ios' ? 500 : 0);

async function deleteBook(book: LibraryBook) {
  await (await getRepository()).deleteBook(book.id);
  removeFile(book.filePath);
  if (book.coverPath) removeFile(book.coverPath);
}

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { books, error } = useLibrary();
  const { state, ready, pickAndImport, dismiss } = useImport();
  const [filter, setFilter] = useState<Filter>('all');
  const [adding, setAdding] = useState(false);
  const [held, setHeld] = useState<LibraryBook | null>(null);
  const [holding, setHolding] = useState(false);
  const [dialog, setDialog] = useState<DialogContent | null>(null);

  const columns = Math.max(3, Math.floor((width - PADDING * 2 + GAP) / (150 + GAP)));
  const cell = Math.floor((width - PADDING * 2 - GAP * (columns - 1)) / columns);
  const open = (book: LibraryBook) => router.push({ pathname: '/reader/[id]', params: { id: book.id } });
  const current = books?.find((book) => statusOf(book) === 'reading' && book.lastOpenedAt);
  const shown = books?.filter((book) => filter === 'all' || statusOf(book) === filter);
  const busy = state.phase === 'running';

  const confirmDelete = (book: LibraryBook) =>
    setDialog({
      title: `Remove “${book.title}”?`,
      message: 'This deletes the copy in Aklat and your place in it. The original file isn’t touched.',
      action: {
        label: 'Remove',
        destructive: true,
        onPress: () =>
          deleteBook(book).catch((e) => {
            console.warn(e);
            setDialog({ title: 'Couldn’t remove the book', message: 'Try again in a moment.' });
          }),
      },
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
    getRepository()
      .then((repository) => repository.setFinished(book.id, finished))
      .catch((e) => {
        console.warn(e);
        setDialog({ title: 'Couldn’t update the book', message: 'Try again in a moment.' });
      });
  };

  if (error) return <Centered><Text style={[type.body, styles.center]}>{error}</Text></Centered>;
  if (!books || (!ready && !books.length)) return <Centered />;

  return (
    <View style={styles.screen}>
      <FlatList
        key={columns}
        data={shown}
        numColumns={columns}
        keyExtractor={(book) => book.id}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{
          paddingTop: insets.top + 20, paddingHorizontal: PADDING, paddingBottom: insets.bottom + 110, flexGrow: 1,
        }}
        ListHeaderComponent={
          <View>
            <Text style={type.display} accessibilityRole="header">Library</Text>
            <Text style={type.caption}>
              {books.length === 1 ? '1 book' : `${books.length} books`} · On this device
            </Text>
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
                <View style={styles.filters}><Chips options={FILTERS} value={filter} onChange={setFilter} /></View>
                <View style={[styles.row, styles.listHeading]}>
                  <Text style={[type.heading, styles.grow]}>{HEADINGS[filter]}</Text>
                  <Text style={type.caption}>Recently read</Text>
                </View>
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          books.length ? (
            <Text style={[type.body, styles.nothing]}>No books here yet.</Text>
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
            <BookCover book={item} />
            <Text style={[type.label, styles.bookTitle]} numberOfLines={2}>{item.title}</Text>
            <View style={styles.row}>
              <Text style={[type.caption, styles.grow]} numberOfLines={1}>{item.author}</Text>
              {statusOf(item) === 'unread' ? null : (
                <Text style={type.caption}>{statusOf(item) === 'finished' ? 'Done' : percent(item)}</Text>
              )}
            </View>
            {statusOf(item) === 'unread' ? null : (
              <View style={styles.bookProgress}><ProgressBar value={statusOf(item) === 'finished' ? 1 : item.fraction ?? 0} /></View>
            )}
          </Pressable>
        )}
      />

      <View style={[styles.bottom, { bottom: insets.bottom + 20 }]} pointerEvents="box-none">
        <ImportStatus state={state} onDismiss={dismiss} />
        {busy ? null : (
          <Pressable style={styles.import} onPress={() => setAdding(true)} accessibilityRole="button">
            <Plus size={16} color={colors.onPrimary} />
            <Text style={[type.label, { color: colors.onPrimary }]}>Import</Text>
          </Pressable>
        )}
      </View>

      <Sheet visible={adding} title="Add books" subtitle="Books are copied into the app and stay on this device."
        onClose={() => setAdding(false)}>
        <OptionRow icon={FolderOpen} label="Choose files" detail="EPUB, PDF, MOBI, AZW3, FB2 and CBZ" onPress={importFiles} />
        <Text style={[type.caption, styles.note]}>
          Books with DRM (from Kindle or Adobe stores) can’t be opened.
        </Text>
      </Sheet>
      <BookSheet
        book={held}
        visible={holding}
        onClose={() => setHolding(false)}
        onRead={(book) => {
          setHolding(false);
          open(book);
        }}
        onFinished={markFinished}
        onRemove={(book) => {
          setHolding(false);
          afterSheet(() => confirmDelete(book));
        }}
      />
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
  filters: { marginTop: 20 },
  listHeading: { marginTop: 20, marginBottom: 20 },
  nothing: { color: colors.textMuted },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 40 },
  bookTitle: { marginTop: 8, marginBottom: 2, fontSize: 13, lineHeight: 17 },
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
