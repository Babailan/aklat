import type { Repository } from '../data/repository';
import { type BookFormat, detectFormat, isProtectedMobi } from '../formats/detect';
import { type BookMetadata, readEpub } from '../formats/epub';
import { drmError, ImportError } from '../formats/errors';
import type { ByteSource } from '../formats/source';

/** A file to import, from the picker or another app. */
export type BookFile = {
  uri: string;
  name: string;
  /** Now, unless given. */
  addedAt?: number;
};

/** The app's own copy of a file being imported. */
export type StagedFile = ByteSource & {
  md5: string;
  /** Adds it to the library's files and returns its path. */
  keep(name: string): Promise<string>;
  /** Always called at the end; does nothing to a file that was kept. */
  discard(): void;
};

/** Reads the details of formats that need the reader page. Missing ones are null. */
export type Inspect = (
  source: ByteSource,
  format: BookFormat,
) => Promise<Omit<BookMetadata, 'title'> & { title: string | null }>;

/** The file operations an import needs; `src/data/files.ts` provides them. */
export type ImportFiles = {
  stage(asset: BookFile): Promise<StagedFile>;
  discardPicked(asset: BookFile): void;
  saveCover(name: string, bytes: Uint8Array): Promise<string>;
  removeFile(path: string): void;
};

export type ImportReport = {
  added: number;
  duplicates: number;
  failed: { name: string; reason: string }[];
  /** Library ids of the books that were added or already there. */
  bookIds: string[];
};

export async function importBooks(
  assets: BookFile[],
  repository: Repository,
  files: ImportFiles,
  inspect: Inspect,
  onProgress: (current: number, name: string) => void = () => {},
): Promise<ImportReport> {
  const report: ImportReport = { added: 0, duplicates: 0, failed: [], bookIds: [] };
  // One at a time, to keep memory use low.
  for (const [index, asset] of assets.entries()) {
    onProgress(index + 1, asset.name);
    try {
      const { id, isNew } = await importBook(asset, repository, files, inspect);
      if (isNew) report.added++;
      else report.duplicates++;
      report.bookIds.push(id);
    } catch (error) {
      if (!(error instanceof ImportError)) console.warn(`Import failed: ${asset.name}`, error);
      const reason =
        error instanceof ImportError ? error.message : 'Something went wrong reading this file.';
      report.failed.push({ name: asset.name, reason });
    } finally {
      try {
        files.discardPicked(asset);
      } catch (error) {
        console.warn('Could not clear a picked file from the cache', error);
      }
    }
  }
  return report;
}

async function importBook(
  asset: BookFile, repository: Repository, files: ImportFiles, inspect: Inspect,
) {
  const file = await files.stage(asset);
  const saved: string[] = [];
  try {
    const id = file.md5;
    const existing = await repository.getBook(id);
    if (existing) {
      // It was only in Drive, and now its file is here after all.
      if (!existing.onDevice) {
        await file.keep(`${id}.${existing.format}`);
        await repository.sync.setOnDevice(id, true);
      }
      return { id, isNew: false };
    }

    const format = detectFormat(file);
    if (!format) throw new ImportError('Aklat can’t open this type of file.');
    if (format === 'mobi' && isProtectedMobi(file)) throw drmError();
    const name = asset.name.replace(/(\.fb2)?\.[^.]+$/i, '');
    const details =
      format === 'epub' ? readEpub(file.read(0, file.size), name) : await inspect(file, format);

    const fileSize = file.size;
    const filePath = await file.keep(`${id}.${format}`);
    saved.push(filePath);
    let coverPath: string | null = null;
    if (details.cover) {
      coverPath = await files.saveCover(`${id}.${details.cover.extension}`, details.cover.bytes);
      saved.push(coverPath);
    }
    await repository.addBook({
      id, format, filePath, coverPath, fileSize,
      title: details.title ?? name,
      author: details.author,
      language: details.language,
      addedAt: asset.addedAt ?? Date.now(),
    });
    return { id, isNew: true };
  } catch (error) {
    saved.forEach(files.removeFile);
    throw error;
  } finally {
    file.discard();
  }
}
