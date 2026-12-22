import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, type } from './theme';

type Props = {
  icon: LucideIcon;
  label: string;
  detail?: string;
  destructive?: boolean;
  onPress: () => void;
};

/** One choice in a sheet. */
export function OptionRow({ icon: Icon, label, detail, destructive, onPress }: Props) {
  const color = destructive ? colors.destructive : colors.text;
  return (
    <Pressable
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={styles.icon}><Icon size={18} color={color} /></View>
      <View style={styles.text}>
        <Text style={[type.label, { color }]}>{label}</Text>
        {detail ? <Text style={type.caption}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
  pressed: { backgroundColor: colors.muted },
  icon: {
    width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.muted,
  },
  text: { flex: 1 },
});
