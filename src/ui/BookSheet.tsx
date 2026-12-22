import { BookOpen, CircleCheck, Trash2, Undo2 } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import type { LibraryBook } from '../data/repository';
import { type ReadingStatus, statusOf } from '../data/status';
import { OptionRow } from './OptionRow';
import { Sheet } from './Sheet';

const READ: Record<ReadingStatus, string> = {
  unread: 'Start reading', reading: 'Continue reading', finished: 'Open book',
};

type Props = {
  /** Stays set while the sheet slides away. */
  book: LibraryBook | null;
  visible: boolean;
  onClose: () => void;
  onRead: (book: LibraryBook) => void;
  onFinished: (book: LibraryBook, finished: boolean) => void;
  onRemove: (book: LibraryBook) => void;
};

/** What can be done with a book, shown when its cover is held. */
export function BookSheet({ book, visible, onClose, onRead, onFinished, onRemove }: Props) {
  if (!book) return null;
  const status = statusOf(book);
  const finished = status === 'finished';
  const place = status === 'reading'
    ? [book.chapter, `${Math.round((book.fraction ?? 0) * 100)}%`].filter(Boolean).join(' · ')
    : undefined;
  return (
    <Sheet visible={visible} title={book.title} subtitle={book.author ?? undefined} onClose={onClose}>
      <View style={styles.options}>
        <OptionRow icon={BookOpen} label={READ[status]} detail={place} onPress={() => onRead(book)} />
        <OptionRow
          icon={finished ? Undo2 : CircleCheck}
          label={finished ? 'Mark as not finished' : 'Mark as finished'}
          onPress={() => onFinished(book, !finished)}
        />
        <OptionRow icon={Trash2} label="Remove from library" destructive onPress={() => onRemove(book)} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({ options: { gap: 10 } });
