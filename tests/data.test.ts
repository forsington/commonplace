import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type Meta, decodeEntry, decodeMap, decodeWords, gunzip, oneIn, zipfOf } from '../src/data';

function sample() {
  const buffer = new ArrayBuffer(3 * 6);
  new Uint16Array(buffer, 0, 3).set([0, 32768, 65535]);
  new Uint16Array(buffer, 6, 3).set([65535, 1, 0]);
  new Uint8Array(buffer, 12, 3).set([0, 128, 255]);
  new Uint8Array(buffer, 15, 3).set([0, 0x11, 0x44]);
  return buffer;
}

describe('decoding', () => {
  it('reads positions, rarity and flags', () => {
    const m = decodeMap(sample(), 3);
    expect([...m.x]).toEqual([0, expect.closeTo(0.5, 4), 1]);
    expect(m.y[0]).toBe(1);
    expect(m.rarity[2]).toBe(1);
    expect(m.flags[1] & 7).toBe(1);
    // The second word starts at byte 8 of the GPU buffer.
    expect(new Uint16Array(m.gpu)[4]).toBe(32768);
    expect(new Uint8Array(m.gpu)[12]).toBe(128);
  });
  it('refuses a file of the wrong size', () => {
    expect(() => decodeMap(sample(), 4)).toThrow();
    expect(() => decodeWords(new TextEncoder().encode('a\nb').buffer as ArrayBuffer, 3)).toThrow();
  });
  it('unpacks gzip, and leaves alone what the server has unpacked', async () => {
    const plain = new TextEncoder().encode('sea\nshore');
    const z = gzipSync(plain);
    const packed = z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer;
    expect(decodeWords(await gunzip(packed), 2)).toEqual(['sea', 'shore']);
    expect(decodeWords(await gunzip(plain.buffer as ArrayBuffer), 2)).toEqual(['sea', 'shore']);
  });
  it('reads an entry', () => {
    const e = decodeEntry([[['noun', 'A thing.'], ['verb', 'To do.', ['archaic']]], 'From x.', [[3], [4], []], [1, 99], ['thyng']]);
    expect(e.spellings).toEqual(['thyng']);
    expect(e.senses[0].tags).toEqual([]);
    expect(e.senses[1].tags).toEqual(['archaic']);
    expect(e.near).toEqual([[3], [4], []]);
  });
});

describe('frequency in words', () => {
  it('rounds to what the measure can carry', () => {
    expect(oneIn(7.7)).toBe('1 in 20');
    expect(oneIn(4)).toBe('1 in 100,000');
    expect(oneIn(1.44)).toBe('1 in 36 million');
    expect(oneIn(0)).toBe('1 in 1 billion');
    expect(oneIn(-3)).toBe('1 in 1 trillion');
  });
  it('reads the scale between its steps', () => {
    const meta = { zipfAt: [8, 4, -2] } as Meta;
    expect(zipfOf(meta, 0)).toBe(8);
    expect(zipfOf(meta, 0.25)).toBe(6);
    expect(zipfOf(meta, 1)).toBe(-2);
  });
});
