/** Read access to any part of a file, so big books never have to fit in memory. */
export type ByteSource = {
  size: number;
  /** Returns fewer bytes than asked for at the end of the file. */
  read(offset: number, length: number): Uint8Array;
};

export const sourceOf = (bytes: Uint8Array): ByteSource => ({
  size: bytes.length,
  read: (offset, length) => bytes.subarray(offset, offset + length),
});
