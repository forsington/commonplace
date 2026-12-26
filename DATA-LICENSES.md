# Data licences

The code is MIT (see `LICENSE`). The built data in `public/data`, and anything made from it such as the poster, the pictures in `docs` and the card shown with a posted link (`public/card.jpg`), is not: it is adapted from the sources below and is shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Commercial use is allowed. Whoever passes the data or the poster on must name the sources, say that changes were made, and keep the same licence.

| Source | Used for | Licence | Asks for |
| --- | --- | --- | --- |
| [Wiktionary](https://en.wiktionary.org/), by its contributors | Words, definitions, etymologies | [CC BY-SA 4.0](https://en.wiktionary.org/wiki/Wiktionary:Copyrights) (also GFDL) | Attribution, share-alike |
| [Wiktextract at kaikki.org](https://kaikki.org/dictionary/English/) | The machine-readable extract of Wiktionary | Same as Wiktionary | A link, and in academic work, a citation of Ylonen 2022 |
| [ConceptNet Numberbatch 19.08](https://github.com/commonsense/conceptnet-numberbatch), by Luminoso Technologies, Inc. | Word vectors | CC BY-SA 4.0 | Attribution, share-alike |
| [wordfreq](https://github.com/rspeer/wordfreq), by Robyn Speer | Frequency of common words | Data CC BY-SA 4.0, code Apache 2.0 | Attribution, share-alike |
| [Google Books Ngrams, version 20200217](https://storage.googleapis.com/books/ngrams/books/datasetsv3.html) | Frequency of rare words, use per decade | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Attribution |
| [Source Serif 4](https://github.com/adobe-fonts/source-serif), by Adobe | Typeface | SIL Open Font License 1.1 (`public/licenses`) | Keep the licence with the font |

wordfreq is itself drawn from several sources, two of which ask to be named by anyone who builds on it:

- The SUBTLEX word lists, created by Marc Brysbaert and colleagues. SUBTLEX is freely available data, to be had at <http://crr.ugent.be/programs-data/subtitle-frequencies>.
- [OPUS OpenSubtitles 2018](http://opus.nlpl.eu/OpenSubtitles.php), whose data comes from [OpenSubtitles](http://www.opensubtitles.org/).

These addresses are the ones wordfreq gives. On 26 December 2026 the first two did not answer: the Ghent group's old site has been taken down and its new one, <https://crr.ugent.be/>, has no page for the lists yet, and the OPUS host refused the connection.

The card carries a short credit in its corner. In full: words from Wiktionary contributors, CC BY-SA 4.0; vectors from ConceptNet Numberbatch by Luminoso Technologies, Inc., CC BY-SA 4.0; frequency from wordfreq by Robyn Speer, CC BY-SA 4.0, with OpenSubtitles and with SUBTLEX by Marc Brysbaert and others, and from Google Books Ngrams, CC BY 3.0. The card is an adaptation of those works, shared under CC BY-SA 4.0.

The lists of names in `pipeline/checks`, with which search is tested and which tell it what is a name, come from:

- The U.S. Census Bureau, Frequently Occurring Surnames from the 1990 Census. In the public domain.
- [Unicode CLDR 48](https://cldr.unicode.org/), English names of countries and territories, under the [Unicode License v3](https://www.unicode.org/license.txt), whose notice is in `public/licenses/Unicode-3.0.txt`.
- [GeoNames](https://www.geonames.org/), the hundred largest cities, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- The English [Wikipedia](https://en.wikipedia.org/), first names and surnames from the lists named in `world_names.txt`, under CC BY-SA 4.0. The names were put in order by language and stripped of notes.

Changes made: definitions are shortened, some senses are left out and at most three are kept per word, plus one where a first sense was added by hand. 728 words have definitions written or mended for this map, which are not the wording of Wiktionary's contributors. Vectors are blended and flattened to a plane. Wordfreq and Google Books are averaged on a logarithmic scale and the result is mixed with the rank of the word.

Tatu Ylonen: Wiktextract: Wiktionary as Machine-Readable Structured Data. Proceedings of the 13th Conference on Language Resources and Evaluation (LREC), pp. 1317-1325, Marseille, 20-25 June 2022.

Numberbatch is described in Robyn Speer, Joshua Chin and Catherine Havasi: ConceptNet 5.5: An Open Multilingual Graph of General Knowledge. AAAI 2017.
