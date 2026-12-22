import { Copy, type LucideIcon, SquarePen, Trash2 } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { HighlightColor } from '../data/schema';
import { colors, highlightColors, type } from './theme';

type Props = {
  /** The current color of a highlight, or null for text that was only selected. */
  color: HighlightColor | null;
  note: string | null;
  /** Keeps the bar away from the text it's about. */
  edge: { top: number } | { bottom: number };
  onColor: (color: HighlightColor) => void;
  onNote: () => void;
  onCopy: () => void;
  onRemove: () => void;
};

/** What can be done with selected text or a highlight. */
export function HighlightBar({ color, note, edge, onColor, onNote, onCopy, onRemove }: Props) {
  return (
    <View style={[styles.bar, edge]}>
      {note ? <Text style={type.body} numberOfLines={5}>{note}</Text> : null}
      <View style={styles.row}>
        {(Object.keys(highlightColors) as HighlightColor[]).map((key) => (
          <Pressable
            key={key}
            style={styles.target}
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
        <View style={styles.space} />
        <Action icon={SquarePen} label={note ? 'Edit note' : 'Add note'} onPress={onNote} />
        <Action icon={Copy} label="Copy" onPress={onCopy} />
        {color ? <Action icon={Trash2} label="Remove highlight" destructive onPress={onRemove} /> : null}
      </View>
    </View>
  );
}

type ActionProps = { icon: LucideIcon; label: string; destructive?: boolean; onPress: () => void };

const Action = ({ icon: Icon, label, destructive, onPress }: ActionProps) => (
  <Pressable style={styles.target} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
    <Icon size={19} color={destructive ? colors.destructive : colors.text} />
  </Pressable>
);

const styles = StyleSheet.create({
  bar: {
    position: 'absolute', left: 16, right: 16, maxWidth: 440, marginHorizontal: 'auto', padding: 8, gap: 4,
    borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  target: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  ring: { padding: 3, borderRadius: 16, borderWidth: 2, borderColor: 'transparent' },
  dot: { width: 20, height: 20, borderRadius: 10 },
  space: { flex: 1 },
});
