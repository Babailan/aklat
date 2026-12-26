import { setStringAsync } from 'expo-clipboard';
import { useKeepAwake } from 'expo-keep-awake';
import { NavigationBar } from 'expo-navigation-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Bookmark, ChevronLeft, Highlighter, List, Search, Type } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getRepository } from '../../data/db';
import { openBook, type OpenBook } from '../../data/files';
import type { Annotation, LibraryBook } from '../../data/repository';
import type { HighlightColor } from '../../data/schema';
import { answer } from '../../engines/answer';
import type { ReaderEvent, RelocatedEvent, Selection, TocItem } from '../../engines/bridge';
import { ReaderFrame } from '../../engines/ReaderFrame';
import type { ReaderFrameHandle } from '../../engines/ReaderFrame.types';
import { hasFixedPages } from '../../formats/detect';
import { canDefine } from '../../services/dictionary';
import { useAnnotations } from '../../services/useAnnotations';
import { usePositionSaver } from '../../services/usePositionSaver';
import { useReaderSettings } from '../../services/useReaderSettings';
import { webSearchUrl } from '../../services/webSearch';
import { useSync } from '../../sync/SyncProvider';
import { AlertDialog, type DialogContent } from '../../ui/AlertDialog';
import { ContentsScreen } from '../../ui/ContentsScreen';
import { DefinitionSheet } from '../../ui/DefinitionSheet';
import { DisplaySheet } from '../../ui/DisplaySheet';
import { HighlightBar } from '../../ui/HighlightBar';
import { NoteDialog } from '../../ui/NoteDialog';
import { NotesScreen } from '../../ui/NotesScreen';
import { SearchScreen, type SearchResults } from '../../ui/SearchScreen';
import { Slider } from '../../ui/Slider';
import { colors, highlightColors, pageThemes, toPageStyle, type, type ReaderSettings } from '../../ui/theme';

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

/** Selected text, or a highlight that was tapped. */
type Marked = Pick<Selection, 'position' | 'text' | 'top' | 'bottom'> & { chapter: string | null; highlight: Annotation | null };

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
  /** False until the page shows the saved place, which isn't a new one to save. */
  const settled = useRef(!book.cfi);
  const fraction = useRef(book.fraction ?? 0);

  const [chapters, setChapters] = useState<TocItem[]>([]);
  const [place, setPlace] = useState<RelocatedEvent | null>(null);
  const [controls, setControls] = useState(false);
  const [sheet, setSheet] = useState<'contents' | 'notes' | 'display' | 'search' | null>(null);
  const [dialog, setDialog] = useState<DialogContent | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Rises each time the page has opened the book and needs its marks.
  const [opened, setOpened] = useState(0);
  const { annotations, change } = useAnnotations(book.id, () =>
    setDialog({ title: 'Couldn’t save the change', message: 'Try again in a moment.' }));
  const [here, setHere] = useState<string[]>([]);
  const [pageHeight, setPageHeight] = useState(0);
  const [marked, setMarked] = useState<Marked | null>(null);
  const [noteFor, setNoteFor] = useState<Marked | null>(null);
  const [defining, setDefining] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResults | null>(null);
  const searchId = useRef(0);

  useEffect(() => {
    if (!opened) return;
    const highlights = annotations.filter(({ type }) => type === 'highlight');
    frame.current?.send({
      type: 'setMarks',
      bookmarks: annotations.filter(({ type }) => type === 'bookmark').map(({ position }) => position),
      highlights: highlights.map(({ position, color, note }) => (
        { position, color: highlightColors[color ?? 'yellow'], note: !!note })),
    });
  }, [annotations, opened]);

  // Another phone was used since this one last synced.
  const { onMoved } = useSync();
  useEffect(() => onMoved((id) => {
    if (id !== book.id) return;
    getRepository().then((repository) => repository.getBook(id)).then((other) => {
      const cfi = other?.cfi;
      if (!cfi || Math.abs((other.fraction ?? 0) - fraction.current) < 0.005) return;
      setDialog({
        title: 'Go to your latest place?',
        message: `You were at ${Math.round((other.fraction ?? 0) * 100)}% on another device.`,
        action: { label: 'Go there', onPress: () => frame.current?.send({ type: 'goTo', target: cfi }) },
      });
    }).catch(console.warn);
  }), [book.id, onMoved]);

  const fixed = hasFixedPages(book.format);
  const pictures = book.format === 'cbz';
  const theme = pageThemes[settings.theme];
  const chapterName = place?.chapter == null ? null : (chapters[place.chapter]?.label ?? null);

  const labelOf = (chapter: number | null) => (chapter == null ? null : (toc.current[chapter]?.label ?? null));

  const toggleBookmark = () => {
    if (!place) return;
    const saved = annotations.filter(({ type, position }) => type === 'bookmark' && here.includes(position));
    void change(async (repository) => {
      if (saved.length) await Promise.all(saved.map(({ id }) => repository.deleteAnnotation(id)));
      else {
        await repository.addAnnotation(book.id, {
          type: 'bookmark', position: place.bookmark, text: place.text, chapter: labelOf(place.chapter),
        });
      }
    });
  };

  const stopMarking = () => {
    setMarked(null);
    frame.current?.send({ type: 'deselect' });
  };

  /** Changes a highlight, or makes one of the selected text. */
  const saveHighlight = ({ position, text, chapter, highlight }: Marked, changes: { color?: HighlightColor; note?: string | null }) => {
    // Selecting exactly the same text again changes the highlight it already has.
    const existing = highlight ?? annotations.find((item) => item.type === 'highlight' && item.position === position);
    stopMarking();
    void change((repository) => existing
      ? repository.updateAnnotation(existing.id, changes)
      : repository.addAnnotation(book.id, { type: 'highlight', position, text, chapter, color: 'yellow', ...changes }));
  };

  const removeAnnotation = (annotation: Annotation) => {
    const remove = () => void change((repository) => repository.deleteAnnotation(annotation.id));
    setMarked(null);
    if (!annotation.note) return remove();
    // Only what the reader wrote can't be brought back with a tap.
    setDialog({
      title: 'Remove this highlight?',
      message: 'Your note is removed with it.',
      action: { label: 'Remove', destructive: true, onPress: remove },
    });
  };

  const searchWeb = (text: string) => {
    setDefining(null);
    stopMarking();
    Linking.openURL(webSearchUrl(text)).catch(() =>
      setDialog({ title: 'Couldn’t open a browser', message: 'Check that your phone has a web browser.' }));
  };

  const search = (query: string) => {
    const id = ++searchId.current;
    setResults({ id, hits: [], progress: 0, done: false, limited: false, hasText: true });
    frame.current?.send({ type: 'search', id, query });
  };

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
        setOpened((count) => count + 1);
        setResults(null); // The page no longer knows them if it had to start again.
        break;
      case 'relocated': {
        // It's also sent after a touch that didn't turn the page.
        if (event.cfi !== lastCfi.current) setMarked((current) => (current?.highlight ? null : current));
        lastCfi.current = event.cfi;
        setPlace(event);
        fraction.current = event.fraction;
        if (!settled.current) {
          settled.current = true;
          break;
        }
        savePosition({ cfi: event.cfi, fraction: event.fraction, chapter: labelOf(event.chapter) });
        break;
      }
      case 'tap':
        if (marked) stopMarking();
        else if (controls) setControls(false);
        else if (event.x < 0.28) send?.({ type: 'left' });
        else if (event.x > 0.72) send?.({ type: 'right' });
        else setControls(true);
        break;
      case 'bookmarksHere':
        setHere(event.positions);
        break;
      case 'selected':
        if (event.selection) {
          setControls(false);
          setMarked({ ...event.selection, chapter: labelOf(event.selection.chapter), highlight: null });
        } else setMarked((current) => (current?.highlight ? current : null));
        break;
      case 'highlightTapped': {
        const highlight = annotations.find(({ type, position }) => type === 'highlight' && position === event.position);
        if (!highlight) break;
        setControls(false);
        setMarked({ position: event.position, top: event.top, bottom: event.bottom, text: highlight.text ?? '', chapter: highlight.chapter, highlight });
        break;
      }
      case 'searched':
        setResults((current) => current?.id === event.id
          ? { ...event, hits: [...current.hits, ...event.hits] } : current);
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

  const pageArea = { top: pageInsets.top, bottom: pageHeight - pageInsets.bottom };
  const onPage = (part: number) => pageArea.top + part * (pageArea.bottom - pageArea.top);
  const percent = Math.round((place?.fraction ?? 0) * 100);
  // iOS shows a dialog over a page only from inside that page.
  const alert = <AlertDialog content={dialog} onClose={() => setDialog(null)} />;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar hidden={!controls} style="light" animated />
      <NavigationBar hidden={!controls} />

      <View
        style={[styles.page, { paddingTop: pageInsets.top, paddingBottom: pageInsets.bottom }]}
        onLayout={({ nativeEvent }) => setPageHeight(nativeEvent.layout.height)}
      >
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
          {place && !pictures ? (
            <Pressable onPress={() => setSheet('search')} style={styles.back} accessibilityRole="button" accessibilityLabel="Search in book">
              <Search size={19} color={colors.text} />
            </Pressable>
          ) : null}
          {place ? (
            <Pressable
              onPress={toggleBookmark}
              style={styles.back}
              accessibilityRole="button"
              accessibilityLabel={here.length ? 'Remove bookmark' : 'Bookmark this page'}
            >
              <Bookmark size={19} color={colors.text} fill={here.length ? colors.text : 'none'} />
            </Pressable>
          ) : null}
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
            <Action icon={pictures ? Bookmark : Highlighter} label={pictures ? 'Bookmarks' : 'Notes'} onPress={() => setSheet('notes')} />
            <Action icon={Type} label="Display" onPress={() => setSheet('display')} />
          </View>
        </View>
      ) : null}

      <ContentsScreen
        visible={sheet === 'contents'}
        bookTitle={book.title}
        toc={chapters}
        current={place?.chapter ?? null}
        onClose={() => setSheet(null)}
        onSelect={({ href }) => {
          setSheet(null);
          setControls(false);
          if (href) frame.current?.send({ type: 'goTo', target: href });
        }}
      />
      <NotesScreen
        visible={sheet === 'notes'}
        bookTitle={book.title}
        pictures={pictures}
        annotations={annotations}
        onClose={() => setSheet(null)}
        onSelect={({ position }) => {
          setSheet(null);
          setControls(false);
          frame.current?.send({ type: 'goTo', target: position });
        }}
        onRemove={removeAnnotation}
      >
        {sheet === 'notes' ? alert : null}
      </NotesScreen>
      <SearchScreen
        visible={sheet === 'search'}
        chapters={chapters}
        results={results}
        onSearch={search}
        onClose={() => setSheet(null)}
        onSelect={(index) => {
          setSheet(null);
          setControls(false);
          frame.current?.send({ type: 'showHit', index });
        }}
      />
      {marked ? (
        <HighlightBar
          color={marked.highlight?.color ?? null}
          note={marked.highlight?.note ?? null}
          textSpan={{ top: onPage(marked.top), bottom: onPage(marked.bottom) }}
          area={{ top: pageArea.top + 8, bottom: pageArea.bottom - 8 }}
          onDefine={canDefine(marked.text) ? () => setDefining(marked.text) : undefined}
          onSearchWeb={() => searchWeb(marked.text)}
          onColor={(color) => saveHighlight(marked, { color })}
          onNote={() => setNoteFor(marked)}
          onCopy={() => {
            setStringAsync(marked.text).catch(console.warn);
            stopMarking();
          }}
          onRemove={() => marked.highlight && removeAnnotation(marked.highlight)}
        />
      ) : null}
      {defining ? (
        <DefinitionSheet text={defining} onSearchWeb={() => searchWeb(defining)} onClose={() => setDefining(null)} />
      ) : null}
      {noteFor ? (
        <NoteDialog
          quote={noteFor.text}
          note={noteFor.highlight?.note ?? ''}
          onClose={() => setNoteFor(null)}
          onSave={(note) => {
            setNoteFor(null);
            // An empty note on new text would only leave a highlight nobody asked for.
            if (note || noteFor.highlight) saveHighlight(noteFor, { note: note || null });
          }}
        />
      ) : null}
      <DisplaySheet visible={sheet === 'display'} fixedPages={fixed} settings={settings} onChange={changeSettings} onClose={() => setSheet(null)} />
      {sheet === 'notes' ? null : alert}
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
