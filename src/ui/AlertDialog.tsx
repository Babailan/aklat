import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, type } from './theme';

export type DialogContent = {
  title: string;
  message: string;
  /** Without an action the dialog is a notice with a single OK button. */
  action?: { label: string; destructive?: boolean; onPress: () => void };
};

type Props = { content: DialogContent | null; onClose: () => void };

/** Like shadcn's AlertDialog, it needs an answer: tapping outside doesn't close it. */
export function AlertDialog({ content, onClose }: Props) {
  if (!content) return null;
  const { title, message, action } = content;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={styles.card} role="alertdialog" accessibilityViewIsModal>
          <Text style={type.heading} numberOfLines={3} accessibilityRole="header">{title}</Text>
          <Text style={[type.body, styles.message]} numberOfLines={6}>{message}</Text>
          <View style={styles.buttons}>
            <Pressable
              style={({ pressed }) => [styles.button, action ? styles.outline : styles.primary, pressed && styles.pressed]}
              onPress={onClose}
              accessibilityRole="button"
            >
              <Text style={[type.label, !action && { color: colors.onPrimary }]}>{action ? 'Cancel' : 'OK'}</Text>
            </Pressable>
            {action ? (
              <Pressable
                style={({ pressed }) => [
                  styles.button, action.destructive ? styles.destructive : styles.primary, pressed && styles.pressed,
                ]}
                onPress={() => {
                  onClose();
                  action.onPress();
                }}
                accessibilityRole="button"
              >
                <Text style={[type.label, !action.destructive && { color: colors.onPrimary }]}>{action.label}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.scrim },
  card: {
    width: '100%', maxWidth: 400, padding: 24, gap: 8, borderRadius: 12,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background,
  },
  message: { color: colors.textMuted },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  button: { height: 40, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 8 },
  outline: { borderWidth: 1, borderColor: colors.border },
  primary: { backgroundColor: colors.primary },
  destructive: { backgroundColor: colors.destructiveButton },
  pressed: { opacity: 0.8 },
});
