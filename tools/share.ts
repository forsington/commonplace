import type { Plugin } from 'vite';

/**
 * The tags that chats and social sites read when someone posts the link. Most of them take only an absolute
 * address for the picture, and they do not wait for a script, so the address is written into the page when it is built.
 * Without an address for the site the page is left as it is, with the picture beside it.
 */
export function share(siteUrl: string): Plugin {
  return {
    name: 'share',
    transformIndexHtml(html) {
      if (!siteUrl) return;
      if (!/^https?:\/\//.test(siteUrl)) throw new Error(`siteUrl in src/config.ts must start with https://, and is "${siteUrl}"`);
      const site = new URL(siteUrl.replace(/\/*$/, '/')).href;
      return {
        html: html.replace(/(property="og:image" content=")[^"]*/, (_, before) => before + new URL('card.jpg', site).href),
        tags: [
          { tag: 'meta', attrs: { property: 'og:url', content: site }, injectTo: 'head' },
          { tag: 'link', attrs: { rel: 'canonical', href: site }, injectTo: 'head' },
        ],
      };
    },
  };
}
