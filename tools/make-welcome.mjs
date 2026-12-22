// Makes the sample book that a new library starts with: node tools/make-welcome.mjs
// The cover is assets/books/welcome-cover.png.
import { readFileSync, writeFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';

const folder = new URL('../assets/books/', import.meta.url);

const chapters = [
  ['Welcome', `
    <p><em>Aklat</em> is the Filipino word for <em>book</em>. This one is here to show you around, and to give you something to read before you add books of your own.</p>
    <p>Swipe left, or tap the right edge of the screen, to turn the page. Swipe right, or tap the left edge, to go back.</p>
    <p>Tap the middle of the page to show the controls. Tap it again to hide them.</p>
    <p>You can leave whenever you like. Aklat keeps your place in every book.</p>`],
  ['Make it yours', `
    <p>Tap the middle of the page and choose <strong>Display</strong>. There you can change:</p>
    <ul>
      <li>the theme: Dark, Black, Sepia or Light</li>
      <li>the font and the size of the text</li>
      <li>the space between lines</li>
      <li>whether you turn pages or scroll</li>
    </ul>
    <p><strong>Contents</strong> lists the chapters, so you can jump straight to one. The slider moves you through the whole book.</p>
    <h2>Keep what matters</h2>
    <ul>
      <li><strong>Look up a word:</strong> hold your finger on it, then tap <strong>Define</strong>. The English dictionary works offline.</li>
      <li><strong>Highlight:</strong> hold your finger on a word, then pick a color or write a note.</li>
      <li><strong>Bookmark:</strong> tap the middle of the page, then the bookmark at the top.</li>
      <li><strong>Search:</strong> tap the magnifying glass next to it.</li>
    </ul>
    <p>You’ll find everything you marked under <strong>Notes</strong>.</p>`],
  ['Add your own books', `
    <p>In the library, tap <strong>Import</strong> and pick one file or several. You can also open or share a book from another app and choose Aklat.</p>
    <p>Aklat reads these files:</p>
    <ul>
      <li><strong>Books:</strong> EPUB, MOBI, AZW3 and FB2</li>
      <li><strong>Documents:</strong> PDF</li>
      <li><strong>Comics:</strong> CBZ</li>
    </ul>
    <p>In PDFs and comics, pinch or double-tap to zoom.</p>
    <p>Books protected with DRM, such as most of those bought for a Kindle, can’t be opened.</p>
    <p>Hold your finger on a cover in the library to mark the book as finished or to remove it. That works for this one too.</p>`],
  ['The Crow and the Pitcher', `
    <p class="note">A fable of Aesop, retold</p>
    <p>It had not rained for weeks, and the crow had flown all morning over dry streams and cracked fields. By noon it could think of nothing but water.</p>
    <p>At the edge of a garden stood a tall clay pitcher. The crow landed on the rim and looked in. There was water, but only a little, far down at the bottom. It pushed its head inside as far as it would go. Its beak met nothing but cool air.</p>
    <p>It tried to tip the pitcher over. The pitcher was heavy and did not move.</p>
    <p>The crow sat down in the dust, tired and cross. Then it noticed the path, which was covered in small stones.</p>
    <p>It picked one up and dropped it into the pitcher. <em>Plink.</em> It dropped in another, and another. For a long time nothing seemed to change, and the sun was hot. But when the crow looked in again, the water was a finger’s width higher.</p>
    <p>So it went on, stone after stone, until the water stood just below the rim. Then the crow drank, slowly, for as long as it liked.</p>
    <p class="moral">Little by little does the trick.</p>`],
  ['The North Wind and the Sun', `
    <p class="note">A fable of Aesop, retold</p>
    <p>The North Wind and the Sun were quarrelling about which of them was stronger. Neither would give way, until they saw a traveller coming along the road, wrapped in a thick cloak.</p>
    <p>“Let us settle it,” said the Sun. “Whoever can make that traveller take off the cloak is the stronger. You may go first.”</p>
    <p>The North Wind drew a breath and blew. Leaves flew, and the trees bent low. The traveller shivered and held the cloak close. The Wind blew harder, until the road was white with dust. But the colder it grew, the tighter the traveller pulled the cloak, and at last the Wind had no breath left.</p>
    <p>Then the Sun came out from behind a cloud and simply shone. The air grew mild. The traveller looked up, and loosened the cloak. The Sun shone a little warmer. The traveller walked on a few steps, smiled, took off the cloak, and sat down in the shade of a tree to rest.</p>
    <p class="moral">Kindness often wins where force fails.</p>
    <p class="end">Now it’s your turn. Go back to the library and add a book you love.</p>`],
];

const page = (title, body) => strToU8(`<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en">
<head><title>${title}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>${body}</body></html>`);
const each = (make) => chapters.map(([title], i) => make(i + 1, title)).join('\n');

const files = {
  mimetype: [strToU8('application/epub+zip'), { level: 0 }],
  'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>
<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
  'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">aklat-welcome</dc:identifier><dc:title>Welcome to Aklat</dc:title>
<dc:creator>Aklat</dc:creator><dc:language>en</dc:language>
<meta property="dcterms:modified">2026-12-22T00:00:00Z</meta></metadata>
<manifest><item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="style" href="style.css" media-type="text/css"/>
${each((n) => `<item id="c${n}" href="c${n}.xhtml" media-type="application/xhtml+xml"/>`)}</manifest>
<spine>${each((n) => `<itemref idref="c${n}"/>`)}</spine></package>`),
  'OEBPS/nav.xhtml': page('Contents', `<nav epub:type="toc"><ol>
${each((n, title) => `<li><a href="c${n}.xhtml">${title}</a></li>`)}</ol></nav>`),
  'OEBPS/style.css': strToU8(`h1 { font-size: 1.5em; margin: 0 0 1em }
li { margin: 0.4em 0 }
.note, .moral { font-style: italic }
.note { opacity: 0.7 }
.moral, .end { margin-top: 1.5em; text-align: center }`),
  'OEBPS/cover.png': [new Uint8Array(readFileSync(new URL('welcome-cover.png', folder))), { level: 0 }],
};
chapters.forEach(([title, body], i) => {
  files[`OEBPS/c${i + 1}.xhtml`] = page(title, `<h1>${title}</h1>${body}`);
});
// A fixed date, so making it again gives the same file.
writeFileSync(new URL('welcome.epub', folder), zipSync(files, { mtime: new Date(2026, 11, 22) }));
