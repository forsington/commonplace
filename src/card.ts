/** The word card. */
import { type Lexicon, type Entry, NOT_IN_BOOKS, PLACED_BY_DEFINITION, RARITY_ESTIMATED, oneIn, zipfOf } from './data';
import { el, icon } from './dom';
import { emphasis } from './emphasis';
import { wiktionaryUrl } from './kept';

export interface CardActions {
  go(id: number): void;
  keep(word: string): void;
  isKept(word: string): boolean;
  close(): void;
}

/** Google Books 1900 to 2019 holds 1.74 trillion words. Of a word it never saw, this is all that can be said. */
const UNSEEN = '1 in 2 trillion';

/** What the card says about how often a word is used. */
export function usage(lexicon: Lexicon, id: number): { text: string; title: string } {
  const flags = lexicon.flags[id];
  const rate = flags & NOT_IN_BOOKS && !(flags & RARITY_ESTIMATED) ? UNSEEN : oneIn(zipfOf(lexicon.meta, lexicon.rarity[id]));
  if (flags & RARITY_ESTIMATED)
    return { text: `roughly ${rate} words`, title: lexicon.words[id].includes('-') ? 'An estimate from its parts. The sources do not count hyphenated words.' : 'An estimate. The sources do not tell this word from others that are spelled the same.' };
  if (flags & NOT_IN_BOOKS) return { text: `rarer than ${rate} words`, title: 'Not found among the 1.74 trillion words of Google Books, 1900 to 2019.' };
  return { text: `${rate} words`, title: 'From wordfreq and Google Books, 1900 to 2019.' };
}

/**
 * Which of the nearest words are shown. Words near the dial come first, and among
 * them the closest in meaning; turning the dial brings in rarer cousins.
 */
export function pickNear(lexicon: Pick<Lexicon, 'rarity'>, near: readonly (readonly number[])[], dial: number, count = 12): number[] {
  return near
    .flatMap((tier) => tier.map((id, order) => ({ id, s: order / 10 + 10 * Math.max(0, Math.abs(lexicon.rarity[id] - dial) - 0.18) })))
    .sort((a, b) => a.s - b.s)
    .slice(0, count)
    .map((n) => n.id);
}

export class Card {
  private nearBox: HTMLElement | null = null;
  private chart: HTMLCanvasElement | null = null;
  private entry: Entry | null = null;
  private keep: HTMLButtonElement | null = null;
  id = -1;

  constructor(
    readonly root: HTMLElement,
    private lexicon: Lexicon,
    private on: CardActions,
  ) {
    new ResizeObserver(() => this.draw()).observe(root);
  }

  hide() {
    this.root.hidden = true;
    this.id = -1;
  }

  /** Bring the keep button in line with the list. */
  mark() {
    if (!this.keep || this.id < 0) return;
    const kept = this.on.isKept(this.lexicon.words[this.id]);
    const name = kept ? 'Stop keeping this word' : 'Keep this word';
    this.keep.classList.toggle('on', kept);
    this.keep.title = name;
    this.keep.setAttribute('aria-label', name);
  }

  /** Show the word at once; the entry follows when its shard arrives. */
  show(id: number, entry: Entry | null, near: number[], dial: number, failed = false) {
    const word = this.lexicon.words[id];
    const fresh = id !== this.id;
    this.id = id;
    this.entry = entry;
    const held = this.root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.part : undefined;
    const keep = el('button', { type: 'button', onclick: () => this.on.keep(word) }, icon('keep'));
    keep.dataset.part = 'keep';
    this.keep = keep;
    this.mark();
    const shut = el('button', { type: 'button', title: 'Close', 'aria-label': 'Close', onclick: () => this.on.close() }, icon('close'));
    shut.dataset.part = 'close';
    const use = usage(this.lexicon, id);
    this.chart = el('canvas', { role: 'img', 'aria-label': 'How rare the word is, and its use in books by decade, 1800s to 2010s' });
    this.nearBox = el('div', { className: 'near' });
    const placed = this.lexicon.flags[id] & PLACED_BY_DEFINITION;
    this.root.replaceChildren(
      el('header', {}, el('h2', { className: word.length > 15 ? 'long' : '' }, word), el('div', { className: 'icons' }, keep, shut)),
      ...(entry
        ? [
            el(
              'ul',
              { className: 'senses' },
              ...entry.senses.map((s, i) => {
                const label = [i === 0 || s.pos !== entry.senses[i - 1].pos ? s.pos : '', ...s.tags].filter(Boolean).join(', ');
                return el('li', {}, label && el('i', {}, label + ' '), s.text);
              }),
            ),
            entry.spellings.length ? el('p', { className: 'also' }, `Also spelled ${entry.spellings.join(', ')}`) : null,
            entry.etymology ? el('p', { className: 'origin' }, entry.etymology) : null,
          ]
        : failed
          ? [el('p', { className: 'origin' }, 'The definition could not be loaded.')]
          : []
      ).filter((n) => n !== null),
      el('div', { className: 'usage', title: use.title }, this.chart, el('p', {}, el('span', {}, use.text))),
      ...(failed ? [] : [el('h3', {}, 'Nearest words')]),
      this.nearBox,
      el(
        'a',
        { className: 'out', href: wiktionaryUrl(word), target: '_blank', rel: 'noopener', title: placed ? 'This word was placed by its definition.' : undefined },
        'Read on Wiktionary',
        el('span', { 'aria-hidden': 'true' }, '→'),
      ),
    );
    this.root.hidden = false;
    // The card is rebuilt when its text arrives; the focus stays where it was.
    if (held) this.root.querySelector<HTMLElement>(`[data-part=${held}]`)?.focus();
    if (fresh) this.root.scrollTop = 0;
    this.setNear(near, dial);
    this.draw();
  }

  setNear(near: number[], dial: number) {
    if (!this.nearBox) return;
    const have = [...this.nearBox.children].map((b) => (b as HTMLElement).dataset.id).join();
    if (have !== near.join())
      this.nearBox.replaceChildren(
        ...near.map((id) => {
          const b = el('button', { type: 'button', onclick: () => this.on.go(id) }, this.lexicon.words[id]);
          b.dataset.id = String(id);
          return b;
        }),
      );
    near.forEach((id, i) => {
      (this.nearBox!.children[i] as HTMLElement).style.opacity = String(0.72 + 0.28 * emphasis(this.lexicon.rarity[id], dial));
    });
  }

  /** One drawing: the rarity scale with this word on it, and its use by decade when known. */
  private draw() {
    const canvas = this.chart;
    if (!canvas || !canvas.clientWidth) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const dpr = Math.min(3, devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const c = canvas.getContext('2d')!;
    c.scale(dpr, dpr);
    const r = this.lexicon.rarity[this.id];
    // Rarity, left half: the same scale as the dial.
    const split = Math.round(w * 0.46);
    c.fillStyle = 'rgba(239,230,214,0.2)';
    c.fillRect(0, h - 8, split, 1.5);
    c.fillStyle = '#efe6d6';
    c.fillRect(0, h - 8, split * r, 1.5);
    c.fillStyle = '#f0b65a';
    c.beginPath();
    c.arc(Math.max(4, Math.min(split - 4, split * r)), h - 7.25, 4, 0, Math.PI * 2);
    c.fill();
    const d = this.entry?.decades;
    if (!d?.length) return;
    // Use by decade, right half.
    const x0 = split + 26;
    const x = (i: number) => x0 + (i / (d.length - 1)) * (w - x0 - 1.5);
    const y = (v: number) => h - 7.25 - (v / 99) * (h - 12);
    c.beginPath();
    d.forEach((v, i) => (i ? c.lineTo(x(i), y(v)) : c.moveTo(x(i), y(v))));
    c.strokeStyle = '#efe6d6';
    c.lineWidth = 1.3;
    c.lineJoin = 'round';
    c.stroke();
    c.lineTo(x(d.length - 1), h - 6.5);
    c.lineTo(x0, h - 6.5);
    c.fillStyle = 'rgba(239,230,214,0.1)';
    c.fill();
    const p = canvas.nextElementSibling!;
    if (p.children.length === 1) p.append(el('span', { title: 'Share of all printed words, by decade, from Google Books' }, 'books, 1800 to 2019'));
  }
}
