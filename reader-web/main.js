// The reader page for books whose text adapts to the screen: EPUB, MOBI, AZW3 and FB2.
import { makeBook } from 'foliate-js/view.js'
import { collapse, compare } from 'foliate-js/epubcfi.js'
import { Overlayer } from 'foliate-js/overlayer.js'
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
import { createSearch, findInDocument, readText } from './search.js'
import { spanOf } from './span.js'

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
let bookmarks = [] // positions
let highlights = new Map() // position → { position, color, note }
let foundAt = null // position of the search result being shown
const search = createSearch(send)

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

// Book pages have their own, very wide, column coordinates.
const onScreen = (doc, x, y) => {
    const frame = doc?.defaultView?.frameElement?.getBoundingClientRect()
    return { x: ((frame?.left ?? 0) + x) / innerWidth, y: ((frame?.top ?? 0) + y) / innerHeight }
}

const isSelecting = doc => !!doc && !(doc.getSelection()?.isCollapsed ?? true)
let endsSelection = false // the current touch started while text was selected
let touchedHighlight = false

const spanOfRange = range => spanOf(range.getClientRects(),
    range.startContainer.ownerDocument.defaultView?.frameElement?.getBoundingClientRect())

let reportSelected = null // reports the text that is selected now
let settleTimer
// The app's bar sits beside the text, so it's away while the text moves.
const onScroll = () => {
    if (!reportSelected) return
    if (!settleTimer) send({ type: 'selected', selection: null })
    clearTimeout(settleTimer)
    settleTimer = setTimeout(() => {
        settleTimer = null
        reportSelected?.()
    }, 200)
}

const reportTap = (e, doc) => {
    if (e.defaultPrevented || e.target.closest?.('a[href]')) return
    if (touchedHighlight || endsSelection || isSelecting(doc)) return
    send({ type: 'tap', ...onScreen(doc, e.clientX, e.clientY) })
}

const watchPage = (doc, index) => {
    doc.addEventListener('pointerdown', () => { endsSelection = isSelecting(doc) }, true)
    doc.addEventListener('click', e => {
        touchedHighlight = false
        // Lets foliate find out first whether a highlight was touched.
        setTimeout(() => reportTap(e, doc))
    })
    if (view.isFixedLayout) return // foliate can't draw highlights there
    let timer
    const report = () => {
        const text = isSelecting(doc) ? doc.getSelection().toString().trim() : ''
        if (!text) {
            if (reportSelected !== report) return
            reportSelected = null
            return send({ type: 'selected', selection: null })
        }
        reportSelected = report
        if (settleTimer) return // It's sent once the page stands still.
        const range = doc.getSelection().getRangeAt(0)
        send({ type: 'selected', selection: {
            position: view.getCFI(index, range),
            text,
            chapter: view.getProgressOf(index, range).tocItem?.id ?? null,
            ...spanOfRange(range),
        } })
    }
    doc.addEventListener('selectionchange', () => {
        clearTimeout(timer)
        timer = setTimeout(report, 200)
    })
}

// Highlights, bookmarks and the search result being shown

const isHere = position => {
    const here = view?.lastLocation?.cfi
    if (!here) return false
    const start = collapse(position)
    const order = compare(start, collapse(here))
    return order === 0 || (order > 0 && compare(start, collapse(here, true)) < 0)
}

// Measured per piece of text: foliate leaves out headings next to paragraphs.
const boxesOf = range => {
    const root = range.commonAncestorContainer
    const doc = root.ownerDocument
    const nodes = []
    if (root.nodeType === Node.TEXT_NODE) nodes.push(root)
    else {
        const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        while (walker.nextNode())
            if (walker.currentNode.data.trim() && range.intersectsNode(walker.currentNode)) nodes.push(walker.currentNode)
    }
    return nodes.flatMap(node => {
        const part = doc.createRange()
        part.selectNodeContents(node)
        if (node === range.startContainer) part.setStart(node, range.startOffset)
        if (node === range.endContainer) part.setEnd(node, range.endOffset)
        return Array.from(part.getClientRects())
    })
}
const onDraw = ({ detail: { draw, annotation: { found, color, note }, range } }) => draw(() => {
    const boxes = boxesOf(range)
    if (found) return Overlayer.outline(boxes, { color: style.link, width: 2, padding: 1 })
    const mark = Overlayer.highlight(boxes, { color })
    if (!note) return mark
    // A line below the text shows that there's a note.
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    group.append(mark, Overlayer.underline(boxes, { color }))
    return group
})
const draw = (position, options) => view.addAnnotation({ value: position, ...options }).catch(console.warn)
const erase = position => view.deleteAnnotation({ value: position }).catch(console.warn)
const drawAll = () => {
    for (const [position, highlight] of highlights) draw(position, highlight)
    if (foundAt) draw(foundAt, { found: true })
}
const clearFound = async () => {
    if (!foundAt) return
    const position = foundAt
    foundAt = null
    await erase(position)
    if (highlights.has(position)) draw(position, highlights.get(position))
}
const reportBookmarks = () => send({ type: 'bookmarksHere', positions: bookmarks.filter(isHere) })

const setMarks = marks => {
    bookmarks = marks.bookmarks
    const next = new Map(marks.highlights.map(highlight => [highlight.position, highlight]))
    if (view) for (const position of highlights.keys()) if (!next.has(position)) erase(position)
    highlights = next
    if (!view) return
    drawAll()
    reportBookmarks()
}

const findIn = query => async index => {
    const section = view.book.sections[index]
    if (!section.createDocument) return { hasText: false, found: [] }
    const { hasText, found } = findInDocument(await section.createDocument(), query)
    return { hasText, found: found.map(({ range, shown }) => ({
        position: view.getCFI(index, range),
        shown: { ...shown, chapter: view.getProgressOf(index, range).tocItem?.id ?? null, page: null },
    })) }
}
const showHit = async ({ index }) => {
    const hit = search.hit(index)
    if (!hit) return
    await clearFound()
    await view.goTo(hit.position)
    foundAt = hit.position
    draw(foundAt, { found: true })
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
    const { cfi, fraction, tocItem, range } = detail
    send({
        type: 'relocated',
        cfi,
        fraction: Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0,
        ...chapterPage(),
        chapter: tocItem?.id ?? null, // ids follow the flattened order of `toc`
        bookmark: collapse(cfi),
        text: range ? readText(range.cloneContents()).text.replace(/\s+/g, ' ').trim().slice(0, 160) || null : null,
    })
    reportBookmarks()
    if (foundAt && !isHere(foundAt)) clearFound()
}

const open = async command => {
    view?.close()
    view?.remove()
    search.stop()
    foundAt = null
    view = document.createElement('foliate-view')
    document.body.append(view)
    view.addEventListener('relocate', onRelocate)
    view.addEventListener('load', ({ detail: { doc, index } }) => watchPage(doc, index))
    view.addEventListener('create-overlay', drawAll)
    view.addEventListener('draw-annotation', onDraw)
    view.addEventListener('show-annotation', ({ detail: { value, range } }) => {
        if (!highlights.has(value) || endsSelection) return
        touchedHighlight = true
        send({ type: 'highlightTapped', position: value, ...spanOfRange(range) })
    })
    view.addEventListener('external-link', e => {
        e.preventDefault()
        send({ type: 'externalLink', href: e.detail.href })
    })
    await view.open(await makeBook(new BookFile(command)))
    toc = flattenToc(view.book.toc)
    const { renderer } = view
    // Sent once a chapter is laid out, before the reader moves to the right page in it.
    renderer.addEventListener('create-overlayer', ({ detail: { doc } }) => fitMedia(doc))
    renderer.addEventListener('scroll', onScroll)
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
    setMarks,
    deselect: () => view?.deselect(),
    search: ({ id, query }) => search.start(id, view.book.sections.length, findIn(query)),
    showHit,
})
