// Development preview only: the same reader page in an iframe.
import { useEffect, useImperativeHandle, useRef } from 'react';

import { hasFixedPages } from '../formats/detect';
import { encodeCommand, parseEvent } from './bridge';
import { pagesHtml } from './generated/pages-html';
import { readerHtml } from './generated/reader-html';
import type { ReaderFrameProps } from './ReaderFrame.types';

export function ReaderFrame({ ref, format, background, onEvent }: ReaderFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
  });

  useImperativeHandle(ref, () => ({
    send: (command) => frame.current?.contentWindow?.postMessage(encodeCommand(command), '*'),
  }));

  useEffect(() => {
    const listen = (message: MessageEvent) => {
      if (message.source !== frame.current?.contentWindow) return;
      const event = parseEvent(message.data);
      if (event) handler.current(event);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  return <iframe ref={frame} title="Book" srcDoc={hasFixedPages(format) ? pagesHtml : readerHtml} style={{ flex: 1, border: 0, backgroundColor: background }} />;
}
