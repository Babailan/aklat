import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TocItem } from '../engines/bridge';
import { FullPage } from './FullPage';
import { colors, type } from './theme';

const ROW = 49;

type Props = {
  visible: boolean;
  bookTitle: string;
  toc: TocItem[];
  current: number | null;
  onSelect: (item: TocItem) => void;
  onClose: () => void;
};

export function ContentsScreen({ visible, bookTitle, toc, current, onSelect, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const count = toc.length === 1 ? '1 chapter' : `${toc.length} chapters`;
  return (
    <FullPage visible={visible} title="Contents" subtitle={toc.length ? `${bookTitle} · ${count}` : bookTitle} onClose={onClose}>
      <FlatList
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24 }}
        data={toc}
        keyExtractor={(_, index) => String(index)}
        getItemLayout={(_, index) => ({ length: ROW, offset: ROW * index, index })}
        initialScrollIndex={current != null && current > 3 && current < toc.length ? current - 3 : undefined}
        ListEmptyComponent={<Text style={[type.body, styles.empty]}>This book has no table of contents.</Text>}
        renderItem={({ item, index }) => {
          const selected = index === current;
          return (
            <Pressable
              style={[styles.row, { paddingLeft: 4 + Math.min(item.depth, 4) * 16 }]}
              disabled={!item.href}
              onPress={() => onSelect(item)}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: !item.href }}
            >
              {selected ? <View style={styles.dot} /> : null}
              <Text
                style={[type.body, styles.label, selected && type.label, !item.href && { color: colors.textMuted }]}
                numberOfLines={1}
              >
                {item.label || 'Untitled'}
              </Text>
            </Pressable>
          );
        }}
      />
    </FullPage>
  );
}

const styles = StyleSheet.create({
  empty: { paddingTop: 20, color: colors.textMuted },
  row: {
    height: ROW, flexDirection: 'row', alignItems: 'center', gap: 10,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.text },
  label: { flex: 1 },
});
