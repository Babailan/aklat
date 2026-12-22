/** A web search for text from a book. Opens in the phone's own browser, only when the reader asks. */
export const webSearchUrl = (text: string) =>
  `https://www.google.com/search?q=${encodeURIComponent(Array.from(text.replace(/\s+/g, ' ').trim()).slice(0, 200).join(''))}`;
