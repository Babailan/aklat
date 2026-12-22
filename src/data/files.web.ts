// Development preview only: keeps books in memory, so they are gone after a reload.

import { sourceOf } from '../formats/source';
import type { BookFile, StagedFile } from '../services/importer';
import type { Transport } from '../sync/drive';
import type { OpenBook } from './files';

const files = new Map<string, Uint8Array<ArrayBuffer>>();
const urls = new Map<string, string>();

async function write(path: string, bytes: Uint8Array) {
  files.set(path, new Uint8Array(bytes));
  return path;
}

export async function stage(asset: BookFile): Promise<StagedFile> {
  const bytes = new Uint8Array(await (await fetch(asset.uri)).arrayBuffer());
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return {
    ...sourceOf(bytes),
    md5: Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join(''),
    keep: (name) => write(`books/${name}`, bytes),
    discard() {},
  };
}

export function discardPicked(_asset: BookFile) {}
export const saveCover = (name: string, bytes: Uint8Array) => write(`covers/${name}`, bytes);

export const freeSpace = (): number | null => null;

export function fileUri(path: string) {
  const bytes = files.get(path);
  if (bytes && !urls.has(path)) urls.set(path, URL.createObjectURL(new Blob([bytes])));
  return urls.get(path) ?? '';
}

export const removeFile = (path: string) => void files.delete(path);

const unavailable = async (): Promise<never> => {
  throw new Error('The preview doesn’t sync');
};
export const md5Of: (path: string) => Promise<string> = unavailable;
export const uploadFile: Transport['upload'] = unavailable;
export const downloadFile: Transport['download'] = unavailable;

export async function openBook(path: string): Promise<OpenBook> {
  const bytes = files.get(path);
  if (!bytes) throw new Error('The book file is missing from this device.');
  return { ...sourceOf(bytes), close() {} };
}
