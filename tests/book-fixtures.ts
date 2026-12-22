import { strToU8, zipSync, type Zippable } from 'fflate';

const join = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/** A PDF with text in a standard font, a table of contents and links. */
export function makePdf({ pages = 12, title = 'Harbour Charts' } = {}): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body); // returns the object's number
  const list = Array.from({ length: pages }, (_, i) => i);
  const pageId = (i: number) => 4 + i * 2;
  const outlineId = 4 + pages * 2;
  add(`<< /Type /Catalog /Pages 2 0 R /Outlines ${outlineId} 0 R >>`);
  add(`<< /Type /Pages /Count ${pages} /Kids [${list.map((i) => `${pageId(i)} 0 R`).join(' ')}] >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (const i of list) {
    const lines = Array.from({ length: 24 }, (_, n) => `(Line ${n + 1}: the boats knocked gently against the quay.) Tj T*`);
    const text = `BT /F1 28 Tf 60 760 Td (Page ${i + 1}) Tj /F1 14 Tf 24 TL T* T* (Go to page 5   Open the website) Tj T* ${lines.join(' ')} ET`;
    const links = `[<< /Type /Annot /Subtype /Link /Rect [55 705 145 725] /Dest [${pageId(4)} 0 R /Fit] >>
      << /Type /Annot /Subtype /Link /Rect [150 705 270 725] /A << /S /URI /URI (https://example.com/) >> >>]`;
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >>
      /Contents ${pageId(i) + 1} 0 R /Annots ${pages > 4 ? links : '[]'} >>`);
    add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  }
  const chapters = list.filter((i) => i % 4 === 0);
  add(`<< /Type /Outlines /Count ${chapters.length} /First ${outlineId + 1} 0 R /Last ${outlineId + chapters.length} 0 R >>`);
  chapters.forEach((page, n) =>
    add(`<< /Title (Part ${n + 1}) /Parent ${outlineId} 0 R /Dest [${pageId(page)} 0 R /Fit]
      ${n ? `/Prev ${outlineId + n} 0 R` : ''} ${n < chapters.length - 1 ? `/Next ${outlineId + n + 2} 0 R` : ''} >>`));
  add(`<< /Title (${title}) /Author (Ada Finch) >>`);

  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer << /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return strToU8(out, true);
}

/** `pictures` in reading order; stored under names that sort wrongly as plain text. */
export function makeComic(pictures: Uint8Array[], { manga = false, extension = 'png' } = {}): Uint8Array {
  const files: Zippable = {
    'ComicInfo.xml': strToU8(`<?xml version="1.0"?><ComicInfo><Title>First Light</Title><Series>Lighthouse</Series>
      <Number>3</Number><Writer>Bo Reed</Writer>${manga ? '<Manga>YesAndRightToLeft</Manga>' : ''}</ComicInfo>`),
    '__MACOSX/Lighthouse/._page 1.png': strToU8('junk'),
  };
  pictures.forEach((picture, i) => (files[`Lighthouse/page ${i + 1}.${extension}`] = [picture, { level: 0 }]));
  return zipSync(files);
}

/** In the Cyrillic encoding that many FB2 files still use. */
export function makeFb2({ encoding = 'windows-1251', cover = '' } = {}): Uint8Array {
  const chapter = (n: number) => `<section><title><p>Глава ${n}</p></title>
    ${`<p>Утро было ясное, и лодки тихо стучали о причал, пока город просыпался.</p>`.repeat(20)}</section>`;
  const xml = `<?xml version="1.0" encoding="${encoding}"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
<description><title-info><genre>prose</genre><author><first-name>Анна</first-name><last-name>Морская</last-name></author>
<book-title>Гавань</book-title>${cover ? '<coverpage><image l:href="#cover.png"/></coverpage>' : ''}<lang>ru</lang></title-info></description>
<body>${[1, 2, 3, 4].map(chapter).join('')}</body>
${cover ? `<binary id="cover.png" content-type="image/png">${cover}</binary>` : ''}</FictionBook>`;
  if (encoding === 'utf-8') return strToU8(xml);
  return Uint8Array.from(xml, (char) => {
    const code = char.charCodeAt(0);
    return code >= 0x410 && code <= 0x44f ? code - 0x410 + 0xc0 : code;
  });
}

/** An uncompressed MOBI 6 file. */
export function makeMobi({ title = 'Tides', encrypted = false, cover = null as Uint8Array | null } = {}): Uint8Array {
  const chapter = (n: number) => `<h1>Chapter ${n}</h1>${'<p>The tide turned before the light did, and nobody on the quay remarked on it.</p>'.repeat(30)}<mbp:pagebreak/>`;
  const text = strToU8(`<html><head></head><body>${[1, 2, 3].map(chapter).join('')}</body></html>`);
  const records: Uint8Array[] = [];
  for (let at = 0; at < text.length; at += 4096) records.push(text.subarray(at, at + 4096));
  const textRecords = records.length;
  if (cover) records.push(cover);

  const u32 = (...values: number[]) => {
    const bytes = new Uint8Array(values.length * 4);
    values.forEach((value, i) => new DataView(bytes.buffer).setUint32(i * 4, value));
    return bytes;
  };
  const exthRecord = (type: number, data: Uint8Array) => join([u32(type, data.length + 8), data]);
  const exthRecords = [exthRecord(100, strToU8('Ada Finch')), exthRecord(503, strToU8(title))];
  if (cover) exthRecords.push(exthRecord(201, u32(0)));
  const exthBody = join(exthRecords);
  const exthSize = 12 + exthBody.length;
  const exth = join([strToU8('EXTH'), u32(exthSize, exthRecords.length), exthBody, new Uint8Array((4 - (exthSize % 4)) % 4)]);

  const HEADER = 232;
  const name = strToU8(title);
  const header = new Uint8Array(16 + HEADER);
  const view = new DataView(header.buffer);
  view.setUint16(0, 1); // no compression
  view.setUint32(4, text.length);
  view.setUint16(8, textRecords);
  view.setUint16(10, 4096);
  view.setUint16(12, encrypted ? 2 : 0);
  header.set(strToU8('MOBI'), 16);
  view.setUint32(20, HEADER);
  view.setUint32(24, 2);
  view.setUint32(28, 65001); // UTF-8
  view.setUint32(32, 1);
  view.setUint32(36, 6); // version
  for (let at = 40; at < 80; at += 4) view.setUint32(at, 0xffffffff);
  view.setUint32(80, textRecords + 1); // first record that isn't text
  view.setUint32(84, 16 + HEADER + exth.length);
  view.setUint32(88, name.length);
  view.setUint32(92, 9); // English
  view.setUint32(108, textRecords + 1); // first picture
  view.setUint32(128, 0x40); // has EXTH
  view.setUint32(244, 0xffffffff); // no table of contents
  records.unshift(join([header, exth, name, new Uint8Array(4)]));

  const pdb = new Uint8Array(78 + records.length * 8 + 2);
  const pdbView = new DataView(pdb.buffer);
  pdb.set(strToU8(title.slice(0, 31)));
  pdb.set(strToU8('BOOKMOBI'), 60);
  pdbView.setUint16(76, records.length);
  let offset = pdb.length;
  records.forEach((record, i) => {
    pdbView.setUint32(78 + i * 8, offset);
    pdbView.setUint32(82 + i * 8, i);
    offset += record.length;
  });
  return join([pdb, ...records]);
}
