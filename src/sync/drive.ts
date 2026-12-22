// The few parts of Google Drive's API that Aklat needs.
// https://developers.google.com/workspace/drive/api/reference/rest/v3

export type DriveFile = { id: string; name: string; md5Checksum?: string; appProperties?: Record<string, string> };

export type Transport = {
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<Response>;
  /** Sends a file from the app's storage, without loading it into memory. */
  upload: (path: string, url: string, headers: Record<string, string>, onProgress?: (part: number) => void) =>
    Promise<{ status: number; body: string }>;
  /** Saves a download in the app's storage. Rejects unless it's complete. */
  download: (url: string, path: string, headers: Record<string, string>, onProgress?: (part: number) => void) =>
    Promise<void>;
};
export type Auth = {
  token: () => Promise<string>;
  /** Called when Google no longer accepts a token. */
  forget: (token: string) => Promise<void>;
};

export type DriveProblem = 'full' | 'signIn' | 'missing' | 'busy' | 'other';
export class DriveError extends Error {
  constructor(readonly problem: DriveProblem, message: string) {
    super(message);
  }
}

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const FIELDS = 'id,name,md5Checksum,appProperties';

function problemOf(status: number, body: string): DriveError {
  const reason = /"reason":\s*"(\w+)"/.exec(body)?.[1] ?? '';
  const message = `Drive answered ${status} ${reason}`;
  if (reason === 'storageQuotaExceeded') return new DriveError('full', message);
  if (status === 401 || reason === 'insufficientPermissions') return new DriveError('signIn', message);
  if (status === 404) return new DriveError('missing', message);
  if (status === 429 || status >= 500 || /rateLimitExceeded/i.test(reason)) return new DriveError('busy', message);
  return new DriveError('other', message);
}

export function createDrive({ fetch, upload, download }: Transport, auth: Auth) {
  const headersFor = async () => ({ Authorization: `Bearer ${await auth.token()}` });

  /** Runs a request, once more with a new token if Google refused this one. */
  async function withToken<T extends { status: number }>(
    send: (headers: { Authorization: string }) => Promise<T>,
  ): Promise<T> {
    const headers = await headersFor();
    const response = await send(headers);
    if (response.status !== 401) return response;
    await auth.forget(headers.Authorization.slice('Bearer '.length));
    return send(await headersFor());
  }

  async function request(url: string, method = 'GET', body?: string, type = 'application/json') {
    const response = await withToken((headers) =>
      fetch(url, { method, headers: body == null ? headers : { ...headers, 'Content-Type': type }, body }));
    if (!response.ok) throw problemOf(response.status, await response.text());
    return response;
  }

  async function list(query: Record<string, string>): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let page: string | undefined;
    do {
      const params = new URLSearchParams({
        ...query, fields: `nextPageToken,files(${FIELDS})`, pageSize: '1000', ...(page && { pageToken: page }),
      });
      const result = await (await request(`${API}?${params}`)).json() as { files: DriveFile[]; nextPageToken?: string };
      files.push(...result.files);
      page = result.nextPageToken;
    } while (page);
    return files.sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  const send = async (path: string, metadata: object, onProgress?: (part: number) => void) => {
    const started = await request(`${UPLOAD}?uploadType=resumable&fields=${FIELDS}`, 'POST', JSON.stringify(metadata));
    const address = started.headers.get('Location');
    if (!address) throw new DriveError('other', 'Drive gave no upload address');
    // The address itself allows the upload, so it needs no token.
    const { status, body } = await upload(path, address, {}, onProgress);
    if (status < 200 || status > 299) throw problemOf(status, body);
    return JSON.parse(body) as DriveFile;
  };

  return {
    /** Everything in the hidden folder that only Aklat can see. */
    listState: () => list({ spaces: 'appDataFolder' }),

    /** The book files Aklat put in the user's Drive, by book id. */
    async listBooks(): Promise<Map<string, DriveFile>> {
      const files = await list({ spaces: 'drive', q: `trashed = false and mimeType != '${FOLDER}'` });
      const books = new Map<string, DriveFile>();
      for (const file of files) {
        const id = file.appProperties?.aklatBook;
        if (id && !books.has(id)) books.set(id, file);
      }
      return books;
    },

    /** The folder the books go in, made when it's needed. */
    async folder(): Promise<string> {
      const [found] = await list({
        spaces: 'drive',
        q: `trashed = false and mimeType = '${FOLDER}' and appProperties has { key='aklatFolder' and value='books' }`,
      });
      if (found) return found.id;
      const made = await request(`${API}?fields=${FIELDS}`, 'POST', JSON.stringify({
        name: 'Aklat', mimeType: FOLDER, appProperties: { aklatFolder: 'books' },
      }));
      return ((await made.json()) as DriveFile).id;
    },

    readText: async (id: string) => (await request(`${API}/${id}?alt=media`)).text(),

    /** Replaces a hidden document, or makes it. */
    async writeText(name: string, text: string, existing?: string): Promise<DriveFile> {
      const id = existing ?? ((await (await request(`${API}?fields=${FIELDS}`, 'POST', JSON.stringify({
        name, parents: ['appDataFolder'],
      }))).json()) as DriveFile).id;
      return (await request(`${UPLOAD}/${id}?uploadType=media&fields=${FIELDS}`, 'PATCH', text)).json() as Promise<DriveFile>;
    },

    uploadHidden: (path: string, name: string) => send(path, { name, parents: ['appDataFolder'] }),

    uploadBook: (path: string, bookId: string, name: string, folder: string, onProgress?: (part: number) => void) =>
      send(path, { name, parents: [folder], appProperties: { aklatBook: bookId } }, onProgress),

    async download(id: string, path: string, onProgress?: (part: number) => void) {
      await download(`${API}/${id}?alt=media`, path, await headersFor(), onProgress);
    },

    /** Moved to the bin, where Google keeps it for 30 days. */
    async trash(id: string) {
      await request(`${API}/${id}`, 'PATCH', JSON.stringify({ trashed: true }));
    },

    /** For hidden files, which have no bin. */
    async remove(id: string) {
      await request(`${API}/${id}`, 'DELETE');
    },
  };
}

export type Drive = ReturnType<typeof createDrive>;
