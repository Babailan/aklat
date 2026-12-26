const part = value => Math.min(1, Math.max(0, value))

/**
 * Where text is on the screen, from 0 at the top to 1. Only the boxes that can be seen
 * count, as text can go on to pages beside this one.
 */
export const spanOf = (boxes, frame = { left: 0, top: 0 }) => {
    const all = Array.from(boxes, ({ left, top, width, height }) => ({
        left: frame.left + left, right: frame.left + left + width,
        top: frame.top + top, bottom: frame.top + top + height,
    }))
    const seen = all.filter(({ left, right, top, bottom }) =>
        right > left && bottom > top && right > 0 && left < innerWidth && bottom > 0 && top < innerHeight)
    const used = seen.length ? seen : all
    if (!used.length) return { top: 0, bottom: 0 }
    return {
        top: part(Math.min(...used.map(({ top }) => top)) / innerHeight),
        bottom: part(Math.max(...used.map(({ bottom }) => bottom)) / innerHeight),
    }
}
