import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { define } from '../data/dictionary';
import type { DictionaryEntry, Meaning } from '../services/dictionary';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { colors, type } from './theme';

/** Common words have dozens of meanings; the first ones are the most used. */
const SHOWN = 4;

type Props = { text: string; onSearchWeb: () => void; onClose: () => void };

/** What a word means. Mounted while it's open. */
export function DefinitionSheet({ text, onSearchWeb, onClose }: Props) {
  const [entries, setEntries] = useState<DictionaryEntry[] | 'failed' | null>(null);

  useEffect(() => {
    let active = true;
    define(text)
      .catch((error) => {
        console.warn(error);
        return 'failed' as const;
      })
      .then((result) => active && setEntries(result));
    return () => {
      active = false;
    };
  }, [text]);

  const found = Array.isArray(entries) ? entries : [];
  const title = found[0]?.word ?? text;
  return (
    <Sheet visible title={title} subtitle={title.toLowerCase() === text.toLowerCase() ? undefined : `You selected “${text}”`} onClose={onClose}>
      {entries === null ? <ActivityIndicator color={colors.textMuted} style={styles.loading} /> : null}
      {entries === 'failed' ? (
        <Text style={[type.body, styles.muted]}>The dictionary couldn’t be opened. Your phone may be out of space.</Text>
      ) : null}
      {Array.isArray(entries) && !entries.length ? (
        <Text style={[type.body, styles.muted]}>This word isn’t in the English dictionary.</Text>
      ) : null}
      {entries && !found.length ? (
        <View style={styles.web}><Button label="Search in browser" onPress={onSearchWeb} /></View>
      ) : null}
      {found.length ? (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
          {found.map(({ word, groups }, index) => (
            <View key={word} style={styles.entry}>
              {index ? <Text style={[type.heading, styles.word]}>{word}</Text> : null}
              {groups.map(({ kind, meanings }) => <Group key={kind} kind={kind} meanings={meanings} />)}
            </View>
          ))}
          <Text style={type.caption}>WordNet 3.1 © Princeton University</Text>
        </ScrollView>
      ) : null}
    </Sheet>
  );
}

function Group({ kind, meanings }: { kind: string; meanings: Meaning[] }) {
  const [all, setAll] = useState(false);
  const rest = meanings.length - SHOWN;
  return (
    <View style={styles.group}>
      <Text style={[type.caption, styles.kind]}>{kind}</Text>
      {(all ? meanings : meanings.slice(0, SHOWN)).map(({ definition, examples, synonyms }, index) => (
        <View key={index} style={styles.meaning}>
          <Text style={[type.body, styles.number]}>{index + 1}</Text>
          <View style={styles.text}>
            <Text style={type.body}>{definition}</Text>
            {examples[0] ? <Text style={[type.body, styles.muted]}>“{examples[0]}”</Text> : null}
            {synonyms.length ? <Text style={type.caption}>Similar: {synonyms.slice(0, 5).join(', ')}</Text> : null}
          </View>
        </View>
      ))}
      {rest > 0 && !all ? (
        <Pressable onPress={() => setAll(true)} style={styles.more} accessibilityRole="button">
          <Text style={type.label}>Show {rest} more</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  web: { flexDirection: 'row', marginTop: 20 },
  loading: { paddingVertical: 24 },
  muted: { color: colors.textMuted },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 20 },
  entry: { gap: 16 },
  word: { paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border },
  group: { gap: 10 },
  kind: { fontStyle: 'italic' },
  meaning: { flexDirection: 'row', gap: 10 },
  number: { minWidth: 16, color: colors.textMuted },
  text: { flex: 1, gap: 3 },
  more: { alignSelf: 'flex-start', paddingVertical: 8, paddingLeft: 26, paddingRight: 16 },
});
