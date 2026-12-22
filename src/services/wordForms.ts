/** Word forms that don't follow the rules below: base word, then its other forms. */
const IRREGULAR = {
  verb: `
be am is are was were been being|have has had|do does did done|go goes went gone|can could|may might|will would
arise arose arisen|awake awoke awoken|bear bore borne born|beat beaten|become became|befall befell befallen
beget begot begotten|begin began begun|behold beheld|bend bent|beseech besought|bid bade bidden|bind bound
bite bit bitten|bleed bled|blow blew blown|break broke broken|breed bred|bring brought|build built|burn burnt
buy bought|cast|catch caught|choose chose chosen|cling clung|come came|creep crept|deal dealt|die dying|dig dug
draw drew drawn|dream dreamt|drink drank drunk|drive drove driven|dwell dwelt|dye dyeing|eat ate eaten|fall fell fallen
feed fed|feel felt|fight fought|find found|flee fled|fling flung|fly flew flown|forbid forbade forbidden
foresee foresaw foreseen|foretell foretold|forget forgot forgotten|forgive forgave forgiven|forsake forsook forsaken
freeze froze frozen|get got gotten|give gave given|grind ground|grow grew grown|hang hung|hear heard|hide hid hidden
hold held|keep kept|kneel knelt|know knew known|lay laid|lead led|lean leant|leap leapt|learn learnt|leave left
lend lent|lie lay lain lying|light lit|lose lost|make made|mean meant|meet met|mistake mistook mistaken|mow mown
overcome overcame|overhear overheard|overtake overtook overtaken|overthrow overthrew overthrown|panic panicked panicking
pay paid|picnic picnicked picnicking|plead pled|prove proven|rend rent|repay repaid|ride rode ridden|ring rang rung
rise rose risen|run ran|saw sawn|say said|see saw seen|seek sought|sell sold|send sent|sew sewn|shake shook shaken
shear shorn|shine shone|shoe shod|shoot shot|show shown|shrink shrank shrunk|sing sang sung|sink sank sunk|sit sat
slay slew slain|sleep slept|slide slid|sling slung|slink slunk|smell smelt|smite smote smitten|sow sown|speak spoke spoken
speed sped|spell spelt|spend spent|spill spilt|spin spun|spit spat|spoil spoilt|spring sprang sprung|stand stood
steal stole stolen|stick stuck|sting stung|stink stank stunk|strew strewn|stride strode stridden|strike struck stricken
string strung|strive strove striven|swear swore sworn|sweep swept|swell swollen|swim swam swum|swing swung
take took taken|teach taught|tear tore torn|tell told|think thought|throw threw thrown|tie tying|tread trod trodden
undergo underwent undergone|understand understood|undertake undertook undertaken|undo undid undone|uphold upheld
wake woke woken|wear wore worn|weave wove woven|weep wept|win won|wind wound|withdraw withdrew withdrawn
withhold withheld|withstand withstood|wring wrung|write wrote written`,
  noun: `
man men|woman women|child children|person people|foot feet|tooth teeth|goose geese|mouse mice|louse lice|ox oxen
die dice|penny pence|brother brethren|wife wives|knife knives|life lives|leaf leaves|loaf loaves|half halves|calf calves
wolf wolves|shelf shelves|elf elves|self selves|thief thieves|sheaf sheaves|hoof hooves|scarf scarves|wharf wharves
crisis crises|basis bases|thesis theses|hypothesis hypotheses|analysis analyses|oasis oases|axis axes|parenthesis parentheses
phenomenon phenomena|criterion criteria|stratum strata|bacterium bacteria|datum data|medium media|memorandum memoranda
stimulus stimuli|nucleus nuclei|fungus fungi|cactus cacti|radius radii|alumnus alumni|index indices|matrix matrices
appendix appendices|vertex vertices|formula formulae|larva larvae|nebula nebulae|vertebra vertebrae|bureau bureaux`,
  adjective: `
good better best|bad worse worst|far farther farthest further furthest|little less least|many more most|old elder eldest`,
  adverb: 'well better best|badly worse worst|far farther farthest further furthest',
};

/** Endings to take off, and what to put in their place. */
const ENDINGS = {
  noun: [['s', ''], ['ses', 's'], ['xes', 'x'], ['zes', 'z'], ['ches', 'ch'], ['shes', 'sh'], ['oes', 'o'], ['men', 'man'], ['ies', 'y']],
  verb: [['s', ''], ['ies', 'y'], ['es', 'e'], ['es', ''], ['ied', 'y'], ['ed', 'e'], ['ed', ''], ['ing', 'e'], ['ing', '']],
  adjective: [['ier', 'y'], ['iest', 'y'], ['er', ''], ['est', ''], ['er', 'e'], ['est', 'e']],
  adverb: [],
};

const CONTRACTIONS: Record<string, string> = { "can't": 'can', cannot: 'can', "won't": 'will', "shan't": 'shall', "ain't": 'be' };

type Kind = keyof typeof IRREGULAR;
export type BaseForm = { word: string; kind: Kind };
const kinds = Object.keys(IRREGULAR) as Kind[];

let irregular: Map<string, BaseForm[]> | null = null;
const loadIrregular = () => {
  const forms = new Map<string, BaseForm[]>();
  for (const kind of kinds) {
    for (const line of IRREGULAR[kind].trim().split(/[|\n]/)) {
      const [word, ...others] = line.split(' ');
      for (const form of others) forms.set(form, [...(forms.get(form) ?? []), { word, kind }]);
    }
  }
  return forms;
};

/** Selected text as the dictionary writes it. */
export const toHeadword = (text: string) => {
  const word = text
    .replace(/[\u00AD\u200B]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .toLowerCase()
    .replace(/'s$/, '');
  return CONTRACTIONS[word] ?? word.replace(/n't$/, '').replace(/'(ll|re|ve|d|m)$/, '');
};

/** Words this one may be a form of, such as "run" for "running". Some don't exist. */
export function baseForms(word: string): BaseForm[] {
  irregular ??= loadIrregular();
  const known = irregular.get(word);
  if (known) return known;
  const found: BaseForm[] = [];
  for (const kind of kinds) {
    for (const [ending, replacement] of ENDINGS[kind]) {
      if (!word.endsWith(ending) || word.length - ending.length < 2) continue;
      if (ending === 's' && word.endsWith('ss')) continue;
      const base = word.slice(0, -ending.length) + replacement;
      found.push({ word: base, kind });
      // stopped, running, bigger
      if (!replacement && ending !== 's' && /([^aeiou])\1$/.test(base)) found.push({ word: base.slice(0, -1), kind });
    }
  }
  return found;
}
