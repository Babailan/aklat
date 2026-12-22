import { strFromU8 } from 'fflate';

import type { ByteSource } from './source';

export const BOOK_FORMATS = ['epub', 'pdf', 'mobi', 'fb2', 'fbz', 'cbz'] as const;
/** `mobi` covers AZW3 too, and `fbz` is a zipped FB2. */
export type BookFormat = (typeof BOOK_FORMATS)[number];

/** PDFs and comics have fixed pages; the text of the others adapts to the screen. */
export const hasFixedPages = (format: BookFormat) => format === 'pdf' || format === 'cbz';

const IMAGE = /\.(jpe?g|png|gif|webp|avif|bmp)$/i;
const ascii = (bytes: Uint8Array) => strFromU8(bytes, true);

/** Goes by the contents, because other apps often send books without a real name. */
export function detectFormat(source: ByteSource): BookFormat | null {
  const start = source.read(0, 2048);
  const text = ascii(start);
  if (text.startsWith('PK\x03\x04')) return detectZip(source, text);
  if (text.slice(0, 1029).includes('%PDF-')) return 'pdf';
  if (text.slice(60, 68) === 'BOOKMOBI') return 'mobi';
  // Dropping zero bytes makes UTF-16 readable enough for this.
  if (/<(\w+:)?FictionBook[\s>]/.test(text.replace(/\0/g, ''))) return 'fb2';
  return null;
}

function detectZip(source: ByteSource, start: string): BookFormat | null {
  // A well-formed EPUB stores its type, uncompressed, as the first zip entry.
  if (start.slice(30, 58) === 'mimetypeapplication/epub+zip') return 'epub';
  const names = listZip(source);
  if (names.includes('META-INF/container.xml')) return 'epub';
  if (names.some((name) => /\.fb2$/i.test(name))) return 'fbz';
  const files = names.filter((name) => !name.endsWith('/') && !/(^|\/)(__MACOSX\/|\.)/.test(name));
  const images = files.filter((name) => IMAGE.test(name)).length;
  // Comics may carry a few extra files, such as ComicInfo.xml.
  return images > 0 && images >= files.length / 2 ? 'cbz' : null;
}

/** Names of the files in a zip, from the directory at its end. Empty if it is damaged. */
function listZip(source: ByteSource): string[] {
  const tailStart = Math.max(0, source.size - 65_557);
  const tail = source.read(tailStart, source.size - tailStart);
  let end = tail.length - 22;
  while (end >= 0 && !(tail[end] === 0x50 && tail[end + 1] === 0x4b && tail[end + 2] === 5 && tail[end + 3] === 6)) end--;
  if (end < 0) return [];

  const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const footer = view(tail);
  const directory = source.read(footer.getUint32(end + 16, true), footer.getUint32(end + 12, true));
  const entries = view(directory);
  const names: string[] = [];
  for (let at = 0; at + 46 <= directory.length && entries.getUint32(at, true) === 0x02014b50; ) {
    const nameLength = entries.getUint16(at + 28, true);
    names.push(strFromU8(directory.subarray(at + 46, at + 46 + nameLength)));
    at += 46 + nameLength + entries.getUint16(at + 30, true) + entries.getUint16(at + 32, true);
  }
  return names;
}

/** Kindle books bought from Amazon are encrypted; the first record says so. */
export function isProtectedMobi(source: ByteSource): boolean {
  const number = (offset: number, length: number) =>
    source.read(offset, length).reduce((total, byte) => total * 256 + byte, 0);
  return number(number(78, 4) + 12, 2) !== 0;
}
