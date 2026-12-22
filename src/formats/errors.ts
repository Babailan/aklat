/** An import problem with a message that can be shown to the reader as is. */
export class ImportError extends Error {}

export const drmError = () => new ImportError('This book is protected (DRM) and can’t be opened.');
export const damagedError = () => new ImportError('This file is damaged and can’t be opened.');
