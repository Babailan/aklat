import { strToU8, zipSync, type Zippable } from 'fflate';

const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);

const paragraph =
  'It was a bright morning by the harbour, and the boats knocked gently against the quay while the town woke up behind them. ';

export type FixtureOptions = {
  title?: string;
  chapters?: number;
  epub2?: boolean;
  extra?: Record<string, string>;
  chapterExtra?: string;
};

/** Builds a small but real EPUB. */
export function makeEpub(options: FixtureOptions = {}): Uint8Array {
  const { title = 'Harbour &amp; Sea', chapters = 3, epub2 = false, extra = {}, chapterExtra = '' } = options;
  const numbers = Array.from({ length: chapters }, (_, i) => i + 1);
  const files: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
      <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
      <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
    'OEBPS/content.opf': strToU8(`<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="${epub2 ? '2.0' : '3.0'}" unique-identifier="id">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:identifier id="id">test-${title}</dc:identifier>
        <dc:title>${title}</dc:title><dc:creator>Ada Finch</dc:creator><dc:creator id="b">Bo Reed</dc:creator>
        <dc:language>en</dc:language>${epub2 ? '<meta name="cover" content="img1"/>' : ''}
      </metadata>
      <manifest>
        <item id="img1" href="images/front%20page.png" media-type="image/png"${epub2 ? '' : ' properties="cover-image"'}/>
        ${epub2 ? '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'
          : '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'}
        ${numbers.map((n) => `<item id="c${n}" href="text/c${n}.xhtml" media-type="application/xhtml+xml"/>`).join('')}
      </manifest>
      <spine${epub2 ? ' toc="ncx"' : ''}>${numbers.map((n) => `<itemref idref="c${n}"/>`).join('')}</spine></package>`),
    'OEBPS/images/front page.png': PNG,
  };
  if (epub2) {
    files['OEBPS/toc.ncx'] = strToU8(`<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>${numbers
      .map((n) => `<navPoint id="n${n}"><navLabel><text>Chapter ${n}</text></navLabel><content src="text/c${n}.xhtml"/></navPoint>`)
      .join('')}</navMap></ncx>`);
  } else {
    files['OEBPS/nav.xhtml'] = strToU8(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
      <head><title>nav</title></head><body><nav epub:type="toc"><ol>${numbers
        .map((n) => `<li><a href="text/c${n}.xhtml">Chapter ${n}</a></li>`).join('')}</ol></nav></body></html>`);
  }
  for (const n of numbers) {
    files[`OEBPS/text/c${n}.xhtml`] = strToU8(`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${n}</title>
      <style>body { color: navy; background: yellow } p { font-family: monospace }</style></head>
      <body><h2>Chapter ${n}</h2>${n === 1 ? chapterExtra : ''}
      ${Array.from({ length: 25 }, (_, i) => `<p id="p${i}">${n}.${i + 1} ${paragraph.repeat(3)}</p>`).join('\n')}</body></html>`);
  }
  for (const [name, content] of Object.entries(extra)) files[name] = strToU8(content);
  return zipSync(files);
}
