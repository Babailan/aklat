import { ChevronLeft } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, type } from './theme';

type Props = { title: string; subtitle?: string; backLabel: string; onBack: () => void };

/** The bar at the top of a page that isn't the library or a book. */
export function PageHeader({ title, subtitle, backLabel, onBack }: Props) {
  return (
    <View style={styles.top}>
      <Pressable style={styles.back} onPress={onBack} accessibilityRole="button" accessibilityLabel={backLabel}>
        <ChevronLeft size={20} color={colors.text} />
      </Pressable>
      <View style={styles.titles}>
        <Text style={type.heading} numberOfLines={1} accessibilityRole="header">{title}</Text>
        {subtitle ? <Text style={type.caption} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingBottom: 10,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  titles: { flex: 1, gap: 2 },
});
