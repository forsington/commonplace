import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadLexicon } from '../src/data';
import { NoWebGL2, apology } from '../src/failure';

const LOST = 'The map could not be loaded. Reload the page to try again.';
const META = JSON.stringify({ count: 2 });
const files = (over: Record<string, () => Response>) => (url: string) => {
  const name = url.split('/').pop()!;
  const whole: Record<string, () => Response> = { 'meta.json': () => new Response(META), 'map.bin': () => new Response(gzipSync(new Uint8Array(12))), 'words.bin': () => new Response(gzipSync('sea\nshore')) };
  return Promise.resolve().then({ ...whole, ...over }[name]);
};
const said = () => loadLexicon().then(() => 'the map', apology);

describe('what the page says when the map does not open', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('opens when every file is whole', async () => {
    vi.stubGlobal('fetch', files({}));
    expect(await said()).toBe('the map');
  });
  it.each<[string, Record<string, () => Response>]>([
    ['the line is down', { 'map.bin': () => { throw new TypeError('NetworkError when attempting to fetch resource.'); } }],
    ['a file is not there', { 'words.bin': () => new Response('Not found', { status: 404 }) }],
    ['the first file is not there', { 'meta.json': () => new Response(META, { status: 404 }) }],
    ['a page comes in place of a file', { 'meta.json': () => new Response('<!doctype html>') }],
    ['a packed file is cut short', { 'map.bin': () => new Response(gzipSync(new Uint8Array(12)).subarray(0, 15)) }],
    ['an unpacked file is cut short', { 'map.bin': () => new Response(new Uint8Array(7)) }],
  ])('says that the data did not load when %s', async (_, over) => {
    vi.stubGlobal('fetch', files(over));
    expect(await said()).toBe(LOST);
  });
  it('names WebGL2 only when that is what is missing, and never shows raw error text', () => {
    expect(apology(new NoWebGL2('x'))).toBe('The map could not be opened. This browser has no WebGL2.');
    expect(apology(new TypeError('x is undefined'))).toBe('The map could not be opened.');
  });
});
