import { baseForms, toHeadword } from './wordForms';

export type Meaning = { definition: string; examples: string[]; synonyms: string[] };
export type DictionaryEntry = {
  word: string;
  /** Most used kind first. */
  groups: { kind: string; meanings: Meaning[] }[];
};

type Row = { id: number; kind: string; definition: string; examples: string; words: string };
/** Runs a query on the database that `tools/make-dictionary.mjs` makes. */
export type Query = <T>(sql: string, params: string[]) => Promise<T[]>;

const lines = (text: string) => (text ? text.split('\n') : []);

type Found = DictionaryEntry & { uses: number };

async function readEntry(query: Query, word: string, onlyKinds?: string[]): Promise<Found | null> {
  const [found] = await query<{ kinds: string }>('SELECT kinds FROM words WHERE word = ?', [word]);
  if (!found) return null;
  const kinds = found.kinds.split(';').map((part) => {
    const [uses, ids] = part.split(':');
    return { uses: Number(uses), ids: ids.split(' ') };
  });
  const all = kinds.flatMap(({ ids }) => ids);
  const rows = new Map(
    (await query<Row>(`SELECT * FROM meanings WHERE id IN (${all.map(() => '?').join()})`, all)).map((row) => [String(row.id), row]),
  );

  const entry: Found = { word, uses: 0, groups: [] };
  for (const { uses, ids } of kinds) {
    const meanings = ids.map((id) => rows.get(id)).filter((row) => row != null);
    const kind = meanings[0]?.kind;
    if (!kind || (onlyKinds && !onlyKinds.includes(kind))) continue;
    entry.uses += uses;
    entry.groups.push({
      kind,
      meanings: meanings.map(({ definition, examples, words }) => ({
        definition,
        examples: lines(examples),
        synonyms: lines(words).filter((name) => name.toLowerCase() !== word),
      })),
    });
    // WordNet knows which words have capitals, such as Paris.
    if (entry.word === word) entry.word = lines(meanings[0].words).find((name) => name.toLowerCase() === word) ?? word;
  }
  return entry.groups.length ? entry : null;
}

/** Words such as "his" or "as", which tools/small-words.mjs explains, aren't forms of other words. */
const SMALL_WORD = 1e6;

/** The word and the words it's a form of: "left" gives left and leave. The common ones come first. */
export async function lookUp(query: Query, text: string): Promise<DictionaryEntry[]> {
  const word = toHeadword(text);
  if (!word) return [];
  const itself = await readEntry(query, word);
  if (itself && itself.uses >= SMALL_WORD) return [itself];
  const bases = new Map<string, string[]>();
  for (const base of baseForms(word)) {
    if (base.word !== word) bases.set(base.word, [...(bases.get(base.word) ?? []), base.kind]);
  }
  const others = await Promise.all(Array.from(bases, ([base, kinds]) => readEntry(query, base, kinds)));
  // The word itself stays first unless it's rare next to the other, as with "stopped" and "stop".
  const weight = (entry: Found) => (entry === itself ? entry.uses * 5 : entry.uses);
  return [itself, ...others].filter((entry) => entry != null).sort((a, b) => weight(b) - weight(a));
}

/** Whole sentences aren't in a dictionary. */
export const canDefine = (text: string) => {
  const word = toHeadword(text);
  return /[a-z]/.test(word) && word.split(' ').length <= 3;
};
