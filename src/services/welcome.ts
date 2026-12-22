import type { Repository } from '../data/repository';
import type { BookFile, ImportReport } from './importer';

const KEY = 'welcomeBookOffered';

/**
 * Puts the sample book in a new library, once. Someone who removes it, or who already
 * had books before the app came with one, doesn't get it (again).
 */
export async function addWelcomeBook(
  repository: Repository,
  load: () => Promise<BookFile>,
  add: (file: BookFile) => Promise<ImportReport>,
) {
  if (await repository.getPreference<boolean>(KEY)) return;
  if (!(await repository.listBooks()).length) {
    const { failed } = await add(await load());
    // Not marked as done, so the next start tries again.
    if (failed.length) throw new Error(failed[0].reason);
  }
  await repository.setPreference(KEY, true);
}
