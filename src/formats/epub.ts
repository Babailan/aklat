import { XMLParser } from 'fast-xml-parser';
import { strFromU8, unzipSync } from 'fflate';

import { damagedError, drmError, ImportError } from './errors';

export type BookMetadata = {
  title: string;
  author: string | null;
  language: string | null;
  cover: { bytes: Uint8Array; extension: string } | null;
};

type Node = Record<string, unknown>;
type ManifestItem = { id: string; path: string; type: string; properties: string[] };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  htmlEntities: true,
});

// These two only scramble embedded fonts. Any other algorithm means DRM.
const FONT_OBFUSCATION = new Set([
  'http://www.idpf.org/2008/embedding',
  'http://ns.adobe.com/pdf/enc#RC',
]);

// Details and covers are never this big; a file that claims so is broken or hostile.
const MAX_ENTRY_SIZE = 32 * 1024 * 1024;

const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

const list = (value: unknown): Node[] =>
  (Array.isArray(value) ? value : value == null ? [] : [value]).map((item) =>
    typeof item === 'object' ? (item as Node) : { '#text': item },
  );
const child = (node: Node | undefined, name: string) => list(node?.[name])[0];
const attr = (node: Node | undefined, name: string) =>
  typeof node?.['@' + name] === 'string' ? (node['@' + name] as string) : '';
const text = (node: Node | undefined) =>
  String(node?.['#text'] ?? '').replace(/\s+/g, ' ').trim();

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return utf16(bytes, 0, 1);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return utf16(bytes, 1, 0);
  return strFromU8(bytes).replace(/^\uFEFF/, '');
}

function utf16(bytes: Uint8Array, low: number, high: number): string {
  let out = '';
  for (let i = 2; i + 1 < bytes.length; i += 2) {
    out += String.fromCharCode(bytes[i + low] | (bytes[i + high] << 8));
  }
  return out;
}

/** Resolves an href from the package file to a path inside the zip. */
export function resolvePath(base: string, href: string): string {
  let clean = href.split('#')[0];
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // Not percent-encoded after all.
  }
  const parts = clean.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const part of clean.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

function findCover(metadata: Node | undefined, items: ManifestItem[]): ManifestItem | undefined {
  const images = items.filter((item) => item.type in IMAGE_TYPES);
  const epub2Id = attr(
    list(metadata?.meta).find((meta) => attr(meta, 'name') === 'cover'),
    'content',
  );
  return (
    images.find((item) => item.properties.includes('cover-image')) ??
    images.find((item) => item.id === epub2Id) ??
    images.find((item) => /cover/i.test(item.id) || /cover[^/]*$/i.test(item.path))
  );
}

/** Reads title, author and cover without unpacking the rest of the book. */
export function readEpub(bytes: Uint8Array, fallbackTitle: string): BookMetadata {
  const names = new Set<string>();
  const extract = (wanted: string[]) =>
    unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        names.add(name);
        return wanted.includes(name) && originalSize <= MAX_ENTRY_SIZE;
      },
    });

  let head: Record<string, Uint8Array>;
  try {
    head = extract(['META-INF/container.xml', 'META-INF/encryption.xml']);
  } catch {
    throw damagedError();
  }

  if (names.has('META-INF/rights.xml') || names.has('META-INF/sinf.xml')) throw drmError();
  const encryption = head['META-INF/encryption.xml'];
  if (encryption) {
    const entries = list(child(parser.parse(decode(encryption)), 'encryption')?.EncryptedData);
    const locked = entries.some(
      (entry) => !FONT_OBFUSCATION.has(attr(child(entry, 'EncryptionMethod'), 'Algorithm')),
    );
    if (locked) throw drmError();
  }

  const container = head['META-INF/container.xml'];
  if (!container) throw new ImportError('This isn’t a valid EPUB book.');
  const rootfiles = child(child(parser.parse(decode(container)), 'container'), 'rootfiles');
  const opfPath = decodeURIComponent(attr(child(rootfiles, 'rootfile'), 'full-path'));
  const opf = opfPath && extract([opfPath])[opfPath];
  if (!opf) throw new ImportError('This isn’t a valid EPUB book.');

  const pkg = child(parser.parse(decode(opf)), 'package');
  const metadata = child(pkg, 'metadata');
  const items = list(child(pkg, 'manifest')?.item).map((item) => ({
    id: attr(item, 'id'),
    path: resolvePath(opfPath, attr(item, 'href')),
    type: attr(item, 'media-type').toLowerCase(),
    properties: attr(item, 'properties').split(/\s+/),
  }));

  const coverItem = findCover(metadata, items);
  const coverBytes = coverItem && extract([coverItem.path])[coverItem.path];
  const authors = list(metadata?.creator).map(text).filter(Boolean);

  return {
    title: list(metadata?.title).map(text).find(Boolean) ?? fallbackTitle,
    author: authors.length ? authors.join(', ') : null,
    language: text(child(metadata, 'language')) || null,
    cover:
      coverItem && coverBytes?.length
        ? { bytes: coverBytes, extension: IMAGE_TYPES[coverItem.type] }
        : null,
  };
}
