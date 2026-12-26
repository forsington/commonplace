![The whole map of 179,810 English words](docs/overview.png)

# Commonplace

Look up 179,810 English words on a map of meaning.

```
npm install && npm run dev
```

Then open http://localhost:5312. The built data is in the repository.

![The card for robot, with its definition, origin, rarity, use in books since 1800 and nearest words](docs/robot.jpg)

Drag to move and scroll to zoom. Search for a word to read its definition, origin, rarity, use since 1800 and nearest words. Turn the dial and the words nearest to rain go from storm and hail to mizzly and smirr. Words you keep are stored in your browser and can be saved as text or CSV. The address bar holds the word, so a link opens the map there.

![The dial running from the commonest words nearly to the rarest and back to everyday ones](docs/dial.gif)

On opening, the dial runs once from common to rare and back. Press anywhere to stop it.

Keys: arrows move, `+` and `-` zoom, `0` shows the whole map, `[` and `]` turn the dial, `/` searches, `Esc` closes the card. Search also follows inflected forms, contractions, other spellings and common misspellings. Went leads to go, don't leads to do, and colour and color lead to one point. A link does what search does, so `#harder` opens hard. Names of people, places and brands are not on the map. A name that is also a form of a word gets both answers, as gibbons does.

## Method

The rules, counts and exceptions are in [docs/how-it-is-made.md](docs/how-it-is-made.md).

1. The words come from Wiktionary. A word must occur often enough in Google Books or be known to wordfreq. Neither counts hyphenated words, so those need translations in Wiktionary. A word that the source in step 3 does not know must pass a higher bar. 18 rare words, such as psithurism and apricity, are kept by hand. The spellings of a word share one point.
2. Wiktionary does not say which sense of a word is the usual one, so the order on the card is worked out from print and translations. 924 words were set by hand. 728 cards have a definition written or mended for this map. Those are not Wiktionary's wording.
3. Each word gets 300 numbers for its meaning. They blend its ConceptNet Numberbatch vector with the vectors of the words in its definitions. 14,565 words are placed by definition alone.
4. UMAP flattens that to a plane from a fixed seed.
5. Rarity is the mean, on a logarithmic scale, of wordfreq and Google Books, 1900 to 2019.
6. Regions are found by clustering. The AI that built this named 409 of them from their words. Nine have no clear subject and no name.

Left out: phrases, inflected forms, abbreviations, misspellings, names of people, places and brands, and 5,260 words that are mainly slurs against groups of people, vulgar abuse, or about sexual violence. Plain insults such as idiot stay. So do names of peoples, languages and faiths, except a few spellings, and archaic words, with the tag shown. Plain words about sex, the body and violence are lettered only close up.

Numberbatch was chosen because it covers rare words, its licence allows commercial use, and a set of probe words had sensible neighbours. No other vectors were compared.

## Commands

| | |
| --- | --- |
| `npm test` | Tests of the site, and checks on every entry of the built data |
| `npm run test:pipeline` | Rules for what a text may say, text cutting, regions, same seed gives same layout (needs [uv](https://docs.astral.sh/uv/)) |
| `npm run smoke` | Drives the running site in the installed Edge, without a window. Start `npm run dev` first. For another browser, add `-- --browser chrome`, or `firefox` or `webkit` after `npx playwright-core install firefox webkit` |
| `npm run build` | Static site in `dist`, about 33 MB |
| `node tools/serve.mjs` | Serves `dist` under `/commonplace/`, as GitHub Pages would |
| `npm run poster` | The map as a vector PDF, 100 x 70 cm, in `poster/` (needs uv) |

`src/config.ts` has three empty slots, for a support page, a poster shop and the address of the site. A slot that is empty shows nothing.

## Publishing

Upload `dist/` to any static host. All paths are relative, so it runs at the root of a domain or in a folder.

Before you publish, set `siteUrl` in `src/config.ts` to the final address and build. Most chats and social sites find the picture for a posted link only by its full address.

For GitHub Pages, after pushing:

1. In the repository's Settings, under Pages, set the source to "GitHub Actions".
2. In the Actions tab, run the workflow "Pages".

The workflow runs only when started by hand.

GitHub's terms do not allow Pages for a site that is mainly a shop or a paid service. Donation links are allowed. `NEEDS.md` lists what a full version would take.

## Data

The sources, the commands and their order are in [docs/how-it-is-made.md](docs/how-it-is-made.md#rebuilding-the-data). The Wiktionary extract is refreshed at its source, so a new download gives a different map.

## Flaws

- A plane cannot hold 300 dimensions. Of a word's 16 nearest words, 44% are among its 50 nearest on the map. Of the words on its card, which also reach for rarer ones, 19% are. The card draws lines to them.
- A common word with many meanings gets one place, which is usually a compromise.
- Near means related, so opposites are often neighbours. Some neighbours are only linked by a passing word in a definition.
- The first sense was read by the AI for the 3,000 commonest words and for the peoples, languages and faiths. Further down, a card may open with a minor sense.
- What counts as abuse was judged by rules and by the AI that wrote the list. A harmful sense in unusual wording may have slipped through, and some harmless rare words may be missing.
- A name that is also a word letter by letter opens the word, as Mark opens mark, and nothing says that it is a name. Some names, among them those of small places, may get no answer. A few inflected forms do not open the word they belong to.
- Where a common name or foreign word is spelled like an English word, the word can look commoner than it is. Some foreign words and a few errors from scanned books remain at the rare end.
- The rarity of hyphenated words is an estimate, because neither source counts them.
- Words that belong together, such as north, south, east and west, are named together or not at all, so they may have no name until you zoom in.
- Tested in headless Edge, Firefox and WebKit on one Mac, and at phone size in the same browsers. Not tested in Safari itself or on a real phone. The Pages workflow has not been run.

## Credits

Words, definitions and etymologies from [Wiktionary](https://en.wiktionary.org/) contributors (CC BY-SA 4.0), through [Wiktextract](https://kaikki.org/dictionary/English/). Vectors from [ConceptNet Numberbatch](https://github.com/commonsense/conceptnet-numberbatch) by [Luminoso Technologies, Inc.](http://luminoso.com) (CC BY-SA 4.0). Frequencies from [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer (CC BY-SA 4.0), which draws on [OpenSubtitles](http://www.opensubtitles.org/) and on SUBTLEX, freely available data by Marc Brysbaert and others, and [Google Books Ngrams](https://books.google.com/ngrams) (CC BY 3.0). The names that search is tested with come from the U.S. Census Bureau, [Unicode CLDR](https://cldr.unicode.org/) (Unicode License v3), [GeoNames](https://www.geonames.org/) (CC BY 4.0) and Wikipedia (CC BY-SA 4.0). Set in [Source Serif 4](https://github.com/adobe-fonts/source-serif) (OFL). Details in [DATA-LICENSES.md](DATA-LICENSES.md).

Code is MIT, the built data CC BY-SA 4.0. This was built by AI agents working unattended in December 2026.
