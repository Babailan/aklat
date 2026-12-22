// The reader page for books with fixed pages: PDFs and comics.
import { BookFile, listen, makeCover, send } from './bridge.js'
import { openComic } from './comic.js'
import { openPdf } from './pdf.js'
import { Viewer } from './viewer.js'

let viewer
let toc = []

const load = command => (command.name.endsWith('.pdf') ? openPdf : openComic)(new BookFile(command))

// The last entry that starts on this page or before it.
const chapterAt = index => {
    let found = null
    toc.forEach(({ href }, i) => {
        if (href && Number(href.slice(5)) <= index) found = i
    })
    return found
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
        viewer = new Viewer(book, ({ cfi, fraction, index }) => send({
            type: 'relocated', cfi, fraction, page: index + 1, pages: book.count, chapter: chapterAt(index),
        }))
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
    goTo: ({ target }) => viewer?.goTo(Number(target.slice(5))),
    goToFraction: ({ fraction }) => viewer?.goToFraction(fraction),
    setStyle: ({ style }) => applyStyle(style),
})
