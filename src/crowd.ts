/** Steps of the crowding of a word, per doubling. */
export const STEPS = 24;
/** Crowding below this counts as none. */
export const LEAST = 1000;

/**
 * How crowded the common words are around each word, in words per map unit squared, on a scale of 0 to 255.
 * Lights that pile up on the screen are made smaller and weaker by this, so that a crowd keeps its colours.
 */
export function crowding(x: Float32Array, y: Float32Array, rarity: Float32Array): Uint8Array {
  const N = 256;
  const cells = new Float32Array(N * N);
  const cell = (v: number) => Math.min(N - 1, Math.max(0, Math.floor(v * N)));
  for (let i = 0; i < x.length; i++) {
    const t = Math.max(0, 1 - rarity[i] / 0.4);
    cells[cell(y[i]) * N + cell(x[i])] += t * t;
  }
  // A small blur, so that no edge of a cell shows.
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : cells[j * N + i]);
  const soft = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      let sum = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) sum += at(i + a, j + b) * (2 - Math.abs(a)) * (2 - Math.abs(b));
      soft[j * N + i] = (sum / 16) * N * N;
    }
  const out = new Uint8Array(x.length);
  for (let i = 0; i < x.length; i++) {
    // Between the four cells around the word.
    const u = Math.min(N - 1.001, Math.max(0, x[i] * N - 0.5));
    const v = Math.min(N - 1.001, Math.max(0, y[i] * N - 0.5));
    const [a, b] = [Math.floor(u), Math.floor(v)];
    const [p, q] = [u - a, v - b];
    const d = (soft[b * N + a] * (1 - p) + soft[b * N + a + 1] * p) * (1 - q) + (soft[(b + 1) * N + a] * (1 - p) + soft[(b + 1) * N + a + 1] * p) * q;
    out[i] = Math.min(255, Math.max(0, Math.round(Math.log2(Math.max(1, d) / LEAST) * STEPS)));
  }
  return out;
}
