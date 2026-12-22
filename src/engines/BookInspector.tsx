import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import type { BookFormat } from '../formats/detect';
import type { ByteSource } from '../formats/source';
import { answer } from './answer';
import type { ReaderEvent } from './bridge';
import { ReaderFrame } from './ReaderFrame';
import type { ReaderFrameHandle } from './ReaderFrame.types';

const TIME_LIMIT = 45_000;

type Details = Extract<ReaderEvent, { type: 'details' }>;
export type Inspection = {
  source: ByteSource;
  format: BookFormat;
  onDone: (result: Details | 'password' | 'damaged' | 'timeout') => void;
};

/** An invisible reader page that reads one book's title, author and cover. */
export function BookInspector({ source, format, onDone }: Inspection) {
  const frame = useRef<ReaderFrameHandle>(null);

  useEffect(() => {
    const timer = setTimeout(() => onDone('timeout'), TIME_LIMIT);
    return () => clearTimeout(timer);
  }, [onDone]);

  const onEvent = (event: ReaderEvent) => {
    const send = frame.current?.send;
    if (!send) return;
    if (event.type === 'ready') send({ type: 'inspect', name: `book.${format}`, size: source.size });
    else if (event.type === 'read' || event.type === 'resource') void answer(event, source, send);
    else if (event.type === 'details') onDone(event);
    else if (event.type === 'error') onDone(event.reason);
  };

  return (
    <View style={styles.hidden} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <ReaderFrame ref={frame} format={format} background="#000000" onEvent={onEvent} />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0 },
});
