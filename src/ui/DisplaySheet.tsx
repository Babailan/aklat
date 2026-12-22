import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Chips, Segments } from './controls';
import { Sheet } from './Sheet';
import { Slider } from './Slider';
import { colors, pageFonts, pageThemes, type, type ReaderSettings, type ThemeKey } from './theme';

const MIN = 13;
const MAX = 30;

type Props = {
  visible: boolean;
  /** PDFs and comics: their text can't be changed. */
  fixedPages: boolean;
  settings: ReaderSettings;
  onChange: (settings: ReaderSettings) => void;
  onClose: () => void;
};

export function DisplaySheet({ visible, fixedPages, settings, onChange, onClose }: Props) {
  const set = (change: Partial<ReaderSettings>) => onChange({ ...settings, ...change });
  const family = pageFonts.find((font) => font.key === settings.font)?.family;

  return (
    <Sheet visible={visible} title="Display" onClose={onClose}>
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
        {fixedPages ? null : (<>
        <Text style={styles.label}>Text size</Text>
        <View style={styles.size}>
          <Text style={[type.body, { fontSize: 13 }]}>A</Text>
          <Slider
            label="Text size"
            value={(settings.fontSize - MIN) / (MAX - MIN)}
            onCommit={(value) => set({ fontSize: Math.round(MIN + value * (MAX - MIN)) })}
          />
          <Text style={[type.body, { fontSize: 20, lineHeight: 26 }]}>A</Text>
        </View>
        </>)}

        <Text style={styles.label}>{fixedPages ? 'Background' : 'Theme'}</Text>
        <View style={styles.themes}>
          {(Object.keys(pageThemes) as ThemeKey[]).map((key) => {
            const theme = pageThemes[key];
            const selected = key === settings.theme;
            return (
              <Pressable key={key} style={styles.theme} onPress={() => set({ theme: key })}
                accessibilityRole="button" accessibilityLabel={theme.label} accessibilityState={{ selected }}>
                <View style={[styles.swatch, { backgroundColor: theme.background }, selected && styles.swatchSelected]}>
                  <Text style={{ fontFamily: family, fontSize: 18, color: theme.text }}>Aa</Text>
                </View>
                <Text style={[type.caption, selected && { color: colors.text }]}>{theme.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {fixedPages ? null : (<>
        <Text style={styles.label}>Font</Text>
        <Chips options={pageFonts} value={settings.font} onChange={(font) => set({ font })} />
        </>)}

        <Text style={styles.label}>Layout</Text>
        <Segments
          options={[{ key: 'paginated', label: 'Pages' }, { key: 'scrolled', label: 'Scroll' }]}
          value={settings.flow}
          onChange={(flow) => set({ flow })}
        />

        {fixedPages ? null : (<>
        <Text style={styles.label}>Line spacing</Text>
        <Segments
          options={[
            { key: 'compact', label: 'Compact' },
            { key: 'normal', label: 'Normal' },
            { key: 'relaxed', label: 'Relaxed' },
          ]}
          value={settings.spacing}
          onChange={(spacing) => set({ spacing })}
        />
        </>)}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  label: { ...type.caption, marginTop: 16, marginBottom: 10 },
  size: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  themes: { flexDirection: 'row', gap: 10 },
  theme: { flex: 1, alignItems: 'center', gap: 6 },
  swatch: {
    alignSelf: 'stretch', height: 52, borderRadius: 10, borderWidth: 1, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  swatchSelected: { borderWidth: 2, borderColor: colors.primary },
});
