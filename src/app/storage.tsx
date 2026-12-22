import { useRouter } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { freeSpace } from '../data/files';
import type { LibraryBook } from '../data/repository';
import { confirmDownloadRemoval, confirmRemoval } from '../services/removeBook';
import { formatSize } from '../services/shelf';
import { useLibrary } from '../services/useLibrary';
import { useSync } from '../sync/SyncProvider';
import { AlertDialog, type DialogContent } from '../ui/AlertDialog';
import { BookCover } from '../ui/BookCover';
import { countOf } from '../ui/CollectionsSheet';
import { PageHeader } from '../ui/PageHeader';
import { colors, type } from '../ui/theme';

/** How much space the books take, biggest first. */
export default function StorageScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { books: all, error } = useLibrary();
  const { account, removeDownload } = useSync();
  const books = useMemo(() => all?.filter(({ onDevice }) => onDevice) ?? null, [all]);
  const remove = (book: LibraryBook) => (account && book.driveFileId
    ? confirmDownloadRemoval(book, removeDownload, setDialog) : confirmRemoval(book, account != null, setDialog));
  const [dialog, setDialog] = useState<DialogContent | null>(null);
  const largest = useMemo(() => (books ? [...books].sort((a, b) => b.fileSize - a.fileSize) : undefined), [books]);
  const used = books?.reduce((sum, book) => sum + book.fileSize, 0) ?? 0;
  // Measured again once a book is removed.
  const free = useMemo(() => (books ? freeSpace() : null), [books]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 6 }]}>
      <PageHeader title="Storage" subtitle="On this device" backLabel="Back" onBack={() => router.back()} />
      <FlatList
        data={largest}
        keyExtractor={(book) => book.id}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          books ? (
            <View style={styles.total}>
              <Text style={type.display}>{formatSize(used)}</Text>
              <Text style={type.caption}>
                {[`Used by ${countOf(books.length)}`, free != null && `${formatSize(free)} free on this device`]
                  .filter(Boolean).join(' · ')}
              </Text>
            </View>
          ) : undefined
        }
        ListEmptyComponent={error ? <Text style={[type.body, styles.error]}>{error}</Text> : undefined}
        renderItem={({ item }) => (
          <View style={styles.book}>
            <View style={styles.cover}><BookCover book={item} small /></View>
            <View style={styles.text}>
              <Text style={type.label} numberOfLines={2}>{item.title}</Text>
              <Text style={type.caption} numberOfLines={1}>
                {formatSize(item.fileSize)} · {item.format.toUpperCase()}
                {account && item.driveFileId ? ' · Also in Drive' : ''}
              </Text>
            </View>
            <Pressable
              style={styles.remove}
              onPress={() => remove(item)}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${item.title}`}
            >
              <Trash2 size={18} color={colors.textMuted} />
            </Pressable>
          </View>
        )}
      />
      <AlertDialog content={dialog} onClose={() => setDialog(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  total: { gap: 2, paddingVertical: 20 },
  error: { paddingVertical: 20 },
  book: {
    flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  cover: { width: 36 },
  text: { flex: 1, gap: 2 },
  remove: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
