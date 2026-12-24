import { useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import licenses from '../../../assets/licenses.json';
import { PageHeader } from '../../ui/PageHeader';
import { colors, type } from '../../ui/theme';

/** The work of others that Aklat is made with. */
export default function LicensesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 6 }]}>
      <PageHeader title="Licenses" backLabel="Back to settings" onBack={() => router.back()} />
      <FlatList
        data={licenses}
        keyExtractor={({ names }) => names[0]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          <Text style={[type.body, styles.intro]}>Aklat is made with these open source projects, fonts and data.</Text>
        }
        renderItem={({ item, index }) => (
          <Pressable
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            onPress={() => router.push({ pathname: '/licenses/[id]', params: { id: String(index) } })}
            accessibilityRole="button"
          >
            <View style={styles.text}>
              <Text style={type.label} numberOfLines={2}>{item.names.join(', ')}</Text>
              <Text style={type.caption}>{item.license}</Text>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  intro: { color: colors.textMuted, paddingHorizontal: 20, paddingVertical: 16 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  pressed: { backgroundColor: colors.muted },
  text: { flex: 1, gap: 2 },
});
