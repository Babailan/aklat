import { Modal, StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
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
            <Button label={action ? 'Cancel' : 'OK'} variant={action ? 'outline' : 'primary'} onPress={onClose} />
            {action ? (
              <Button
                label={action.label}
                variant={action.destructive ? 'destructive' : 'primary'}
                onPress={() => {
                  onClose();
                  action.onPress();
                }}
              />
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
});
