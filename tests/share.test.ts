import { build, type InlineConfig, type Plugin, type Rollup } from 'vite';
import { describe, expect, it } from 'vitest';
import { share } from '../tools/share';
import site from '../vite.config';

const config = site as InlineConfig;

/** The page as the build writes it, for a site at this address. */
async function page(siteUrl: string): Promise<string> {
  const made = (await build({ ...config, configFile: false, logLevel: 'silent', plugins: [share(siteUrl)], build: { ...config.build, write: false } })) as Rollup.RollupOutput;
  const html = made.output.find((f) => f.fileName === 'index.html');
  return String(html?.type === 'asset' && html.source);
}
const meta = (html: string, name: string) => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];

describe('what a chat reads when the link is posted', () => {
  it('has a title, a sentence and a picture', async () => {
    const html = await page('');
    expect(meta(html, 'og:type')).toBe('website');
    expect(meta(html, 'og:title')).toBe('Commonplace');
    expect(meta(html, 'og:description')).toMatch(/179,810 English words/);
    expect(meta(html, 'og:description')).toBe(meta(html, 'description'));
    expect(meta(html, 'og:image:width')).toBe('1200');
    expect(meta(html, 'og:image:height')).toBe('630');
    expect(meta(html, 'og:image:alt')).toBeTruthy();
    expect(meta(html, 'twitter:card')).toBe('summary_large_image');
  });
  it('finds the picture beside the page when the site has no address yet', async () => {
    const html = await page('');
    expect(meta(html, 'og:image')).toBe('card.jpg');
    expect(html).not.toMatch(/og:url|canonical/);
  });
  it.each(['https://example.github.io/commonplace', 'https://example.github.io/commonplace/'])('has the full address when the site is at %s', async (at) => {
    const html = await page(at);
    expect(meta(html, 'og:image')).toBe('https://example.github.io/commonplace/card.jpg');
    expect(meta(html, 'og:url')).toBe('https://example.github.io/commonplace/');
    expect(html).toContain('<link rel="canonical" href="https://example.github.io/commonplace/">');
    expect(html).toMatch(/<script type="module"[^>]* src="\.\/assets\//);
  });
  it('refuses an address that is not one', async () => {
    await expect(page('example.com')).rejects.toThrow(/siteUrl/);
  });
  it('is part of the build', () => {
    expect((config.plugins as Plugin[]).map((p) => p.name)).toContain('share');
  });
});
