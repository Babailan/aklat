import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import licenses from '../../../assets/licenses.json';
import { PageHeader } from '../../ui/PageHeader';
import { colors, type } from '../../ui/theme';

export default function LicenseScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const entry = licenses[Number(id)];
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 6 }]}>
      <PageHeader title={entry?.names[0] ?? 'License'} subtitle={entry?.license} backLabel="Back to licenses"
        onBack={() => router.back()} />
      {entry ? (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
          {entry.names.length > 1 ? <Text style={type.body}>For {entry.names.join(', ')}</Text> : null}
          <Text style={[type.body, { color: colors.textMuted }]} selectable>{entry.text}</Text>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { gap: 16, paddingHorizontal: 20, paddingTop: 16 },
});
