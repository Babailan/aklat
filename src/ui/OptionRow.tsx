import { Check, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, type } from './theme';

type Props = {
  icon: LucideIcon;
  label: string;
  detail?: string;
  destructive?: boolean;
  /** Set for choices that stay on, which get a check mark. */
  selected?: boolean;
  onPress: () => void;
};

/** One choice in a sheet. */
export function OptionRow({ icon: Icon, label, detail, destructive, selected, onPress }: Props) {
  const color = destructive ? colors.destructive : colors.text;
  return (
    <Pressable
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={selected == null ? undefined : { selected }}
    >
      <View style={styles.icon}><Icon size={18} color={color} /></View>
      <View style={styles.text}>
        <Text style={[type.label, { color }]} numberOfLines={2}>{label}</Text>
        {detail ? <Text style={type.caption} numberOfLines={2}>{detail}</Text> : null}
      </View>
      {selected ? <Check size={18} color={colors.text} /> : null}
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
