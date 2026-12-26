import { BookA, Copy, Globe, type LucideIcon, SquarePen, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { HighlightColor } from '../data/schema';
import { placeBar, type Span } from './placeBar';
import { colors, highlightColors, type } from './theme';

type Props = {
  /** The current color of a highlight, or null for text that was only selected. */
  color: HighlightColor | null;
  note: string | null;
  /** Where the text it's about is. */
  textSpan: Span;
  /** The part of the screen that the bar can use. */
  area: Span;
  /** Left out for text that can't be in the dictionary; the web is offered instead. */
  onDefine?: () => void;
  onSearchWeb: () => void;
  onColor: (color: HighlightColor) => void;
  onNote: () => void;
  onCopy: () => void;
  onRemove: () => void;
};

/** What can be done with selected text or a highlight. */
export function HighlightBar({ color, note, textSpan, area, onDefine, onSearchWeb, onColor, onNote, onCopy, onRemove }: Props) {
  const [height, setHeight] = useState(0);
  // Text that was only selected still has its handles.
  const top = placeBar(textSpan, height, area, !color);
  return (
    <View
      style={[styles.bar, { top, opacity: height ? 1 : 0 }]}
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
    >
      {note ? <Text style={[type.body, styles.note]} numberOfLines={5}>{note}</Text> : null}
      <View style={styles.row}>
        {onDefine
          ? <Action icon={BookA} label="Define" onPress={onDefine} />
          : <Action icon={Globe} label="Search web" onPress={onSearchWeb} />}
        <Action icon={SquarePen} label={note ? 'Edit note' : 'Note'} onPress={onNote} />
        <Action icon={Copy} label="Copy" onPress={onCopy} />
        {color ? <Action icon={Trash2} label="Remove" destructive onPress={onRemove} /> : null}
      </View>
      <View style={[styles.row, styles.colors]}>
        <Text style={[type.caption, styles.caption]}>Highlight</Text>
        {(Object.keys(highlightColors) as HighlightColor[]).map((key) => (
          <Pressable
            key={key}
            style={styles.color}
            onPress={() => onColor(key)}
            accessibilityRole="button"
            accessibilityLabel={`Highlight in ${key}`}
            accessibilityState={{ selected: key === color }}
          >
            <View style={[styles.ring, key === color && { borderColor: colors.text }]}>
              <View style={[styles.dot, { backgroundColor: highlightColors[key] }]} />
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

type ActionProps = { icon: LucideIcon; label: string; destructive?: boolean; onPress: () => void };

function Action({ icon: Icon, label, destructive, onPress }: ActionProps) {
  const color = destructive ? colors.destructive : colors.text;
  return (
    <Pressable style={({ pressed }) => [styles.action, pressed && styles.pressed]} onPress={onPress} accessibilityRole="button">
      <Icon size={19} color={color} />
      <Text style={[type.caption, { color }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute', left: 16, right: 16, maxWidth: 440, marginHorizontal: 'auto', padding: 8, gap: 4,
    borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background,
  },
  note: { paddingHorizontal: 8, paddingTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center' },
  action: { flex: 1, alignItems: 'center', gap: 5, paddingVertical: 9, borderRadius: 8 },
  pressed: { backgroundColor: colors.muted },
  colors: { paddingLeft: 8, paddingTop: 4, borderTopWidth: 1, borderTopColor: colors.border },
  caption: { flex: 1 },
  color: { width: 46, height: 42, alignItems: 'center', justifyContent: 'center' },
  ring: { padding: 3, borderRadius: 16, borderWidth: 2, borderColor: 'transparent' },
  dot: { width: 20, height: 20, borderRadius: 10 },
});
