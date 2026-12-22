import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { drizzle } from 'drizzle-orm/sqlite-proxy';

import { createRepository, type NewBook } from '../src/data/repository';
import { migrations } from '../src/data/schema';
import { NewerVersionError, SAMPLE_ADDED_AT } from '../src/sync/documents';
import { createDrive, DriveError, type DriveFile } from '../src/sync/drive';
import { driveName, findInDrive, NotInDriveError, sync } from '../src/sync/sync';

const md5 = (text: string) => createHash('md5').update(text).digest('hex');
type Stored = DriveFile & { content: string; parents: string[]; mimeType?: string; trashed?: boolean };

/** Answers the requests that `drive.ts` makes the way Google does. */
function fakeDrive() {
  const files = new Map<string, Stored>();
  const log: string[] = [];
  let count = 0;
  const state = { files, log, validToken: 'good', full: false };
  const reply = (body: unknown, status = 200, headers = {}) =>
    new Response(status === 204 ? null : typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
  const shown = ({ id, name, content, appProperties, mimeType }: Stored) =>
    ({ id, name, appProperties, ...(mimeType ? {} : { md5Checksum: md5(content) }) });
  const create = (metadata: Partial<Stored>, content = '') => {
    const id = `f${String(++count).padStart(3, '0')}`;
    const file = { parents: ['root'], ...metadata, id, content } as Stored;
    files.set(id, file);
    return file;
  };

  function handle(url: string, method: string, headers: Record<string, string>, body?: string): Response {
    if (headers.Authorization !== `Bearer ${state.validToken}`) return reply({ error: 401 }, 401);
    const { pathname, searchParams } = new URL(url);
    const id = /files\/(\w+)$/.exec(pathname)?.[1];
    const uploading = pathname.startsWith('/upload/');
    log.push(`${method}${uploading ? ' upload' : ''}${id && !uploading ? ' file' : ''}`);
    if (id && !files.has(id)) return reply({ error: { errors: [{ reason: 'notFound' }] } }, 404);
    if (method === 'GET' && id) return reply(files.get(id)!.content);
    if (method === 'GET') {
      const hidden = searchParams.get('spaces') === 'appDataFolder';
      const folders = searchParams.get('q')?.includes(' = \'application/vnd.google-apps.folder\'') ?? false;
      const found = [...files.values()].filter((file) =>
        file.parents.includes('appDataFolder') === hidden && !file.trashed && (hidden || !!file.mimeType === folders));
      const from = Number(searchParams.get('pageToken') ?? 0);
      const next = from + 2 < found.length ? { nextPageToken: String(from + 2) } : {};
      return reply({ files: found.slice(from, from + 2).map(shown), ...next });
    }
    if (method === 'DELETE') return files.delete(id!), reply('', 204);
    if (method === 'PATCH' && uploading) return (files.get(id!)!.content = body!), reply(shown(files.get(id!)!));
    if (method === 'PATCH') return Object.assign(files.get(id!)!, JSON.parse(body!)), reply(shown(files.get(id!)!));
    if (!uploading) return reply(shown(create(JSON.parse(body!))));
    if (state.full) return reply({ error: { errors: [{ "reason": 'storageQuotaExceeded' }] } }, 403);
    return reply('', 200, { Location: `session:${body}` });
  }
  return { ...state, state, handle, create, names: (hidden: boolean) => [...files.values()]
    .filter((file) => !file.trashed && file.parents.includes('appDataFolder') === hidden).map(({ name }) => name).sort() };
}

function phone(cloud: ReturnType<typeof fakeDrive>) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  migrations.forEach((migration) => sqlite.exec(migration));
  const repository = createRepository(drizzle(async (query, params, method) => {
    const statement = sqlite.prepare(query);
    statement.setReturnArrays(true);
    if (method === 'run') return statement.run(...params), { rows: [] };
    return { rows: statement.all(...params) as unknown as any[] };
  }));
  const disk = new Map<string, string>();
  let token = 'good';
  const drive = createDrive({
    fetch: async (url, { method, headers, body }) => cloud.handle(url, method, headers, body),
    async upload(path, url) {
      const file = cloud.create(JSON.parse(url.slice('session:'.length)), disk.get(path)!);
      return { status: 200, body: JSON.stringify(file) };
    },
    async download(url, path, headers) {
      const response = cloud.handle(url, 'GET', headers);
      if (!response.ok) throw new Error(String(response.status));
      disk.set(path, await response.text());
    },
  }, {
    token: async () => token,
    forget: async () => void (token = cloud.state.validToken),
  });
  const id = (title: string) => md5(title);
  return {
    repository, disk, drive, id,
    allowed: true,
    async add(title: string, addedAt: number, more: Partial<NewBook> = {}) {
      disk.set(`books/${id(title)}.epub`, `text of ${title}`);
      disk.set(`covers/${id(title)}.png`, `cover of ${title}`);
      await repository.addBook({
        id: id(title), title, author: 'Ada Finch', format: 'epub', fileSize: 9, addedAt,
        filePath: `books/${id(title)}.epub`, coverPath: `covers/${id(title)}.png`, ...more,
      });
    },
    sync() {
      return sync({
        drive, store: repository.sync, listBooks: repository.listBooks,
        removeFile: (path) => void disk.delete(path), mayUploadBooks: async () => this.allowed,
      });
    },
    titles: async () => (await repository.listBooks()).map(({ title }) => title).sort(),
  };
}
const position = (fraction: number) => ({ cfi: `at ${fraction}`, fraction, chapter: null });

test('a second phone gets the library, places and marks, and then the book itself', async () => {
  const cloud = fakeDrive();
  const [a, b] = [phone(cloud), phone(cloud)];
  for (const [index, title] of ['Tides', 'Harbour', 'Cloak'].entries()) await a.add(title, index + 2);
  await a.repository.savePosition(a.id('Tides'), position(0.4), 10);
  await a.repository.addAnnotation(a.id('Tides'), { type: 'highlight', position: 'p', text: 'boats', chapter: null, note: 'hm' }, 11);
  await a.repository.setInCollection(await a.repository.addCollection('School', 12), a.id('Harbour'), true, 13);
  assert.deepEqual(await a.sync(), { moved: [], waiting: 0 });
  assert.deepEqual(cloud.names(false), ['Aklat', 'Cloak - Ada Finch.epub', 'Harbour - Ada Finch.epub', 'Tides - Ada Finch.epub']);

  await b.sync();
  assert.deepEqual(await b.titles(), ['Cloak', 'Harbour', 'Tides']);
  const tides = (await b.repository.getBook(b.id('Tides')))!;
  assert.equal(tides.fraction, 0.4);
  assert.equal(tides.onDevice, false);
  assert.equal(b.disk.get(tides.coverPath!), 'cover of Tides');
  assert.equal((await b.repository.listAnnotations(tides.id))[0].note, 'hm');
  assert.deepEqual((await b.repository.listCollections()).map(({ name, bookIds }) => [name, bookIds]), [['School', [b.id('Harbour')]]]);
  await b.drive.download(tides.driveFileId!, tides.filePath);
  assert.equal(b.disk.get(tides.filePath), 'text of Tides');
});

test('a sync with nothing new only looks', async () => {
  const cloud = fakeDrive();
  const [a, b] = [phone(cloud), phone(cloud)];
  await a.add('Tides', 5);
  await a.repository.savePosition(a.id('Tides'), position(0.4), 10);
  for (const one of [a, b, a, b]) await one.sync();
  let changes = 0;
  b.repository.subscribe(() => changes++);
  cloud.log.length = 0;
  for (const one of [a, b]) await one.sync();
  assert.deepEqual(new Set(cloud.log), new Set(['GET']));
  assert.equal(changes, 0);
});

test('the newest place wins, and marks from both phones are kept', async () => {
  const cloud = fakeDrive();
  const [a, b] = [phone(cloud), phone(cloud)];
  await a.add('Tides', 5);
  const id = a.id('Tides');
  await a.repository.savePosition(id, position(0.2), 10);
  for (const one of [a, b]) await one.sync();

  // Both read on without a connection.
  await a.repository.savePosition(id, position(0.5), 20);
  await a.repository.addAnnotation(id, { type: 'bookmark', position: 'a', text: 'a', chapter: null }, 20);
  await b.repository.savePosition(id, position(0.3), 30);
  await b.repository.addAnnotation(id, { type: 'bookmark', position: 'b', text: 'b', chapter: null }, 30);
  await b.repository.setFinished(id, true, 31);
  await a.sync();
  assert.deepEqual((await b.sync()).moved, []);
  assert.deepEqual((await a.sync()).moved, [id]);
  for (const { repository } of [a, b]) {
    const book = (await repository.getBook(id))!;
    assert.equal(book.fraction, 0.3);
    assert.equal(book.finished, true);
    assert.deepEqual((await repository.listAnnotations(id)).map(({ text }) => text).sort(), ['a', 'b']);
  }

  // Deleted marks and collections don't come back.
  const [mark] = await a.repository.listAnnotations(id);
  await a.repository.deleteAnnotation(mark.id, 40);
  for (const one of [b, a, b, a]) await one.sync();
  assert.equal((await a.repository.listAnnotations(id)).length, 1);
  assert.equal((await b.repository.listAnnotations(id)).length, 1);
});

test('phones that write at the same moment still end up the same', async () => {
  const cloud = fakeDrive();
  const [a, b] = [phone(cloud), phone(cloud)];
  await a.add('Tides', 5);
  await b.add('Cloak', 2);
  await b.repository.addCollection('Art', 3);
  await Promise.all([a.sync(), b.sync()]);
  for (const one of [a, b, a, b]) await one.sync();
  assert.deepEqual(await a.titles(), ['Cloak', 'Tides']);
  assert.deepEqual(await b.titles(), ['Cloak', 'Tides']);
  assert.deepEqual(await a.repository.sync.readLibrary(), await b.repository.sync.readLibrary());
});

test('deleting a book reaches Drive and the other phone, and adding it again brings it back', async () => {
  const cloud = fakeDrive();
  const [a, b] = [phone(cloud), phone(cloud)];
  await a.add('Tides', 5);
  await a.add('Cloak', 2);
  await a.repository.savePosition(a.id('Tides'), position(0.2), 10);
  for (const one of [a, b]) await one.sync();
  await a.repository.deleteBook(a.id('Tides'), true, 50);
  for (const one of [a, b]) await one.sync();
  assert.deepEqual(await b.titles(), ['Cloak']);
  assert.equal(b.disk.has(`covers/${b.id('Tides')}.png`), false);
  assert.deepEqual(cloud.names(false), ['Aklat', 'Cloak - Ada Finch.epub']);
  assert.deepEqual(cloud.names(true), [`cover-${a.id('Cloak')}.png`, 'library.json']);

  await b.add('Tides', 60);
  for (const one of [b, a]) await one.sync();
  assert.deepEqual(await a.titles(), ['Cloak', 'Tides']);
  assert.equal((await a.repository.getBook(a.id('Tides')))!.fraction, null);
});

test('deleting a book while signed out leaves Drive alone', async () => {
  const cloud = fakeDrive();
  const a = phone(cloud);
  await a.add('Tides', 5);
  await a.sync();
  assert.deepEqual(await a.repository.sync.disconnect(), []);
  await a.repository.deleteBook(a.id('Tides'));
  await a.sync();
  const book = (await a.repository.getBook(a.id('Tides')))!;
  assert.equal(book.onDevice, false);
  assert.ok(book.driveFileId);
  assert.equal((await a.repository.sync.disconnect()).length, 1);
  assert.deepEqual(await a.titles(), []);
});

test('waits with books when uploading is not allowed, and says when Drive is full', async () => {
  const cloud = fakeDrive();
  const a = phone(cloud);
  await a.add('Tides', 5, { coverPath: null });
  a.allowed = false;
  assert.equal((await a.sync()).waiting, 1);
  assert.deepEqual(cloud.names(false), []);
  assert.deepEqual(cloud.names(true), ['library.json']);
  a.allowed = true;
  cloud.state.full = true;
  await assert.rejects(a.sync(), (error) => error instanceof DriveError && error.problem === 'full');
  cloud.state.full = false;
  assert.equal((await a.sync()).waiting, 0);
});

test('asks for a new token once when the old one has expired', async () => {
  const cloud = fakeDrive();
  const a = phone(cloud);
  await a.add('Tides', 5);
  cloud.state.validToken = 'newer';
  await a.sync();
  assert.ok(cloud.names(true).includes('library.json'));
});

test('damaged documents are replaced, and those of a newer version are left alone', async () => {
  const cloud = fakeDrive();
  const a = phone(cloud);
  await a.add('Tides', 5);
  await a.sync();
  const library = [...cloud.files.values()].find(({ name }) => name === 'library.json')!;
  library.content = '{"version":1,"boo';
  await a.sync();
  assert.ok(library.content.includes('Tides'));

  const strange = { title: 'x', author: null, language: null, format: 'epub', fileSize: 1, addedAt: 5, lastOpenedAt: null, cover: null };
  library.content = JSON.stringify({ version: 1, books: { '../../evil': strange }, removed: {}, collections: [] });
  await a.sync();
  assert.deepEqual(await a.titles(), ['Tides']);

  library.content = '{"version":2}';
  await assert.rejects(a.sync(), NewerVersionError);
  assert.equal(library.content, '{"version":2}');
});

test('book files in Drive have readable names', () => {
  assert.equal(driveName({ title: 'What? A/B: "C"', author: 'Zoë', format: 'pdf' }), 'What A B C - Zoë.pdf');
  assert.equal(driveName({ title: 'Гавань', author: null, format: 'fbz' }), 'Гавань.fb2.zip');
});

test('finds a book that reached Drive after this phone last synced', async () => {
  const cloud = fakeDrive();
  const [a, b] = [phone(cloud), phone(cloud)];
  await a.add('Tides', 5);
  a.allowed = false;
  await a.sync();
  await b.sync();
  const book = async () => (await b.repository.getBook(b.id('Tides')))!;
  await assert.rejects(findInDrive(b.drive, b.repository.sync, await book()), NotInDriveError);
  a.allowed = true;
  await a.sync();
  assert.equal((await book()).driveFileId, null);
  const file = await findInDrive(b.drive, b.repository.sync, await book());
  assert.equal(cloud.files.get(file)!.content, 'text of Tides');
  assert.equal((await book()).driveFileId, file);
});

test('the sample book stays on its own phone', async () => {
  const cloud = fakeDrive();
  const [a, b] = [phone(cloud), phone(cloud)];
  await a.add('Welcome', SAMPLE_ADDED_AT);
  await a.add('Tides', 5);
  await b.add('Welcome, older', SAMPLE_ADDED_AT);
  for (const one of [a, b, a]) await one.sync();
  assert.deepEqual(await a.titles(), ['Tides', 'Welcome']);
  assert.deepEqual(await b.titles(), ['Tides', 'Welcome, older']);
  assert.deepEqual(cloud.names(false), ['Aklat', 'Tides - Ada Finch.epub']);
});
