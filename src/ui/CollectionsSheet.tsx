import { FolderPlus, Library } from 'lucide-react-native';
import { ScrollView, StyleSheet } from 'react-native';

import type { Collection, LibraryBook } from '../data/repository';
import { OptionRow } from './OptionRow';
import { Sheet } from './Sheet';

type Props = {
  /** Stays set while the sheet slides away. */
  book: LibraryBook | null;
  collections: Collection[];
  visible: boolean;
  onClose: () => void;
  onChange: (collection: Collection, book: LibraryBook, included: boolean) => void;
  onNew: () => void;
};

export const countOf = (books: number) => (books === 1 ? '1 book' : `${books} books`);

/** The collections a book is in. Tapping one puts the book in or takes it out. */
export function CollectionsSheet({ book, collections, visible, onClose, onChange, onNew }: Props) {
  if (!book) return null;
  return (
    <Sheet visible={visible} title="Collections" subtitle={book.title} onClose={onClose}>
      <ScrollView style={styles.list} contentContainerStyle={styles.options}>
        {collections.map((collection) => {
          const included = collection.bookIds.includes(book.id);
          return (
            <OptionRow
              key={collection.id}
              icon={Library}
              label={collection.name}
              detail={countOf(collection.bookIds.length)}
              selected={included}
              onPress={() => onChange(collection, book, !included)}
            />
          );
        })}
        <OptionRow icon={FolderPlus} label="New collection" onPress={onNew} />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({ list: { flexGrow: 0, flexShrink: 1 }, options: { gap: 10 } });
