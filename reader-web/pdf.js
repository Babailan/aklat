// PDFs, drawn by PDF.js. The parsing runs in a worker so that the page stays smooth.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs'
import workerSource from 'pdf-worker'

import { loadResource } from './bridge.js'
import { layText, piecesOf } from './pdf-text.js'
import { findAll } from './search.js'

const RANGE = 256 * 1024

class Resources {
    fetch({ filename }) { return loadResource(filename) }
}

// Many programs write the name of the document file, or of nothing at all, as the title.
const isRealTitle = title => title && !/^(untitled|microsoft (word|powerpoint) - .*|.*\.(docx?|pptx?|pdf|indd|qxd|dvi|tex|rtf))$/i.test(title)
const text = value => typeof value === 'string' ? value.replace(/\0/g, '').trim() || null : null

export const openPdf = async file => {
    pdfjs.GlobalWorkerOptions.workerPort ??= new Worker(
        URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })))
    const range = new pdfjs.PDFDataRangeTransport(file.size, await file.slice(0, RANGE).bytes())
    range.requestDataRange = (begin, end) => file.slice(begin, end).bytes()
        .then(bytes => range.onDataRange(begin, bytes), e => { failed(e) })
    let failed = () => {}
    const pdf = await new Promise((resolve, reject) => {
        failed = reject
        pdfjs.getDocument({
            range,
            rangeChunkSize: RANGE,
            disableAutoFetch: true,
            disableStream: true,
            BinaryDataFactory: Resources,
            useWorkerFetch: false,
            // Only names: they tell PDF.js that these are available.
            cMapUrl: 'cmaps/', standardFontDataUrl: 'fonts/', wasmUrl: 'wasm/',
        }).promise.then(resolve, reject)
    })

    const pageOf = async dest => {
        try {
            const target = typeof dest === 'string' ? await pdf.getDestination(dest) : dest
            if (!target) return null
            return typeof target[0] === 'number' ? target[0] : await pdf.getPageIndex(target[0])
        } catch {
            return null // A broken link inside the document.
        }
    }
    const flatten = async (items, depth = 0) => (await Promise.all((items ?? []).map(async item => {
        const index = await pageOf(item.dest)
        return [
            { label: text(item.title) ?? '', href: index == null ? null : `page:${index}`, depth },
            ...await flatten(item.items, depth + 1),
        ]
    }))).flat()

    const { info } = await pdf.getMetadata().catch(() => ({}))
    const title = text(info?.Title)
    const links = new Map()

    // Turns a point in the PDF's own coordinates into fractions of the page.
    const placer = page => {
        const { width, height, transform: m } = page.getViewport({ scale: 1 })
        return (x, y) => [(m[0] * x + m[2] * y + m[4]) / width, (m[1] * x + m[3] * y + m[5]) / height]
    }

    /** The box around part of a piece of text, from `from` to `to` (0 to 1) along it. */
    const boxOf = ({ transform: [a, b, , , x, y], width, height, dir }, from, to, at) => {
        if (dir === 'rtl') [from, to] = [1 - to, 1 - from]
        const size = Math.hypot(a, b) || 1
        const [dx, dy] = [a / size, b / size]
        const corners = [from * width, to * width].flatMap(along => [-0.22 * height, 0.95 * height].map(up =>
            at(x + dx * along - dy * up, y + dy * along + dx * up)))
        const xs = corners.map(([cx]) => cx)
        const ys = corners.map(([, cy]) => cy)
        const [left, top] = [Math.min(...xs), Math.min(...ys)]
        return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }
    }

    const find = async (i, query) => {
        const page = await pdf.getPage(i + 1)
        const { all, pieces } = piecesOf(await page.getTextContent())
        const at = placer(page)
        return {
            hasText: /\S/.test(all),
            found: findAll(all, query).map(({ start, end, shown }) => ({
                shown,
                boxes: pieces.filter(piece => piece.start < end && piece.end > start).map(({ item, ...piece }) => {
                    const part = offset => Math.min(1, Math.max(0, (offset - piece.start) / item.str.length))
                    return boxOf(item, part(start), part(end), at)
                }),
            })),
        }
    }

    const textOf = async i => {
        const page = await pdf.getPage(i + 1)
        const at = placer(page)
        return layText(await page.getTextContent(), page.getViewport({ scale: 1 }), (pieces, offset) => {
            const { item, start } = pieces.findLast(piece => piece.start <= offset && piece.end > piece.start)
            const along = Math.min(1, (offset - start) / item.str.length)
            return Math.min(1, Math.max(0, boxOf(item, along, along, at).top))
        })
    }

    const render = async (i, width, wanted = () => true) => {
        const page = await pdf.getPage(i + 1)
        const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(viewport.width))
        canvas.height = Math.max(1, Math.round(viewport.height))
        const task = page.render({ canvas, viewport })
        // Skips the rest of a page that was turned before it was finished.
        task.onContinue = next => wanted() ? next() : task.cancel()
        canvas.release = () => { canvas.width = canvas.height = 0 }
        try {
            await task.promise
        } catch (e) {
            if (wanted()) throw e
        }
        return canvas
    }

    return {
        count: pdf.numPages,
        rtl: false,
        scalable: true,
        toc: () => pdf.getOutline().then(flatten).catch(() => []),
        details: { title: isRealTitle(title) ? title : null, author: text(info?.Author), language: text(info?.Language) },
        async size(i) {
            const { width, height } = (await pdf.getPage(i + 1)).getViewport({ scale: 1 })
            return { width, height }
        },
        draw: render,
        find,
        text: textOf,
        async linkAt(i, x, y) {
            if (!links.has(i)) links.set(i, (async () => {
                const page = await pdf.getPage(i + 1)
                const at = placer(page)
                return (await page.getAnnotations()).filter(a => a.subtype === 'Link' && (a.url || a.dest))
                    .map(({ rect, url, dest }) => ({ corners: [at(rect[0], rect[1]), at(rect[2], rect[3])], url, dest }))
            })())
            const hit = (await links.get(i)).find(({ corners: [a, b] }) =>
                x >= Math.min(a[0], b[0]) && x <= Math.max(a[0], b[0]) && y >= Math.min(a[1], b[1]) && y <= Math.max(a[1], b[1]))
            if (!hit) return null
            if (hit.url) return { url: hit.url }
            const index = await pageOf(hit.dest)
            return index == null ? null : { index }
        },
        cover: () => render(0, 600),
    }
}
