// Bundles each reader page into one HTML string the app hands to its WebView.
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { fixSwipes } from './foliate-swipes.mjs'

const root = new URL('../', import.meta.url)
const pdfjs = new URL('node_modules/pdfjs-dist/', root)
const out = new URL('src/engines/generated/', root)

const bundle = async (entry, plugins = []) => {
    const result = await build({
        entryPoints: [fileURLToPath(entry)],
        bundle: true,
        minify: true,
        write: false,
        format: 'iife',
        target: ['chrome100', 'safari16'],
        loader: { '.woff2': 'dataurl' },
        legalComments: 'none',
        logLevel: 'error',
        plugins,
    })
    return result.outputFiles[0].text
}

// PDF.js would rather use the phone's fonts for Helvetica, Times and Courier. Phones don't
// have them, and lookalikes have other widths, so it should always use the ones it ships.
const shippedFonts = {
    name: 'shipped-fonts',
    setup(build) {
        build.onLoad({ filter: /pdf\.worker\.mjs$/ }, async ({ path }) => {
            const code = await readFile(path, 'utf8')
            const check = 'if (this.options.useSystemFonts && name !== "Symbol" && name !== "ZapfDingbats")'
            if (code.split(check).length !== 2) throw new Error('PDF.js changed how it picks fonts')
            return { contents: code.replace(check, 'if (false)') }
        })
    },
}

const steadySwipes = {
    name: 'steady-swipes',
    setup(build) {
        build.onLoad({ filter: /paginator\.js$/ }, async ({ path }) =>
            ({ contents: fixSwipes(await readFile(path, 'utf8')), loader: 'js' }))
    },
}

// `import source from 'pdf-worker'` gives the worker's code as text.
const pdfWorker = {
    name: 'pdf-worker',
    setup(build) {
        build.onResolve({ filter: /^pdf-worker$/ }, () => ({ path: 'pdf-worker', namespace: 'worker' }))
        build.onLoad({ filter: /.*/, namespace: 'worker' }, async () => ({
            contents: await bundle(new URL('legacy/build/pdf.worker.mjs', pdfjs), [shippedFonts]), loader: 'text',
        }))
    },
}

// Books are untrusted. An EPUB's pages are blob: frames, which inherit this policy, so
// only the one script hashed here can run and nothing reaches the network.
const page = (js, { css, script = '', extra = [] }) => {
    // Keeps the bundle from ending its own script tag. Both only occur inside strings.
    js = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')
    const hash = createHash('sha256').update(js, 'utf8').digest('base64')
    const csp = [
        "default-src 'none'",
        `script-src 'sha256-${hash}' ${script}`.trim(),
        "style-src 'unsafe-inline' blob: data:",
        'img-src blob: data:',
        'font-src blob: data:',
        'media-src blob: data:',
        'connect-src blob: data:',
        "form-action 'none'",
        "base-uri 'none'",
        ...extra,
    ].join('; ')
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<title>Aklat reader</title>
<style>
html { background: #0C0C0E; }
html, body { margin: 0; height: 100%; overflow: hidden; -webkit-tap-highlight-color: transparent; }
${css}
</style>
</head>
<body><script>${js}</script></body>
</html>`
}

const [reader, pages] = await Promise.all([
    bundle(new URL('reader-web/main.js', root), [steadySwipes]),
    bundle(new URL('reader-web/pages.js', root), [pdfWorker]),
])
const readerHtml = page(reader, {
    css: 'foliate-view { display: block; width: 100%; height: 100%; }',
    extra: ['frame-src blob:'],
})
const pagesHtml = page(pages, {
    css: `#viewer { position: absolute; inset: 0; overflow: hidden; user-select: none; -webkit-user-select: none; }
#viewer.paginated { touch-action: none; }
#viewer.scrolled { overflow: auto; touch-action: pan-x pan-y; }
.page { display: flex; align-items: center; justify-content: center; font: 14px sans-serif; }
.page > * { display: block; width: 100%; height: 100%; -webkit-user-drag: none; }
.page > .marks { position: absolute; inset: 0; }
.marks > div { position: absolute; box-sizing: border-box; background: rgba(250, 204, 21, 0.4); border-radius: 2px; }
.highlight { position: absolute; inset: 0; opacity: 0.45; }
.highlight > div { position: absolute; box-sizing: border-box; background: var(--color); }
.highlight.noted > div { border-bottom: 2px solid #000; }
/* From PDF.js's own viewer. */
.page > .text { position: absolute; inset: 0 auto auto 0; overflow: clip; line-height: 1; text-align: initial;
    transform-origin: 0 0; text-size-adjust: none; -webkit-text-size-adjust: none;
    --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size)); }
.text[data-main-rotation="90"] { transform: rotate(90deg) translateY(-100%); }
.text[data-main-rotation="180"] { transform: rotate(180deg) translate(-100%, -100%); }
.text[data-main-rotation="270"] { transform: rotate(270deg) translateX(-100%); }
.text > :is(span, br) { position: absolute; z-index: 1; color: transparent; white-space: pre; transform-origin: 0 0;
    user-select: text; -webkit-user-select: text; }
.text > span { font-size: calc(var(--text-scale-factor) * var(--font-height, 0px));
    transform: rotate(var(--rotate, 0deg)) scaleX(var(--scale-x, 1)) scale(calc(1 / var(--min-font-size))); }
.text ::selection { background: rgba(37, 99, 235, 0.35); }
.text br::selection { background: transparent; }
.text > .end { position: absolute; inset: 100% 0 0; }
.text.selecting > .end { top: 0; }
.paginated .page { position: absolute; will-change: transform; }
.scrolled .page { position: relative; }
.scrolled .page + .page { margin-top: 8px; }`,
    // The worker starts from our own code; PDF.js decodes scanned pages with WebAssembly.
    script: "'wasm-unsafe-eval'",
    extra: ['worker-src blob:'],
})

// Files PDF.js asks for by name, only when a PDF needs them.
const resources = {}
for (const [folder, wanted] of [
    ['cmaps', /\.bcmap$/], ['standard_fonts', /\.(pfb|ttf)$/], ['wasm', /^(jbig2|openjpeg|qcms_bg)\.wasm$/],
]) {
    for (const name of await readdir(new URL(`${folder}/`, pdfjs)))
        if (wanted.test(name)) resources[name] = (await readFile(new URL(`${folder}/${name}`, pdfjs))).toString('base64')
}

await mkdir(out, { recursive: true })
const save = async (file, name, type, value) => {
    const text = JSON.stringify(value)
    await writeFile(new URL(file, out),
        `// Generated by reader-web/build.mjs. Do not edit.\nexport const ${name}: ${type} = ${text};\n`)
    console.log(`${file}: ${(text.length / 1024).toFixed(0)} KB`)
}
await save('reader-html.ts', 'readerHtml', 'string', readerHtml)
await save('pages-html.ts', 'pagesHtml', 'string', pagesHtml)
await save('pdf-resources.ts', 'pdfResources', 'Record<string, string>', resources)
