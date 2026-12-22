// The reader page for books with fixed pages: PDFs and comics.
import { BookFile, listen, makeCover, send } from './bridge.js'
import { openComic } from './comic.js'
import { openPdf } from './pdf.js'
import { createSearch } from './search.js'
import { Viewer } from './viewer.js'

let viewer
let source
let toc = []
let shown = null // the page number, from 0
let bookmarks = []
const search = createSearch(send)

const load = command => (command.name.endsWith('.pdf') ? openPdf : openComic)(new BookFile(command))

// The last entry that starts on this page or before it.
const chapterAt = index => {
    let found = null
    toc.forEach(({ href }, i) => {
        if (href && Number(href.slice(5)) <= index) found = i
    })
    return found
}

const reportBookmarks = () => {
    if (shown != null) send({ type: 'bookmarksHere', positions: bookmarks.filter(position => position === `page:${shown}`) })
}

const applyStyle = style => {
    document.documentElement.style.background = style.background
    document.documentElement.style.color = style.text
    viewer?.setFlow(style.flow)
}

listen({
    async open(command) {
        applyStyle(command.style)
        const book = await load(command)
        source = book
        viewer = new Viewer(book, ({ cfi, fraction, index }) => {
            shown = index
            send({
                type: 'relocated', cfi, fraction, page: index + 1, pages: book.count, chapter: chapterAt(index),
                bookmark: `page:${index}`, text: null,
            })
            reportBookmarks()
        }, selection => {
            if (!selection) return send({ type: 'selected', selection: null })
            const { index, ...rest } = selection
            send({ type: 'selected', selection: { ...rest, chapter: chapterAt(index) } })
        })
        toc = typeof book.toc === 'function' ? await book.toc() : book.toc
        send({ type: 'opened', toc, rtl: book.rtl })
        await viewer.open(command.cfi, command.style.flow)
    },
    async inspect(command) {
        const book = await load(command)
        const cover = await makeCover(await book.cover().catch(console.warn))
        send({ type: 'details', ...book.details, cover })
    },
    left: () => viewer?.rtl ? viewer.next() : viewer?.previous(),
    right: () => viewer?.rtl ? viewer.previous() : viewer?.next(),
    goTo: ({ target }) => viewer?.goToPlace(target),
    goToFraction: ({ fraction }) => viewer?.goToFraction(fraction),
    setStyle: ({ style }) => applyStyle(style),
    setMarks(marks) {
        bookmarks = marks.bookmarks
        viewer?.setHighlights(marks.highlights)
        reportBookmarks()
    },
    deselect: () => viewer?.deselect(),
    search: ({ id, query }) => search.start(id, source.count, async index => {
        const { hasText, found } = await source.find?.(index, query) ?? { hasText: false, found: [] }
        return { hasText, found: found.map(({ shown, boxes }) => ({
            index, boxes, shown: { ...shown, chapter: chapterAt(index), page: index + 1 },
        })) }
    }),
    showHit({ index }) {
        const hit = search.hit(index)
        if (hit) viewer.show(hit.index, hit.boxes)
    },
})
