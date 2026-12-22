import { useKeepAwake } from 'expo-keep-awake';
import { NavigationBar } from 'expo-navigation-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft, List, Type } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getRepository } from '../../data/db';
import { openBook, type OpenBook } from '../../data/files';
import type { LibraryBook } from '../../data/repository';
import { answer } from '../../engines/answer';
import type { ReaderEvent, RelocatedEvent, TocItem } from '../../engines/bridge';
import { ReaderFrame } from '../../engines/ReaderFrame';
import type { ReaderFrameHandle } from '../../engines/ReaderFrame.types';
import { hasFixedPages } from '../../formats/detect';
import { usePositionSaver } from '../../services/usePositionSaver';
import { useReaderSettings } from '../../services/useReaderSettings';
import { AlertDialog, type DialogContent } from '../../ui/AlertDialog';
import { ContentsSheet } from '../../ui/ContentsSheet';
import { DisplaySheet } from '../../ui/DisplaySheet';
import { Slider } from '../../ui/Slider';
import { colors, pageThemes, toPageStyle, type, type ReaderSettings } from '../../ui/theme';

export default function ReaderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [settings, updateSettings] = useReaderSettings();
  const [loaded, setLoaded] = useState<{ book: LibraryBook; file: OpenBook } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let file: OpenBook | null = null;
    (async () => {
      const repository = await getRepository();
      const book = await repository.getBook(id);
      if (!book) throw new Error('This book is no longer in your library.');
      const opened = await openBook(book.filePath);
      if (!active) return opened.close();
      file = opened;
      await repository.markOpened(id);
      if (active) setLoaded({ book, file });
    })().catch((e) => {
      console.warn(e);
      if (active) setError(e instanceof Error ? e.message : 'This book couldn’t be opened.');
    });
    return () => {
      active = false;
      file?.close();
    };
  }, [id]);

  if (error) return <ReaderError message={error} />;
  if (!loaded || !settings) return <Loading background={colors.background} />;
  return <Reader {...loaded} settings={settings} onSettings={updateSettings} />;
}

type ReaderProps = {
  book: LibraryBook;
  file: OpenBook;
  settings: ReaderSettings;
  onSettings: (settings: ReaderSettings) => void;
};

function Reader({ book, file, settings, onSettings }: ReaderProps) {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Hiding the system bars changes the insets. The page keeps its first ones so
  // the text doesn't move whenever the controls appear.
  const [pageInsets] = useState(insets);
  const frame = useRef<ReaderFrameHandle>(null);
  const savePosition = usePositionSaver(book.id);
  const lastCfi = useRef(book.cfi);
  const toc = useRef<TocItem[]>([]);

  const [chapters, setChapters] = useState<TocItem[]>([]);
  const [place, setPlace] = useState<RelocatedEvent | null>(null);
  const [controls, setControls] = useState(false);
  const [sheet, setSheet] = useState<'contents' | 'display' | null>(null);
  const [dialog, setDialog] = useState<DialogContent | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fixed = hasFixedPages(book.format);
  const theme = pageThemes[settings.theme];
  const chapterName = place?.chapter == null ? null : (chapters[place.chapter]?.label ?? null);

  const changeSettings = (next: ReaderSettings) => {
    onSettings(next);
    frame.current?.send({ type: 'setStyle', style: toPageStyle(next) });
  };

  const onEvent = (event: ReaderEvent) => {
    const send = frame.current?.send;
    switch (event.type) {
      case 'ready':
        send?.({
          type: 'open',
          name: book.filePath.split('/').pop() ?? 'book.epub',
          size: file.size,
          cfi: lastCfi.current,
          style: toPageStyle(settings),
        });
        break;
      case 'read':
      case 'resource':
        if (send) void answer(event, file, send);
        break;
      case 'opened':
        toc.current = event.toc;
        setChapters(event.toc);
        break;
      case 'relocated': {
        lastCfi.current = event.cfi;
        setPlace(event);
        const chapter = event.chapter == null ? null : (toc.current[event.chapter]?.label ?? null);
        savePosition({ cfi: event.cfi, fraction: event.fraction, chapter });
        break;
      }
      case 'tap':
        if (controls) setControls(false);
        else if (event.x < 0.28) send?.({ type: 'left' });
        else if (event.x > 0.72) send?.({ type: 'right' });
        else setControls(true);
        break;
      case 'externalLink':
        if (!/^(https?|mailto):/i.test(event.href)) break;
        setDialog({
          title: 'Open this link?',
          message: event.href,
          action: { label: 'Open', onPress: () => Linking.openURL(event.href).catch(console.warn) },
        });
        break;
      case 'error':
        console.warn('Reader page:', event.message);
        // Once a page is showing, a failed jump shouldn't take the book away.
        if (!place) setError('This book couldn’t be opened. The file may be damaged.');
        break;
    }
  };

  if (error) return <ReaderError message={error} />;

  const percent = Math.round((place?.fraction ?? 0) * 100);
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar hidden={!controls} style="light" animated />
      <NavigationBar hidden={!controls} />

      <View style={[styles.page, { paddingTop: pageInsets.top, paddingBottom: pageInsets.bottom }]}>
        <ReaderFrame ref={frame} format={book.format} background={theme.background} onEvent={onEvent} />
        {place && !controls && settings.flow === 'paginated' ? (
          <View style={[styles.footer, { bottom: pageInsets.bottom + 12 }]} pointerEvents="none">
            <Text style={[type.caption, styles.grow, { color: theme.text, opacity: 0.6 }]} numberOfLines={1}>
              {chapterName ?? (fixed ? book.title : null)}
            </Text>
            <Text style={[type.caption, { color: theme.text, opacity: 0.6 }]}>
              {place.page} of {place.pages} · {percent}%
            </Text>
          </View>
        ) : null}
      </View>

      {place ? null : (
        <View style={StyleSheet.absoluteFill}><Loading background={theme.background} /></View>
      )}

      {controls || !place ? (
        <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
          <Pressable onPress={() => router.back()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to library">
            <ChevronLeft size={20} color={colors.text} />
          </Pressable>
          <View style={styles.grow}>
            <Text style={type.label} numberOfLines={1}>{book.title}</Text>
            <Text style={type.caption} numberOfLines={1}>{chapterName ?? book.author}</Text>
          </View>
        </View>
      ) : null}

      {controls && place ? (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.row}>
            <Text style={[type.caption, styles.grow, { color: colors.text }]} numberOfLines={1}>{chapterName}</Text>
            <Text style={type.caption}>Page {place.page} of {place.pages} · {percent}%{fixed ? '' : ' of book'}</Text>
          </View>
          <View style={styles.row}>
            <Slider label="Position in book" value={place.fraction}
              onCommit={(fraction) => frame.current?.send({ type: 'goToFraction', fraction })} />
          </View>
          <View style={styles.actions}>
            <Action icon={List} label="Contents" onPress={() => setSheet('contents')} />
            <Action icon={Type} label="Display" onPress={() => setSheet('display')} />
          </View>
        </View>
      ) : null}

      <ContentsSheet
        visible={sheet === 'contents'}
        title={book.title}
        author={book.author}
        toc={chapters}
        current={place?.chapter ?? null}
        onClose={() => setSheet(null)}
        onSelect={({ href }) => {
          setSheet(null);
          setControls(false);
          if (href) frame.current?.send({ type: 'goTo', target: href });
        }}
      />
      <DisplaySheet visible={sheet === 'display'} fixedPages={fixed} settings={settings} onChange={changeSettings} onClose={() => setSheet(null)} />
      <AlertDialog content={dialog} onClose={() => setDialog(null)} />
    </View>
  );
}

function Action({ icon: Icon, label, onPress }: { icon: typeof List; label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.action} onPress={onPress} accessibilityRole="button">
      <Icon size={20} color={colors.text} />
      <Text style={type.caption}>{label}</Text>
    </Pressable>
  );
}

const Loading = ({ background }: { background: string }) => (
  <View style={[styles.screen, styles.centered, { backgroundColor: background }]}>
    <ActivityIndicator color={colors.textMuted} />
  </View>
);

function ReaderError({ message }: { message: string }) {
  const router = useRouter();
  return (
    <View style={[styles.screen, styles.centered]}>
      <Text style={[type.body, styles.message]}>{message}</Text>
      <Pressable style={styles.button} onPress={() => router.back()} accessibilityRole="button">
        <Text style={[type.label, { color: colors.onPrimary }]}>Back to library</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  centered: { alignItems: 'center', justifyContent: 'center', padding: 32, gap: 20 },
  message: { textAlign: 'center' },
  button: { height: 40, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 8, backgroundColor: colors.primary },
  page: { flex: 1 },
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footer: { position: 'absolute', left: 28, right: 28, flexDirection: 'row', gap: 12 },
  top: {
    position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingBottom: 10, backgroundColor: colors.background,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  bottom: {
    position: 'absolute', left: 0, right: 0, bottom: 0, gap: 6, paddingHorizontal: 20, paddingTop: 16,
    backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border,
  },
  actions: { flexDirection: 'row', justifyContent: 'space-around' },
  action: { alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 24 },
});
