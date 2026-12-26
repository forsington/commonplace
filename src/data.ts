/** Loading and decoding of the built data in public/data. */
import { crowding } from './crowd';
import { DataError } from './failure';
import type { Name } from './search';

export const POS = ['noun', 'verb', 'adj', 'adv', 'other'] as const;

/** Bits in the flag byte, above the three bits that hold the part of speech. */
export const TYPICAL = 0x08;
export const PLACED_BY_DEFINITION = 0x10;
export const RARITY_ESTIMATED = 0x20;
export const NOT_IN_BOOKS = 0x40;
/** Not lettered from afar: words about sex, the body and violence, by pipeline/poster_out.txt. */
export const QUIET = 0x80;

export interface Region {
  name: string;
  /** 0 = continent, 1 = country, 2 = province */
  level: number;
  x: number;
  y: number;
  /** Direction of the lettering, radians, and how much it bends. */
  angle: number;
  bend: number;
  /** Half length along the lettering, in map units. */
  half: number;
  /** Number of words inside. */
  n: number;
}

export interface Meta {
  count: number;
  shardSize: number;
  /** Zipf value (log10 of occurrences per billion words) at 65 even steps of the rarity byte. */
  zipfAt: number[];
  /** How many words fall in each of 128 steps of the rarity byte. */
  histogram: number[];
  regions: Region[];
  /** Words that are lettered together from afar or not at all, as ids. */
  sets: number[][];
  facts: Record<string, number>;
}

export interface Lexicon {
  meta: Meta;
  n: number;
  /** Map position, 0 to 1. */
  x: Float32Array;
  y: Float32Array;
  /** 0 = the commonest word, 1 = the rarest. */
  rarity: Float32Array;
  flags: Uint8Array;
  words: string[];
  /** Interleaved bytes for the GPU: u16 x, u16 y, u8 rarity, u8 flags, u8 crowding, 1 spare. */
  gpu: ArrayBuffer;
}

export interface Sense {
  pos: string;
  text: string;
  tags: string[];
}

export interface Entry {
  senses: Sense[];
  etymology: string;
  /** Nearest words in 300 dimensions, as ids, nearest first: common ones, less common ones and rare ones. */
  near: number[][];
  /** Relative frequency per decade 1800s to 2010s, 0 to 99, or empty. */
  decades: number[];
  /** Other spellings of the word that are in use. */
  spellings: string[];
}

/** Decompress if the bytes are still gzip; some servers have already done it. */
export async function gunzip(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer;
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return gunzip(await res.arrayBuffer());
}

/** Layout of map.bin: all x (u16), all y (u16), all rarity (u8), all flags (u8). */
export function decodeMap(buffer: ArrayBuffer, n: number) {
  if (buffer.byteLength !== n * 6) throw new Error(`map.bin holds ${buffer.byteLength} bytes, expected ${n * 6}`);
  const xs = new Uint16Array(buffer, 0, n);
  const ys = new Uint16Array(buffer, n * 2, n);
  const rs = new Uint8Array(buffer, n * 4, n);
  const flags = new Uint8Array(buffer, n * 5, n);
  const gpu = new ArrayBuffer(n * 8);
  const g16 = new Uint16Array(gpu);
  const g8 = new Uint8Array(gpu);
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  const rarity = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    g16[i * 4] = xs[i];
    g16[i * 4 + 1] = ys[i];
    g8[i * 8 + 4] = rs[i];
    g8[i * 8 + 5] = flags[i];
    x[i] = xs[i] / 65535;
    y[i] = ys[i] / 65535;
    rarity[i] = rs[i] / 255;
  }
  crowding(x, y, rarity).forEach((c, i) => (g8[i * 8 + 6] = c));
  return { x, y, rarity, flags, gpu };
}

export function decodeWords(buffer: ArrayBuffer, n: number): string[] {
  const words = new TextDecoder().decode(buffer).split('\n');
  if (words.length !== n) throw new Error(`words.bin holds ${words.length} words, expected ${n}`);
  return words;
}

const base = import.meta.env?.BASE_URL ?? '/';

export async function loadLexicon(): Promise<Lexicon> {
  try {
    const [head, map, words] = await Promise.all([fetchBytes(`${base}data/meta.json`), fetchBytes(`${base}data/map.bin`), fetchBytes(`${base}data/words.bin`)]);
    const meta: Meta = JSON.parse(new TextDecoder().decode(head));
    return { meta, n: meta.count, ...decodeMap(map, meta.count), words: decodeWords(words, meta.count) };
  } catch (cause) {
    throw new DataError('A file of the map did not arrive whole.', { cause });
  }
}

/** Forms and spellings that lead to a word of the map, names that are not on it, and hashes of the words left out as abuse. */
export async function loadForms() {
  const text = async (name: string) => new TextDecoder().decode(await fetchBytes(`${base}data/${name}`));
  const [forms, names, abuse] = await Promise.all([text('forms.bin'), text('names.bin'), fetchBytes(`${base}data/left.bin`)]);
  return { forms: decodeForms(forms), names: decodeNames(names), abuse: new Set(new Uint32Array(abuse)) };
}

/** A form, a tab and its word on each line. A form may hold spaces. */
export function decodeForms(text: string): Map<string, string> {
  return new Map(text.split('\n').map((line) => line.split('\t') as [string, string]));
}

/** A name on each line, and after a tab whether it goes before the word of the same letters, and after another that word. */
export function decodeNames(text: string): Map<string, Name> {
  return new Map(
    text.split('\n').map((line) => {
      const [name, rank, word] = line.split('\t');
      return [name.toLowerCase(), { rank: Number(rank ?? 1), word }];
    }),
  );
}

type RawEntry = [senses: [string, string, string[]?][], etymology: string, near: number[][], decades: number[], spellings: string[]];

export function decodeEntry(raw: RawEntry): Entry {
  return {
    senses: raw[0].map(([pos, text, tags]) => ({ pos, text, tags: tags ?? [] })),
    etymology: raw[1],
    near: raw[2],
    decades: raw[3],
    spellings: raw[4],
  };
}

const shards = new Map<number, Promise<RawEntry[]>>();

/** Definitions, origin and nearest words of one word, fetched with its shard. */
export async function loadEntry(lexicon: Lexicon, id: number): Promise<Entry> {
  const size = lexicon.meta.shardSize;
  const s = Math.floor(id / size);
  let shard = shards.get(s);
  if (!shard) {
    shard = fetchBytes(`${base}data/entries/${s}.bin`).then((b) => JSON.parse(new TextDecoder().decode(b)));
    shard.catch(() => shards.delete(s));
    shards.set(s, shard);
  }
  return decodeEntry((await shard)[id - s * size]);
}

/** Zipf value (log10 occurrences per billion) for a rarity from 0 to 1. */
export function zipfOf(meta: Meta, rarity: number): number {
  const t = Math.min(1, Math.max(0, rarity)) * (meta.zipfAt.length - 1);
  const i = Math.min(meta.zipfAt.length - 2, Math.floor(t));
  return meta.zipfAt[i] + (meta.zipfAt[i + 1] - meta.zipfAt[i]) * (t - i);
}

/** "1 in 40 million", rounded to one or two figures. */
export function oneIn(zipf: number): string {
  const n = 10 ** (9 - zipf);
  const [unit, name] = n >= 9.95e11 ? [1e12, ' trillion'] : n >= 9.95e8 ? [1e9, ' billion'] : n >= 9.95e5 ? [1e6, ' million'] : [1, ''];
  const v = n / unit;
  const digits = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1);
  const rounded = v < 10 && unit > 1 ? Math.round(v) : Math.round(v / digits) * digits;
  return `1 in ${rounded.toLocaleString('en')}${name}`;
}
