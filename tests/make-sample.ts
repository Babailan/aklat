// Writes sample books for trying the app by hand: npx tsx tests/make-sample.ts
import { mkdirSync, writeFileSync } from 'node:fs';

import { makeEpub } from './fixtures';

const probe = `<script>top.postMessage(JSON.stringify({v:1,type:"error",message:"BOOK SCRIPT RAN"}), "*"); parent.document.title = "pwned"</script>
  <img src="https://example.com/tracker.png" alt="" onerror="parent.document.title='pwned'"/>
  <p><a href="https://example.com/">An outside link</a> and <a href="c3.xhtml">a link to chapter 3</a>.</p>`;
mkdirSync('tests/out', { recursive: true });
writeFileSync('tests/out/harbour.epub', makeEpub({ chapters: 12, chapterExtra: probe }));
writeFileSync('tests/out/old-format.epub', makeEpub({ title: 'Old Format', epub2: true }));
