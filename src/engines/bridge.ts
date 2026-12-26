/** Messages between the app and its reader pages (reader-web/). */
export const BRIDGE_VERSION = 1;

export type FontKey = 'literata' | 'lora' | 'merriweather' | 'geist';

export type PageStyle = {
  background: string;
  text: string;
  link: string;
  dark: boolean;
  /** Keep the book's own colours instead of forcing the theme's. */
  publisherColors: boolean;
  font: FontKey;
  fontSize: number;
  lineHeight: number;
  flow: 'paginated' | 'scrolled';
};

export type TocItem = { label: string; href: string | null; depth: number };

export type ReaderCommand =
  | { type: 'open'; name: string; size: number; cfi: string | null; style: PageStyle }
  /** Asks for `details` without showing the book. */
  | { type: 'inspect'; name: string; size: number }
  /** Answers `read` and `resource`. */
  | { type: 'chunk'; id: number; data?: string; error?: string }
  | { type: 'left' }
  | { type: 'right' }
  | { type: 'goTo'; target: string }
  | { type: 'goToFraction'; fraction: number }
  | { type: 'setStyle'; style: PageStyle }
  /** Every bookmark and highlight in the book. Replaces the ones sent before. */
  | { type: 'setMarks'; bookmarks: string[]; highlights: PageHighlight[] }
  | { type: 'deselect' }
  /** Answered by `searched`, several times. A new search stops the last one. */
  | { type: 'search'; id: number; query: string }
  /** Goes to a result of the last search, counted from its first, and marks it. */
  | { type: 'showHit'; index: number };

/** `color` is a CSS colour; `note` tells whether there is one. */
export type PageHighlight = { position: string; color: string; note: boolean };

/** Where text is on the screen, from 0 at the top to 1. */
export type OnScreen = { top: number; bottom: number };

export type Selection = {
  /** An EPUB CFI, or `page:12:0.5:340-352` in PDFs: page, height, and the part of the page's text. */
  position: string;
  text: string;
  chapter: number | null;
} & OnScreen;

export type SearchHit = {
  before: string;
  match: string;
  after: string;
  chapter: number | null;
  /** Only in books with fixed pages. */
  page: number | null;
};

export type RelocatedEvent = {
  type: 'relocated';
  /** Where the book reopens: an EPUB CFI, or `page:12:0.5` for books with fixed pages. */
  cfi: string;
  /** Progress through the whole book, 0 to 1. */
  fraction: number;
  /** Starting at 1: the screen within the chapter, or the page of a book with fixed pages. */
  page: number;
  pages: number;
  /** Index into the `toc` sent with `opened`. */
  chapter: number | null;
  /** What to save as a bookmark for this page. */
  bookmark: string;
  /** The first words on the page. */
  text: string | null;
};

export type SearchedEvent = {
  type: 'searched';
  id: number;
  /** Those found since the last message. */
  hits: SearchHit[];
  /** 0 to 1. */
  progress: number;
  done: boolean;
  /** It stopped early because there were too many. */
  limited: boolean;
  /** False in books that are only pictures, such as scanned PDFs. */
  hasText: boolean;
};

export type ReaderEvent =
  | { type: 'ready' }
  | { type: 'read'; id: number; offset: number; length: number }
  /** Asks for a file from generated/pdf-resources.ts. */
  | { type: 'resource'; id: number; name: string }
  /** `cover` is a JPEG in base64. */
  | { type: 'details'; title: string | null; author: string | null; language: string | null; cover: string | null }
  | { type: 'opened'; toc: TocItem[]; rtl: boolean }
  | RelocatedEvent
  | { type: 'tap'; x: number; y: number }
  /** The bookmarks on the page being shown. */
  | { type: 'bookmarksHere'; positions: string[] }
  /** Null when nothing is selected, and while the selected text is moving. */
  | { type: 'selected'; selection: Selection | null }
  | ({ type: 'highlightTapped'; position: string } & OnScreen)
  | SearchedEvent
  | { type: 'externalLink'; href: string }
  | { type: 'error'; message: string; reason: 'password' | 'damaged' };

export function parseEvent(raw: string): ReaderEvent | null {
  try {
    const message = JSON.parse(raw);
    return message?.v === BRIDGE_VERSION && typeof message.type === 'string' ? message : null;
  } catch {
    return null;
  }
}

export const encodeCommand = (command: ReaderCommand) =>
  JSON.stringify({ v: BRIDGE_VERSION, ...command });
