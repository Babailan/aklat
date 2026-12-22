// Comics: a zip with one picture per page.
import { BlobReader, BlobWriter, configure, TextWriter, ZipReader } from 'foliate-js/vendor/zip.js'

const TYPES = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
    webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp',
}
const extension = name => name.split('.').pop().toLowerCase()
const { compare } = new Intl.Collator('en', { numeric: true }) // page 2 before page 10

const load = async blob => {
    const image = new Image()
    image.src = URL.createObjectURL(blob)
    image.release = () => URL.revokeObjectURL(image.src)
    await image.decode()
    return image
}

export const openComic = async file => {
    configure({ useWebWorkers: false })
    const entries = await new ZipReader(new BlobReader(file)).getEntries()
    const pages = entries
        .filter(({ filename, directory }) => !directory && TYPES[extension(filename)]
            && !/(^|\/)(__MACOSX\/|\.)/.test(filename))
        .sort((a, b) => compare(a.filename, b.filename))
    if (!pages.length) throw new Error('No pictures in this comic')
    if (pages[0].encrypted) throw Object.assign(new Error('Encrypted comic'), { name: 'PasswordException' })
    const picture = i => pages[i].getData(new BlobWriter(TYPES[extension(pages[i].filename)]))

    let info = null
    const infoFile = entries.find(({ filename }) => /(^|\/)ComicInfo\.xml$/i.test(filename))
    if (infoFile) try {
        info = new DOMParser().parseFromString(await infoFile.getData(new TextWriter()), 'text/xml')
    } catch (e) {
        console.warn(e)
    }
    const detail = name => info?.querySelector(`ComicInfo > ${name}`)?.textContent.trim() || null
    const series = [detail('Series'), detail('Number') && `#${detail('Number')}`].filter(Boolean).join(' ')

    const shapes = new Map()
    // Measuring a page means decoding it, so the picture is kept for drawing it next.
    const decoded = new Map()
    return {
        count: pages.length,
        rtl: detail('Manga') === 'YesAndRightToLeft',
        toc: [],
        details: {
            title: [detail('Series') && series, detail('Title')].filter(Boolean).join(': ') || null,
            author: detail('Writer') ?? detail('Penciller'),
            language: detail('LanguageISO'),
        },
        async size(i) {
            if (!shapes.has(i)) {
                const image = await load(await picture(i))
                shapes.set(i, { width: image.naturalWidth || 2, height: image.naturalHeight || 3 })
                decoded.get(i)?.release()
                decoded.set(i, image)
            }
            return shapes.get(i)
        },
        async draw(i) {
            const image = decoded.get(i)
            decoded.delete(i)
            return image ?? load(await picture(i))
        },
        cover: () => picture(0),
    }
}
