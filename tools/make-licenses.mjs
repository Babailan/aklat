// Collects the licenses of everything that ships inside the app into assets/licenses.json.
// Texts that no npm package brings along are in tools/licenses.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8').replace(/\r/g, '').trim()
const modules = 'node_modules/'
const saved = name => read(`tools/licenses/${name}.txt`)

const licenseIn = name => {
    const folder = new URL(`${modules}${name}/`, root)
    if (!existsSync(folder)) throw new Error(`${name} isn't installed. Is it still part of Aklat?`)
    const file = readdirSync(folder).find(file => /^licen[cs]e(\.\w+)?$/i.test(file))
    return file && read(`${modules}${name}/${file}`)
}

const apache = licenseIn('pdfjs-dist')
const mit = holder => licenseIn('react').replace(/Copyright .*/, `Copyright (c) ${holder}`)

const entries = []
const add = (name, license, text) => entries.push({ name, license, text })

const dictionary = new DatabaseSync(new URL('assets/dictionary/english.db', root), { readOnly: true })
add('WordNet 3.1 dictionary', 'WordNet License', dictionary.prepare('SELECT license FROM info').get().license.trim())
dictionary.close()

add('foliate-js', 'MIT', licenseIn('foliate-js'))
add('zip.js', 'BSD 3-Clause', saved('zipjs'))
add('PDF.js', 'Apache 2.0', apache)
add('PDF.js character maps', 'BSD 3-Clause', read(`${modules}pdfjs-dist/cmaps/LICENSE`))
add('PDF.js fonts from Foxit', 'BSD 3-Clause', read(`${modules}pdfjs-dist/standard_fonts/LICENSE_FOXIT`))
add('Liberation fonts', 'GPL 2 with font exception', read(`${modules}pdfjs-dist/standard_fonts/LICENSE_LIBERATION`))
for (const [name, file, license] of [
    ['JBIG2 decoder', 'JBIG2', 'BSD 3-Clause'], ['OpenJPEG', 'OPENJPEG', 'BSD 2-Clause'], ['qcms', 'QCMS', 'MIT'],
]) {
    const texts = [file, `PDFJS_${file}`].map(name => read(`${modules}pdfjs-dist/wasm/LICENSE_${name}`))
    add(name, license, texts.join('\n\n'))
}

for (const font of ['Fraunces', 'Geist', 'Literata', 'Lora', 'Merriweather'])
    add(`${font} font`, 'SIL Open Font License', read(`${modules}@expo-google-fonts/${font.toLowerCase()}/LICENSE_FONT`))

// Everything Metro puts into the app. To see the list again, look at the packages in the
// sources of index.android.bundle.packager.map after a release build.
const packages = `@babel/runtime @expo-google-fonts/geist @expo/devtools @expo/metro-runtime
    @radix-ui/react-compose-refs @radix-ui/react-slot @radix-ui/utils @ungap/structured-clone anynum await-lock
    base64-js construct-style-sheets-polyfill escape-string-regexp expo expo-asset expo-clipboard expo-constants
    expo-document-picker expo-file-system expo-font expo-glass-effect expo-image expo-keep-awake expo-linking
    expo-modules-core expo-navigation-bar expo-network expo-sharing expo-splash-screen expo-sqlite expo-status-bar
    expo-system-ui fast-xml-builder fast-xml-parser fflate flow-enums-runtime invariant is-unsafe lucide-react-native
    memoize-one nanoid nitro-core nullthrows path-expression-matcher promise react react-fast-compare react-freeze
    react-native react-native-nitro-google-signin react-native-nitro-modules react-native-safe-area-context
    react-native-screens react-native-svg react-native-webview react-native-worklets regenerator-runtime scheduler
    stacktrace-parser strnum warn-once whatwg-fetch whatwg-url-minimum xml-naming`.split(/\s+/)
for (const name of packages) {
    const { license } = JSON.parse(read(`${modules}${name}/package.json`))
    const text = licenseIn(name)
    if (!text) throw new Error(`${name} has no license file. Add its text by hand.`)
    add(name, license.split(' ')[0], text)
}

// These ship without a license file.
add('@nodable/entities', 'MIT', mit('Amit Gupta'))
add('standard-navigation', 'MIT', mit('Satyajit Sahoo'))
add('expo-router', 'MIT', licenseIn('expo'))
add('React Native packages', 'MIT', licenseIn('react-native'))
add('drizzle-orm', 'Apache 2.0', apache)

// Android libraries, from `gradlew app:dependencies --configuration releaseRuntimeClasspath`.
add('AndroidX, Material Components, Kotlin, Guava, Commons IO, JSpecify, OkHttp, Okio, zstd-kmp, SoLoader, fbjni, APNG4Android',
    'Apache 2.0', apache)
add('Bolts', 'MIT', saved('bolts'))
add('dav1d', 'BSD 2-Clause', saved('dav1d'))
add('Fresco', 'MIT', saved('fresco'))
add('Glide', 'BSD, MIT and Apache 2.0', saved('glide'))
add('Hermes', 'MIT', saved('hermes'))
add('Kolibri and Pika', 'MIT', licenseIn('expo'))
add('libavif', 'BSD 2-Clause', saved('libavif'))
add('Yoga', 'MIT', saved('yoga'))
add('Zstandard', 'BSD 3-Clause', saved('zstd'))

// One entry for things that share the very same text.
const byText = Map.groupBy(entries, ({ license, text }) => `${license}\n${text}`)
const licenses = [...byText.values()].map(group => ({
    names: group.map(({ name }) => name), license: group[0].license, text: group[0].text,
}))
writeFileSync(new URL('assets/licenses.json', root), JSON.stringify(licenses))
console.log(`licenses.json: ${entries.length} parts, ${licenses.length} texts`)
