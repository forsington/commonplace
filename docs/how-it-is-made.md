# How Commonplace is made

The details of each step follow the summary, under the same numbers. Steps 4 and 6 are told in full in the summary.

## Summary

1. The words come from Wiktionary. A word must occur often enough in Google Books or be known to wordfreq. Neither counts hyphenated words, so those need translations in Wiktionary. A word that the source in step 3 does not know must pass a higher bar. 18 rare words, such as psithurism and apricity, are kept by hand. The spellings of a word share one point.
2. Wiktionary does not say which sense of a word is the usual one, so the order on the card is worked out from print and translations. 924 words were set by hand. 728 cards have a definition written or mended for this map. Those are not Wiktionary's wording.
3. Each word gets 300 numbers for its meaning. They blend its ConceptNet Numberbatch vector with the vectors of the words in its definitions. 14,565 words are placed by definition alone.
4. UMAP flattens that to a plane from a fixed seed.
5. Rarity is the mean, on a logarithmic scale, of wordfreq and Google Books, 1900 to 2019.
6. Regions are found by clustering. The AI that built this named 409 of them from their words. Nine have no clear subject and no name.

Left out: phrases, inflected forms, abbreviations, misspellings, names of people, places and brands, and 5,260 words that are mainly slurs against groups of people, vulgar abuse, or about sexual violence. Plain insults such as idiot stay. So do names of peoples, languages and faiths, except a few spellings, and archaic words, with the tag shown. Plain words about sex, the body and violence are lettered only close up.

Numberbatch was chosen because it covers rare words, its licence allows commercial use, and a set of probe words had sensible neighbours. No other vectors were compared.

## Step 1: the words

English entries are read from a Wiktionary extract. A word is on the map only if it has been in print. It must occur at least 1,000 times in Google Books from 1900 to 2019, or be known to wordfreq. Neither counts hyphenated words, so those need two translations in Wiktionary instead. A word without a vector (step 3) must also occur at least 6,000 times in Google Books from 1800 to 2019, be known to wordfreq, or have a sense that Wiktionary marks as obsolete, archaic, dialectal, poetic, literary, historical, Scottish or a nonce word. If it is hyphenated, only such a sense will do. 28,093 words fell at that bar. 238 more have no vector and no word with one in their definition, so they have no place on the map. 18 rare words that people love, such as psithurism and apricity, are kept by hand below these bars, in `pipeline/loved.txt`. The spellings of a word share one point, under the spelling printed most, and the card shows the others.

## Step 2: the senses

Wiktionary does not say which sense of a word is the usual one. The order on the card comes from how often the word is printed as a noun, verb and so on, and from how many translations each sense has. 924 words were set by hand, in `pipeline/senses.json`. 728 cards have a definition written or mended for this map, there and in `pipeline/corrections.json`. Those are not Wiktionary's wording.

## Step 3: the meaning

Each word gets 300 numbers: its ConceptNet Numberbatch vector blended with the vectors of the words in its definitions (up to six senses, the first counting most), of their topic labels, and of up to six words the entry links to. 14,565 words are placed by definition alone. Of these, 14,556 have no vector, and nine have one that is not used, because it follows a coarse sense that their card leaves out.

## Step 5: the rarity

Rarity is the mean, on a logarithmic scale, of wordfreq and Google Books, 1900 to 2019. 101 words were not found in the Books counts. Their card says only that they are rarer than about 1 in 2 trillion words, since the Books counts hold 1.74 trillion.

## What is left out

Left out: phrases, inflected forms, abbreviations, misspellings, names of people, places and brands, and 5,260 words that are mainly slurs against groups of people, vulgar abuse, or about sexual violence. Plain insults such as idiot and fool are ordinary words and stay. The words left out come from rules on Wiktionary's tags and texts, in `pipeline/text.py`, and a list, `pipeline/left_out.txt`. Single senses of that kind are left out of the cards of other words. 489 names of peoples, languages and faiths are kept by name, in `pipeline/peoples.txt`, with the few spellings left out and why. Five more on that list, Daoism, Fula, Maasai, Ojibwe and Saami, have no point of their own and lead to Taoism, Fulani, Masai, Ojibwa and Sami. Archaic and obsolete words are kept, with the tag shown. Plain words about sex, the body and violence have a point and a card, but are lettered only close up. Of the 30,000 commonest words, the 5,147 that are neither on the map nor lead to a word on it are listed in `pipeline/checks/absent_common.txt`, by reason.

## The opening

On opening, the dial runs once from the commonest words nearly to the rarest, then turns back and comes to rest among everyday words. The commonest words are lit from the start, the others light up as it passes, and the few beyond its turning point light up as it turns. A press or a touch stops it where it is, and opens no word. A key or the wheel takes it straight to its end. Moving the mouse does nothing. It is skipped for visitors who ask for reduced motion, and for links to a word.

## Search

A name that is also a word letter by letter opens the word, and nothing says that it is a name. Mark opens mark. Search was tried on 3,182 names from many countries. Other names, and those of small places, may get no answer. Of 31,584 inflected forms, 95 do not open the word whose table they are in. They are listed with the reason in `pipeline/checks/form_misses.txt`.

## Names on the map

Words such as north, south, east and west are named together or not at all when one of them would go without. With one of these four open there is no room for the other three until the map is zoomed in.

## What the tests cover

`npm test`: Map maths, the opening, label placing, search, decoding, and checks on every entry of the built data: words that must be absent or present, where every inflected form of the 20,000 commonest words leads, texts that must not appear, and the first sense of the 3,000 commonest words.

## Rebuilding the data

Put the [Wiktionary extract](https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz) in `pipeline/raw/kaikki-en.jsonl.gz` and the [vectors](https://conceptnet.s3.amazonaws.com/downloads/2019/numberbatch/numberbatch-en-19.08.txt.gz) in `pipeline/raw/numberbatch-en-19.08.txt.gz`. In `pipeline`, run `uv run python` on `extract.py`, `books.py`, `choose.py`, `vectors.py`, `knn.py`, `neighbours.py`, `layout.py`, `regions.py` and `pack.py`, in that order. `books.py` streams 12 GB. No step uses more than 3 GB of memory. `measure.py` prints the figures given here. Some of them stand in the README.

The same inputs on the same machine give the same layout, byte for byte. It was run twice. That has not been tried on another kind of processor. The Wiktionary extract is refreshed at its source, so a new download gives a different map, and then the regions need new names: `regions.py --review` lists them.
