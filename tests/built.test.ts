// Checks on the built data itself: is it whole, and does it make sense?
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type Meta, NOT_IN_BOOKS, QUIET, RARITY_ESTIMATED, decodeEntry, decodeForms, decodeMap, decodeNames, decodeWords } from '../src/data';
import { SearchIndex, fold, hash } from '../src/search';

const dir = new URL('../public/data/', import.meta.url);
const read = (name: string) => {
  const b = gunzipSync(readFileSync(new URL(name, dir)));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const meta = JSON.parse(readFileSync(new URL('meta.json', dir), 'utf8')) as Meta;
const map = decodeMap(read('map.bin'), meta.count);
const words = decodeWords(read('words.bin'), meta.count);
const id = new Map(words.map((w, i) => [w, i]));
const entry = (w: string) => {
  const i = id.get(w)!;
  const shard = JSON.parse(new TextDecoder().decode(read(`entries/${Math.floor(i / meta.shardSize)}.bin`)));
  return decodeEntry(shard[i % meta.shardSize]);
};
const near = (w: string) => entry(w).near.flat().map((i) => words[i]);
const shards = readdirSync(new URL('entries/', dir)).length;
/** Every entry of the map, one shard at a time. */
function* everything() {
  for (let s = 0; s < shards; s++) {
    const shard = JSON.parse(new TextDecoder().decode(read(`entries/${s}.bin`))) as Parameters<typeof decodeEntry>[0][];
    for (let k = 0; k < shard.length; k++) yield { id: s * meta.shardSize + k, ...decodeEntry(shard[k]) };
  }
}
const lead = decodeForms(new TextDecoder().decode(read('forms.bin')));
const names = decodeNames(new TextDecoder().decode(read('names.bin')));
const leftOut = new Set(new Uint32Array(read('left.bin')));

const list = (name: string) =>
  readFileSync(new URL(`../pipeline/${name}`, import.meta.url), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const section = (name: string, part: string) => {
  const all = list(name);
  const from = all.indexOf(`[${part}]`) + 1;
  const to = all.findIndex((l, i) => i >= from && /^\[[a-z ]+\]$/.test(l));
  return all.slice(from, to < 0 ? undefined : to);
};

/** A spelling without accents, hyphens and apostrophes, as in pipeline/text.py. */
const squash = (w: string) => w.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
/** The words that are left out as slurs or abuse: the list the pipeline uses. A star stands for any letters, a question mark for one. */
const listed = section('left_out.txt', 'abuse').map((l) => l.toLowerCase());
const matcher = (lines: string[]) => new RegExp(`^(${lines.map((l) => l.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')).join('|')})$`);
const whole = matcher(listed);
const spared = new Set(section('left_out.txt', 'not abuse').map((l) => l.toLowerCase()));
const abuse = { test: (w: string) => whole.test(w.toLowerCase()) && !spared.has(w.toLowerCase()) };

/** What no text may hold: headings, pointers, addresses, quotations, and the themes that are left out. */
const patterns = (part: string) => new RegExp(section('checks/no_text.txt', part).map((l) => `(?:${l})`).join('|'), 'i');
const forbidden = patterns('definitions and origins');
const forbiddenInSenses = patterns('definitions');

describe('the built data', () => {
  it('is whole', () => {
    expect(meta.count).toBeGreaterThan(150_000);
    expect(id.size).toBe(meta.count);
    expect(readdirSync(new URL('entries/', dir)).length).toBe(Math.ceil(meta.count / meta.shardSize));
    expect(meta.histogram.reduce((a, b) => a + b, 0)).toBe(meta.count);
    expect([...map.flags].filter((f) => !(f & (NOT_IN_BOOKS | RARITY_ESTIMATED))).length).toBe(meta.facts.inBooks);
  });

  it('runs from common to rare', () => {
    expect(words[0]).toBe('the');
    for (let i = 1; i < meta.count; i++) if (map.rarity[i] < map.rarity[i - 1]) throw new Error(`${words[i]} is out of order`);
  });

  it('holds the probe words', () => {
    for (const w of ['water', 'happy', 'petrichor', 'susurrus', 'velleity', 'defenestrate']) expect(id.has(w), w).toBe(true);
  });

  it('puts words near words of like meaning', () => {
    expect(near('happy')).toEqual(expect.arrayContaining(['glad']));
    expect(near('happy').some((w) => ['joyful', 'joyous', 'cheerful'].includes(w))).toBe(true);
    expect(near('petrichor')).toContain('geosmin');
    expect(near('velleity')).toContain('desire');
  });

  it('has a definition and sound neighbours for every word, and no loose ends in its texts', () => {
    const wrong: string[] = [];
    let n = 0;
    for (const e of everything()) {
      n++;
      const w = words[e.id];
      const texts = [...e.senses.map((s) => s.text), e.etymology];
      if (!e.senses.length || e.senses.some((s) => s.text.replace(/\W/g, '').length < 2 && !/[^\x00-\x7f]/.test(s.text))) wrong.push(`${w}: no definition`);
      for (const t of texts) if (forbidden.test(t)) wrong.push(`${w}: ${t}`);
      for (const s of e.senses) if (forbiddenInSenses.test(s.text)) wrong.push(`${w}: ${s.text}`);
      const near = e.near.flat();
      if (new Set(near).size !== near.length || near.some((j) => j < 0 || j >= meta.count || j === e.id)) wrong.push(`${w}: neighbours`);
    }
    expect(n).toBe(meta.count);
    expect(wrong).toEqual([]);
  }, 60000);

  it('keeps every region on the map', () => {
    for (const r of meta.regions) {
      expect(r.name).not.toBe('');
      expect(r.x > 0 && r.x < 1 && r.y > 0 && r.y < 1, r.name).toBe(true);
    }
  });

  it('uses no region name twice', () => {
    const names = meta.regions.map((r) => r.name.toLowerCase());
    expect(names.filter((v, i) => names.indexOf(v) !== i)).toEqual([]);
  });

  it('breaks ties in rarity by a hash, not by the alphabet', () => {
    // Among the rarest words, which nearly all tie, the first letters come mixed.
    const tail = words.slice(-3000);
    let rising = 0;
    for (let i = 1; i < tail.length; i++) if (tail[i] > tail[i - 1]) rising++;
    expect(rising / tail.length).toBeGreaterThan(0.4);
    expect(rising / tail.length).toBeLessThan(0.6);
  });
});

/** The search as the page has it. */
const index = new SearchIndex(words, lead, names, leftOut);
const first = (query: string) => words[index.search(query)[0]];

describe('spellings', () => {
  it('of the two countries lead to one point, and its card shows the other', () => {
    const pairs = ['favorite favourite', 'labor labour', 'neighbor neighbour', 'humor humour', 'jewelry jewellery', 'color colour', 'center centre', 'gray grey', 'honor honour', 'favorable favourable',
      'fulfillment fulfilment', 'traveler traveller', 'kilometer kilometre', 'liter litre', 'catalog catalogue', 'plow plough', 'mustache moustache', 'donut doughnut', 'cozy cosy', 'judgment judgement',
      'fetus foetus', 'feces faeces', 'estrogen oestrogen', 'anemia anaemia', 'recognize recognise', 'apologize apologise', 'organization organisation', 'theater theatre', 'defense defence', 'tire tyre',
      'aluminum aluminium', 'program programme', 'skeptic sceptic', 'mold mould', 'pajamas pyjamas', 'encyclopedia encyclopaedia', 'dialog dialogue', 'check cheque'];
    const wrong: string[] = [];
    for (const pair of pairs) {
      const [a, b] = pair.split(' ');
      const both = [a, b].filter((w) => id.has(w));
      if (pair === 'program programme' || pair === 'check cheque' || pair === 'tire tyre') {
        // Words of their own besides: to tire, to check.
        if (!both.length || !index.search(a).length || !index.search(b).length) wrong.push(pair);
        continue;
      }
      if (both.length !== 1) wrong.push(`${pair}: ${both.length} points`);
      else if (first(a) !== both[0] || first(b) !== both[0]) wrong.push(`${pair}: search gives ${first(a)}, ${first(b)}`);
      else if (!entry(both[0]).spellings.includes(both[0] === a ? b : a)) wrong.push(`${pair}: the card does not say so`);
    }
    expect(wrong).toEqual([]);
  });
  it('that are mistakes are no words, and lead to the right one', () => {
    for (const [w, right] of [['villian', 'villain'], ['specificly', 'specifically'], ['lengthly', 'lengthy'], ['erratas', 'errata'], ['accomodate', 'accommodate'], ['supremist', 'supremacist']]) {
      expect(id.has(w), w).toBe(false);
      expect(first(w), w).toBe(right);
    }
    // Words by the dictionary, but they read as mistakes on a wall.
    for (const w of ['consumation', 'inacceptable']) expect(map.flags[id.get(w)!] & QUIET, w).toBeTruthy();
  });
});

/** The word that a form opens, by the search and by a link. */
const opens = (form: string) => {
  const [searched, linked] = [index.search(form, 1)[0], index.find(form)];
  return searched === linked && linked !== undefined ? words[linked] : `${words[searched]}, by a link ${words[linked!]}`;
};

describe('a form', () => {
  it('opens its word: those among the 30,000 commonest words, and 625 of common verbs, nouns and adjectives', () => {
    const forms = list('checks/common_forms.txt').map((l) => l.split(' '));
    expect(forms.length).toBeGreaterThan(7000);
    expect(forms.filter(([f, w]) => opens(f) !== w).map(([f, w]) => `${f}: ${opens(f)}, not ${w}`)).toEqual([]);
  });
  it('goes to its own word, not to a shorter one that it could be cut down to, and no lead goes to an unrelated word', () => {
    expect(['hoes', 'testees', 'legatees', 'lazed', 'wended', 'tortes', 'caned'].map((w) => opens(w))).toEqual(['hoe', 'testee', 'legatee', 'laze', 'wend', 'torte', 'cane']);
    expect(['tidings', 'lei', 'feds', 'mozzie'].filter((w) => !id.has(w))).toEqual([]);
    expect(['ares', 'neuro', 'fortnite', 'kindergarden', 'Slytherin'].map((w) => index.find(w)).map((i) => i === undefined ? '' : words[i])).toEqual(['', '', '', 'kindergarten', '']);
  });
  it('opens the word it is a form of, for every form of the 20,000 commonest words in the dictionary', () => {
    const file = gunzipSync(readFileSync(new URL('../pipeline/checks/inflected.txt.gz', import.meta.url))).toString();
    const of = new Map<string, string[]>();
    for (const [base, ...forms] of file.split('\n').map((l) => l.split(' '))) for (const f of forms) of.set(f, [...(of.get(f) ?? []), base]);
    const told = new Map(list('checks/form_misses.txt').filter((l) => !l.startsWith('[')).map((l) => l.split(': ') as [string, string]));
    let own = 0;
    const missed: string[] = [];
    for (const [f, bases] of of) {
      const at = index.find(f);
      if (id.has(f)) own++;
      else if (at === undefined || index.search(f, 1)[0] !== at || !bases.includes(words[at])) {
        // Of a form of several words the commonest comes first, and it may be one beyond the 20,000.
        missed.push(`${f}: ${at === undefined ? (index.isName(f) ? 'a name' : 'nothing') : words[at]}`);
      }
    }
    const unexplained = missed.filter((m) => told.get(m.split(': ')[0]) !== m.split(': ')[1]);
    console.log(`${of.size.toLocaleString('en')} forms: ${own.toLocaleString('en')} have a card of their own, ${missed.length} open another word or none, ${unexplained.length} of them unexplained`);
    expect(unexplained).toEqual([]);
    expect([...told.keys()].filter((f) => !missed.some((m) => m.startsWith(`${f}: `)))).toEqual([]);
  });
  it('opens the same word when it is typed with a capital, or that word with one', () => {
    const wrong: string[] = [];
    for (const w of words.slice(0, 5000)) {
      const capital = w[0].toUpperCase() + w.slice(1);
      if (opens(w) !== w) wrong.push(`${w}: ${opens(w)}`);
      if (![w, capital].includes(opens(capital)) && fold(opens(capital)) !== fold(w)) wrong.push(`${capital}: ${opens(capital)}`);
    }
    expect(wrong).toEqual([]);
    expect([opens('Cell'), opens('cell'), opens('Red'), opens('Cows'), opens('Poles'), opens('poles')]).toEqual(['cell', 'cell', 'red', 'cow', 'Pole', 'pole']);
  });
  it('and its word are not cut at a space', () => {
    expect([...lead].filter(([f, w]) => !f || !id.has(w))).toEqual([]);
  });
});

describe('a name', () => {
  const census = ['first', 'last'].flatMap((part) => section('checks/census_names.txt', part)).join(' ').split(' ').map((w) => w[0].toUpperCase() + w.slice(1));
  // [countries] and [cities] hold a name to a line, the other parts several.
  const world = new Map<string, string[]>();
  let part = '';
  for (const l of list('checks/world_names.txt')) {
    if (l.startsWith('[')) world.set((part = l.slice(1, -1)), []);
    else world.get(part)!.push(...(part === 'countries' || part === 'cities' ? [l] : l.split(' ')));
  }
  /** What is wrong with the answer to a name. It must be told to be one, or open the word that it also is, or one that it is a form of when that is the commoner reading. */
  const fault = (q: string) => {
    if (index.isAbuse(q)) return `${q} is called abuse`;
    const at = index.find(q);
    if (at === undefined) return index.isName(q) ? '' : `${q} is not known`;
    if (words[at].toLowerCase() === q.toLowerCase()) return '';
    return index.isName(q) ? '' : `${q} opens ${words[at]} without a word`;
  };
  it('is told to be one, or opens the word that it also is: countries, cities, and names of people from many countries', () => {
    expect(census.length).toBe(700);
    expect([world.get('countries')!.length, world.get('cities')!.length]).toEqual([256, 100]);
    const count = { asked: 0, named: 0, both: 0, word: 0 };
    const wrong: string[] = [];
    for (const w of new Set([...census, ...[...world.values()].flat()])) {
      count.asked++;
      const at = index.find(w);
      if (at === undefined) count.named++;
      else if (index.isName(w)) count.both++;
      else count.word++;
      const plain = w.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      wrong.push(...[...new Set([w, w.toLowerCase(), plain])].map(fault).filter(Boolean));
    }
    console.log(`${count.asked} names: ${count.named} are told to be names, ${count.both} open a word and are told to be names, ${count.word} open the word that they also are`);
    expect(wrong).toEqual([]);
  });
  it('is not looked for among the words left out as abuse', () => {
    expect([...names.keys()].filter((w) => leftOut.has(hash(w)))).toEqual([]);
    expect(['Tran', 'Dick', 'Les', 'Fanny', 'tran'].map((w) => [index.isAbuse(w), index.isName(w)])).toEqual(Array(5).fill([false, true]));
  });
  it('is no word of the map, and none of a set of common forms is answered as one', () => {
    expect(words.filter((w) => index.isName(w) || index.isName(w.toLowerCase()))).toEqual([]);
    expect(list('checks/common_forms.txt').map((l) => l.split(' ')[0]).filter((w) => index.find(w) === undefined)).toEqual([]);
  });
  it('opens nothing by a link when a word only looks like it, and shows that word below the name', () => {
    expect(['Canada', 'Mali', 'Hans', 'Lars', 'Nils', 'Ned', 'Wes', 'Jos', 'Mats', 'John', 'john', 'canada'].map((w) => index.find(w))).toEqual(Array(12).fill(undefined));
    const shown = (q: string) => index.search(q).map((i) => words[i]);
    expect([shown('Canada')[0], shown('gibbons')[0], shown('Sargent')[0], opens('mats')]).toEqual(['cañada', 'gibbon', 'sergeant', 'mat']);
    expect([opens('grammer'), opens('sargent'), opens('thier'), index.isName('grammer'), index.isName('sargent')]).toEqual(['grammar', 'sergeant', 'their', true, true]);
  });
});

describe('one word and its kin', () => {
  it('get the same treatment', () => {
    const wrong: string[] = [];
    for (const l of section('checks/families.txt', 'together')) {
      const out = l.split(' ').filter((w) => index.find(w) === undefined);
      if (out.length) wrong.push(`${l}: without ${out.join(' ')}`);
    }
    for (const l of section('checks/families.txt', 'left out')) wrong.push(...l.split(' ').filter((w) => index.find(w) !== undefined).map((w) => `${w} is here`));
    expect(wrong).toEqual([]);
  });
  it('are lettered together or not at all, so all of a set is on the map', () => {
    const sets = list('sets.txt').map((l) => l.split(' '));
    expect(meta.sets.length).toBe(sets.length);
    meta.sets.forEach((s, i) => expect(s.map((k) => words[k]).sort()).toEqual([...sets[i]].sort()));
    const all = sets.flat();
    expect(new Set(all).size).toBe(all.length);
    for (const w of all) expect(map.flags[id.get(w)!] & QUIET, w).toBe(0);
  });
  it('about sex, the body and violence wait for a close view', () => {
    for (const w of ['anal', 'vagina', 'penis', 'orgasm', 'sperm', 'suicide', 'lynching', 'prostitution', 'courtesan', 'pimping']) if (id.has(w)) expect(map.flags[id.get(w)!] & QUIET, w).toBe(QUIET);
  });
});

describe('the text of a card', () => {
  it('is not printed twice, on one card or as the hand-written text of two', () => {
    const wrong: string[] = [];
    const plain = (t: string) => t.toLowerCase().replace(/[^a-z]/g, '');
    for (const e of everything()) {
      const t = e.senses.map((s) => plain(s.text)).filter(Boolean);
      if (new Set(t).size < t.length) wrong.push(words[e.id]);
    }
    expect(wrong).toEqual([]);
    const byHand = JSON.parse(readFileSync(new URL('../pipeline/senses.json', import.meta.url), 'utf8')) as Record<string, string[]>;
    const seen = new Map<string, string>();
    for (const [w, texts] of Object.entries(byHand))
      for (const t of texts.filter((x) => x.startsWith('= '))) {
        // Mic and mike are one thing.
        if (seen.has(t) && w !== 'mike') wrong.push(`${w} and ${seen.get(t)}: ${t}`);
        seen.set(t, w);
      }
    expect(wrong).toEqual([]);
  }, 60000);
});

describe('a card of two spellings', () => {
  it('says nothing of the country that the other spelling belongs to', () => {
    const wrong: string[] = [];
    for (const e of everything()) {
      // One spelling is the American form of the other.
      const american = (w: string) => w.replace(/our(?!s$)/, 'or').replace(/([bct])re$/, '$1er').replace(/([iy])s(e|ed|er|ing|ation)$/, '$1z$2').replace(/ll(ed|er|ing)$/, 'l$1').replace('oeuvr', 'euver').replace(/ogue$/, 'og');
      if (!e.spellings.some((w) => w !== words[e.id] && american(w) === american(words[e.id]) && !w.includes('-'))) continue;
      for (const s of e.senses) if (s.tags.some((t) => ['UK', 'US', 'British', 'American'].includes(t))) wrong.push(`${words[e.id]}: ${s.tags}`);
    }
    expect(wrong).toEqual([]);
  }, 60000);
});

describe('what is left out', () => {
  it('has a list that catches the words it should', () => {
    for (const w of ['nigger', 'nigress', 'kike', 'faggot', 'spic', 'chink', 'coon', 'wetback', 'cunt', 'tranny', 'retard', 'fuckwit']) expect(abuse.test(w), w).toBe(true);
    for (const w of ['night', 'water', 'queen', 'cock', 'scunner']) expect(abuse.test(w), w).toBe(false);
  });
  it('is nowhere on the map, so in no search and no list of nearest words', () => {
    expect(words.filter((w) => abuse.test(w.toLowerCase()))).toEqual([]);
    expect([...lead].flat().filter((w) => abuse.test(w.toLowerCase()))).toEqual([]);
    // Lists of nearest words hold ids of words on the map, checked above. A search for one offers nothing in its place.
    for (const w of ['nigger', 'faggot', 'cunt']) expect(index.search(w), w).toEqual([]);
  });
  it('covers every word a reader took out, as an entry and in the texts of others', () => {
    const gone = section('checks/absent.txt', 'words').join(' ').split(' ');
    const alone = section('checks/absent.txt', 'as word only').join(' ').split(' ');
    const here = new Set([...words, ...[...lead].flat()].map((w) => w.toLowerCase()));
    const squashed = new Set(words.map(squash));
    expect([...gone, ...alone].filter((w) => here.has(w.toLowerCase()))).toEqual([]);
    expect(gone.filter((w) => squashed.has(squash(w)))).toEqual([]);
    const inText = new RegExp(`\\b(${gone.join('|')})\\b`, 'i');
    const found: string[] = [];
    for (const e of everything()) for (const t of [...e.senses.map((s) => s.text), e.etymology]) if (inText.test(t)) found.push(`${words[e.id]}: ${t}`);
    expect(found).toEqual([]);
  }, 60000);
  it('is no people, language or faith: those on the list are all here, and none is called a name', () => {
    const peoples = [...section('peoples.txt', 'keep'), ...section('peoples.txt', 'small')];
    expect(peoples.length).toBeGreaterThan(480);
    expect(peoples.filter((w) => index.find(w) === undefined)).toEqual([]);
    expect([...peoples, 'went', 'mice', 'men'].filter((w) => index.isName(w) || index.isName(w.toLowerCase()))).toEqual([]);
    expect(index.isName('London')).toBe(true);
  });
  it('covers names, brands, places and abbreviations', () => {
    for (const w of ['Austin', 'Susan', 'London', 'Netflix', 'xbox', 'Motorola', 'Wiltshire', 'mbps', 'conference call', 'Paris', 'Peter']) expect(id.has(w), w).toBe(false);
  });
  it('covers inflected forms, which lead to their word', () => {
    for (const [f, base] of [['went', 'go'], ['mice', 'mouse'], ['are', 'be'], ['teeth', 'tooth'], ['children', 'child'], ['said', 'say'], ["don't", 'do'], ["can't", 'can'], ["it's", 'it'], ["i'm", 'I']]) {
      expect(id.has(f), f).toBe(false);
      expect(first(f), f).toBe(base);
      expect(id.has(base), base).toBe(true);
    }
  });
});

/** The first sense a card must show, by a few of its words. */
const FIRST: Record<string, Record<string, RegExp>> = {
  'peoples, languages and faiths': {
    Jew: /Jewish people/, Arab: /Arabian Peninsula/, English: /language/, French: /language of France/, German: /Germany/, Dutch: /people of the Netherlands/, Spanish: /Spain/, Italian: /Italy/,
    Russian: /Russia/, Chinese: /China/, Japanese: /Japan/, Irish: /Irish people/, Welsh: /Wales/, Polish: /Poland/, Turk: /Turkic/, Greek: /Greece/, Latin: /ancient Romans/, Hebrew: /Semitic/,
    Catholic: /Christian/, Protestant: /Christian denominations/, Muslim: /Islam/, Christian: /Christianity/, Hindu: /Hinduism/, Buddhist: /Buddhism/, Islam: /religion/, Judaism: /religion/,
    Christianity: /religion/, Asian: /Asia/, African: /Africa/, American: /United States/, Indian: /India/, Maori: /New Zealand/, Romani: /South Asian origin/,
  },
  'common words': {
    the: /noun/, be: /exist/i, have: /possess/i, go: /move/i, love: /affection|care/i, time: /./, man: /adult male/, day: /./, dog: /Canis/, cat: /carnivorous|mammal|feline/i, bank: /money|financial/i, book: /sheets of paper/,
    hat: /head/, mouse: /rodent/, boat: /water/, forest: /trees/, truck: /motor vehicle/, throw: /hurl/i, tissue: /cells/, chest: /body/, evolution: /change/, emergency: /immediate risk/, coffee: /beverage/,
    conference: /event/, parent: /raises a child/, smooth: /texture/, soldier: /army/, engineer: /profession/, marine: /sea/, gravity: /force|gravitation/, stem: /stalk/, brand: /name/, grandfather: /parent/,
    insight: /observation/, alarm: /device/, lord: /master/, temple: /worship/, march: /walk/i, tooth: /mouth|jaw/, prince: /royal/, hamburger: /sandwich/, queen: /monarch/, mama: /mother/, panda: /raccoon|bear/i,
    senator: /senate/i, moon: /Earth|satellite/i, sun: /star/i, Bible: /holy book of Christianity/, Venus: /planet/, mercury: /metal/, data: /facts and figures/i, better: /./, people: /./, black: /light|dark/i, white: /light|snow|bright/i,
  },
};
for (const [group, list] of Object.entries(FIRST))
  describe(`the first sense of ${group}`, () => {
    for (const [w, pattern] of Object.entries(list)) it(w, () => expect(entry(w).senses[0].text).toMatch(pattern));
  });

describe('cards that were read by hand', () => {
  it('open with the sense they should', () => {
    const wrong: string[] = [];
    for (const line of list('checks/first_senses.txt')) {
      const [w, pattern] = line.split(/: (.*)/);
      const got = id.has(w) ? entry(w).senses[0].text : 'not on the map';
      if (!new RegExp(pattern, 'i').test(got)) wrong.push(`${w}: ${got}`);
    }
    expect(wrong).toEqual([]);
  });
  it('are unchanged for the commonest 3,000 words; read any that differ, then write them to the list', () => {
    const wrong: string[] = [];
    const read = list('checks/common_senses.txt');
    expect(read.length).toBe(3000);
    for (const line of read) {
      const [w, text] = line.split('\t');
      const got = id.has(w) ? entry(w).senses[0].text : 'not on the map';
      if (got !== text) wrong.push(`${w}: ${got}`);
    }
    expect(wrong).toEqual([]);
  }, 60000);
});

describe('nearest words of common words', () => {
  const EXPECT: Record<string, string[]> = {
    love: ['affection', 'adore', 'hate'], king: ['queen', 'monarch'], water: ['pond'], house: ['mansion', 'cottage'], mother: ['father', 'mom'], money: ['cash'], time: ['hour'], good: ['bad', 'great'],
    black: ['white'], dog: ['puppy'], happy: ['glad'], music: ['tune'],
  };
  for (const [w, list] of Object.entries(EXPECT))
    it(w, () => expect(entry(w).near[0].map((i) => words[i])).toEqual(expect.arrayContaining(list)));
  it('run from common to rare, so that the dial can turn through them', () => {
    const mean = (ids: number[]) => ids.reduce((a, i) => a + map.rarity[i], 0) / ids.length;
    for (const w of ['love', 'water', 'house', 'king']) {
      const [a, b, c] = entry(w).near;
      expect(mean(a)).toBeLessThan(mean(b));
      expect(mean(b)).toBeLessThan(mean(c));
    }
  });
});
