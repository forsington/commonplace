import { describe, expect, it } from 'vitest';
import { crowding } from '../src/crowd';

describe('crowding', () => {
  // 400 common words in one spot, 400 rare ones in another, and one common word alone.
  const n = 801;
  const x = Float32Array.from({ length: n }, (_, i) => (i < 400 ? 0.3 : i < 800 ? 0.7 : 0.5) + (i % 20) * 0.0005);
  const y = Float32Array.from({ length: n }, (_, i) => 0.5 + Math.floor((i % 400) / 20) * 0.0005);
  const rarity = Float32Array.from({ length: n }, (_, i) => (i < 400 || i === 800 ? 0.05 : 0.8));
  const c = crowding(x, y, rarity);
  it('is high where common words pile up', () => expect(Math.min(...c.slice(0, 400))).toBeGreaterThan(c[800] + 40));
  it('does not count rare words', () => expect(Math.max(...c.slice(400, 800))).toBe(0));
  it('holds at the edge of the map', () => expect([...crowding(Float32Array.of(0, 1), Float32Array.of(0, 1), Float32Array.of(0, 0))].every((v) => v > 0)).toBe(true));
});
