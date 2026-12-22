import { type ComponentRef, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, type TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { SearchedEvent, SearchHit, TocItem } from '../engines/bridge';
import { SearchBar } from './SearchBar';
import { colors, type } from './theme';

export type SearchResults = Omit<SearchedEvent, 'type'>;

type Props = {
  visible: boolean;
  chapters: TocItem[];
  /** Null before the first search. */
  results: SearchResults | null;
  onSearch: (query: string) => void;
  onSelect: (index: number) => void;
  onClose: () => void;
};

/** Search inside the open book. Results arrive while it's still looking. */
export function SearchScreen({ visible, chapters, results, onSearch, onSelect, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [query, setQuery] = useState('');
  const placeOf = ({ page, chapter }: SearchHit) =>
    [page && `Page ${page}`, chapter != null && chapters[chapter]?.label].filter(Boolean).join(' · ');

  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      // Android opens the keyboard only once the window is there.
      onShow={() => {
        if (!results) setTimeout(() => input.current?.focus(), 50);
      }}
    >
      <View style={[styles.screen, { paddingTop: insets.top + 6 }]}>
        <SearchBar
          ref={input}
          value={query}
          onChange={setQuery}
          onSubmit={() => query.trim() && onSearch(query.trim())}
          placeholder="Search in this book"
          backLabel="Back to book"
          onBack={onClose}
        />
        <FlatList
          data={results?.hits}
          keyExtractor={(_, index) => String(index)}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24 }}
          ListHeaderComponent={
            results ? <Text style={[type.caption, styles.status]} accessibilityLiveRegion="polite">{statusOf(results)}</Text> : undefined
          }
          renderItem={({ item, index }) => {
            const place = placeOf(item);
            return (
              <Pressable style={styles.hit} onPress={() => onSelect(index)} accessibilityRole="button">
                <Text style={[type.body, { color: colors.textMuted }]} numberOfLines={3}>
                  {item.before}<Text style={type.label}>{item.match}</Text>{item.after}
                </Text>
                {place ? <Text style={type.caption} numberOfLines={1}>{place}</Text> : null}
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

function statusOf({ hits, progress, done, limited, hasText }: SearchResults) {
  if (!done) return `Searching… ${Math.round(progress * 100)}%`;
  if (limited) return `The first ${hits.length} results`;
  if (hits.length) return hits.length === 1 ? '1 result' : `${hits.length} results`;
  return hasText ? 'No results' : 'This book’s pages are pictures, so there’s no text to search.';
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  status: { paddingVertical: 12 },
  hit: { gap: 4, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
});
