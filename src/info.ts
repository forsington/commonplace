/** The panel behind the info button: how the map was made and from what. */
import { config } from './config';
import type { Meta } from './data';
import { el, icon } from './dom';

const link = (text: string, href: string) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
const base = import.meta.env.BASE_URL;
const SA4 = () => link('CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/');

export function fillInfo(dialog: HTMLDialogElement, meta: Meta) {
  const f = meta.facts;
  const n = (v: number) => v.toLocaleString('en');
  const key = (colour: string, text: string) => el('span', { style: `--c:${colour}` }, text);
  const shut = el('button', { type: 'button', title: 'Close', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('close'));
  dialog.replaceChildren(
    el('header', {}, el('h2', {}, 'About the map'), el('div', { className: 'icons' }, shut)),
    el('p', {}, `Each of the ${n(meta.count)} points is an English word. Words that lie close together are related in meaning or in use, so opposites often sit side by side. The AI that built the map named the regions.`),
    el('p', { className: 'key' }, key('#ffe0b3', 'noun'), key('#5ca3ff', 'verb'), key('#ff803d', 'adjective'), key('#57eba8', 'adverb'), key('#cc8fff', 'other')),
    el('h3', {}, 'Meaning'),
    el('p', {}, `The place of a word comes from its ConceptNet Numberbatch vector, blended with the vectors of the words in its own definition. ${n(f.definitionOnly)} words were placed by definition alone. UMAP flattened the 300 dimensions to two, so distances across the whole map mean little. The nearest words on a card come from the 300 dimensions, and some of them lie far away on the map.`),
    el('h3', {}, 'Rarity'),
    el('p', {}, `How often a word is used, averaged from wordfreq and Google Books, 1900 to 2019. ${n(f.inBooks)} of the words were found in Google Books. The rarity of hyphenated words is an estimate.`),
    el('h3', {}, 'Left out'),
    el('p', {}, `A word must have been printed at least 1,000 times in Google Books since 1900 or be known to wordfreq. Neither counts hyphenated words, so those need two translations in Wiktionary. Words without a vector must pass a higher bar. ${n(f.loved)} rare words are kept by hand. Phrases, abbreviations, inflected forms and names are left out, except names of peoples, languages and faiths. So are ${n(f.leftOut)} words that are mainly slurs against groups of people, vulgar abuse, or about sexual violence. The spellings of a word share one point.`),
    el('h3', {}, 'Sources'),
    el(
      'ul',
      {},
      el('li', {}, 'Definitions and etymologies: ', link('Wiktionary', 'https://en.wiktionary.org/'), ' contributors, ', SA4(), ', shortened, and for a few hundred words rewritten; extracted by ', link('Wiktextract', 'https://kaikki.org/dictionary/English/'), '.'),
      el('li', {}, 'Vectors: ', link('ConceptNet Numberbatch 19.08', 'https://github.com/commonsense/conceptnet-numberbatch'), ' by Luminoso Technologies, Inc., ', SA4(), ', blended and flattened as told above.'),
      el('li', {}, 'Frequency: ', link('wordfreq', 'https://github.com/rspeer/wordfreq'), ' by Robyn Speer, ', SA4(), ', which draws on OpenSubtitles and on SUBTLEX, freely available data by Marc Brysbaert and others; and ', link('Google Books Ngrams', 'https://books.google.com/ngrams'), ', ', link('CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/'), '; averaged.'),
      el('li', {}, 'Names that search knows, put into one list: the U.S. Census Bureau; ', link('Unicode CLDR', 'https://cldr.unicode.org/'), ', ', link('Unicode License v3', `${base}licenses/Unicode-3.0.txt`), '; ', link('GeoNames', 'https://www.geonames.org/'), ', ', link('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'), '; and ', link('Wikipedia', 'https://en.wikipedia.org/'), ' contributors, ', SA4(), '.'),
      el('li', {}, 'The data of this map is adapted from these and shared under ', SA4(), '. Typeface: ', link('Source Serif 4', 'https://github.com/adobe-fonts/source-serif'), ' by Adobe, ', link('SIL Open Font License', `${base}licenses/SourceSerif4-OFL.txt`), '.'),
    ),
    ...(config.supportUrl || config.posterUrl
      ? [el('p', { style: 'display:flex;gap:24px;margin-top:22px' }, config.posterUrl && link('Buy the printed map', config.posterUrl), config.supportUrl && link('Support this project', config.supportUrl))]
      : []),
  );
}
