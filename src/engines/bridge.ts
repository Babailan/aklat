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
  | { type: 'setStyle'; style: PageStyle };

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
