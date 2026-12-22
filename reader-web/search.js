// Finds words in a book, ignoring capitals, accents, line breaks and curly quotes.
const MAX_HITS = 500
const CONTEXT = 48

const SAME = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '\u00AD': '', '\u200B': '' }

/** Simplified text, with the place in the original of each of its characters. */
const fold = text => {
    const parts = []
    const places = []
    let space = false
    for (let i = 0; i < text.length;) {
        const code = text.charCodeAt(i)
        const char = code < 128 ? text[i] : String.fromCodePoint(text.codePointAt(i))
        let out
        if (code < 128) out = code <= 32 ? ' ' : char.toLowerCase()
        else out = SAME[char] ?? (/\s/.test(char) ? ' ' : char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())
        if (out && !(out === ' ' && space)) {
            space = out === ' '
            parts.push(out)
            for (let n = 0; n < out.length; n++) places.push(i)
        }
        i += char.length
    }
    return { folded: parts.join(''), places }
}

const tidy = text => text.replace(/\s+/g, ' ')

export const findAll = (text, query) => {
    const needle = fold(query).folded.trim()
    if (!needle) return []
    const { folded, places } = fold(text)
    const found = []
    for (let at = folded.indexOf(needle); at >= 0; at = folded.indexOf(needle, at + needle.length)) {
        const start = places[at]
        let end = places[at + needle.length - 1]
        end += String.fromCodePoint(text.codePointAt(end)).length
        while (end < text.length && /\p{M}/u.test(text[end])) end++
        found.push({
            start, end,
            shown: {
                before: (start > CONTEXT ? '…' : '') + tidy(text.slice(Math.max(0, start - CONTEXT), start)).trimStart(),
                match: tidy(text.slice(start, end)),
                after: tidy(text.slice(end, end + CONTEXT)).trimEnd() + (end + CONTEXT < text.length ? '…' : ''),
            },
        })
    }
    return found
}

const BLOCKS = 'address,article,aside,blockquote,body,dd,div,dl,dt,figcaption,figure,footer,h1,h2,h3,h4,h5,h6,header,'
    + 'hr,li,main,nav,ol,p,pre,section,table,td,th,tr,ul'

/** The text inside an element or fragment, with line breaks between blocks, and where each piece starts. */
export const readText = root => {
    const nodes = []
    let text = ''
    let block = null
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode: node => /^(script|style)$/i.test(node.nodeName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    })
    while (walker.nextNode()) {
        const node = walker.currentNode
        if (node.nodeType === Node.ELEMENT_NODE) {
            if (/^br$/i.test(node.nodeName)) text += '\n'
            continue
        }
        // The last word of one paragraph doesn't run into the first of the next.
        const parent = node.parentElement?.closest(BLOCKS) ?? null
        if (text && parent !== block) text += '\n'
        block = parent
        nodes.push({ node, start: text.length })
        text += node.data
    }
    return { text, nodes }
}

/** Finds text in a chapter. Each result has the `range` it covers. */
export const findInDocument = (doc, query) => {
    if (!doc.body) return { hasText: false, found: [] }
    const { text, nodes } = readText(doc.body)
    const place = offset => {
        let low = 0
        let high = nodes.length - 1
        while (low < high) {
            const mid = (low + high + 1) >> 1
            if (nodes[mid].start <= offset) low = mid
            else high = mid - 1
        }
        const { node, start } = nodes[low]
        return [node, Math.min(node.length, offset - start)]
    }
    const found = findAll(text, query).map(({ start, end, shown }) => {
        const range = doc.createRange()
        range.setStart(...place(start))
        const [node, offset] = place(end - 1)
        range.setEnd(node, Math.min(node.length, offset + 1))
        return { range, shown }
    })
    return { hasText: /\S/.test(text), found }
}

/**
 * Searches a book part by part and sends what it finds. A new search stops the last one.
 * `find(i)` gives { hasText, found }, whose items have `shown`, the part that the app needs.
 */
export const createSearch = send => {
    let run = 0
    let hits = []
    return {
        hit: index => hits[index],
        stop() {
            run++
            hits = []
        },
        async start(id, count, find) {
            const mine = ++run
            hits = []
            let batch = []
            let hasText = false
            let sent = performance.now()
            for (let i = 0; i < count; i++) {
                const part = await Promise.resolve(i).then(find).catch(e => {
                    console.warn(e) // One broken chapter shouldn't end the search.
                    return { hasText: true, found: [] }
                })
                if (mine !== run) return
                hasText ||= part.hasText
                const room = part.found.slice(0, MAX_HITS - hits.length)
                hits.push(...room)
                batch.push(...room.map(({ shown }) => shown))
                const limited = hits.length >= MAX_HITS
                const done = limited || i === count - 1
                if (done || performance.now() - sent > 150) {
                    send({ type: 'searched', id, hits: batch, progress: (i + 1) / count, done, limited, hasText })
                    batch = []
                    sent = performance.now()
                }
                if (done) return
            }
        },
    }
}
