import type { Ref } from 'react';

import type { BookFormat } from '../formats/detect';
import type { ReaderCommand, ReaderEvent } from './bridge';

export type ReaderFrameHandle = { send(command: ReaderCommand): void };

export type ReaderFrameProps = {
  ref?: Ref<ReaderFrameHandle>;
  /** Decides which reader page is loaded. */
  format: BookFormat;
  background: string;
  onEvent: (event: ReaderEvent) => void;
};
