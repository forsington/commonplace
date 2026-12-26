/**
 * How the dial treats a word. The same formula runs in the point shader (see
 * points.ts), so names and points always agree.
 */

/** Width of the tuned band, in units of rarity. */
export const BAND = 0.12;

/** Beyond this distance from the dial a word goes without its name. */
export const REACH = 0.3;

/** 0 to 1: how strongly a word of this rarity is lit with the dial at `dial`. */
export function emphasis(rarity: number, dial: number): number {
  const t = (rarity - dial) / BAND;
  return Math.exp(-t * t);
}

/** Order in which words get their names. Higher goes first; commoner wins ties. */
export function priority(rarity: number, dial: number): number {
  return -Math.abs(rarity - dial) - 0.12 * rarity;
}

/**
 * Light per lit word. Few words are common and very many are rare, so the
 * common ones are drawn as bright stars and the rare ones as fine dust.
 */
export function gain(histogram: readonly number[], dial: number): number {
  const lit = histogram.reduce((sum, n, i) => sum + n * emphasis((i + 0.5) / histogram.length, dial), 0);
  return Math.min(1.7, Math.max(0.3, Math.sqrt(5000 / Math.max(1, lit))));
}

/** Light of the words out of tune: full with the dial among everyday words, less when it is turned towards the rare ones. */
export function skyFor(dial: number): number {
  const t = Math.min(1, Math.max(0, (dial - 0.15) / 0.3));
  return 1 - 0.6 * t * t * (3 - 2 * t);
}
