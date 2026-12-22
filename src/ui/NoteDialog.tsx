import { useState } from 'react';
import { KeyboardAvoidingView, Modal, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from './Button';
import { colors, type } from './theme';

type Props = {
  /** The highlighted text. */
  quote: string;
  note: string;
  onSave: (note: string) => void;
  onClose: () => void;
};

/** Mounted while it's open, so that it starts with the current note each time. */
export function NoteDialog({ quote, note, onSave, onClose }: Props) {
  const [text, setText] = useState(note);
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.scrim} behavior="padding">
        <View style={styles.card} role="dialog" accessibilityViewIsModal>
          <Text style={type.heading} accessibilityRole="header">{note ? 'Edit note' : 'Add note'}</Text>
          <Text style={[type.caption, styles.quote]} numberOfLines={3}>{quote}</Text>
          <TextInput
            style={[type.body, styles.input]}
            value={text}
            onChangeText={setText}
            autoFocus
            multiline
            maxLength={4000}
            placeholder="Write a note"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Note"
          />
          <View style={styles.buttons}>
            <Button label="Cancel" variant="outline" onPress={onClose} />
            <Button label="Save" onPress={() => onSave(text.trim())} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.scrim },
  card: {
    width: '100%', maxWidth: 400, padding: 24, gap: 12, borderRadius: 12,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background,
  },
  quote: { paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: colors.border },
  input: {
    minHeight: 96, maxHeight: 180, padding: 12, textAlignVertical: 'top', borderRadius: 8,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
});
