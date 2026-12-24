import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { Cloud, HardDrive, LogOut, RefreshCw, Scale, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSync } from '../sync/SyncProvider';
import { AlertDialog, type DialogContent } from '../ui/AlertDialog';
import { Button } from '../ui/Button';
import { countOf } from '../ui/CollectionsSheet';
import { ProgressBar } from '../ui/controls';
import { OptionRow } from '../ui/OptionRow';
import { PageHeader } from '../ui/PageHeader';
import { SwitchRow } from '../ui/Switch';
import { colors, type } from '../ui/theme';

const PRIVACY_POLICY = 'https://babailan.github.io/aklat/privacy.html';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { available, account, connect } = useSync();
  const [dialog, setDialog] = useState<DialogContent | null>(null);
  const [connecting, setConnecting] = useState(false);

  const start = () => {
    if (connecting) return;
    setConnecting(true);
    connect()
      .catch((error) => {
        console.warn(error);
        const wrongSetup = (error as { code?: unknown } | null)?.code === 'DEVELOPER_ERROR';
        setDialog({
          title: 'Couldn’t sign in',
          message: wrongSetup
            ? 'Google doesn’t recognise this version of Aklat. Its Google project needs to be set up again.'
            : 'Check your connection and try again.',
        });
      })
      .finally(() => setConnecting(false));
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 6 }]}>
      <PageHeader title="Settings" backLabel="Back to library" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={type.caption}>Google Drive</Text>
        {account ? <Connected onDialog={setDialog} /> : (
          <View style={styles.card}>
            <Cloud size={22} color={colors.text} />
            <Text style={type.title}>Keep your library in Google Drive</Text>
            <Text style={[type.body, { color: colors.textMuted }]}>
              Your books are copied to a folder named Aklat in your own Drive. Your place, bookmarks and notes go
              along, so you can read on with another phone. Aklat can’t see your other files.
            </Text>
            {available
              ? <Button label={connecting ? 'Signing in…' : 'Continue with Google'} onPress={start} />
              : <Text style={type.caption}>Google sign-in isn’t set up in this version of Aklat.</Text>}
          </View>
        )}
        <Text style={[type.caption, styles.section]}>This device</Text>
        <OptionRow icon={HardDrive} label="Storage" detail="See and remove the books on this device"
          onPress={() => router.push('/storage')} />
        <Text style={[type.caption, styles.section]}>About</Text>
        <OptionRow icon={ShieldCheck} label="Privacy policy" detail="Opens in your browser"
          onPress={() => Linking.openURL(PRIVACY_POLICY).catch((error) => {
            console.warn(error);
            setDialog({ title: 'Couldn’t open your browser', message: `The privacy policy is at ${PRIVACY_POLICY}` });
          })} />
        <OptionRow icon={Scale} label="Licenses" detail="The projects Aklat is made with"
          onPress={() => router.push('/licenses')} />
        <Text style={type.caption}>Aklat {Constants.expoConfig?.version}</Text>
      </ScrollView>
      <AlertDialog content={dialog} onClose={() => setDialog(null)} />
    </View>
  );
}

function Connected({ onDialog }: { onDialog: (dialog: DialogContent) => void }) {
  const { account, status, lastSynced, waiting, options, setOptions, syncNow, disconnect } = useSync();
  const uploading = status.phase === 'running' ? status.uploading : null;
  const state = {
    idle: lastSynced
      ? `Synced ${new Date(lastSynced).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Not synced yet',
    running: uploading ? `Uploading “${uploading.title}”` : 'Syncing…',
    offline: 'No connection. Aklat syncs once you’re online.',
    failed: status.phase === 'failed' ? status.reason : '',
  }[status.phase];

  const confirmSignOut = () => onDialog({
    title: 'Sign out?',
    message: 'Books on this device stay. Books that are only in Drive leave your library until you sign in again.',
    action: {
      label: 'Sign out',
      onPress: () => disconnect().catch((error) => {
        console.warn(error);
        onDialog({ title: 'Couldn’t sign out', message: 'Try again in a moment.' });
      }),
    },
  });

  return (
    <>
      <View style={styles.card}>
        <View>
          <Text style={type.title} numberOfLines={1}>{account?.name ?? account?.email}</Text>
          {account?.name ? <Text style={type.caption} numberOfLines={1}>{account.email}</Text> : null}
        </View>
        <Text style={[type.caption, status.phase === 'failed' && { color: colors.destructive }]} numberOfLines={3}
          accessibilityLiveRegion="polite">
          {state}
        </Text>
        {uploading ? <ProgressBar value={uploading.part} /> : null}
        {waiting && status.phase !== 'running' ? (
          <Text style={type.caption}>
            {options.backUpBooks ? `${countOf(waiting)} waiting for Wi-Fi` : `${countOf(waiting)} only on this device`}
          </Text>
        ) : null}
      </View>
      <View>
        <SwitchRow label="Back up books" detail="Without this, only places, bookmarks and notes are synced"
          value={options.backUpBooks} onChange={(backUpBooks) => setOptions({ ...options, backUpBooks })} />
        {options.backUpBooks ? (
          <SwitchRow label="Upload books only on Wi-Fi" value={options.wifiOnly}
            onChange={(wifiOnly) => setOptions({ ...options, wifiOnly })} />
        ) : null}
      </View>
      <OptionRow icon={RefreshCw} label="Sync now" onPress={syncNow} />
      <OptionRow icon={LogOut} label="Sign out" onPress={confirmSignOut} />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { gap: 12, paddingHorizontal: 20, paddingTop: 20 },
  section: { marginTop: 12 },
  card: {
    gap: 10, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
});
