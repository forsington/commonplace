<h1 align="center">Commonplace</h1>

<p align="center"><img src="docs/robot.jpg" alt="The card for robot, with its definition, origin, rarity, use in books since 1800 and nearest words" width="840"></p>

<p align="center">Look up 179,810 English words on a map of meaning.<br><a href="https://commonplace.f0.rs/"><b>commonplace.f0.rs</b></a></p>

Search for a word to read its definition, origin, rarity, use since 1800 and nearest words. Turn the dial and the words nearest to rain go from storm and hail to mizzly and smirr. Words you keep are stored in your browser and can be saved as text or CSV. The address bar holds the word, so a link opens the map there.

The words come from Wiktionary. Each word gets 300 numbers for its meaning. They blend its ConceptNet Numberbatch vector with the vectors of the words in its definitions. UMAP flattens that to a plane from a fixed seed. Rarity is the mean, on a logarithmic scale, of wordfreq and Google Books, 1900 to 2019.

<p align="center"><img src="docs/dial.gif" alt="The dial running from the commonest words nearly to the rarest and back to everyday ones" width="640"></p>

### Run it locally

```sh
npm install && npm run dev   # then open http://localhost:5312
```

Tested with [Node.js](https://nodejs.org/) 24. The built data is in the repository. `npm test` runs the tests of the site and checks every entry of the built data.

### Documentation

- [How it is made](docs/how-it-is-made.md): the six steps from Wiktionary to the map, what is left out and how to rebuild the data
- [Flaws](docs/flaws.md): what the map gets wrong, and what is untested
- [Keys and search](docs/keys.md): the keys, and the forms of a word that search follows
- [Build and publishing](docs/build.md): the commands, the slots in `src/config.ts` and GitHub Pages
- [Data licences](DATA-LICENSES.md): each source, its licence and what it asks for
- [What a full version would take](NEEDS.md)

### Credits

Words, definitions and etymologies from [Wiktionary](https://en.wiktionary.org/) contributors (CC BY-SA 4.0), through [Wiktextract](https://kaikki.org/dictionary/English/). Vectors from [ConceptNet Numberbatch](https://github.com/commonsense/conceptnet-numberbatch) by [Luminoso Technologies, Inc.](http://luminoso.com) (CC BY-SA 4.0). Frequencies from [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer (CC BY-SA 4.0), which draws on [OpenSubtitles](http://www.opensubtitles.org/) and on SUBTLEX, freely available data by Marc Brysbaert and others, and [Google Books Ngrams](https://books.google.com/ngrams) (CC BY 3.0). The names that search is tested with come from the U.S. Census Bureau, [Unicode CLDR](https://cldr.unicode.org/) (Unicode License v3), [GeoNames](https://www.geonames.org/) (CC BY 4.0) and Wikipedia (CC BY-SA 4.0). Set in [Source Serif 4](https://github.com/adobe-fonts/source-serif) (OFL). Details in [DATA-LICENSES.md](DATA-LICENSES.md).

Built by AI agents working unattended in December 2026.

### Licence

- The code: [MIT](LICENSE)
- The built data in `public/data`, and anything made from it: CC BY-SA 4.0. See [DATA-LICENSES.md](DATA-LICENSES.md).
