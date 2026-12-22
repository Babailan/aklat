import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, type } from './theme';

type Option<T extends string> = { key: T; label: string; family?: string };
type ChoiceProps<T extends string> = { options: Option<T>[]; value: T; onChange: (value: T) => void };

export function Chips<T extends string>({ options, value, onChange }: ChoiceProps<T>) {
  return (
    <View style={styles.chips}>
      {options.map(({ key, label, family }) => {
        const selected = key === value;
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            style={[styles.chip, selected && styles.chipSelected]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <Text
              style={[
                type.label, styles.chipText,
                family ? { fontFamily: family } : null,
                selected && { color: colors.onPrimary },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Segments<T extends string>({ options, value, onChange }: ChoiceProps<T>) {
  return (
    <View style={styles.segments}>
      {options.map(({ key, label }) => {
        const selected = key === value;
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            style={[styles.segment, selected && styles.segmentSelected]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <Text style={[type.label, !selected && { color: colors.textMuted }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${Math.round(value * 100)}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, borderWidth: 1, borderColor: colors.border },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, lineHeight: 18 },
  segments: { flexDirection: 'row', padding: 3, borderRadius: 8, backgroundColor: colors.muted },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 6 },
  segmentSelected: { backgroundColor: colors.background },
  track: { height: 3, borderRadius: 2, backgroundColor: colors.muted, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: colors.primary },
});
