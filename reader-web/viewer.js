// Shows books made of fixed pages: turned one by one or scrolled, with pinch zoom.
//
// A `source` provides { count, rtl, size(i), draw(i, width) }. `size` gives a page's
// { width, height }; `draw` gives an element for it at that many device pixels.
// `scalable` sources are drawn again after zooming, so they stay sharp. `text(i)`, if there
// is one, gives the selectable text to lay over a page; see pdf-text.js.
import { fail, send } from './bridge.js'
import { steadySelection } from './pdf-text.js'
import { spanOf } from './span.js'

const MAX_ZOOM = 6
const MAX_PIXELS = 12e6
const FOOTER = 40 // room for the page number the app shows below the page
const TAP_WAIT = 260

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

const parsePlace = place => {
    // Highlights also have the part of the page's text they cover: `page:12:0.5:340-352`.
    const [, page, offset, start, end] = /^page:(\d+)(?::([\d.]+))?(?::(\d+)-(\d+))?$/.exec(place ?? '') ?? []
    return { index: Number(page ?? 0), offset: Number(offset ?? 0), part: end ? [Number(start), Number(end)] : null }
}

export class Viewer {
    #source
    #onPlace
    #onSelect
    #root = document.createElement('div')
    #pages = new Map() // index → { el, shape, drawn, job, picture, text, life }
    #typical // shape of the first page, assumed for pages not seen yet
    #flow
    #current = 0
    #top = null // where the screen starts in scroll mode: { index, offset }
    #zoom = 1
    #pan = { x: 0, y: 0 }
    #tapTimer
    #saveTimer
    #sharpenTimer
    #observer
    #touches = new Map()
    #gesture = null
    #highlights = [] // { position, color, note, index, part }
    #selected = false
    #selectTimer
    #moving = false // the selected text is being scrolled or zoomed
    #endsSelection = false // the current touch started while text was selected
    #marks = null // boxes around a search result: { index, boxes }

    constructor(source, onPlace, onSelect) {
        this.#source = source
        this.#onPlace = onPlace
        this.#onSelect = onSelect
        this.#root.id = 'viewer'
        document.body.append(this.#root)
        this.#listen()
    }

    async open(place, flow) {
        const { index, offset } = parsePlace(place)
        this.#current = clamp(index, 0, this.#source.count - 1)
        this.#top = { index: this.#current, offset }
        this.#typical = await this.#source.size(0)
        this.setFlow(flow)
    }

    setFlow(flow) {
        if (flow === this.#flow) return
        this.#flow = flow
        this.#layout()
    }

    goToFraction(fraction) { this.goTo(Math.ceil(fraction * this.#source.count) - 1) }
    next() { this.goTo(this.#current + 1, true) }
    previous() { this.goTo(this.#current - 1, true) }
    get rtl() { return this.#source.rtl }

    goToPlace(place) {
        const { index, offset, part } = parsePlace(place)
        this.goTo(index)
        this.#scrollDown(index, part ? this.#above(index, offset) : offset)
    }

    /** Goes to a page and draws boxes on it, given as fractions of the page. */
    show(index, boxes) {
        this.goTo(index)
        this.#marks = { index, boxes }
        this.#showMarks(this.#pages.get(index))
        this.#scrollDown(index, this.#above(index, boxes[0]?.top ?? 0))
    }

    /** Leaves some of the text above a place in view. */
    #above(index, offset) {
        return Math.max(0, offset - innerHeight * 0.3 / this.#pages.get(index).el.offsetHeight)
    }

    #scrollDown(index, offset) {
        const page = this.#pages.get(index)
        if (this.#flow === 'scrolled' && page && offset)
            this.#root.scrollTop = page.el.offsetTop + offset * page.el.offsetHeight
    }

    #clearMarks() {
        const page = this.#marks && this.#pages.get(this.#marks.index)
        this.#marks = null
        page?.el.querySelector('.marks')?.remove()
    }

    /** Puts the drawn page in place, under everything that lies on it. */
    #fill(page, picture) {
        if (page.picture) page.picture.replaceWith(picture)
        else page.el.replaceChildren(picture)
        page.picture?.release?.()
        page.picture = picture
        this.#showMarks(page)
    }

    #cover(page, className, boxes) {
        const cover = document.createElement('div')
        cover.className = className
        cover.append(...boxes.map(box => {
            const el = document.createElement('div')
            for (const [side, part] of Object.entries(box)) el.style[side] = `${part * 100}%`
            return el
        }))
        page.el.insertBefore(cover, page.text?.el ?? null)
        return cover
    }

    #showMarks(page) {
        page.el.querySelector('.marks')?.remove()
        if (page.picture && this.#marks?.index === page.index) this.#cover(page, 'marks', this.#marks.boxes)
    }

    // Text that can be selected, and highlights

    async #addText(page) {
        if (!this.#source.text || page.life != null) return
        const life = page.life = {}
        try {
            const text = await this.#source.text(page.index)
            if (!text || page.life !== life) return
            page.text = text
            this.#fitText(page)
            page.el.append(text.el)
            this.#showHighlights(page)
        } catch (e) {
            console.warn(e) // The page can still be read.
        }
    }

    #fitText({ el, shape, text }) {
        text?.el.style.setProperty('--total-scale-factor', el.offsetWidth / shape.width)
    }

    setHighlights(highlights) {
        this.#highlights = highlights.map(highlight => ({ ...highlight, ...parsePlace(highlight.position) }))
        this.#pages.forEach(page => this.#showHighlights(page))
    }

    #showHighlights(page) {
        page.el.querySelectorAll('.highlight').forEach(el => el.remove())
        page.highlighted = []
        if (!page.text) return
        const area = page.el.getBoundingClientRect()
        for (const { position, color, note, index, part } of this.#highlights) {
            if (index !== page.index || !part) continue
            const boxes = page.text.boxesOf(...part).map(({ left, top, width, height }) => ({
                left: (left - area.left) / area.width, top: (top - area.top) / area.height,
                width: width / area.width, height: height / area.height,
            }))
            page.highlighted.push({ position, boxes })
            this.#cover(page, `highlight${note ? ' noted' : ''}`, boxes).style.setProperty('--color', color)
        }
    }

    deselect() { getSelection()?.removeAllRanges() }

    #isSelecting() {
        const selection = getSelection()
        return !!selection && !selection.isCollapsed && this.#root.contains(selection.anchorNode)
    }

    #reportSelection() {
        const range = this.#isSelecting() ? getSelection().getRangeAt(0) : null
        const start = range?.startContainer
        const page = (start?.nodeType === Node.TEXT_NODE ? start.parentElement : start)?.closest('.page')?.page
        // In scroll mode it can reach into the next page; what's kept is the part on the first.
        const part = page?.text?.partOf(range)
        if (!part && !this.#selected) return
        this.#selected = !!part
        this.#onSelect(part ? {
            index: page.index,
            text: part.text,
            position: `page:${page.index}:${part.top.toFixed(3)}:${part.start}-${part.end}`,
            ...spanOf(page.text.boxesOf(part.start, part.end)),
        } : null)
    }

    #reportSelectionSoon() {
        clearTimeout(this.#selectTimer)
        this.#selectTimer = setTimeout(() => {
            this.#moving = false
            this.#reportSelection()
        }, 200)
    }

    /** The app's bar sits beside the text, so it's away while the text moves. */
    #moveSelection() {
        if (!this.#selected) return
        if (!this.#moving) this.#onSelect(null)
        this.#moving = true
        this.#reportSelectionSoon()
    }

    goTo(index, animate = false) {
        this.deselect()
        this.#clearMarks()
        index = clamp(index, 0, this.#source.count - 1)
        const step = index - this.#current
        this.#current = index
        this.#top = null
        if (this.#flow === 'scrolled') {
            this.#pages.get(index)?.el.scrollIntoView({ behavior: animate ? 'smooth' : 'auto' })
        } else {
            this.#resetZoom()
            this.#showAround(animate && Math.abs(step) === 1)
        }
        this.#report()
    }

    #report() {
        const { count } = this.#source
        const { index, offset } = this.#top ?? { index: this.#current, offset: 0 }
        this.#onPlace({
            cfi: `page:${index}${offset > 0.005 ? `:${offset.toFixed(3)}` : ''}`,
            fraction: (this.#current + 1) / count,
            index: this.#current,
        })
    }

    // Layout

    #layout() {
        this.#observer?.disconnect()
        this.#observer = null
        this.#pages.forEach(page => this.#release(page))
        this.#pages.clear()
        this.#root.replaceChildren()
        this.#root.className = this.#flow
        this.#root.scrollTo(0, 0)
        this.#zoom = 1
        this.#pan = { x: 0, y: 0 }
        this.#touches.clear()
        this.#gesture = null
        if (this.#flow === 'scrolled') {
            this.#layoutScroll()
        } else {
            this.#top = null
            this.#showAround(false)
        }
        this.#report()
    }

    #add(index) {
        const page = { el: document.createElement('div'), shape: this.#typical, drawn: 0, job: 0 }
        page.el.className = 'page'
        page.highlighted = []
        page.index = index
        page.el.page = page
        this.#pages.set(index, page)
        return page
    }

    #release(page) {
        page.job++
        page.drawn = 0
        page.picture?.release?.()
        page.picture = page.text = page.life = null
        page.highlighted = []
        page.el.replaceChildren()
    }

    async #draw(page) {
        const job = ++page.job
        try {
            page.shape = await this.#source.size(page.index)
            if (job !== page.job) return
            this.#fit(page)
            const { width, height } = page.shape
            const shown = page.el.offsetWidth * (this.#flow === 'scrolled' || page.index !== this.#current ? 1 : this.#zoom)
            const limit = Math.sqrt(MAX_PIXELS * width / height)
            const target = Math.round(Math.min(shown * devicePixelRatio, limit))
            if (page.drawn && (!this.#source.scalable || Math.abs(target - page.drawn) < target * 0.1)) return
            const picture = await this.#source.draw(page.index, target, () => job === page.job)
            if (job !== page.job) return picture?.release?.()
            this.#fill(page, picture)
            page.drawn = target
            this.#addText(page)
        } catch (e) {
            if (job !== page.job) return
            console.error(e)
            this.#release(page)
            page.el.textContent = 'This page can’t be shown.'
        }
    }

    // Paged mode: the current page with its neighbours ready on either side.

    #fit(page) {
        const { width, height } = page.shape
        const { style } = page.el
        if (this.#flow === 'scrolled') {
            style.aspectRatio = `${width} / ${height}`
            return this.#fitText(page)
        }
        const room = { width: innerWidth, height: innerHeight - FOOTER }
        const scale = Math.min(room.width / width, room.height / height)
        style.width = `${width * scale}px`
        style.height = `${height * scale}px`
        style.left = `${(room.width - width * scale) / 2}px`
        style.top = `${(room.height - height * scale) / 2}px`
        this.#fitText(page)
    }

    #showAround(animate) {
        for (const [index, page] of this.#pages) {
            if (Math.abs(index - this.#current) <= 1) continue
            this.#release(page)
            page.el.remove()
            this.#pages.delete(index)
        }
        for (const index of [this.#current, this.#current + 1, this.#current - 1]) {
            if (index < 0 || index >= this.#source.count) continue
            let page = this.#pages.get(index)
            if (!page) {
                page = this.#add(index)
                this.#root.append(page.el)
                this.#fit(page)
                // Start next to the screen, so a page that slides in has a place to come from.
                this.#place(page, 0, false)
            }
            this.#draw(page)
        }
        if (animate) this.#root.getBoundingClientRect() // applies the starting places
        this.#pages.forEach(page => this.#place(page, 0, animate))
    }

    #place(page, drag, animate) {
        const side = (page.index - this.#current) * (this.#source.rtl ? -1 : 1)
        const { style } = page.el
        style.transition = animate ? 'transform 200ms ease-out' : 'none'
        style.transform = page.index === this.#current && this.#zoom > 1
            ? `translate(${this.#pan.x}px, ${this.#pan.y}px) scale(${this.#zoom})`
            : `translateX(${side * (innerWidth + 16) + drag}px)`
    }

    #resetZoom() {
        this.#zoom = 1
        this.#pan = { x: 0, y: 0 }
    }

    /** Keeps the zoomed page over the screen. Returns how far a drag went past its edge. */
    #limitPan() {
        const { el } = this.#pages.get(this.#current)
        const spare = {
            x: Math.max(0, (el.offsetWidth * this.#zoom - innerWidth) / 2),
            y: Math.max(0, (el.offsetHeight * this.#zoom - (innerHeight - FOOTER)) / 2),
        }
        const wanted = this.#pan.x
        this.#pan = { x: clamp(wanted, -spare.x, spare.x), y: clamp(this.#pan.y, -spare.y, spare.y) }
        return wanted - this.#pan.x
    }

    /** Zooms so that what was under `from` ends up under `to`. */
    #zoomPage(zoom, from, to, start) {
        const centre = { x: innerWidth / 2, y: (innerHeight - FOOTER) / 2 }
        this.#zoom = clamp(zoom, 1, MAX_ZOOM)
        const ratio = this.#zoom / start.zoom
        this.#pan = {
            x: to.x - centre.x - (from.x - centre.x - start.pan.x) * ratio,
            y: to.y - centre.y - (from.y - centre.y - start.pan.y) * ratio,
        }
        this.#limitPan()
        this.#place(this.#pages.get(this.#current), 0, false)
    }

    // Scroll mode: every page has a place in one long column, but only those near the
    // screen are drawn.

    #layoutScroll() {
        const column = document.createElement('div')
        column.className = 'column'
        for (let i = 0; i < this.#source.count; i++) {
            const page = this.#add(i)
            this.#fit(page)
            column.append(page.el)
        }
        this.#root.append(column)
        const { index, offset } = this.#top ?? { index: this.#current, offset: 0 }
        const { el } = this.#pages.get(index)
        this.#root.scrollTop = el.offsetTop + offset * el.offsetHeight
        this.#observer = new IntersectionObserver(entries => {
            for (const { target, isIntersecting } of entries) {
                const { page } = target
                if (isIntersecting) this.#draw(page)
                else if (page.drawn || page.job) this.#release(page)
            }
        }, { root: this.#root, rootMargin: '100% 0px' })
        this.#pages.forEach(page => this.#observer.observe(page.el))
    }

    /** The page at a height in the column, found by halving since they are in order. */
    #pageAt(y) {
        let low = 0
        let high = this.#source.count - 1
        while (low < high) {
            const mid = (low + high + 1) >> 1
            if (this.#pages.get(mid).el.offsetTop <= y) low = mid
            else high = mid - 1
        }
        return low
    }

    #onScroll() {
        if (this.#flow !== 'scrolled') return
        this.#moveSelection()
        const { scrollTop } = this.#root
        // The page number shown is that of the page in the middle of the screen.
        this.#current = this.#pageAt(scrollTop + innerHeight / 2)
        const index = this.#pageAt(scrollTop)
        const { el } = this.#pages.get(index)
        this.#top = { index, offset: clamp((scrollTop - el.offsetTop) / el.offsetHeight, 0, 1) }
        clearTimeout(this.#saveTimer)
        this.#saveTimer = setTimeout(() => this.#report(), 120)
    }

    #zoomColumn(zoom, at) {
        const { el } = this.#pages.get(this.#current)
        const before = el.getBoundingClientRect()
        this.#zoom = clamp(zoom, 1, MAX_ZOOM)
        this.#root.firstChild.style.width = `${this.#zoom * 100}%`
        this.#pages.forEach(page => page.text && this.#fitText(page))
        const after = el.getBoundingClientRect()
        this.#root.scrollLeft += after.left + (at.x - before.left) / before.width * after.width - at.x
        this.#root.scrollTop += after.top + (at.y - before.top) / before.height * after.height - at.y
    }

    // Touch

    #listen() {
        const root = this.#root
        root.addEventListener('scroll', () => this.#onScroll(), { passive: true })
        root.addEventListener('click', e => this.#onTap(e))
        root.addEventListener('pointerdown', () => { this.#endsSelection = this.#isSelecting() }, true)
        document.addEventListener('selectionchange', () => {
            const selecting = this.#isSelecting()
            steadySelection(selecting ? getSelection().getRangeAt(0) : null)
            if (selecting) this.#dropGesture() // The finger is choosing words now, not turning pages.
            this.#reportSelectionSoon()
        })
        root.addEventListener('pointerdown', e => this.#onDown(e))
        root.addEventListener('pointermove', e => this.#onMove(e))
        for (const type of ['pointerup', 'pointercancel'])
            root.addEventListener(type, e => this.#onUp(e))
        // Scrolling is the browser's own, so only a second finger is handled here.
        let start
        const fingers = e => Array.from(e.touches, t => ({ x: t.clientX, y: t.clientY }))
        root.addEventListener('touchstart', e => {
            if (this.#flow !== 'scrolled' || e.touches.length !== 2) return
            start = { distance: distance(...fingers(e)), zoom: this.#zoom }
        }, { passive: true })
        root.addEventListener('touchmove', e => {
            if (this.#flow !== 'scrolled' || e.touches.length !== 2 || !start) return
            if (e.cancelable) e.preventDefault()
            const [a, b] = fingers(e)
            this.#zoomColumn(start.zoom * distance(a, b) / start.distance, middle(a, b))
        }, { passive: false })
        root.addEventListener('touchend', () => {
            if (start) this.#sharpen()
            start = null
        })
        addEventListener('resize', () => {
            if (!this.#flow) return
            // Showing the app's controls may resize the page by a hair; the place stays the same.
            const flow = this.#flow
            this.#flow = null
            this.setFlow(flow)
        })
    }

    #dropGesture() {
        if (!this.#gesture) return
        this.#gesture = null
        this.#touches.clear()
        this.#pages.forEach(page => this.#place(page, 0, true))
    }

    #onDown(e) {
        if (this.#flow === 'scrolled') return
        this.#touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (this.#touches.size === 1) this.#gesture = { moved: false, travel: 0, over: 0, time: e.timeStamp }
        if (this.#touches.size === 2) {
            const [a, b] = this.#touches.values()
            this.#gesture = {
                moved: true, pinch: true, over: 0,
                distance: distance(a, b), from: middle(a, b),
                start: { zoom: this.#zoom, pan: { ...this.#pan } },
            }
            this.#pages.forEach(page => this.#place(page, 0, false))
        }
    }

    #onMove(e) {
        const touch = this.#touches.get(e.pointerId)
        const gesture = this.#gesture
        if (!touch || !gesture) return
        const step = { x: e.clientX - touch.x, y: e.clientY - touch.y }
        if (!gesture.moved && Math.hypot(step.x, step.y) < 8) return
        if (!gesture.moved) this.#root.setPointerCapture?.(e.pointerId)
        gesture.moved = true
        this.#touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
        this.#moveSelection()

        if (this.#touches.size === 2 && gesture.pinch) {
            const [a, b] = this.#touches.values()
            this.#zoomPage(gesture.start.zoom * distance(a, b) / gesture.distance, gesture.from, middle(a, b), gesture.start)
        } else if (this.#zoom > 1) {
            this.#pan = { x: this.#pan.x + step.x, y: this.#pan.y + step.y }
            gesture.over += this.#limitPan()
            this.#place(this.#pages.get(this.#current), 0, false)
        } else if (!gesture.pinch) {
            gesture.travel += step.x
            const forward = gesture.travel < 0 !== !!this.#source.rtl
            const edge = forward ? this.#current === this.#source.count - 1 : this.#current === 0
            this.#pages.forEach(page => this.#place(page, gesture.travel * (edge ? 0.25 : 1), false))
        }
    }

    #onUp(e) {
        if (!this.#touches.delete(e.pointerId) || this.#touches.size || !this.#gesture) return
        const { moved, pinch, travel = 0, over, time } = this.#gesture
        this.#gesture = null
        if (!moved) return
        this.justMoved = e.timeStamp
        if (this.#zoom > 1) {
            if (!pinch && Math.abs(over) > 100) return this.#turn(over)
            return this.#sharpen()
        }
        const quick = Math.abs(travel) / (e.timeStamp - time) > 0.4
        if (!pinch && e.type === 'pointerup' && Math.abs(travel) > (quick ? 24 : innerWidth * 0.25)) this.#turn(travel)
        else this.#pages.forEach(page => this.#place(page, 0, true))
    }

    /** Turns towards the page that a drag to the left (negative) or right pulls in. */
    #turn(direction) {
        if (direction < 0 !== !!this.#source.rtl) this.next()
        else this.previous()
    }

    #sharpen() {
        clearTimeout(this.#sharpenTimer)
        this.#sharpenTimer = setTimeout(() => {
            if (this.#flow === 'scrolled') this.#pages.forEach(page => page.drawn && this.#draw(page))
            else this.#draw(this.#pages.get(this.#current))
        }, 150)
    }

    async #onTap(e) {
        if (this.justMoved && e.timeStamp - this.justMoved < 50) return
        if (this.#endsSelection) return this.deselect()
        const at = { x: e.clientX, y: e.clientY }
        const tap = () => send({ type: 'tap', x: at.x / innerWidth, y: at.y / innerHeight })
        if (this.#tapTimer) {
            clearTimeout(this.#tapTimer)
            this.#tapTimer = null
            return this.#toggleZoom(at)
        }
        const el = e.target.closest('.page')
        if (el) {
            const { page } = el
            const box = el.getBoundingClientRect()
            const [x, y] = [(at.x - box.left) / box.width, (at.y - box.top) / box.height]
            const link = await this.#source.linkAt?.(page.index, x, y)
                .catch(fail)
            if (link?.url) return send({ type: 'externalLink', href: link.url })
            if (link) return this.goTo(link.index)
            const touched = page.highlighted.findLast(({ boxes }) => boxes.some(({ left, top, width, height }) =>
                x >= left && x <= left + width && y >= top && y <= top + height))
            if (touched) {
                const boxes = touched.boxes.map(({ left, top, width, height }) => ({
                    left: left * box.width, top: top * box.height,
                    width: width * box.width, height: height * box.height,
                }))
                return send({ type: 'highlightTapped', position: touched.position, ...spanOf(boxes, box) })
            }
        }
        // The edges turn pages, which shouldn't wait to see whether a second tap follows.
        const side = at.x / innerWidth < 0.28 || at.x / innerWidth > 0.72
        if (side && this.#zoom === 1) return tap()
        this.#tapTimer = setTimeout(() => {
            this.#tapTimer = null
            tap()
        }, TAP_WAIT)
    }

    #toggleZoom(at) {
        const zoom = this.#zoom > 1 ? 1 : 2.5
        if (this.#flow === 'scrolled') this.#zoomColumn(zoom, at)
        else this.#zoomPage(zoom, at, at, { zoom: this.#zoom, pan: { ...this.#pan } })
        this.#sharpen()
    }
}
