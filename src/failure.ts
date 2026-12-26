/** What the page says when the map cannot be opened. */

/** A file of the map did not arrive, or not whole. */
export class DataError extends Error {}

/** The browser cannot draw the map. */
export class NoWebGL2 extends Error {}

/** The sentence for a visitor. The browser's own words stay in the console. */
export function apology(e: unknown): string {
  if (e instanceof DataError) return 'The map could not be loaded. Reload the page to try again.';
  if (e instanceof NoWebGL2) return 'The map could not be opened. This browser has no WebGL2.';
  return 'The map could not be opened.';
}
