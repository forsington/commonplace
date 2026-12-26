import { describe, expect, it } from 'vitest';
import { ARRIVE, Camera, flight, isClose } from '../src/camera';
import { pickNear } from '../src/card';
import { Kept, parseKept, toCsv, toText, wiktionaryUrl } from '../src/kept';
import { alongArc, visibility } from '../src/regions';

describe('camera', () => {
  const cam = new Camera();
  cam.width = 1000;
  cam.height = 800;

  it('starts and lands where it should, and backs away between', () => {
    const a = { x: 0.1, y: 0.2, k: 9000 };
    const b = { x: 0.9, y: 0.8, k: 9000 };
    const f = flight(a, b, 800);
    expect(f.at(0).x).toBeCloseTo(a.x, 6);
    expect(f.at(0).k).toBeCloseTo(a.k, 3);
    expect(f.at(1)).toEqual(b);
    expect(f.at(0.5).k).toBeLessThan(2000);
  });
  it('zooms in place when it need not travel', () => {
    const f = flight({ x: 0.5, y: 0.5, k: 100 }, { x: 0.5, y: 0.5, k: 400 }, 800);
    expect(f.at(0.5).k).toBeCloseTo(200, 6);
  });
  it('does not count the view a search arrives at as close, on a phone, a laptop or a wide screen', () => {
    for (const [width, height] of [[390, 844], [1440, 900], [1920, 1200], [3840, 2160]]) {
      const c = new Camera();
      c.width = width;
      c.height = height;
      const opening = c.fitView().k;
      expect(isClose(ARRIVE, opening), `${width}`).toBe(false);
      expect(isClose(Math.max(ARRIVE * 1.5, opening * 8), opening)).toBe(true);
    }
  });
  it('has the whole map in view on opening, in a tall window as in a wide one', () => {
    for (const [width, height] of [[390, 844], [400, 780], [820, 1180], [1440, 900]]) {
      const c = new Camera({ x0: 0.02, y0: 0.1, x1: 0.98, y1: 0.85 });
      c.width = width;
      c.height = height;
      c.inset = { left: 0, right: 0, top: 56, bottom: 118 };
      c.jump(c.fitView());
      expect(c.sx(0.02), `${width}`).toBeGreaterThan(0);
      expect(c.sx(0.98), `${width}`).toBeLessThan(width);
      expect(c.sy(0.1), `${width}`).toBeGreaterThan(55.99);
      expect(c.sy(0.85), `${width}`).toBeLessThan(height - 117.99);
    }
  });
  it('keeps the point under the fingers while zooming', () => {
    cam.jump({ x: 0.5, y: 0.5, k: 2000 });
    const before = cam.mapX(700);
    cam.pinch(1.7, 700, 300);
    expect(cam.mapX(700)).toBeCloseTo(before, 9);
  });
  it('glides after release and comes to rest', () => {
    cam.jump({ x: 0.5, y: 0.5, k: 2000 });
    cam.release(1, 0);
    let t = 0;
    let steps = 0;
    while (cam.step((t += 16)) && steps < 1000) steps++;
    expect(steps).toBeLessThan(200);
    expect(cam.x).toBeLessThan(0.5);
  });
});

describe('region names', () => {
  it('stay straight without a bend and are centred', () => {
    const at = alongArc([10, 20, 10], 2, 0, 0);
    expect(at.every((p) => p.y === 0 && p.turn === 0)).toBe(true);
    expect(at[0].x).toBeCloseTo(-at[2].x, 9);
  });
  it('give way to smaller regions as the map is enlarged', () => {
    expect(visibility(0, 500, 1400)).toBe(1);
    expect(visibility(0, 4000, 1400)).toBe(0);
    expect(visibility(2, 500, 1400)).toBeGreaterThan(0);
    expect(visibility(2, 30, 1400)).toBe(0);
  });
});

describe('the card', () => {
  it('shows nearest words that suit the dial, still nearest first', () => {
    const rarity = Float32Array.from([0.1, 0.9, 0.1, 0.9, 0.9, 0.1]);
    const near = [[0, 2, 5], [], [1, 3, 4]];
    expect(pickNear({ rarity }, near, 0.9, 3)).toEqual([1, 3, 4]);
    expect(pickNear({ rarity }, near, 0.1, 3)).toEqual([0, 2, 5]);
  });
});

describe('kept words', () => {
  it('survive a reload, and bad storage does not break them', () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    const kept = new Kept(store);
    kept.toggle('petrichor');
    kept.toggle('anomie');
    kept.toggle('petrichor');
    expect(new Kept(store).list.map((k) => k.word)).toEqual(['anomie']);
    expect(parseKept('{oops')).toEqual([]);
    expect(parseKept('[1,{"word":"x"}]')).toEqual([]);
  });
  it('do not lose what another tab has kept', () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    const [a, b] = [new Kept(store), new Kept(store)];
    a.toggle('sough');
    b.toggle('anomie');
    a.reload();
    expect(a.list.map((k) => k.word)).toEqual(['anomie', 'sough']);
  });
  it('stay in hand when they cannot be stored', () => {
    const kept = new Kept({ getItem: () => null, setItem: () => { throw new Error('full'); } });
    kept.toggle('sough');
    kept.toggle('anomie');
    expect(kept.list).toHaveLength(2);
  });
  it('export as text and as CSV with quotes handled', () => {
    const rows = [{ word: 'sough', on: '2026-12-24', rarity: '1 in 50 million', entry: { senses: [{ pos: 'verb', text: 'To "sigh", softly.', tags: [] }], etymology: '', near: [], decades: [], spellings: [] } }];
    expect(toText(rows)).toMatch(/^sough \(verb\)\nTo "sigh", softly\.\n\nDefinitions from Wiktionary contributors, .*CC BY-SA 4\.0, https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\/\n$/);
    const lines = toCsv(rows).trimEnd().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[2]).toMatch(/^"Definitions and etymologies from Wiktionary contributors, .*licenses\/by-sa\/4\.0\/.*",{6}$/);
    expect(toCsv(rows)).toContain('sough,verb,"To ""sigh"", softly.",,1 in 50 million,2026-12-24,https://en.wiktionary.org/wiki/sough#English');
    expect(toCsv([{ word: '=1+1', on: 'x', rarity: '' }])).toContain("'=1+1");
  });
  it('link to the English section', () => {
    expect(wiktionaryUrl('déjà')).toBe('https://en.wiktionary.org/wiki/d%C3%A9j%C3%A0#English');
  });
});
