import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { fileUri } from '../data/files';
import type { LibraryBook } from '../data/repository';

const PALETTE = ['#7C3A2D', '#23495A', '#3A3A48', '#A3762B', '#4B5D37', '#5A1E2B', '#3F3560', '#2B5548'];

/** The book's own cover, or a plain one with its title. */
export function BookCover({ book, small }: { book: LibraryBook; small?: boolean }) {
  if (book.coverPath) {
    return (
      <Image
        source={{ uri: fileUri(book.coverPath) }}
        style={styles.cover}
        contentFit="cover"
        recyclingKey={book.id}
        accessibilityLabel={`Cover of ${book.title}`}
      />
    );
  }
  const color = PALETTE[parseInt(book.id.slice(0, 4), 16) % PALETTE.length];
  return (
    <View style={[styles.cover, { backgroundColor: color, padding: small ? 6 : 10 }]}>
      <Text style={[styles.title, small && styles.titleSmall]} numberOfLines={small ? 4 : 5}>
        {book.title}
      </Text>
      {small || !book.author ? null : (
        <Text style={styles.author} numberOfLines={1}>{book.author.toUpperCase()}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { width: '100%', aspectRatio: 106 / 156, borderRadius: 4, justifyContent: 'space-between', overflow: 'hidden' },
  title: { fontFamily: 'Fraunces_600SemiBold', fontSize: 14, lineHeight: 17, color: '#FFFFFF' },
  titleSmall: { fontSize: 9, lineHeight: 11 },
  author: { fontFamily: 'Geist_400Regular', fontSize: 9, letterSpacing: 0.7, color: 'rgba(255,255,255,0.8)' },
});
