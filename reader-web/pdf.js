// PDFs, drawn by PDF.js. The parsing runs in a worker so that the page stays smooth.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs'
import workerSource from 'pdf-worker'

import { loadResource } from './bridge.js'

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
        async linkAt(i, x, y) {
            if (!links.has(i)) links.set(i, (async () => {
                const page = await pdf.getPage(i + 1)
                const { width, height, transform: m } = page.getViewport({ scale: 1 })
                const at = (px, py) => [(m[0] * px + m[2] * py + m[4]) / width, (m[1] * px + m[3] * py + m[5]) / height]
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
