import { getResolvedSharedPayloadsAsync } from 'expo-sharing';

import { deliver, fileFromLink, isShareLink } from '../services/incoming';

/**
 * Sees every link before the router does. Books are taken out here: at launch the
 * router then starts in the library, and later it stays where it is.
 */
export async function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  const handled = initial ? '/' : null;
  try {
    const file = fileFromLink(path);
    if (file) {
      deliver([file]);
      return handled;
    }
    if (isShareLink(path)) {
      const shared = await getResolvedSharedPayloadsAsync();
      deliver(
        shared.flatMap((item) =>
          item.contentUri && item.shareType !== 'text' && item.shareType !== 'url'
            ? [{ uri: item.contentUri, name: item.originalName ?? 'Untitled book' }]
            : [],
        ),
      );
      return handled;
    }
    return path;
  } catch (error) {
    console.warn('Could not take in a shared file', error);
    return handled;
  }
}
