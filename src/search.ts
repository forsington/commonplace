/** Finding a word from what has been typed. */

/** Lower case, accents off, curly quotes straight. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/’/g, "'")
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** The 32-bit FNV-1a hash of a word's letters, as pack.py writes it. */
export function hash(word: string): number {
  let h = 0x811c9dc5;
  for (const c of fold(word).replace(/[^a-z]/g, '')) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h;
}

/** Words that a regular form may come from. pipeline/pack.py cuts the same way, and ships each form for which this gives the wrong word. */
export function stems(w: string): string[] {
  const out: string[] = [];
  const add = (s: string) => s.length > 1 && s !== w && !out.includes(s) && out.push(s);
  const undouble = (s: string) => /([bdfglmnprtz])\1$/.test(s) && add(s.slice(0, -1));
  if (w.endsWith('ies') || w.endsWith('ied')) add(w.slice(0, -3) + 'y');
  if (w.endsWith('ier') || w.endsWith('iest')) add(w.replace(/ie(r|st)$/, 'y'));
  if (w.endsWith('es')) add(w.slice(0, -2));
  if (w.endsWith('s')) add(w.slice(0, -1));
  for (const end of ['ed', 'er', 'est', 'ing']) {
    if (!w.endsWith(end)) continue;
    const s = w.slice(0, -end.length);
    undouble(s);
    add(s + 'e');
    add(s);
  }
  return out;
}

/** True when a and b differ by one letter: changed, missing, extra, or two swapped. */
export function oneSlip(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/** Beyond this many words from the commonest, a second reading of a form is not offered: faces is no plural of fac. */
const COMMON = 20000;

/** A name that is no word of the map letter by letter. */
export interface Name {
  /** 1: the name goes first. 2: it does when typed with its capital, and the word when typed small. 3: the word goes first. */
  rank: number;
  /** The word that the name is a form of (gibbon for Gibbons), or that a slip of the keyboard meant (grammar for Grammer). */
  word?: string;
}

const NONE: ReadonlyMap<string, Name> = new Map();

export class SearchIndex {
  private folded: string[];
  private byFold = new Map<string, number>();
  private byWord = new Map<string, number>();
  /** Names without their accents: nguyen for Nguyễn. */
  private plain = new Map<string, Name>();

  /** `words` run from the commonest to the rarest, so the first match is the commonest. */
  constructor(
    private words: readonly string[],
    private forms: ReadonlyMap<string, string> = new Map(),
    private names: ReadonlyMap<string, Name> = NONE,
    private abuse: ReadonlySet<number> = new Set(),
  ) {
    this.folded = words.map(fold);
    for (let i = words.length - 1; i >= 0; i--) {
      this.byFold.set(this.folded[i], i);
      this.byWord.set(words[i], i);
    }
    this.setForms(forms, names, abuse);
  }

  /** `names` are in small letters, with their accents. */
  setForms(forms: ReadonlyMap<string, string>, names: ReadonlyMap<string, Name>, abuse: ReadonlySet<number>) {
    this.forms = forms;
    this.names = names;
    this.abuse = abuse;
    this.plain = new Map([...names].filter(([w]) => fold(w) !== w).map(([w, n]) => [fold(w), n]));
  }

  /** What is known of a query as a name, unless it is a word of the map letter by letter. */
  private named(query: string): Name | undefined {
    const low = query.trim().replace(/\s+/g, ' ').replace(/’/g, "'").toLowerCase();
    const look = (w: string) => {
      const card = this.byFold.get(fold(w));
      if (this.byWord.has(w) || (card !== undefined && this.words[card].toLowerCase() === w)) return undefined;
      return this.names.get(w) ?? this.plain.get(fold(w)) ?? this.names.get(fold(w));
    };
    return look(low) ?? (/'s$|s'$/.test(low) ? look(low.replace(/'s$|(?<=s)'$/, '')) : undefined);
  }

  /** Whether the name goes before any word: Canada is no cañada, and Hans no form of Han. */
  private nameFirst(query: string): boolean {
    const rank = this.named(query)?.rank;
    return rank === 1 || (rank === 2 && /^\p{Lu}/u.test(query.trim()));
  }

  /** The words that a query stands for, the likeliest first: the word itself, else the word that it is a form or a spelling of. */
  private meant(query: string): number[] {
    const typed = query.trim();
    const same = this.byWord.get(typed);
    if (same !== undefined) return [same];
    if (this.nameFirst(typed)) return [];
    const q = fold(typed);
    const card = this.byFold.get(q);
    const base = this.forms.get(q);
    const led = base === undefined ? undefined : this.byWord.get(base);
    // "lent" is a form of lend before it is Lent, unless typed with the capital.
    if (card !== undefined) return led !== undefined && typed === typed.toLowerCase() ? [led, card] : [card];
    if (q.endsWith("'s") || q.endsWith("s'")) {
      const owner = q.endsWith("'s") ? q.slice(0, -2) : q.slice(0, -1);
      return led === undefined && owner ? this.meant(owner) : led === undefined ? [] : [led];
    }
    // "Poles" are more than one Pole, and "poles" more than one pole.
    const capital = (id: number) => (/^\p{Lu}/u.test(typed) ? this.byWord.get(this.words[id][0].toUpperCase() + this.words[id].slice(1)) ?? id : id);
    const cut = stems(q).map((s) => this.byFold.get(s)).filter((id) => id !== undefined).sort((a, b) => a - b);
    const all = led === undefined ? cut : [led, ...cut.filter((id) => id !== led && id < COMMON)];
    return all.length ? [...new Set([capital(all[0]), ...all])] : all;
  }

  /** The word a query leads to. Links, the search and the Enter key all ask here. */
  find(query: string): number | undefined {
    return this.meant(query)[0];
  }

  /** A name that was left out of the map. A word may go before it: see find(). */
  isName(query: string): boolean {
    return this.named(query) !== undefined;
  }

  /** A word that was left out as abuse, or a form of one. Nothing is offered in its place. */
  isAbuse(query: string): boolean {
    const q = fold(query.trim());
    if (!q || this.find(query) !== undefined || this.isName(query)) return false;
    return [q, q.replace(/'s$/, ''), ...stems(q)].some((s) => this.abuse.has(hash(s)));
  }

  /** The id of exactly this word, or undefined. */
  exact(word: string): number | undefined {
    return this.byWord.get(word) ?? this.byFold.get(fold(word));
  }

  search(query: string, limit = 8): number[] {
    const q = fold(query.trim()).replace(/\s+/g, ' ');
    if (!q || this.isAbuse(query)) return [];
    const out: number[] = [];
    const add = (id: number | undefined) => {
      if (id !== undefined && out.length < limit && !out.includes(id)) out.push(id);
    };
    this.meant(query).forEach(add);
    // Below a name: the word that it is a form of or a slip for, and the word of the same letters but for an accent.
    const name = this.named(query);
    if (name?.word !== undefined) add(this.byWord.get(name.word));
    if (name) add(this.byFold.get(q));
    // "Mother in law" and "ice cream" are looked for as one word, with hyphens and without.
    const joined = q.includes(' ') ? [q.replaceAll(' ', '-'), q.replaceAll(' ', '')] : [];
    for (const s of joined) this.meant(s).slice(0, 1).forEach(add);
    const f = this.folded;
    for (let i = 0; i < f.length && out.length < limit; i++) if (f[i].startsWith(q) || (joined.length && f[i].startsWith(joined[0]))) add(i);
    // A name is no slip of the keyboard.
    if (out.length || this.isName(query)) return out;
    if (q.length > 4) for (let i = 0; i < f.length && out.length < limit; i++) if (oneSlip(q, f[i])) add(i);
    if (!out.length && q.length > 3) for (let i = 0; i < f.length && out.length < limit; i++) if (f[i].includes(q)) add(i);
    return out;
  }
}
