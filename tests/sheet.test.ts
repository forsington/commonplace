import { expect, test } from 'vitest';
import { Shelves } from '../src/sheet';

test('drawings on the sheet stay inside it and never overlap', () => {
  const s = new Shelves(256);
  const got: { x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < 400; i++) {
    const w = 10 + ((i * 37) % 50);
    const h = 8 + ((i * 13) % 20);
    const at = s.take(w, h);
    if (!at) break;
    got.push({ ...at, w, h });
  }
  expect(got.length).toBeGreaterThan(30);
  for (const [i, a] of got.entries()) {
    expect(a.x + a.w).toBeLessThanOrEqual(256);
    expect(a.y + a.h).toBeLessThanOrEqual(256);
    for (const b of got.slice(0, i)) {
      expect(a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h).toBe(true);
    }
  }
});

test('a full sheet says so, and is empty again after a reset', () => {
  const s = new Shelves(64);
  expect(s.take(64, 64)).toEqual({ x: 0, y: 0 });
  expect(s.take(1, 1)).toBeNull();
  s.reset();
  expect(s.take(10, 10)).toEqual({ x: 0, y: 0 });
});
