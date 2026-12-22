// The invisible text over a PDF page, which makes its words selectable.
import { TextLayer } from 'pdfjs-dist/legacy/build/pdf.min.mjs'

/** A page's text as one string, and where in it each piece starts and ends. */
export const piecesOf = ({ items }) => {
    let all = ''
    const pieces = items.map(item => {
        const start = all.length
        all += item.str + (item.hasEOL ? '\n' : '')
        return { item, start, end: start + item.str.length }
    })
    return { all, pieces }
}

/** Lines become one sentence again, and words cut at the end of a line become whole. */
export const joinLines = text => text
    .replace(/(\p{L})[-\u00AD]\n(?=\p{Ll})/gu, '$1').replace(/\s+/g, ' ').trim()

/** Neighbours on the same line become one box, so there are no gaps between words. */
const joinBoxes = boxes => boxes.reduce((lines, { left, top, right, bottom }) => {
    const last = lines.at(-1)
    const height = bottom - top
    if (last && Math.abs((last.top + last.bottom - top - bottom) / 2) < height / 3
        && left > last.left && left - last.right < height * 3) {
        last.top = Math.min(last.top, top)
        last.right = Math.max(last.right, right)
        last.bottom = Math.max(last.bottom, bottom)
    } else lines.push({ left, top, right, bottom })
    return lines
}, []).map(({ left, top, right, bottom }) => ({ left, top, width: right - left, height: bottom - top }))

/** Null for pages without text, such as scans. `topOf` tells how far down the page a character is, 0 to 1. */
export const layText = async (content, viewport, topOf) => {
    const { all, pieces } = piecesOf(content)
    if (!/\S/.test(all)) return null
    const el = document.createElement('div')
    el.className = 'text'
    const layer = new TextLayer({ textContentSource: content, container: el, viewport })
    const { pageWidth, pageHeight } = viewport.rawDims
    el.style.width = `calc(var(--total-scale-factor) * ${pageWidth}px)`
    el.style.height = `calc(var(--total-scale-factor) * ${pageHeight}px)`
    await layer.render()
    const end = document.createElement('div')
    end.className = 'end'
    el.append(end)
    const nodes = layer.textDivs.map(div => div.isConnected || div.parentNode ? div.firstChild : null)

    return {
        el,
        /** The part of the page's text that is selected: { start, end, top, text }, or null. */
        partOf(range) {
            let from = null
            let to = 0
            nodes.forEach((node, i) => {
                if (!node || !range.intersectsNode(node)) return
                const first = node === range.startContainer ? range.startOffset : 0
                const last = node === range.endContainer ? range.endOffset : node.length
                if (first >= last) return
                from ??= pieces[i].start + first
                to = pieces[i].start + last
            })
            if (from == null) return null
            while (from < to && /\s/.test(all[from])) from++
            while (to > from && /\s/.test(all[to - 1])) to--
            const text = joinLines(all.slice(from, to))
            return text ? { start: from, end: to, top: topOf(pieces, from), text } : null
        },
        /** Boxes around a part of the text, on the screen. */
        boxesOf(start, end) {
            return joinBoxes(pieces.flatMap((piece, i) => {
                const node = nodes[i]
                if (!node || piece.start >= end || piece.end <= start) return []
                const range = document.createRange()
                range.setStart(node, Math.max(0, start - piece.start))
                range.setEnd(node, Math.min(node.length, end - piece.start))
                return Array.from(range.getClientRects())
            }))
        },
    }
}

// Between two pieces of text there's nothing to select, so the browser would jump to the
// end of the page. PDF.js's own viewer avoids it like this: an empty block that can't be
// selected follows the end that's being dragged.
let previous = null
export const steadySelection = range => {
    for (const el of document.querySelectorAll('.text.selecting')) if (!range?.intersectsNode(el)) {
        el.classList.remove('selecting')
        const end = el.querySelector('.end')
        end.removeAttribute('style')
        el.append(end)
    }
    if (!range) {
        previous = null
        return
    }
    const movesStart = previous && (range.compareBoundaryPoints(Range.END_TO_END, previous) === 0
        || range.compareBoundaryPoints(Range.START_TO_END, previous) === 0)
    previous = range.cloneRange()
    let anchor = movesStart ? range.startContainer : range.endContainer
    if (anchor.nodeType === Node.TEXT_NODE) anchor = anchor.parentNode
    const el = anchor.parentElement?.closest('.text')
    const end = el?.querySelector('.end')
    if (!end || anchor === end) return
    el.classList.add('selecting')
    end.style.width = el.style.width
    end.style.height = el.style.height
    anchor.parentElement.insertBefore(end, movesStart ? anchor : anchor.nextSibling)
}
