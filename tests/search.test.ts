import { describe, expect, it } from 'vitest';
import { SearchIndex, fold, hash, oneSlip, stems } from '../src/search';

const words = ['the', 'go', 'happy', 'light', 'run', 'lightning', 'café', 'lighthouse', 'petrichor', 'Gothic', 'lightsome', 'æon', 'mother-in-law', 'icecap', 'us', 'use', 'noose', 'Pole', 'pole', 'lend', 'Lent', 'cell', 'cell phone', 'Johnson grass'];
const index = new SearchIndex(words, new Map([['went', 'go'], ["don't", 'run'], ['uses', 'use'], ['lent', 'lend'], ['cell telephone', 'cell phone']]), new Map([['london', { rank: 1 }], ['john', { rank: 1 }], ['lights', { rank: 2 }], ['runs', { rank: 1, word: 'run' }], ['cáfe', { rank: 1 }], ['goes', { rank: 3 }]]), new Set([hash('damnable')]));
const find = (q: string) => index.search(q).map((i) => words[i]);

describe('search', () => {
  it('puts the exact word first, then the commonest that begin with it', () => {
    expect(find('light')).toEqual(['light', 'lightning', 'lighthouse', 'lightsome']);
  });
  it('ignores case and accents', () => {
    expect(find('CAFE')).toEqual(['café']);
    expect(find('gothic')).toEqual(['Gothic']);
    expect(fold('Æon')).toBe('aeon');
  });
  it('leads inflected forms to their word', () => {
    expect(find('went')[0]).toBe('go');
    expect(find('running')[0]).toBe('run');
    expect(stems('happier')).toContain('happi');
    expect(stems('berries')[0]).toBe('berry');
  });
  it('forgives one slip', () => {
    expect(find('petrichr')).toEqual(['petrichor']);
    // Nearly any four letters are one slip away from some word.
    expect(find('ligt')).toEqual([]);
    expect(oneSlip('petirchor', 'petrichor')).toBe(true);
    expect(oneSlip('light', 'light')).toBe(false);
    expect(oneSlip('abcd', 'dcba')).toBe(false);
  });
  it('finds hyphenated and joined words typed with spaces', () => {
    expect(find('mother in law')).toEqual(['mother-in-law']);
    expect(find('mother in l')).toEqual(['mother-in-law']);
    expect(find('ice cap')).toEqual(['icecap']);
  });
  it('follows contractions, with either apostrophe, and knows names that are left out', () => {
    expect(find('don’t')[0]).toBe('run');
    expect(index.find('went')).toBe(1);
    expect(index.isName('London ')).toBe(true);
    expect(index.isName('light')).toBe(false);
  });
  it('puts the word that a form belongs to first, and a link opens the same', () => {
    expect([find('uses')[0], words[index.find('uses')!]]).toEqual(['use', 'use']);
    expect([find('lights')[0], words[index.find('lights')!]]).toEqual(['light', 'light']);
    // Typed with a capital it is Lent, and Poles are people.
    expect([find('lent')[0], find('Lent')[0], find('poles')[0], find('Poles')[0]]).toEqual(['lend', 'Lent', 'Pole', 'Pole']);
    expect([find('Cell')[0], find('cell telephone')[0]]).toEqual(['cell', 'cell phone']);
  });
  it('tells a name from a word that is left out', () => {
    expect([index.isName('John'), index.isName("john's"), index.isAbuse('John'), index.find('John')]).toEqual([true, true, false, undefined]);
    expect(find('John')).toEqual(['Johnson grass']);
    expect([index.isAbuse('damnable'), index.isAbuse('damnables'), index.isName('damnable')]).toEqual([true, true, false]);
    expect(find('damnable')).toEqual([]);
  });
  it('puts a name before the word that has its letters, and the word before the name when that is the commoner reading', () => {
    // Runs is a name first, and the word is offered below it; a link opens nothing.
    expect([index.find('Runs'), index.isName('runs'), find('runs')]).toEqual([undefined, true, ['run']]);
    // Another accent makes another word of it.
    expect([index.find('Cáfe'), index.isName('Cáfe'), find('Cáfe')]).toEqual([undefined, true, ['café']]);
    expect(words[index.find('café')!]).toBe('café');
    // Lights with its capital is the name, and lights are more than one light.
    expect([index.find('Lights'), words[index.find('lights')!], index.isName('lights')]).toEqual([undefined, 'light', true]);
    expect([words[index.find('Goes')!], index.isName('Goes')]).toEqual(['go', true]);
  });
  it('returns nothing for nothing', () => {
    expect(find('  ')).toEqual([]);
    expect(find('zzzzzz')).toEqual([]);
  });
  it('looks up the word in a link', () => {
    expect(index.exact('Gothic')).toBe(9);
    expect(index.exact('nope')).toBeUndefined();
  });
});
