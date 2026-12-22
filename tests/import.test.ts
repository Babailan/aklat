import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { unzipSync, zipSync } from 'fflate';
import { drizzle } from 'drizzle-orm/sqlite-proxy';

import { createRepository } from '../src/data/repository';
import { comparePositions } from '../src/data/position';
import { migrations } from '../src/data/schema';
import { statusOf } from '../src/data/status';
import { detectFormat, isProtectedMobi } from '../src/formats/detect';
import { readEpub, resolvePath } from '../src/formats/epub';
import { ImportError } from '../src/formats/errors';
import { sourceOf } from '../src/formats/source';
import { importBooks, type ImportFiles, type Inspect } from '../src/services/importer';
import { canDefine, lookUp } from '../src/services/dictionary';
import { formatSize, searchBooks, sortBooks } from '../src/services/shelf';
import { webSearchUrl } from '../src/services/webSearch';
import { deliver, fileFromLink, isShareLink, onIncoming } from '../src/services/incoming';
import { addWelcomeBook } from '../src/services/welcome';
import { makeComic, makeFb2, makeMobi, makePdf } from './book-fixtures';
import { findAll } from '../reader-web/search.js';
import { makeEpub } from './fixtures';

const detect = (bytes: Uint8Array) => detectFormat(sourceOf(bytes));
const neverInspect: Inspect = async (_, format) => assert.fail(`${format} was sent to the reader page`);

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  migrations.forEach((migration) => sqlite.exec(migration));
  const db = drizzle(async (query, params, method) => {
    const statement = sqlite.prepare(query);
    statement.setReturnArrays(true);
    if (method === 'run') {
      statement.run(...params);
      return { rows: [] };
    }
    return { rows: statement.all(...params) as unknown as any[] };
  });
  const repository = createRepository(db);

  const disk = new Map<string, Uint8Array>();
  const picked = new Map<string, Uint8Array>();
  const staged = new Set<string>();
  const save = (folder: string) => async (name: string, bytes: Uint8Array) => {
    disk.set(`${folder}/${name}`, bytes);
    return `${folder}/${name}`;
  };
  const files: ImportFiles = {
    async stage({ uri }) {
      const bytes = picked.get(uri)!;
      staged.add(uri);
      return {
        ...sourceOf(bytes),
        md5: createHash('md5').update(bytes).digest('hex'),
        keep: (name) => save('books')(name, bytes),
        discard: () => void staged.delete(uri),
      };
    },
    discardPicked: ({ uri }) => void picked.delete(uri),
    saveCover: save('covers'),
    removeFile: (path) => void disk.delete(path),
  };
  const pick = (name: string, bytes: Uint8Array) => {
    const uri = `cache/${picked.size}-${name}`;
    picked.set(uri, bytes);
    return { uri, name, lastModified: 0 };
  };
  return { repository, disk, picked, staged, files, pick };
}

test('reads EPUB 3 and EPUB 2 metadata and covers', () => {
  for (const epub2 of [false, true]) {
    const book = readEpub(makeEpub({ epub2 }), 'fallback');
    assert.equal(book.title, 'Harbour & Sea');
    assert.equal(book.author, 'Ada Finch, Bo Reed');
    assert.equal(book.language, 'en');
    assert.equal(book.cover?.extension, 'png');
    assert.equal(book.cover?.bytes[1], 0x50);
  }
});

test('keeps numeric titles as text and falls back to the file name', () => {
  assert.equal(readEpub(makeEpub({ title: '1984' }), 'x').title, '1984');
  assert.equal(readEpub(makeEpub({ title: '' }), 'my file').title, 'my file');
});

test('resolves manifest paths', () => {
  assert.equal(resolvePath('OEBPS/content.opf', '../img/a%20b.png'), 'img/a b.png');
  assert.equal(resolvePath('content.opf', './c.xhtml#top'), 'c.xhtml');
});

test('rejects DRM but allows obfuscated fonts', () => {
  const encryption = (algorithm: string) => ({
    'META-INF/encryption.xml': `<encryption xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData>
      <enc:EncryptionMethod Algorithm="${algorithm}"/></enc:EncryptedData></encryption>`,
  });
  const aes = makeEpub({ extra: encryption('http://www.w3.org/2001/04/xmlenc#aes128-cbc') });
  assert.throws(() => readEpub(aes, ''), /DRM/);
  assert.throws(() => readEpub(makeEpub({ extra: { 'META-INF/rights.xml': '<r/>' } }), ''), /DRM/);
  assert.doesNotThrow(() =>
    readEpub(makeEpub({ extra: encryption('http://www.idpf.org/2008/embedding') }), ''));
});

test('detects every format by its contents', () => {
  assert.equal(detect(makeEpub()), 'epub');
  assert.equal(detect(makePdf()), 'pdf');
  assert.equal(detect(makeMobi()), 'mobi');
  assert.equal(detect(makeFb2()), 'fb2');
  assert.equal(detect(makeFb2({ encoding: 'utf-8' })), 'fb2');
  assert.equal(detect(zipSync({ 'book.fb2': makeFb2() })), 'fbz');
  assert.equal(detect(makeComic([new Uint8Array(9), new Uint8Array(9)])), 'cbz');
  assert.equal(detect(new TextEncoder().encode('Just some notes about %PDF files')), null);
  assert.equal(detect(new Uint8Array(0)), null);
});

test('finds the zip directory without reading the pictures', () => {
  const comic = makeComic(Array.from({ length: 40 }, () => new Uint8Array(100_000)));
  let read = 0;
  const format = detectFormat({
    size: comic.length,
    read(offset, length) {
      const bytes = comic.subarray(offset, offset + length);
      read += bytes.length;
      return bytes;
    },
  });
  assert.equal(format, 'cbz');
  assert.ok(read < 100_000, `read ${read} bytes`);
});

test('recognises protected Kindle books', () => {
  assert.equal(isProtectedMobi(sourceOf(makeMobi())), false);
  assert.equal(isProtectedMobi(sourceOf(makeMobi({ encrypted: true }))), true);
});

test('imports formats that the reader page has to inspect', async () => {
  const { repository, disk, staged, files, pick } = setup();
  const inspected: string[] = [];
  const inspect: Inspect = async (source, format) => {
    inspected.push(format);
    assert.ok(source.read(0, 4).length === 4);
    if (format === 'pdf') return { title: null, author: null, language: null, cover: null };
    if (format === 'cbz') throw new ImportError('needs a password');
    return { title: 'Tides', author: 'Ada', language: 'en', cover: { bytes: new Uint8Array(3), extension: 'jpg' } };
  };
  const report = await importBooks(
    [pick('charts.v2.pdf', makePdf()), pick('t.mobi', makeMobi()), pick('locked.azw3', makeMobi({ encrypted: true })),
      pick('c.cbz', makeComic([new Uint8Array(9)])), pick('notes.txt', new Uint8Array(50))],
    repository, files, inspect,
  );
  assert.equal(report.added, 2);
  assert.deepEqual(inspected, ['pdf', 'mobi', 'cbz']);
  assert.deepEqual(report.failed.map((f) => f.name), ['locked.azw3', 'c.cbz', 'notes.txt']);
  assert.match(report.failed[0].reason, /DRM/);
  const books = await repository.listBooks();
  assert.deepEqual(books.map((b) => [b.title, b.format]).sort(), [['Tides', 'mobi'], ['charts.v2', 'pdf']]);
  assert.equal(disk.size, 3); // two books, one cover
  assert.equal(staged.size, 0);
});

test('imports a batch, skipping duplicates and reporting bad files', async () => {
  const { repository, disk, picked, files, pick } = setup();
  const book = makeEpub();
  const seen: number[] = [];
  const report = await importBooks(
    [
      pick('a.epub', book),
      pick('broken.epub', book.slice(0, 200)),
      pick('copy of a.epub', book),
      pick('b.epub', makeEpub({ title: 'Second' })),
      pick('notes.txt', new TextEncoder().encode('Some notes')),
    ],
    repository, files, neverInspect, (n) => seen.push(n),
  );
  assert.equal(report.added, 2);
  assert.equal(report.duplicates, 1);
  assert.deepEqual(report.failed.map((f) => f.name), ['broken.epub', 'notes.txt']);
  assert.match(report.failed[0].reason, /damaged/);
  assert.deepEqual(seen, [1, 2, 3, 4, 5]);
  assert.equal(disk.size, 4); // two books, two covers
  assert.equal(picked.size, 0);
});

test('removes saved files when the database write fails', async () => {
  const { repository, disk, files, pick } = setup();
  const broken = { ...repository, addBook: async () => { throw new Error('disk full'); } };
  const report = await importBooks([pick('a.epub', makeEpub())], broken, files, neverInspect);
  assert.equal(report.failed.length, 1);
  assert.equal(disk.size, 0);
});

test('saves positions, orders by recent use and cascades deletes', async () => {
  const { repository, files, pick } = setup();
  await importBooks([pick('a', makeEpub()), pick('b', makeEpub({ title: 'Second' }))], repository, files, neverInspect);
  const first = (await repository.listBooks()).find((b) => b.title === 'Harbour & Sea')!;
  let notified = 0;
  const stop = repository.subscribe(() => notified++);
  await repository.markOpened(first.id, Date.now() + 1000);
  await repository.savePosition(first.id, { cfi: 'epubcfi(/6/2)', fraction: 0.1, chapter: 'Chapter 1' });
  await repository.savePosition(first.id, { cfi: 'epubcfi(/6/4)', fraction: 0.5, chapter: 'Chapter 2' });
  stop();
  assert.equal(notified, 3);
  const [top] = await repository.listBooks();
  assert.equal(top.id, first.id);
  assert.equal(top.fraction, 0.5);
  assert.equal(top.cfi, 'epubcfi(/6/4)');
  await repository.deleteBook(first.id);
  assert.equal(await repository.getBook(first.id), null);
  assert.equal((await repository.listBooks()).length, 1);
});

test('stores preferences', async () => {
  const { repository } = setup();
  assert.equal(await repository.getPreference('reader'), null);
  await repository.setPreference('reader', { fontSize: 18 });
  await repository.setPreference('reader', { fontSize: 20 });
  assert.deepEqual(await repository.getPreference('reader'), { fontSize: 20 });
});

test('recognises a nameless EPUB by its contents, but not other zips', async () => {
  const entries = unzipSync(makeEpub());
  delete entries.mimetype;
  assert.equal(detect(zipSync(entries)), 'epub');
  assert.equal(detect(zipSync({ 'a.txt': new Uint8Array(3) })), null);
});

test('reports the ids of new and existing books', async () => {
  const { repository, files, pick } = setup();
  const first = await importBooks([pick('a.epub', makeEpub())], repository, files, neverInspect);
  const again = await importBooks([pick('b.epub', makeEpub())], repository, files, neverInspect);
  assert.equal(first.added, 1);
  assert.equal(again.duplicates, 1);
  assert.equal(first.bookIds.length, 1);
  assert.deepEqual(again.bookIds, first.bookIds);
});

test('reads links from other apps', () => {
  assert.equal(fileFromLink('content://downloads/my%20books%2FThe%20Sea.epub?x=1')?.name, 'The Sea.epub');
  assert.equal(fileFromLink('content://media/document%3A31')?.name, 'Untitled book');
  assert.equal(fileFromLink('content://x/100%.epub')?.name, '100%.epub');
  assert.equal(fileFromLink('aklat://reader/1'), null);
  assert.equal(isShareLink('aklat://expo-sharing'), true);
  assert.equal(isShareLink('aklat://expo-sharing-other'), false);
});

test('keeps books that arrive before the app is ready, in order', () => {
  const seen: string[] = [];
  const file = (name: string) => [{ uri: name, name }];
  deliver(file('early'));
  deliver([]);
  const stop = onIncoming(([{ name }]) => seen.push(name));
  deliver(file('later'));
  stop();
  deliver(file('while away'));
  onIncoming(([{ name }]) => seen.push(name))();
  assert.deepEqual(seen, ['early', 'later', 'while away']);
});

test('a new library starts with the sample book, once', async () => {
  const { repository, files, pick } = setup();
  const bytes = new Uint8Array(readFileSync('assets/books/welcome.epub'));
  let loads = 0;
  const start = () =>
    addWelcomeBook(
      repository,
      async () => (loads++, pick('welcome.epub', bytes)),
      (file) => importBooks([file], repository, files, neverInspect),
    );

  await start();
  const [book] = await repository.listBooks();
  assert.equal(book.title, 'Welcome to Aklat');
  assert.equal(book.author, 'Aklat');
  assert.ok(book.coverPath);

  await repository.deleteBook(book.id);
  await start();
  assert.equal(loads, 1);
  assert.deepEqual(await repository.listBooks(), []);
});

test('a library with books in it doesn’t get the sample book', async () => {
  const { repository, files, pick } = setup();
  const load = async () => assert.fail('loaded the sample book');
  const add = async () => assert.fail('added the sample book');
  const { bookIds } = await importBooks([pick('a.epub', makeEpub())], repository, files, neverInspect);
  await addWelcomeBook(repository, load, add);
  await repository.deleteBook(bookIds[0]);
  await addWelcomeBook(repository, load, add);
});

test('tries the sample book again after a failure', async () => {
  const { repository, files, pick } = setup();
  const add = (file: { uri: string; name: string }) => importBooks([file], repository, files, neverInspect);
  await assert.rejects(addWelcomeBook(repository, async () => pick('w.epub', new Uint8Array(50)), add));
  await addWelcomeBook(repository, async () => pick('w.epub', makeEpub()), add);
  assert.equal((await repository.listBooks()).length, 1);
});

test('a finished mark wins over progress until the book is read again', async () => {
  const { repository, files, pick } = setup();
  const { bookIds: [id] } = await importBooks([pick('a.epub', makeEpub())], repository, files, neverInspect);
  const status = async () => statusOf((await repository.getBook(id))!);
  const read = (fraction: number) => repository.savePosition(id, { cfi: 'x', fraction, chapter: null });

  assert.equal(await status(), 'unread');
  await repository.setFinished(id, true);
  assert.equal(await status(), 'finished');
  await read(0.3);
  assert.equal(await status(), 'finished');
  await repository.setFinished(id, false);
  assert.equal(await status(), 'reading');

  await read(1);
  assert.equal(await status(), 'reading');
  await read(0.5);
  await read(1);
  assert.equal(await status(), 'finished');
});

test('annotations are kept per book in reading order', async () => {
  const { repository, files, pick } = setup();
  const { bookIds: [id] } = await importBooks([pick('a.epub', makeEpub())], repository, files, neverInspect);
  const add = (position: string, extra = {}) =>
    repository.addAnnotation(id, { type: 'highlight', position, text: position, chapter: null, ...extra });
  await add('epubcfi(/6/10!/4/2/1:0)');
  await add('epubcfi(/6/4[a^],1]!/4,/10/1:3,/12/1:5)', { color: 'green' });
  await add('epubcfi(/6/4!/4/2/1:12)');
  await add('epubcfi(/6/4!/4/2/1:7)');

  const list = await repository.listAnnotations(id);
  assert.deepEqual(list.map(({ position }) => position), [
    'epubcfi(/6/4!/4/2/1:7)', 'epubcfi(/6/4!/4/2/1:12)',
    'epubcfi(/6/4[a^],1]!/4,/10/1:3,/12/1:5)', 'epubcfi(/6/10!/4/2/1:0)',
  ]);
  assert.equal(new Set(list.map((item) => item.id)).size, 4);

  await repository.updateAnnotation(list[2].id, { note: 'Look this up' });
  await repository.deleteAnnotation(list[0].id);
  const [, edited] = await repository.listAnnotations(id);
  assert.deepEqual([edited.note, edited.color], ['Look this up', 'green']);

  await repository.deleteBook(id);
  assert.deepEqual(await repository.listAnnotations(id), []);
});

test('positions in fixed pages sort by page, then by height', () => {
  const places = ['page:12', 'page:2:0.5', 'page:2', 'page:12:0.25', 'page:2:0.25:90-95'];
  assert.deepEqual(places.sort(comparePositions), ['page:2', 'page:2:0.25:90-95', 'page:2:0.5', 'page:12', 'page:12:0.25']);
});

test('book search ignores case, accents, line breaks and curly quotes', () => {
  const found = (text: string, query: string) => findAll(text, query).map(({ start, end }) => text.slice(start, end));
  assert.deepEqual(found('A Café\n  by the café', 'CAFE'), ['Café', 'café']);
  assert.deepEqual(found('The quiet\n   harbour', 'quiet harbour'), ['quiet\n   harbour']);
  assert.deepEqual(found('She said “don’t”.', '"don\'t"'), ['“don’t”']);
  assert.deepEqual(found('Cafe\u0301 x', 'cafe'), ['Cafe\u0301']);
  assert.deepEqual(found('Гавань и гавань', 'ГАВАНЬ'), ['Гавань', 'гавань']);
  assert.deepEqual(found('anything', '  '), []);
});

test('the dictionary finds words, their other forms and phrases', async () => {
  const sqlite = new DatabaseSync(new URL('../assets/dictionary/english.db', import.meta.url), { readOnly: true });
  const query = async (sql: string, params: string[]) => sqlite.prepare(sql).all(...params) as any[];
  const words = async (text: string) => (await lookUp(query, text)).map(({ word }) => word);

  assert.deepEqual(await words('cloak'), ['cloak']);
  assert.deepEqual(await words('“Children,”'), ['child']);
  assert.deepEqual(await words('went'), ['go']);
  assert.deepEqual(await words('stopped'), ['stop', 'stopped']);
  assert.deepEqual(await words('prince’s'), ['prince']);
  assert.deepEqual(await words('Paris'), ['Paris']);
  assert.deepEqual(await words('ice cream'), ['ice cream']);
  assert.deepEqual(await words('although'), ['although']);
  assert.deepEqual(await words('his'), ['his']);
  assert.equal((await words('tired'))[0], 'tired');
  assert.equal((await words('evening'))[0], 'evening');
  assert.deepEqual(await words('zzxq'), []);
  // As a verb form, "left" only brings the verb.
  const leave = (await lookUp(query, 'left')).find(({ word }) => word === 'leave');
  assert.deepEqual(leave?.groups.map(({ kind }) => kind), ['verb']);
  const [the] = await lookUp(query, 'as');
  assert.equal(the.groups[0].kind, 'conjunction');

  assert.ok(canDefine('ice cream') && canDefine('don’t'));
  assert.ok(!canDefine('a whole line of text') && !canDefine('гавань') && !canDefine('…'));
});

test('web searches carry the selected text', () => {
  assert.equal(webSearchUrl(' salt &\n pepper '), 'https://www.google.com/search?q=salt%20%26%20pepper');
  assert.equal(webSearchUrl('гавань'), `https://www.google.com/search?q=${encodeURIComponent('гавань')}`);
  assert.doesNotThrow(() => webSearchUrl('😀'.repeat(300)));
});

test('collections hold books, and removing either leaves the other', async () => {
  const { repository, files, pick } = setup();
  const picked = ['A', 'B'].map((title) => pick(`${title}.epub`, makeEpub({ title })));
  const { bookIds: [a, b] } = await importBooks(picked, repository, files, neverInspect);
  let changes = 0;
  repository.subscribe(() => changes++);

  const school = await repository.addCollection('school');
  const empty = await repository.addCollection('Art');
  await repository.setInCollection(school, a, true);
  await repository.setInCollection(school, a, true);
  await repository.setInCollection(school, b, true);
  const list = async () => (await repository.listCollections()).map(({ name, bookIds }) => [name, bookIds.toSorted()]);
  assert.deepEqual(await list(), [['Art', []], ['school', [a, b].toSorted()]]);

  await repository.setInCollection(school, b, false);
  await repository.renameCollection(school, 'Class');
  await repository.deleteCollection(empty);
  assert.deepEqual(await list(), [['Class', [a]]]);
  await repository.deleteBook(a);
  assert.deepEqual(await list(), [['Class', []]]);
  await repository.deleteCollection(school);
  assert.deepEqual((await repository.listBooks()).map(({ id }) => id), [b]);
  assert.equal(changes, 10);
});

test('the library sorts and searches', () => {
  const book = (title: string, author: string | null, addedAt: number, lastOpenedAt: number | null = null) =>
    ({ title, author, addedAt, lastOpenedAt }) as Parameters<typeof sortBooks>[0][number];
  const books = [
    book('Volume 10', 'Émile Zola', 1, 9), book('volume 2', 'ada finch', 2), book('Émigré', null, 3), book('Zebra', 'Ada Finch', 4),
  ];
  const titles = (list: typeof books) => list.map(({ title }) => title);
  assert.deepEqual(titles(sortBooks(books, 'recent')), ['Volume 10', 'Zebra', 'Émigré', 'volume 2']);
  assert.deepEqual(titles(sortBooks(books, 'added')), ['Zebra', 'Émigré', 'volume 2', 'Volume 10']);
  assert.deepEqual(titles(sortBooks(books, 'title')), ['Émigré', 'volume 2', 'Volume 10', 'Zebra']);
  assert.deepEqual(titles(sortBooks(books, 'author')), ['volume 2', 'Zebra', 'Volume 10', 'Émigré']);

  assert.deepEqual(titles(searchBooks(books, ' EMI ')), ['Volume 10', 'Émigré']);
  assert.deepEqual(titles(searchBooks(books, 'finch vol')), ['volume 2']);
  assert.deepEqual(searchBooks(books, '  '), []);
  assert.deepEqual(searchBooks(books, 'whale'), []);
});

test('sizes read like the phone shows them', () => {
  const sizes = [0, 999, 1000, 45_600, 999_600, 3_440_000, 99_960_000, 12_300_000_000];
  assert.deepEqual(sizes.map(formatSize), ['0 B', '999 B', '1 KB', '46 KB', '1.0 MB', '3.4 MB', '100 MB', '12 GB']);
});
