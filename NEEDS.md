# What the full version needs

**The full version:** every sense of a word has its own place, so that "bank" stands both by the river and by the money, and the dial knows how common each sense is. A writer walks from a word to the exact shade they want. The map stays free. Writers who pay keep their words on every device and open the map beside their text.

**What the prototype does instead:** one point for each of 179,810 words, so a common word with many meanings lands on a compromise. A card shows a few senses, but the place, the rarity and the nearest words belong to the whole word. Kept words stay in one browser.

## What to get, in this order

| # | Need | Why | Cost or effort | Where I read it |
| --- | --- | --- | --- | --- |
| 1 | Five writers, an hour each | To see where they get lost, and to ask what they would pay for, before anything is built. | Five messages and a week. My estimate. No price. | Yours to ask |
| 2 | A place for every sense | This is the full version. An open model turns each definition into numbers. Try a second model beside it and compare by eye. The prototype compared none. | The build keeps 302,671 senses, at most six a word. The dictionary has about 355,000 for the same words, by a rough count. At 500 a second on a rented card, that is 12 minutes. Ten hours with reruns, at $0.99 an hour for the card alone, is $10. Two to three weeks of work. My estimate, not a test. | [Qwen3 Embedding 0.6B](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B), Apache 2.0, which [allows commercial use](https://www.apache.org/foundation/license-faq.html). [Modal prices](https://modal.com/pricing), for an Nvidia A10, and [terms](https://modal.com/legal/terms), written for business customers. Read 25 December 2026 |
| 3 | A count of how often each sense is used | Without it the dial cannot tell a common sense from a rare one. The model reads real sentences and picks the sense in each. | 57,886 words have more than one sense. At 200 sentences each that is 11.6 million, or 6.4 hours at 500 a second. Three runs cost $19. Two weeks of work. My estimate, not a test. Rare words will have too few sentences. | English Wikipedia, a 26 GB file, CC BY-SA 4.0, [commercial use allowed](https://dumps.wikimedia.org/legal.html). Read 25 December 2026 |
| 4 | An editor who reads for offence | Rules and an AI decided what counts as abuse. With every sense on the map, more of those choices show. | 5,260 left out words at 4 a minute is 22 hours. The 3,000 commonest words have about 38,400 senses in the dictionary, by a rough count (15,180 are kept today). At 10 a minute that is 64 hours. At $50 to $60 an hour, about $4,300 to $5,200. The hours are my estimate. | [Rates reported by members of the Editorial Freelancers Association](https://www.the-efa.org/rates/), for sensitivity reading. Read 25 December 2026 |
| 5 | A web address, and a host that allows business | GitHub Pages, one host `docs/build.md` describes, may not be used to "run your online business" or for a site "primarily directed at" selling. The free map alone is not clearly barred. A paid tier is. | $11.81 a year for a .com. I did not check which names are free. Cloudflare serves plain files free. Accounts for writers may need its $5 a month plan. I found no ban on commercial use in its terms. | [Porkbun](https://porkbun.com/tld/com), [GitHub's limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), [Cloudflare prices](https://developers.cloudflare.com/workers/platform/pricing/) and [terms](https://www.cloudflare.com/terms/). Read 25 December 2026 |
| 6 | A payment service | To take money from writers. Paddle is the seller on paper, and files the sales tax. | 5% plus 50 cents a payment, no monthly fee. A $30 year leaves you $28. A $4 month leaves $3.30, so sell years, or ask Paddle for its terms under $10. Accounts and the writers' tools: three to four weeks, my estimate. | [Paddle prices](https://www.paddle.com/pricing), read 25 December 2026 |
| 7 | A printer for the poster | It needs none of the above. It does need a page that sells it, a price, and a check that the printer takes the file. Then set `posterUrl` in `src/config.ts`. | $20.25 for one 70 x 100 cm sheet, and SEK 62 to send it within the EU. Tax is extra. Order one first: the poster is nearly black. | [Printful's price list](https://api.printful.com/products/268) (raw data), [postage](https://www.printful.com/shipping), and [its page on selling posters](https://www.printful.com/custom-posters). Read 25 December 2026 |

## What each one unlocks

1. A first hint of whether there is a paid tier at all. If not, skip 6 and sell the poster.
2. Puts "bank" in two places, each with its own neighbours.
3. Makes the dial true for senses, and puts the usual sense first.
4. Lets you say that a person has read the words left out and every sense of the commonest words.
5. Visitors, and the right to charge them.
6. Income. About 150 to 190 writers paying for a year would cover the editor, before tax and your own weeks.
7. A smaller income, with nothing to keep in stock.

## Out of reach at any price

- **Owning the map.** The words come from Wiktionary under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). You may sell the map and the poster, but the credit must stay on them, anyone may copy them, and you may not lock them. What you can charge for is the tool and the printing.
- **A flat map that is true everywhere.** Of a word's 16 nearest words, 44% are among its 50 nearest on the map. Splitting senses does not cure that.
- **A final list of senses.** Where one sense ends and the next begins is a judgement. The map can only follow its dictionary.
- **A line around offence that everyone accepts.** An editor makes it better, not settled.
