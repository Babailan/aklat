import { toBase64 } from '../data/base64';
import type { ByteSource } from '../formats/source';
import type { ReaderCommand, ReaderEvent } from './bridge';

type Request = Extract<ReaderEvent, { type: 'read' | 'resource' }>;

/** Sends the reader page the part of the book, or the app file, that it asked for. */
export async function answer(request: Request, book: ByteSource, send: (command: ReaderCommand) => void) {
  const { id } = request;
  try {
    if (request.type === 'read') {
      return send({ type: 'chunk', id, data: toBase64(book.read(request.offset, request.length)) });
    }
    // Three megabytes that only some PDFs need, so loaded on demand.
    const { pdfResources } = await import('./generated/pdf-resources');
    const data = pdfResources[request.name];
    if (!data) throw new Error(`Unknown resource ${request.name}`);
    send({ type: 'chunk', id, data });
  } catch (error) {
    send({ type: 'chunk', id, error: String(error) });
  }
}
