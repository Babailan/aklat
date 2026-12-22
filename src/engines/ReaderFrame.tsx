import { useImperativeHandle, useRef, useState } from 'react';
import { WebView } from 'react-native-webview';

import { hasFixedPages } from '../formats/detect';
import { encodeCommand, parseEvent } from './bridge';
import { pagesHtml } from './generated/pages-html';
import { readerHtml } from './generated/reader-html';
import type { ReaderFrameProps } from './ReaderFrame.types';

// Never loaded from the network: it only gives the inline page a normal origin,
// which it needs to show the book's pages.
const ORIGIN = 'https://reader.aklat.invalid/';
const READER = { html: readerHtml, baseUrl: ORIGIN };
const PAGES = { html: pagesHtml, baseUrl: ORIGIN };

export function ReaderFrame({ ref, format, background, onEvent }: ReaderFrameProps) {
  const webView = useRef<WebView<object>>(null);
  // If the system kills the page to free memory, load it again. It then reports
  // `ready` and the reader screen reopens the book at the last position.
  const [generation, setGeneration] = useState(0);
  const restart = () => setGeneration((n) => n + 1);

  useImperativeHandle(ref, () => ({
    send: (command) =>
      webView.current?.injectJavaScript(`window.aklatReceive(${encodeCommand(command)}); true;`),
  }));

  return (
    <WebView<object>
      key={generation}
      ref={webView}
      source={hasFixedPages(format) ? PAGES : READER}
      style={{ flex: 1, backgroundColor: background }}
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={({ url }) =>
        url === ORIGIN || url.startsWith('blob:') || url.startsWith('about:')
      }
      onMessage={({ nativeEvent }) => {
        const event = parseEvent(nativeEvent.data);
        if (event) onEvent(event);
      }}
      onContentProcessDidTerminate={restart}
      onRenderProcessGone={restart}
      allowFileAccess={false}
      setSupportMultipleWindows={false}
      textZoom={100}
      bounces={false}
      overScrollMode="never"
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      contentInsetAdjustmentBehavior="never"
      // Must be a list: Android crashes on a plain string.
      dataDetectorTypes={['none']}
      // Aklat shows its own bar for selected text.
      menuItems={[]}
    />
  );
}
