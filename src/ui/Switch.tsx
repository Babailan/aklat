import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, type } from './theme';

type Props = { label: string; detail?: string; value: boolean; onChange: (value: boolean) => void };

/** A setting that's on or off. The whole row can be tapped. */
export function SwitchRow({ label, detail, value, onChange }: Props) {
  return (
    <Pressable style={styles.row} onPress={() => onChange(!value)} accessibilityRole="switch"
      accessibilityLabel={label} accessibilityState={{ checked: value }}>
      <View style={styles.text}>
        <Text style={type.label}>{label}</Text>
        {detail ? <Text style={type.caption}>{detail}</Text> : null}
      </View>
      <View style={[styles.track, value && styles.on]}><View style={[styles.thumb, value && styles.thumbOn]} /></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 12 },
  text: { flex: 1, gap: 2 },
  track: { width: 40, height: 24, padding: 2, borderRadius: 12, backgroundColor: colors.muted },
  on: { backgroundColor: colors.primary },
  thumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.background },
  thumbOn: { marginLeft: 16 },
});
