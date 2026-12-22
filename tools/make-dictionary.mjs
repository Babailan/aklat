// Makes the offline English dictionary, assets/dictionary/english.db, from WordNet 3.1.
// Runs on `npm install`. After changing it, raise the number in src/data/dictionary.ts.
import { mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

import { smallWords } from './small-words.mjs'

const root = new URL('../', import.meta.url)
const source = new URL('node_modules/wordnet-db/dict/', root)
const target = fileURLToPath(new URL('assets/dictionary/english.db', root))
const temporary = `${target}.tmp`

const read = name => readFileSync(new URL(name, source), 'utf8').split('\n')
const entries = name => read(name).filter(line => line && !line.startsWith('  '))
const plain = word => word.replace(/_/g, ' ').replace(/\((a|p|ip)\)$/, '')

mkdirSync(new URL('assets/dictionary/', root), { recursive: true })
rmSync(temporary, { force: true })
const db = new DatabaseSync(temporary)
db.exec(`PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;
  CREATE TABLE meanings (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, definition TEXT NOT NULL,
    examples TEXT NOT NULL, words TEXT NOT NULL);
  CREATE TABLE words (word TEXT PRIMARY KEY, kinds TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE info (license TEXT NOT NULL);
  BEGIN`)
const addMeaning = db.prepare('INSERT INTO meanings VALUES (?, ?, ?, ?, ?)')
let id = 0
const SMALL_WORD = 1e6 // more than any count in WordNet

/** word → lists of meanings, each with how often it's used, to show the most common first. */
const words = new Map()
const add = (word, meanings, uses) => {
    if (!words.has(word)) words.set(word, [])
    words.get(word).push({ meanings, uses })
}

for (const { word, kind, definition, example } of smallWords) {
    addMeaning.run(++id, kind, definition, example, word)
    add(word, [id], SMALL_WORD)
}

const uses = new Map() // `word%kind` → times it occurs in texts that were tagged by hand
const KINDS = { 1: 'noun', 2: 'verb', 3: 'adj', 4: 'adv', 5: 'adj' }
for (const line of entries('index.sense')) {
    const [key, , , count] = line.split(' ')
    const [word, rest] = key.split('%')
    const name = `${word}%${KINDS[rest[0]]}`
    uses.set(name, (uses.get(name) ?? 0) + Number(count))
}

for (const [file, kind] of [['noun', 'noun'], ['verb', 'verb'], ['adj', 'adjective'], ['adv', 'adverb']]) {
    const ids = new Map()
    for (const line of entries(`data.${file}`)) {
        const bar = line.indexOf(' | ')
        const fields = line.slice(0, bar).split(' ')
        const count = parseInt(fields[3], 16)
        const names = Array.from({ length: count }, (_, i) => plain(fields[4 + i * 2]))
        const gloss = line.slice(bar + 3).trim()
        const examples = Array.from(gloss.matchAll(/"([^"]+)"/g), ([, example]) => example)
        const definition = gloss.replace(/[;,:]?\s*"[\s\S]*$/, '').trim() || gloss
        addMeaning.run(++id, kind, definition, examples.join('\n'), names.join('\n'))
        ids.set(fields[0], id)
    }
    for (const line of entries(`index.${file}`)) {
        const fields = line.trim().split(/\s+/)
        const senses = fields.slice(-Number(fields[2]))
        add(plain(fields[0]), senses.map(sense => ids.get(sense)), uses.get(`${fields[0]}%${file}`) ?? 0)
    }
}

const addWord = db.prepare('INSERT INTO words VALUES (?, ?)')
// For each kind of word, how often it's used and its meanings: `25:12 13;4:90`.
for (const word of [...words.keys()].sort()) {
    const kinds = words.get(word).sort((a, b) => b.uses - a.uses)
    addWord.run(word, kinds.map(({ uses, meanings }) => `${uses}:${meanings.join(' ')}`).join(';'))
}
db.prepare('INSERT INTO info VALUES (?)').run(
    read('data.noun').filter(line => /^ {2}\d+ /.test(line)).map(line => line.replace(/^ {2}\d+ /, '').trimEnd()).join('\n'))
db.exec('COMMIT; VACUUM')
db.close()
renameSync(temporary, target)
console.log(`english.db: ${words.size} words, ${id} meanings`)
