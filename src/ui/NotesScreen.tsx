import { Bookmark, Trash2 } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Annotation } from '../data/repository';
import { FullPage } from './FullPage';
import { colors, highlightColors, type } from './theme';

type Props = {
  visible: boolean;
  bookTitle: string;
  /** Comics have bookmarks only. */
  pictures: boolean;
  annotations: Annotation[];
  onSelect: (annotation: Annotation) => void;
  onRemove: (annotation: Annotation) => void;
  onClose: () => void;
  /** Dialogs that open over this page. */
  children?: ReactNode;
};

const pageOf = ({ position }: Annotation) => {
  const page = /^page:(\d+)/.exec(position)?.[1];
  return page ? `Page ${Number(page) + 1}` : null;
};

export function NotesScreen({ visible, bookTitle, pictures, annotations, onSelect, onRemove, onClose, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <FullPage visible={visible} title={pictures ? 'Bookmarks' : 'Bookmarks and highlights'} subtitle={bookTitle} onClose={onClose}>
      <FlatList
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24 }}
        data={annotations}
        keyExtractor={({ id }) => id}
        ListEmptyComponent={
          <Text style={[type.body, styles.empty]}>
            Tap the bookmark at the top of a page to save it.
            {pictures ? '' : ' To highlight text or add a note, hold your finger on a word.'}
          </Text>
        }
        renderItem={({ item }) => {
          const details = [pageOf(item), item.chapter].filter(Boolean);
          const title = item.text ?? details.shift() ?? 'Bookmark';
          return (
            <View style={styles.row}>
              <Pressable style={styles.item} onPress={() => onSelect(item)} accessibilityRole="button">
                {item.type === 'bookmark'
                  ? <Bookmark size={16} color={colors.text} fill={colors.text} style={styles.mark} />
                  : <View style={[styles.stripe, { backgroundColor: highlightColors[item.color ?? 'yellow'] }]} />}
                <View style={styles.text}>
                  <Text style={type.body} numberOfLines={3}>{title}</Text>
                  {item.note ? <Text style={type.label} numberOfLines={4}>{item.note}</Text> : null}
                  {details.length ? <Text style={type.caption} numberOfLines={1}>{details.join(' · ')}</Text> : null}
                </View>
              </Pressable>
              <Pressable
                style={styles.remove}
                onPress={() => onRemove(item)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${item.type}`}
              >
                <Trash2 size={16} color={colors.textMuted} />
              </Pressable>
            </View>
          );
        }}
      />
      {children}
    </FullPage>
  );
}

const styles = StyleSheet.create({
  empty: { paddingTop: 20, color: colors.textMuted },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border },
  item: { flex: 1, flexDirection: 'row', gap: 12, paddingVertical: 12 },
  mark: { marginTop: 2 },
  stripe: { width: 4, marginHorizontal: 6, borderRadius: 2 },
  text: { flex: 1, gap: 4 },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
