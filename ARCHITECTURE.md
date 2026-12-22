# Aklat (Mobile Ebook Reader) — Architecture (v0.9, milestone 4 built)

A mobile app for **Android and iOS**, built with **React Native + Expo**, where you import publications (EPUB first, then PDF, MOBI/AZW3, FB2, CBZ comics) into a personal library and read them with saved progress, bookmarks and highlights.

---

## 1. Goals and non-goals

**Goals (v1)**
- Import books from the phone's files (one or many at once), and from **"Open with…" / Share** in other apps (Files, Drive, email, downloads).
- Library: cover grid, title, author, progress, sort and search.
- Reader: page-turn and scroll modes, tap zones and swipes, table of contents, themes (light/sepia/dark/follow system), font size and family, margins, line height.
- Remember the reading position per book, including after the app is killed.
- Bookmarks, highlights and notes.
- **Optional Google sign-in with Google Drive sync** (like Google Play Books): imported books are backed up to the user's own Drive, and reading progress, bookmarks, highlights and notes follow them to any phone.
- Works fully offline and without an account; sync catches up when back online.

**Non-goals (v1)**
- DRM-protected books (Kindle/Adobe DRM).
- Our own server, accounts other than Google, a book store.
- Editing books.

---

## 2. Stack

| Concern | Choice | Notes |
|---|---|---|
| Framework | **Expo (React Native) + TypeScript** | One codebase for Android and iOS. |
| Routing | **Expo Router** | File-based screens in `src/app/`. |
| Builds | **EAS Build** + **development build** (`expo-dev-client`) | Some native modules below aren't in Expo Go, so we use a dev build. **EAS builds iOS in the cloud, so no Mac is needed.** |
| Reflowable rendering (EPUB, MOBI, AZW3, FB2) | **foliate-js** inside **`react-native-webview`** | These formats are HTML/CSS, so a web engine renders them correctly. foliate-js (MIT) handles parsing, pagination, TOC, CFI locations and search. |
| Fixed pages (PDF, CBZ) | **PDF.js** and our own page viewer, inside `react-native-webview` | PDF.js is needed anyway to read a PDF's title and draw its cover. Using it for reading too means one viewer with the same gestures for PDFs and comics, on both platforms and in Expo Go, and no extra native library. |
| Database | **`expo-sqlite`** + **Drizzle ORM** | Typed schema and queries through the async `sqlite-proxy` driver. Drizzle's own Expo driver is synchronous and would block the screen. The repository tells the library when something changes. |
| Files | **`expo-file-system`** | Books copied into the app's private document folder. |
| Picking files | **`expo-document-picker`** | Multi-select. |
| Open with / Share | `android.intentFilters` and iOS `CFBundleDocumentTypes` in `app.json`, plus **`expo-sharing`** for Android's Share | Both reach `src/app/+native-intent.ts`, which passes the files to the import. iOS lists registered apps in its share sheet, so Expo's experimental iOS share extension isn't used. One book opens in the reader; several stay in the library. |
| Zip and metadata | **fflate** (pure JS) | Reads only the few entries needed (OPF, cover), so it's fast even on the JS thread. |
| UI state | React state and hooks | Enough so far; add a store only if state has to be shared widely. |
| Covers | **`expo-image`** | Shows the book's own cover, or a drawn one with the title. |
| Reading comfort | `expo-keep-awake`, `expo-brightness`, `expo-status-bar`, `expo-navigation-bar`, `expo-screen-orientation`, `react-native-gesture-handler` | Immersive mode, screen-on, orientation lock, gestures. |
| Google sign-in | **`@react-native-google-signin/google-signin`** (config plugin) | Native Google account picker on Android and iOS; refreshes access tokens. Needs the dev build. |
| Google Drive | **Drive REST API v3** called with `fetch` | No heavy SDK. Resumable uploads for big files. |
| Background sync | **`expo-background-task`** + **`@react-native-community/netinfo`** | Periodic sync; respects "Only on Wi-Fi". |
| Tests | Node's test runner for import and storage; Maestro later for end-to-end flows | |

---

## 3. High-level architecture

```mermaid
flowchart TB
    subgraph UI["Screens (Expo Router + React)"]
        LIB[Library]
        RDR[Reader]
        SET[Settings]
        ANN[Annotations sheet]
    end

    subgraph SVC["Services / hooks"]
        IMP[ImportService]
        LR[LibraryRepo]
        RC[useReader controller]
        AR[AnnotationRepo]
        PR[PreferencesRepo]
    end

    subgraph ENG["Reader engines"]
        F{EngineFactory}
        WVE[Text page<br/>foliate-js]
        PDFE[Pages page<br/>PDF.js + comic viewer]
    end

    subgraph FMT["Formats"]
        DET[FormatDetector]
        META[Metadata extractors]
    end

    subgraph DATA["Data"]
        DB[(expo-sqlite + Drizzle)]
        FS[(App document folder<br/>books/ covers/ reader/)]
    end

    OS[[Document picker /<br/>Open with / Share]]
    WEB[[reader-web<br/>two HTML bundles]]

    OS --> IMP
    LIB --> LR
    LIB --> IMP
    RDR --> RC
    ANN --> AR
    SET --> PR

    IMP --> DET --> META
    IMP --> FS
    IMP --> DB

    RC --> F
    F --> WVE
    F --> PDFE
    WVE <-->|postMessage bridge| WEB
    PDFE <-->|postMessage bridge| WEB
    RC --> DB
    LR --> DB
    AR --> DB
    PR --> DB
    WVE --> FS
```

**Dependency rule:** screens → hooks/services → (engines, formats, data). Screens never touch SQLite or parse files directly.

The app is really **two projects in one repo**:
1. **The Expo app** (React Native).
2. **`reader-web/`** — two small web pages with the same message API: `main.js` for books whose text adapts to the screen, and `pages.js` for PDFs and comics. esbuild turns each into one HTML string that is compiled into the app.

---

## 4. Core modules

### 4.1 Reader engines — one interface, two implementations

```ts
interface ReaderEngine {
  open(book: Book, at?: Location): Promise<void>;
  next(): void;
  prev(): void;
  goTo(loc: Location): void;
  applyStyle(style: ReaderStyle): void;     // theme, font, size, margins, line height
  setLayout(layout: 'paginated' | 'scrolled'): void;
  search(query: string): AsyncIterable<SearchHit>;
  addAnnotation(a: Annotation): void;
  on(handler: (e: ReaderEvent) => void): () => void; // relocated, toc, selection, tap, error
}
```

Each engine is a React component plus a ref handle that implements this interface. The Reader screen picks one through `EngineFactory` based on the book's format and otherwise only knows `ReaderEngine`.

### 4.2 WebViewEngine and the bridge

**Loading the reader page and the book**
1. The reader page is one HTML string inside the app. The WebView shows it under a made-up address, so it has a normal origin on both Android and iOS and no file access at all.
2. The page asks only for the parts of the book it needs, in 256 KB blocks. The app reads them from `documentDirectory/books/` and sends them as base64.
3. The page keeps the latest 12 MB, so a book of any size can be opened.

**Message protocol:** typed in `src/engines/bridge.ts`; every message carries `v: 1`.
- App → page: `open`, `inspect`, `chunk`, `left`, `right`, `goTo`, `goToFraction`, `setStyle`, `setMarks`, `deselect`, `search`, `showHit`.
- Page → app: `ready`, `read`, `resource`, `details`, `opened`, `relocated`, `tap`, `externalLink`, `bookmarksHere`, `selected`, `highlightTapped`, `searched`, `error`.

**Safety:** foliate-js's frames allow scripts, because of a WebKit bug, so its sandbox alone doesn't stop a book's own code. The page therefore has a content security policy that allows only its own script (by hash) and no network. Books' pages inherit it. All other navigation is blocked, and outside links ask before opening the browser.

### 4.3 PDFs and comics
`reader-web/viewer.js` shows any source of fixed pages: one at a time with its neighbours ready, or scrolled in one column where only pages near the screen are drawn. It handles swipes, pinch and double-tap zoom, and right-to-left manga.

- **PDF:** PDF.js parses in a worker and draws at the zoom level shown, up to 12 megapixels a page. Links and the table of contents work. Files that only some PDFs need (fonts, character maps, decoders for scans) are sent on request, 3 MB in all.
- **CBZ:** pictures in natural order (page 2 before page 10). Title, author and reading direction come from `ComicInfo.xml` when present.
- **Not supported:** PDFs with a password.

### 4.4 Format detection and metadata

**FormatDetector** reads the first bytes:
- ZIP (`PK\x03\x04`) with `mimetype` = `application/epub+zip` → EPUB
- ZIP with an `.fb2` file → zipped FB2
- ZIP containing mostly images → CBZ. Only the list of files at the end of the zip is read.
- `%PDF` → PDF
- `BOOKMOBI` at byte 60 → MOBI / AZW3. Its first record says whether it is protected.
- XML root `<FictionBook>` → FB2

**Metadata extractors**
- EPUB: fflate unzips only `META-INF/container.xml`, the OPF, and the cover image → title, authors, language, series, cover.
- All other formats: a **hidden reader page** opens the file and returns its title, author, language and a cover 600 pixels wide. That way there is one parser per format.

### 4.5 Import pipeline

```mermaid
sequenceDiagram
    participant U as User / other app
    participant I as ImportService
    participant F as App storage
    participant M as Metadata extractor
    participant D as SQLite

    U->>I: picked files or "Open with"
    loop each file (queued, one at a time)
        I->>F: copy to books/incoming.tmp
        I->>F: get MD5 of file (expo-file-system)
        I->>D: book with same hash?
        alt duplicate
            I->>F: delete temp copy
            I-->>U: "Already in your library"
        else new
            I->>M: detect format, extract metadata + cover
            I->>F: rename to books/{id}.{ext}, save covers/{id}.jpg
            I->>D: insert Book
            I-->>U: progress / done
        end
    end
```

- Files are **copied** into app storage, because links to files in other apps don't stay valid.
- **MD5 from `expo-file-system`** is computed natively, so big files don't block the JS thread. It's used only to spot duplicates.
- Each file succeeds or fails on its own, with a clear message.
- A new library gets the sample book `assets/books/welcome.epub` through the same importer, once. Removing it is final.
- The copy is made natively, so an import never holds a big file in memory. Only EPUBs are read whole.

### 4.6 Reader screen (mobile specifics)

- **Gestures:** tap left/right edge = previous/next page, tap center = show/hide toolbars, swipe to turn, long-press to select text, pinch to zoom (PDF/comics).
- **Immersive mode:** status bar and Android navigation bar hidden while reading; safe areas respected (`react-native-safe-area-context`).
- **Keep screen awake** while reading; optional brightness slider.
- **Orientation:** follows the device, optional lock.
- **Lifecycle:** save position on each page turn (debounced ~1 s) and immediately on `AppState` → `background`.
- **Bottom sheets** (`@gorhom/bottom-sheet`) for TOC, font/theme, bookmarks and highlights.

- **Selected text:** Android's own menu is turned off (`menuItems={[]}`) and Aklat shows its bar: define, note, copy, remove and the highlight colors.

### 4.7 Location model

```ts
type Location =
  | { kind: 'cfi'; cfi: string }     // EPUB, MOBI, AZW3, FB2 (foliate-js)
  | { kind: 'page'; page: number };  // PDF, CBZ; stored as `page:12:0.5` with the offset in scroll mode
// each saved position also stores `fraction` (0–1) for progress bars and sorting
```

Highlights store a CFI that covers the text plus the text itself, so they stay correct when the font size changes. Bookmarks store where the page starts and its first words. `src/data/position.ts` sorts both by their place in the book.

The app owns the marks and sends the whole list to the reader page, which draws them and says which bookmarks are on the page being shown.

**Highlights work wherever text can be selected:** text books, and PDFs with real text. A PDF page is drawn as a picture, so invisible text lies on top of it. A highlight there is saved as `page:12:0.5:340-352`: the page, the height on it, and the part of its text. Scanned pages and comics have bookmarks only.

**Search** (`reader-web/search.js`) goes through the book part by part and sends results as it finds them, 500 at most. It ignores capitals, accents, line breaks and curly quotes. For PDFs it uses the text inside the file, so scanned pages can't be searched.

**Dictionary:** English, offline. `tools/make-dictionary.mjs` turns WordNet 3.1 (npm `wordnet-db`) and our own list of small words (`tools/small-words.mjs`) into `assets/dictionary/english.db`, a 17 MB SQLite file made on `npm install` and not kept in Git. The first lookup copies it to the phone. `src/services/wordForms.ts` leads "went" to go and "children" to child. Works wherever text can be selected. Text that is not in it can be searched on the web in the phone's browser; the text leaves the phone only when the reader taps that.

### 4.8 Google sign-in and Drive sync

Works like Google Play Books' "upload your own books": everything lives in the **user's own Google Drive**, so there is **no server of ours** to run or pay for.

**Sign-in**
- Optional. "Continue with Google" on the welcome screen, or later from Settings. "Use without an account" keeps everything local; signing in later uploads the existing library.
- OAuth scopes (the minimum):
  - `drive.file`: the app can only see and change files **it created**. The rest of the user's Drive is invisible to it.
  - `drive.appdata`: a hidden app-only folder for sync data.
  - `openid email profile`: show the account in Settings.
  - Google classes `drive.file` and `drive.appdata` as non-sensitive scopes, so a costly security assessment shouldn't be needed. Publishing still needs a configured OAuth consent screen and Google's app verification (to confirm before release).
- Setup: a Google Cloud project with the Drive API enabled; OAuth client IDs for Android (package name + SHA-1 of the signing key, including EAS's key), iOS, and a Web client ID.
- Tokens are handled by the sign-in library and kept in the OS keystore; never stored in SQLite or logged.

**What goes where in Drive**

| Data | Location | Visible to user? |
|---|---|---|
| Book files (`.epub`, `.pdf`, …) | `My Drive/Aklat/Books/` | Yes — they can see, share or download them from Drive |
| Library index (book id, hash, Drive file id, metadata, collections) | `appDataFolder/library.json` | No |
| Per-book state (progress, bookmarks, highlights, notes) | `appDataFolder/books/{bookId}.json` | No |
| Preferences (theme, font, …) | `appDataFolder/prefs.json` | No |

Per-book state files keep conflicts small: two phones reading different books never touch the same file.

**Sync engine** — local SQLite stays the source of truth; Drive is a mirror.

```mermaid
sequenceDiagram
    participant App as App (SQLite + outbox)
    participant S as SyncService
    participant G as Google Drive

    App->>S: change (import, page turn, highlight…) → outbox row
    Note over S: runs on start, on resume, 10 s after changes,<br/>periodically in background, and on "Sync now"
    S->>G: push: upload new book files (resumable), write changed state JSON
    S->>G: pull: changes.list(since pageToken)
    G-->>S: changed files
    S->>S: merge into SQLite
    S-->>App: UI updates (live queries)
```

- **Outbox:** every local change adds a row to `sync_outbox`, so nothing is lost offline or if the app is killed.
- **Pull:** the Drive Changes API (`changes.list` + a saved page token) returns only files that changed since last sync — cheap to poll.
- **Merge rules:**
  - Progress: newest `updated_at` wins. If another device is further ahead, show "You were on page 87 on another device — jump there?" (like Play Books).
  - Annotations: merged by id (union). Deletes are tombstones (`deleted_at`) so they spread to other devices instead of coming back.
  - Library/collections/preferences: last write wins per item.
- **Same book on two phones** is recognised by its file hash, so it's never uploaded twice.
- **Cloud-only books:** books in Drive but not on this phone show a cloud badge and download when opened. "Remove download" frees space but keeps the Drive copy; "Delete from library and Drive" moves the Drive file to trash.
- **Settings:** back up books on/off, sync progress & highlights on/off, only on Wi-Fi, Drive space used, "Sync now", sign out (keeps local books).
- **Limits:** files count against the user's Google storage (15 GB free); show a clear error when Drive is full.

---

## 5. Data model (SQLite via Drizzle)

```
books        id, hash (unique), format, title, authors (JSON), language, publisher,
             description, series, series_index, file_path (null if cloud-only),
             file_size, cover_path, added_at, last_opened_at,
             drive_file_id, updated_at, deleted_at
progress     book_id (PK), location (JSON), fraction, updated_at, device_id
annotations  id, book_id, type (bookmark|highlight), position, text, note, color,
             chapter, created_at, updated_at, deleted_at (with sync)
collections  id, name, updated_at, deleted_at
collection_books  collection_id, book_id
preferences  key (PK), value (JSON), updated_at
sync_outbox  id, entity (book|progress|annotation|collection|pref), entity_id,
             op (upsert|delete|upload_file), created_at, attempts
sync_state   key (PK), value     -- drive page token, last sync time, account id
```

Indexes: `books.hash`, `books.title`, `books.last_opened_at`, `annotations.book_id`.
Migrations are a hand-written, append-only list in `src/data/schema.ts`, run at startup. So far there are `books`, `progress`, `annotations`, `collections`, `collection_books` and `preferences`; the other tables and columns come with their milestones. `books.id` is the file's MD5, so there is no separate hash column.

---

## 6. Project structure

```
aklat/
  src/
    app/                     Screens: _layout, index (Library), storage, reader/[id]; +native-intent (files from other apps)
    ui/                      Theme, sheets, slider, book cover
    services/                importer, ImportProvider, incoming, useLibrary, shelf (sorting and searching the library), removeBook, dictionary, wordForms, useAnnotations, usePositionSaver, useReaderSettings
    formats/                 detect.ts, epub.ts, source.ts
    data/                    schema.ts, repository.ts, position.ts, status.ts, db.ts, dictionary.ts, files.ts
    engines/                 bridge.ts, ReaderFrame.tsx, BookInspector.tsx, answer.ts, generated/ (built reader pages)
  reader-web/                main.js (foliate-js), pages.js, viewer.js, pdf.js, comic.js, search.js, bridge.js, build.mjs
  tests/
```

Files ending in `.web.ts(x)` only serve the browser preview used in development. Later milestones add `auth/` and `sync/` (see 4.8).

---

## 7. Security and robustness

- The reader page has no file or network access; other navigation is blocked; book scripts don't run (see 4.2).
- ZIP limits on uncompressed size and number of entries (zip-bomb protection).
- Large PDFs and comics rendered page by page, not loaded fully into memory.
- DRM-protected files detected and reported as unsupported.
- Storage screen shows each book's size and lets you delete books.
- Google access is limited to `drive.file` + `drive.appdata`: the app can never read the user's other Drive files. Tokens live in the OS keystore only.

---

## 8. Milestones

1. **M1 — EPUB reader core (runs in Expo Go) — built, tested on the Android emulator:** Expo project, reader-web bundle with foliate-js, document picker import of EPUB, library grid with covers, reader with page turns, TOC, saved progress, themes and font size.
2. **M2 — Open with / Share** on Android and iOS — built. Tested on the Android emulator with a standalone build; the iOS side is configured but untested.
3. **M3 — More formats — built:** PDF, MOBI/AZW3, FB2 (also zipped) and CBZ. Tested on the Android emulator. AZW3 and iOS are untested.
4. **M4 — Annotations — built:** bookmarks in every format, highlights and notes in text books, search in text books and PDFs. Tested on the Android emulator; iOS is untested. PDFs with real text got selection, highlights and notes after it: `reader-web/pdf-text.js` lays invisible text from PDF.js over each page. Scans have no text to select. An offline English dictionary was added after it.
5. **M5 — Library polish — built:** sorting, search by title or author, collections (a book can be in several), and a storage page with each book's size. iOS is untested.
6. **M6 — Google sign-in + Drive sync:** sign-in, book backup to Drive, progress/annotation sync, cloud-only books, Settings sync section.
7. **M7 — Release:** Google OAuth consent screen + verification, EAS Build for Play Store and App Store, icons, splash screen.
8. **Later:** text-to-speech, dictionaries in other languages, OPDS catalogs.

Design: Figma prototype "Ebook Reader — Mobile Prototype" (dark, shadcn style) covers all screens above, including onboarding with Google sign-in and the Settings sync section.

---

## 9. Open decisions

- App name is **Aklat** (also the Drive folder name). Check for conflicts with other apps before a store release.
- App ID is `com.aklat.reader` for now. It can't change after the first store release.
- Should sign-in be offered at first launch (current design) or only from Settings?
