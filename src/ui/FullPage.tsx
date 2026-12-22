import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, type } from './theme';

type Props = {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
};

/** A page over the open book, which stays where it was. */
export function FullPage({ visible, title, subtitle, onClose, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={[styles.page, { paddingTop: insets.top + 6 }]}>
        <View style={styles.top}>
          <Pressable style={styles.back} onPress={onClose} accessibilityRole="button" accessibilityLabel="Back to book">
            <ChevronLeft size={20} color={colors.text} />
          </Pressable>
          <View style={styles.titles}>
            <Text style={type.heading} numberOfLines={1} accessibilityRole="header">{title}</Text>
            {subtitle ? <Text style={type.caption} numberOfLines={1}>{subtitle}</Text> : null}
          </View>
        </View>
        {children}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  top: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingBottom: 10,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  titles: { flex: 1, gap: 2 },
});
