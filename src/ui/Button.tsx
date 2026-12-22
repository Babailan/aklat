import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, type } from './theme';

type Props = {
  label: string;
  variant?: 'primary' | 'outline' | 'destructive';
  onPress: () => void;
};

export function Button({ label, variant = 'primary', onPress }: Props) {
  return (
    <Pressable
      style={({ pressed }) => [styles.button, styles[variant], pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Text style={[type.label, variant === 'primary' && { color: colors.onPrimary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { height: 40, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  outline: { borderWidth: 1, borderColor: colors.border },
  primary: { backgroundColor: colors.primary },
  destructive: { backgroundColor: colors.destructiveButton },
  pressed: { opacity: 0.8 },
});
