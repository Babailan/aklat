# Aklat

A mobile app for reading your own ebooks, built with React Native and Expo. See [ARCHITECTURE.md](ARCHITECTURE.md) for the design.

| Library | Highlights and notes | Dictionary | Display |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/library.png" width="200" alt="The library, with book covers and reading progress"> | <img src="docs/screenshots/reader.png" width="200" alt="A page of a book with highlighted text"> | <img src="docs/screenshots/dictionary.png" width="200" alt="The dictionary entry for a word in the book"> | <img src="docs/screenshots/display.png" width="200" alt="Options for text size, theme, font and layout"> |

## Install it (Android)

Download the `.apk` from the [latest release](https://github.com/Babailan/aklat/releases/latest) and open it on your phone. Android asks you to allow installs from your browser or file manager the first time. Needs Android 7 or newer. There is no iPhone version yet.

## What it does

- **Formats:** EPUB, PDF, MOBI, AZW3, FB2 and CBZ comics. Books with DRM or a password can't be opened.
- **Library:** covers, progress, filters, sorting, search, your own collections, and a storage page. A new library starts with a short sample book.
- **Reader:** page or scroll layout, contents, themes, fonts, text size, and zoom for PDFs and comics. Your place is saved in every book.
- **Marks and search:** bookmarks in every format, highlights and notes wherever text can be selected (not in comics or scanned PDFs), and search inside a book.
- **Dictionary:** hold a word and tap Define, also in PDFs that are not scans. English, works offline. Anything it does not have can be searched in your browser.
- **Google Drive:** sign in from Settings to keep your books, place and notes in your own Drive and read on with another phone. Needs a standalone build.
- **From other apps:** open or share a book into Aklat. Expo Go can't receive files, so this needs a standalone build.

## Run it

```
npm install
npx expo start
```

Install **Expo Go** (for SDK 58) on your phone, connect it to the same Wi-Fi, and scan the QR code.

`npm run web` opens a browser preview for development. It keeps books in memory, so they are gone after a reload.

## Check it

```
npm run typecheck
npm run lint
npm test
npx tsx tests/make-sample.ts   # writes sample books to tests/out
```

## Where things are

| Folder | What it holds |
|---|---|
| `src/app` | Screens (Expo Router) |
| `src/ui` | Shared components and the theme |
| `src/services` | Importing, library, settings, saving positions |
| `src/formats` | Reading book files' details |
| `src/data` | Database and file storage |
| `src/sync` | Google sign-in and syncing with Drive |
| `src/engines` | The reader frame and its messages |
| `reader-web` | The two pages inside the reader: text books (foliate-js), and PDFs and comics (PDF.js) |

`tools/make-welcome.mjs` makes the sample book in `assets/books`. `tools/make-dictionary.mjs` makes the dictionary on `npm install`; it needs Node 22.13 or newer.

After changing `reader-web`, run `npm run build:reader`. It also runs on `npm install`.

## Android emulator (Windows)

With the Android SDK in `%USERPROFILE%\Android` and a virtual phone named `Aklat_Phone`, start the phone in PowerShell:

```powershell
& "$HOME\Android\emulator\emulator.exe" -avd Aklat_Phone -memory 2560
```

Once it has started, open Aklat on it from this folder:

```powershell
$env:ANDROID_HOME = "$HOME\Android"; npm start -- --android
```

To add a book, drag an `.epub` onto the phone's window. It lands in Downloads, where Import can pick it.

## Standalone Android app (Windows)

Runs without Expo Go or a PC. It needs JDK 21 and the Android SDK with NDK 27.1.12297006.

Android's C++ build breaks on long Windows paths, so build from a copy in a short folder, `%USERPROFILE%\bh`:

```powershell
robocopy . "$HOME\bh" /E /XD .git .expo
cd "$HOME\bh"
npx expo prebuild --platform android --no-install
cd android
$env:ANDROID_HOME = "$HOME\Android"; $env:NODE_ENV = "production"
.\gradlew.bat app:assembleRelease -I ..\tools\windows-short-paths.init.gradle "-PreactNativeArchitectures=armeabi-v7a,arm64-v8a,x86_64"
```

The app is `android\app\build\outputs\apk\release\app-release.apk`. It is signed with a test key, which is fine for trying it out.

For a release, raise `version` and `android.versionCode` in `app.json` before building, then sign the result with the release key. The key is kept outside this repository. `apksigner` is in the SDK's `build-tools` folder and asks for the password:

```powershell
apksigner sign --ks <path to the key> --ks-key-alias aklat --out Aklat-<version>.apk app-release.apk
```

Every release must use the same key, or phones refuse the update. Google sign-in works only for keys whose SHA-1 has an Android OAuth client in the Google project.

## Credits

The licenses of everything inside the app are in Settings → Licenses. `tools/make-licenses.mjs` collects them on `npm install`.

- The dictionary is made from **WordNet 3.1**, Copyright 2011 by Princeton University. [License](https://wordnet.princeton.edu/license-and-commercial-use). The license text is also inside the dictionary file.
