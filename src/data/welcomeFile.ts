import { Asset } from 'expo-asset';

import welcome from '../../assets/books/welcome.epub';
import type { BookFile } from '../services/importer';
import { SAMPLE_ADDED_AT } from '../sync/documents';

/** The sample book that comes with the app; `tools/make-welcome.mjs` makes it. */
export async function welcomeFile(): Promise<BookFile> {
  const asset = Asset.fromModule(welcome);
  await asset.downloadAsync();
  return { uri: asset.localUri ?? asset.uri, name: 'welcome.epub', addedAt: SAMPLE_ADDED_AT };
}
