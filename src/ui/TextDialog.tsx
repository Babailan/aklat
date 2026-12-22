import { useState } from 'react';
import { KeyboardAvoidingView, Modal, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from './Button';
import { colors, type } from './theme';

export type TextDialogProps = {
  title: string;
  /** The text that a note is about. */
  quote?: string;
  /** What the field is for. */
  label: string;
  placeholder: string;
  value: string;
  multiline?: boolean;
  maxLength: number;
  /** Says what's wrong with the text, if anything. */
  check?: (text: string) => string | null;
  onSave: (text: string) => void;
  onClose: () => void;
};

/** Mounted while it's open, so that it starts with the current text each time. */
export function TextDialog({
  title, quote, label, placeholder, value, multiline, maxLength, check, onSave, onClose,
}: TextDialogProps) {
  const [text, setText] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    const found = check?.(text.trim()) ?? null;
    setProblem(found);
    if (!found) onSave(text.trim());
  };
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.scrim} behavior="padding">
        <View style={styles.card} role="dialog" accessibilityViewIsModal>
          <Text style={type.heading} accessibilityRole="header">{title}</Text>
          {quote ? <Text style={[type.caption, styles.quote]} numberOfLines={3}>{quote}</Text> : null}
          <TextInput
            style={[type.body, styles.input, multiline && styles.tall]}
            value={text}
            onChangeText={(next) => {
              setText(next);
              setProblem(null);
            }}
            autoFocus
            multiline={multiline}
            maxLength={maxLength}
            returnKeyType={multiline ? undefined : 'done'}
            onSubmitEditing={multiline ? undefined : save}
            submitBehavior={multiline ? undefined : 'submit'}
            placeholder={placeholder}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel={label}
          />
          {problem ? (
            <Text style={[type.caption, { color: colors.destructive }]} accessibilityLiveRegion="polite">{problem}</Text>
          ) : null}
          <View style={styles.buttons}>
            <Button label="Cancel" variant="outline" onPress={onClose} />
            <Button label="Save" onPress={save} />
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
    minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
  tall: { minHeight: 96, maxHeight: 180, paddingVertical: 12, textAlignVertical: 'top' },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
});
