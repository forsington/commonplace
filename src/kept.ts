/** The reader's own collection, held in this browser. */
import type { Entry } from './data';

export const KEY = 'commonplace.kept';

export interface KeptWord {
  word: string;
  /** Day it was kept, YYYY-MM-DD. */
  on: string;
}

export function parseKept(text: string | null): KeptWord[] {
  try {
    const list = JSON.parse(text ?? '[]');
    return Array.isArray(list) ? list.filter((k) => k && typeof k.word === 'string' && typeof k.on === 'string') : [];
  } catch {
    return [];
  }
}

export class Kept {
  list: KeptWord[];
  onchange: () => void = () => {};
  /** The last change could not be stored, so the list in hand is the only one. */
  private unsaved = false;

  constructor(private store: Pick<Storage, 'getItem' | 'setItem'> | null) {
    this.list = parseKept(store?.getItem(KEY) ?? null);
  }

  has(word: string) {
    return this.list.some((k) => k.word === word);
  }

  /** Read the list again: another tab may have changed it. */
  reload() {
    if (!this.store) return;
    try {
      this.list = parseKept(this.store.getItem(KEY));
    } catch {
      // Storage has been blocked since: go on with the list in hand.
    }
  }

  toggle(word: string) {
    if (!this.unsaved) this.reload();
    this.list = this.has(word)
      ? this.list.filter((k) => k.word !== word)
      : [{ word, on: new Date().toISOString().slice(0, 10) }, ...this.list];
    try {
      this.store?.setItem(KEY, JSON.stringify(this.list));
      this.unsaved = false;
    } catch {
      // Storage is full or blocked: the list still works until the page closes.
      this.unsaved = true;
    }
    this.onchange();
  }
}

export const wiktionaryUrl = (word: string) => `https://en.wiktionary.org/wiki/${encodeURIComponent(word.replace(/ /g, '_'))}#English`;

export interface Row extends KeptWord {
  entry?: Entry;
  rarity: string;
}

const define = (r: Row) => r.entry?.senses.map((s) => s.text).join(' ') ?? '';

const BY_SA = 'CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/';
const WORDS = `from Wiktionary contributors, https://en.wiktionary.org/, shortened and some rewritten, ${BY_SA}`;
const FREQUENCY = `Frequency averaged from wordfreq by Robyn Speer, ${BY_SA}, which draws on OpenSubtitles and on SUBTLEX, freely available data by Marc Brysbaert and others, and from Google Books Ngrams, CC BY 3.0, https://creativecommons.org/licenses/by/3.0/`;

/** The list ends with the credit that the licences ask for. */
export function toText(rows: Row[]): string {
  return rows.map((r) => (r.entry ? `${r.word} (${r.entry.senses[0]?.pos ?? ''})\n${define(r)}\n` : `${r.word}\n`)).join('\n') + `\nDefinitions ${WORDS}\n`;
}

/** A cell that a spreadsheet would read as a formula is kept as text. */
const cell = (s: string) => {
  const safe = /^[=+\-@\t]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(rows: Row[]): string {
  const head = ['word', 'part of speech', 'definition', 'etymology', 'frequency', 'kept on', 'source'];
  const body = rows.map((r) => [r.word, r.entry?.senses[0]?.pos ?? '', define(r), r.entry?.etymology ?? '', r.rarity, r.on, wiktionaryUrl(r.word)]);
  // The credit is a row of its own, as wide as the others.
  const credit = [`Definitions and etymologies ${WORDS}. ${FREQUENCY}`, ...head.slice(1).map(() => '')];
  return [head, ...body, credit].map((line) => line.map(cell).join(',')).join('\r\n') + '\r\n';
}
