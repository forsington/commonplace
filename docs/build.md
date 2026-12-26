# Build

| | |
| --- | --- |
| `npm test` | Tests of the site, and checks on every entry of the built data |
| `npm run test:pipeline` | Rules for what a text may say, text cutting, regions, same seed gives same layout (needs [uv](https://docs.astral.sh/uv/)) |
| `npm run smoke` | Drives the running site in the installed Edge, without a window. Start `npm run dev` first. For another browser, add `-- --browser chrome`, or `firefox` or `webkit` after `npx playwright-core install firefox webkit` |
| `npm run build` | Static site in `dist`, about 33 MB |
| `node tools/serve.mjs` | Serves `dist` under `/commonplace/`, as GitHub Pages would |
| `npm run poster` | The map as a vector PDF, 100 x 70 cm, in `poster/` (needs uv) |

`src/config.ts` has three slots, for a support page, a poster shop and the address of the site. A slot that is empty shows nothing.

## Publishing

Upload `dist/` to any static host. All paths are relative, so it runs at the root of a domain or in a folder.

Before you publish, set `siteUrl` in `src/config.ts` to the final address and build. Most chats and social sites find the picture for a posted link only by its full address.

For GitHub Pages, after pushing:

1. In the repository's Settings, under Pages, set the source to "GitHub Actions".
2. In the Actions tab, run the workflow "Pages".

The workflow runs only when started by hand.

GitHub's terms do not allow Pages for a site that is mainly a shop or a paid service. Donation links are allowed. `NEEDS.md` lists what a full version would take.

## Data

The sources, the commands and their order are in [docs/how-it-is-made.md](how-it-is-made.md#rebuilding-the-data). The Wiktionary extract is refreshed at its source, so a new download gives a different map.
