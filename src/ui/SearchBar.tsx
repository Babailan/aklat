import { ChevronLeft, X } from 'lucide-react-native';
import { type ComponentRef, type RefObject } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { colors, type } from './theme';

type Props = {
  ref: RefObject<ComponentRef<typeof TextInput> | null>;
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder: string;
  autoFocus?: boolean;
  backLabel: string;
  onBack: () => void;
};

export function SearchBar({ ref, value, onChange, onSubmit, placeholder, autoFocus, backLabel, onBack }: Props) {
  return (
    <View style={styles.top}>
      <Pressable style={styles.icon} onPress={onBack} accessibilityRole="button" accessibilityLabel={backLabel}>
        <ChevronLeft size={20} color={colors.text} />
      </Pressable>
      <TextInput
        ref={ref}
        style={[type.body, styles.input]}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        autoFocus={autoFocus}
        returnKeyType="search"
        autoCorrect={false}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={placeholder}
      />
      {value ? (
        <Pressable
          style={styles.icon}
          onPress={() => {
            onChange('');
            ref.current?.focus();
          }}
          accessibilityRole="button"
          accessibilityLabel="Clear"
        >
          <X size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingBottom: 10,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, height: 44, paddingVertical: 0 },
});
