// foliate-js lets a swipe start while the last one is still turning the page or loading the next
// chapter. Both then move the page: a chapter that is still loading looks like its own first page,
// so the book goes back a chapter, and one chapter end can be counted twice. These changes make
// swipes take turns, and remember a few that come too early.
const MOST_WAITING = 3

const changes = [
    // Fields and helpers
    ['    #touchScrolled\n', `    #touchScrolled
    #loading = 0 // chapters being opened
    #waiting = 0 // pages still to turn, negative for back
    get #busy() {
        return this.#locked || this.#loading > 0
    }
    // A touch belongs to whatever it started on, and is lost if that's a chapter being replaced.
    // So the chapter and its background let touches through until the page has turned.
    #catchTouches() {
        const events = this.#busy && !this.scrolled ? 'none' : ''
        this.#container.style.pointerEvents = events
        this.#background.style.pointerEvents = events
    }
    #settle() {
        this.#locked = false
        this.#catchTouches()
        const dir = Math.sign(this.#waiting)
        if (!dir || this.#busy) return
        this.#waiting -= dir
        this.#turnPage(dir)
    }
`],
    // A swipe
    [`        this.#touchState = {
            x: touch?.screenX, y: touch?.screenY,`, `        const more = e.touches.length > 1
        this.#touchState = {
            more, late: this.#busy, moved: more && !!this.#touchState?.moved,
            x: touch?.screenX, y: touch?.screenY,`],
    [`        const dx = state.x - x, dy = state.y - y
`, `        const dx = state.x - x, dy = state.y - y
        state.moved = true
        if (this.#busy) state.late = true
        if (state.late) {
            state.travel = this.#vertical ? dy : dx
            state.across = this.#vertical ? dx : dy
            return
        }
`],
    [`    #onTouchEnd() {
        this.#touchScrolled = false
        if (this.scrolled) return
`, `    #onTouchEnd(e) {
        this.#touchScrolled = false
        if (this.scrolled) return
        const state = this.#touchState
        if (!state) return
        const cancelled = e.type === 'touchcancel'
        if (cancelled) state.vx = state.vy = 0
        if (state.late) {
            const { more, travel = 0, across = 0 } = state
            if (cancelled || more || Math.abs(travel) < 30 || Math.abs(travel) < Math.abs(across)) return
            const waiting = this.#waiting + Math.sign(travel) * (this.#rtl ? -1 : 1)
            this.#waiting = Math.max(-${MOST_WAITING}, Math.min(${MOST_WAITING}, waiting))
            if (!this.#busy) this.#settle()
            return
        }
        // A tap has nothing to move, unless selecting text pulled the page along.
        const off = this.start % this.size
        if (!state.moved && Math.min(off, this.size - off) < 1) return
`],
    [`            if (globalThis.visualViewport.scale === 1)
                this.snap(this.#touchState.vx, this.#touchState.vy)`, `            if (globalThis.visualViewport.scale === 1 && !this.#busy)
                this.snap(state.vx, state.vy)`],
    [`        this.addEventListener('touchend', this.#onTouchEnd.bind(this))
`, `        this.addEventListener('touchend', this.#onTouchEnd.bind(this))
        this.addEventListener('touchcancel', this.#onTouchEnd.bind(this))
`],
    [`            doc.addEventListener('touchend', this.#onTouchEnd.bind(this))
`, `            doc.addEventListener('touchend', this.#onTouchEnd.bind(this))
            doc.addEventListener('touchcancel', this.#onTouchEnd.bind(this))
`],
    // Turning the page after a swipe
    [`        this.#scrollToPage(page, 'snap').then(() => {
            const dir = page <= 0 ? -1 : page >= pages - 1 ? 1 : null
            if (dir) return this.#goTo({
                index: this.#adjacentIndex(dir),
                anchor: dir < 0 ? () => 1 : () => 0,
            })
        })`, `        this.#locked = true
        this.#catchTouches()
        this.#scrollToPage(page, 'snap').then(() => {
            const dir = page <= 0 ? -1 : page >= pages - 1 ? 1 : null
            const index = dir && this.#adjacentIndex(dir)
            if (index != null) return this.#goTo({
                index,
                anchor: dir < 0 ? () => 1 : () => 0,
            })
        }).catch(e => console.error(e)).finally(() => this.#settle())`],
    // Turning the page any other way
    [`        if (this.#locked) return
        this.#locked = true
        const prev = dir === -1
        const shouldGo = await (prev ? this.#scrollPrev(distance) : this.#scrollNext(distance))
        if (shouldGo) await this.#goTo({
            index: this.#adjacentIndex(dir),
            anchor: prev ? () => 1 : () => 0,
        })
        if (shouldGo || !this.hasAttribute('animated')) await wait(100)
        this.#locked = false
`, `        if (this.#busy) return
        this.#locked = true
        this.#catchTouches()
        try {
            const prev = dir === -1
            const shouldGo = await (prev ? this.#scrollPrev(distance) : this.#scrollNext(distance))
            if (shouldGo) await this.#goTo({
                index: this.#adjacentIndex(dir),
                anchor: prev ? () => 1 : () => 0,
            })
            if (shouldGo || !this.hasAttribute('animated')) await wait(100)
        } finally {
            this.#settle()
        }
`],
    // Opening a chapter
    [`    async #goTo({ index, anchor, select }) {
`, `    async #goTo(target) {
        this.#loading++
        this.#catchTouches()
        try {
            await this.#open(target)
        } finally {
            this.#loading--
            if (!this.#busy) this.#settle()
        }
    }
    async #open({ index, anchor, select }) {
`],
]

export const fixSwipes = code => {
    code = code.replace(/\r\n/g, '\n')
    for (const [from, to] of changes) {
        if (code.split(from).length !== 2) throw new Error(`foliate-js changed how it turns pages: ${from.trim().split('\n')[0]}`)
        code = code.replace(from, () => to)
    }
    return code
}
