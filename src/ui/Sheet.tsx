import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, type } from './theme';

/** Runs once a sheet that was just closed is out of the way: iOS shows one window at a time. */
export const afterSheet = (action: () => void) => void setTimeout(action, Platform.OS === 'ios' ? 500 : 0);

type Props = {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
};

export function Sheet({ visible, title, subtitle, onClose, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable style={styles.outside} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <View style={styles.titles}>
            <Text style={type.heading} numberOfLines={2}>{title}</Text>
            {subtitle ? <Text style={type.caption} numberOfLines={2}>{subtitle}</Text> : null}
          </View>
          <Pressable onPress={onClose} hitSlop={14} accessibilityRole="button" accessibilityLabel="Close">
            <X size={18} color={colors.textMuted} />
          </Pressable>
        </View>
        {children}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  outside: { flex: 1 },
  sheet: {
    maxHeight: '78%',
    paddingHorizontal: 20,
    backgroundColor: colors.background,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border,
  },
  handle: {
    alignSelf: 'center', width: 44, height: 5, marginTop: 10, marginBottom: 16,
    borderRadius: 3, backgroundColor: colors.muted,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, marginBottom: 16 },
  titles: { flex: 1, gap: 4 },
});
