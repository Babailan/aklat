// The reader page for books whose text adapts to the screen: EPUB, MOBI, AZW3 and FB2.
import { makeBook } from 'foliate-js/view.js'
import literata from '@fontsource-variable/literata/files/literata-latin-wght-normal.woff2'
import literataI from '@fontsource-variable/literata/files/literata-latin-wght-italic.woff2'
import literataX from '@fontsource-variable/literata/files/literata-latin-ext-wght-normal.woff2'
import lora from '@fontsource-variable/lora/files/lora-latin-wght-normal.woff2'
import loraI from '@fontsource-variable/lora/files/lora-latin-wght-italic.woff2'
import loraX from '@fontsource-variable/lora/files/lora-latin-ext-wght-normal.woff2'
import merri from '@fontsource-variable/merriweather/files/merriweather-latin-wght-normal.woff2'
import merriI from '@fontsource-variable/merriweather/files/merriweather-latin-wght-italic.woff2'
import merriX from '@fontsource-variable/merriweather/files/merriweather-latin-ext-wght-normal.woff2'
import geist from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2'
import geistI from '@fontsource-variable/geist/files/geist-latin-wght-italic.woff2'
import geistX from '@fontsource-variable/geist/files/geist-latin-ext-wght-normal.woff2'

import { BookFile, listen, makeCover, send } from './bridge.js'

const LATIN_EXT = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+1EF2-1EFF'
const FONTS = {
    literata: { family: 'Aklat Literata', files: [literata, literataI, literataX], fallback: 'serif' },
    lora: { family: 'Aklat Lora', files: [lora, loraI, loraX], fallback: 'serif' },
    merriweather: { family: 'Aklat Merriweather', files: [merri, merriI, merriX], fallback: 'serif' },
    geist: { family: 'Aklat Geist', files: [geist, geistI, geistX], fallback: 'sans-serif' },
}

let view
let style
let toc = []

const flattenToc = (items, depth = 0) => (items ?? []).flatMap(item => [
    { label: (item.label ?? '').trim(), href: item.href ?? null, depth },
    ...flattenToc(item.subitems, depth + 1),
])

const fontCSS = key => {
    const font = FONTS[key]
    if (!font) return ''
    const [normal, italic, ext] = font.files
    const face = (src, style, extra = '') => `@font-face { font-family: "${font.family}"; font-style: ${style};
        font-weight: 200 900; src: url("${src}") format("woff2"); ${extra} }`
    return face(ext, 'normal', `unicode-range: ${LATIN_EXT};`) + face(normal, 'normal') + face(italic, 'italic')
        + `body, body *:not(pre, code, kbd, samp, pre *, code *) {
            font-family: "${font.family}", ${font.fallback} !important; }`
}

const bookCSS = s => `
    ${fontCSS(s.font)}
    html {
        --theme-bg-color: ${s.background};
        color-scheme: ${s.dark ? 'dark' : 'light'};
        background: ${s.background} !important;
        color: ${s.text} !important;
        font-size: ${s.fontSize}px !important;
        -webkit-text-size-adjust: 100%;
    }
    body {
        background: transparent !important;
        color: inherit !important;
        font-size: 1rem !important;
        -webkit-touch-callout: none;
    }
    p, li, blockquote, dd {
        line-height: ${s.lineHeight} !important;
        hyphens: auto;
        overflow-wrap: break-word;
    }
    pre { white-space: pre-wrap !important; }
    ${s.publisherColors ? '' : `
        body *:not(svg, svg *) { color: inherit !important; background-color: transparent !important; }
        body a:any-link, body a:any-link * { color: ${s.link} !important; }`}
`

// foliate limits pictures to the width of their container, which isn't enough: an
// indented paragraph or a container wider than the page still pushes them onto the
// next page. This measures each picture and pulls it back inside its own page.
const fitted = new WeakSet()
const important = (el, styles) => {
    for (const [key, value] of Object.entries(styles)) el.style.setProperty(key, value, 'important')
}
const fitMedia = doc => {
    const win = doc?.defaultView
    if (!win || !doc.body) return
    const css = el => win.getComputedStyle(el)
    if (css(doc.body).writingMode.startsWith('vertical')) return
    const root = doc.documentElement
    const { paddingLeft, paddingRight, columnWidth, columnGap } = css(root)
    const inset = parseFloat(paddingLeft) || 0
    const paged = columnWidth !== 'auto'
    const width = paged ? parseFloat(columnWidth) : root.clientWidth - inset - (parseFloat(paddingRight) || 0)
    const gap = paged ? parseFloat(columnGap) || 0 : 0
    if (!(width > 0)) return

    // The picture's own page, and whether it sticks out of it.
    const place = el => {
        const { left, right } = el.getBoundingClientRect()
        const start = root.getBoundingClientRect().left + inset
        const page = paged ? Math.floor(((left + right) / 2 - start + gap / 2) / (width + gap)) : 0
        const from = start + page * (width + gap)
        return { left, end: from + width, out: left < from - 1 || right > from + width + 1 }
    }

    for (const el of doc.body.querySelectorAll('img, svg, video')) {
        if (el.parentElement.closest('svg')) continue
        if (fitted.has(el)) important(el, { 'max-width': '100%' })
        let block = el.parentElement
        while (block !== doc.body && css(block).display === 'inline') block = block.parentElement
        if (!block.textContent.trim()) important(block, { 'text-indent': '0' })
        if (!place(el).out) continue

        fitted.add(el)
        for (let box = el.parentElement; box && box !== doc.body; box = box.parentElement) {
            if (parseFloat(css(box).width) > width + 1)
                important(box, { 'min-width': '0', 'max-width': '100%', 'box-sizing': 'border-box' })
            for (const side of ['margin-left', 'margin-right'])
                if (parseFloat(css(box).getPropertyValue(side)) < 0) important(box, { [side]: '0' })
        }
        important(el, { 'min-width': '0', 'max-width': `${width}px`, 'margin-left': '0', 'margin-right': '0' })
        const { left, end, out } = place(el)
        if (out && end - left > 0) important(el, { 'max-width': `${Math.min(width, end - left)}px` })
    }
}
const fitCurrent = () => {
    for (const { doc } of view?.renderer?.getContents?.() ?? []) fitMedia(doc)
}

const applyStyle = next => {
    style = next
    document.documentElement.style.background = next.background
    if (!view?.renderer) return
    view.renderer.setAttribute('flow', next.flow)
    view.renderer.setStyles?.(bookCSS(next))
    fitCurrent()
}

// Taps in a book page arrive in the page's own, very wide, column coordinates.
const reportTap = (e, doc) => {
    if (e.defaultPrevented || e.target.closest?.('a[href]')) return
    const selection = doc?.getSelection()
    if (selection && !selection.isCollapsed) return
    const frame = doc?.defaultView?.frameElement?.getBoundingClientRect()
    const x = (frame?.left ?? 0) + e.clientX
    const y = (frame?.top ?? 0) + e.clientY
    send({ type: 'tap', x: x / innerWidth, y: y / innerHeight })
}

// Screens in the current chapter at the current text size.
const chapterPage = () => {
    const { page, pages, scrolled } = view.renderer
    // Paged layout keeps a blank screen on either side of the chapter.
    const [current, total] = scrolled ? [page + 1, pages] : [page, pages - 2]
    const count = Math.max(1, total || 1)
    return { page: Math.min(count, Math.max(1, current || 1)), pages: count }
}

const onRelocate = ({ detail }) => {
    const { cfi, fraction, tocItem } = detail
    send({
        type: 'relocated',
        cfi,
        fraction: Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0,
        ...chapterPage(),
        chapter: tocItem?.id ?? null, // ids follow the flattened order of `toc`
    })
}

const open = async command => {
    view?.close()
    view?.remove()
    view = document.createElement('foliate-view')
    document.body.append(view)
    view.addEventListener('relocate', onRelocate)
    view.addEventListener('load', ({ detail: { doc } }) =>
        doc.addEventListener('click', e => reportTap(e, doc)))
    view.addEventListener('external-link', e => {
        e.preventDefault()
        send({ type: 'externalLink', href: e.detail.href })
    })
    await view.open(await makeBook(new BookFile(command)))
    toc = flattenToc(view.book.toc)
    const { renderer } = view
    // Sent once a chapter is laid out, before the reader moves to the right page in it.
    renderer.addEventListener('create-overlayer', ({ detail: { doc } }) => fitMedia(doc))
    renderer.setAttribute('margin', '44px')
    renderer.setAttribute('gap', '8%')
    renderer.setAttribute('max-inline-size', '680px')
    renderer.setAttribute('animated', '')
    applyStyle(command.style)
    send({ type: 'opened', toc, rtl: view.book.dir === 'rtl' })
    await view.init({ lastLocation: command.cfi ?? null })
}

// Titles and names can be plain text, one text per language, or an object with a name.
const plain = value => {
    if (Array.isArray(value)) return value.map(plain).filter(Boolean).join(', ') || null
    if (value && typeof value === 'object') return plain(value.name ?? Object.values(value)[0])
    return typeof value === 'string' ? value.trim() || null : null
}

const inspect = async command => {
    const book = await makeBook(new BookFile(command))
    const { title, author, language } = book.metadata ?? {}
    const cover = await makeCover(await Promise.resolve(book.getCover?.()).catch(console.warn))
    send({
        type: 'details', title: plain(title), author: plain(author),
        language: plain(Array.isArray(language) ? language[0] : language), cover,
    })
}

document.addEventListener('click', e => reportTap(e, null))
// The renderer lays the page out again first.
window.addEventListener('resize', () => setTimeout(fitCurrent, 100))
listen({
    open,
    inspect,
    left: () => view?.goLeft(),
    right: () => view?.goRight(),
    goTo: ({ target }) => view?.goTo(target),
    goToFraction: ({ fraction }) => view?.goToFraction(fraction),
    setStyle: ({ style }) => applyStyle(style),
})
