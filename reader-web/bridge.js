// What both reader pages share: messages to and from the app, defined in
// src/engines/bridge.ts, and access to the book file through them.
const V = 1
const BLOCK = 256 * 1024
const MAX_BLOCKS = 48 // 12 MB

export const send = message => {
    const text = JSON.stringify({ v: V, ...message })
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text)
    else window.parent.postMessage(text, '*') // web preview
}
export const fail = e => send({
    type: 'error',
    message: String(e?.message ?? e),
    reason: e?.name === 'PasswordException' ? 'password' : 'damaged',
})

const waiting = new Map()
let nextId = 0
const ask = message => new Promise((resolve, reject) => {
    const id = nextId++
    waiting.set(id, { resolve, reject })
    send({ ...message, id })
})
const answer = ({ id, data, error }) => {
    const request = waiting.get(id)
    waiting.delete(id)
    if (error) request?.reject(new Error(error))
    else request?.resolve(Uint8Array.from(atob(data), c => c.charCodeAt(0)))
}

/** A file shipped with the app that only some PDFs need. */
export const loadResource = name => ask({ type: 'resource', name })

// Reads whole blocks and keeps the latest, since books are read in many small steps.
const makeReader = size => {
    const blocks = new Map()
    const block = index => {
        const data = blocks.get(index)
            ?? ask({ type: 'read', offset: index * BLOCK, length: Math.min(BLOCK, size - index * BLOCK) })
        blocks.delete(index)
        blocks.set(index, data)
        data.catch(() => blocks.delete(index))
        if (blocks.size > MAX_BLOCKS) blocks.delete(blocks.keys().next().value)
        return data
    }
    return async (start, end) => {
        const out = new Uint8Array(Math.max(0, end - start))
        const jobs = []
        for (let i = Math.floor(start / BLOCK); i * BLOCK < end; i++) jobs.push(block(i).then(data => {
            const at = i * BLOCK
            const part = data.subarray(Math.max(0, start - at), end - at)
            out.set(part, Math.max(0, at - start))
        }))
        await Promise.all(jobs)
        return out
    }
}

/** Looks like a File, but fetches only the parts that are read. */
export class BookFile extends Blob {
    #read
    #start
    #end
    constructor({ name, size }, read = makeReader(size), start = 0, end = size) {
        super()
        this.name = name
        this.#read = read
        this.#start = start
        this.#end = end
    }
    get size() { return this.#end - this.#start }
    slice(from = 0, to = this.size) {
        const at = n => this.#start + Math.min(this.size, Math.max(0, n < 0 ? this.size + n : n))
        const start = at(from)
        return new BookFile(this, this.#read, start, Math.max(start, at(to)))
    }
    bytes() { return this.#read(this.#start, this.#end) }
    async arrayBuffer() { return (await this.bytes()).buffer }
    async text() { return new TextDecoder().decode(await this.bytes()) }
}

/** Draws a cover at the size the library needs. */
export const makeCover = async image => {
    try {
        if (!image) return null
        const picture = image instanceof Blob ? await createImageBitmap(image) : image
        const canvas = document.createElement('canvas')
        const scale = Math.min(1, 600 / picture.width)
        canvas.width = Math.round(picture.width * scale)
        canvas.height = Math.round(picture.height * scale)
        const context = canvas.getContext('2d')
        context.fillStyle = '#fff'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(picture, 0, 0, canvas.width, canvas.height)
        return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
    } catch (e) {
        console.warn(e) // A book without a cover is still a good book.
        return null
    }
}

export const listen = commands => {
    window.aklatReceive = async message => {
        try {
            if (message.v !== V) throw new Error(`Unknown bridge version ${message.v}`)
            if (message.type === 'chunk') answer(message)
            else await commands[message.type]?.(message)
        } catch (e) {
            console.error(e)
            fail(e)
        }
    }
    if (!window.ReactNativeWebView) window.addEventListener('message', e => {
        if (e.source === window.parent && typeof e.data === 'string') window.aklatReceive(JSON.parse(e.data))
    })
    send({ type: 'ready' })
}
