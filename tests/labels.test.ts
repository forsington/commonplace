import { describe, expect, it } from 'vitest';
import { emphasis, gain, priority } from '../src/emphasis';
import { type PlaceInput, type Placed, labelBox, placeLabels } from '../src/labels';

function world(points: [x: number, y: number, rarity: number][], over: Partial<PlaceInput> = {}): PlaceInput {
  return {
    x: Float32Array.from(points, (p) => p[0]),
    y: Float32Array.from(points, (p) => p[1]),
    rarity: Float32Array.from(points, (p) => p[2]),
    dial: 0,
    view: { x: 0.5, y: 0.5, k: 1000, width: 1000, height: 1000 },
    measure: () => 60,
    lineHeight: () => 20,
    leads: true,
    gap: () => 6,
    bonus: () => 0,
    silent: () => false,
    sets: [],
    current: new Map(),
    pinned: [],
    blocked: [],
    cell: { w: 100, h: 40 },
    limit: 200,
    ...over,
  };
}

const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

describe('label declutter', () => {
  it('gives the name to the commoner of two words that collide', () => {
    expect(placeLabels(world([[0.5, 0.5, 0.6], [0.502, 0.501, 0.1]]))[0].id).toBe(1);
  });

  it('gives it to the rarer one when the dial is at rare', () => {
    expect(placeLabels(world([[0.5, 0.5, 0.9], [0.502, 0.501, 0.1]], { dial: 0.9 }))[0].id).toBe(0);
  });

  it('never lets two names overlap', () => {
    const r = random(7);
    const pts = Array.from({ length: 4000 }, () => [r(), r(), r()] as [number, number, number]);
    const p = world(pts);
    const placed = placeLabels(p);
    expect(placed.length).toBeGreaterThan(50);
    const boxes = placed.map((l) => labelBox(p.x[l.id] * 1000, p.y[l.id] * 1000, 60, 10, l.side));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        expect(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0).toBe(false);
      }
  });

  it('keeps clear of blocked areas and always places the first pinned word', () => {
    const blocked = [{ x0: 400, y0: 400, x1: 700, y1: 600 }];
    expect(placeLabels(world([[0.5, 0.5, 0.1]], { blocked }))).toHaveLength(0);
    expect(placeLabels(world([[0.5, 0.5, 0.1]], { blocked, pinned: [0] }))).toHaveLength(1);
  });

  it('names all of a set or none of it, and puts back the room it took', () => {
    // 0 and 1 are a set. Word 2 stands where the name of 1 would go, on both sides.
    const alone = world([[0.3, 0.3, 0.1], [0.7, 0.7, 0.2]], { sets: [[0, 1]] });
    expect(placeLabels(alone).map((l) => l.id).sort()).toEqual([0, 1]);
    const blocked = [{ x0: 600, y0: 600, x1: 800, y1: 800 }];
    expect(placeLabels({ ...alone, blocked })).toEqual([]);
    const crowded = world([[0.3, 0.3, 0.1], [0.7, 0.7, 0.2], [0.302, 0.301, 0.15]], { sets: [[0, 1]], blocked });
    expect(placeLabels(crowded).map((l) => l.id)).toEqual([2]);
  });

  it('names the rest of a set when one of its words is open, before any other word', () => {
    // 2 is near the open word and would take the place of 1.
    const p = world([[0.3, 0.3, 0.1], [0.7, 0.7, 0.2], [0.702, 0.701, 0.05]], { sets: [[0, 1]], pinned: [0, 2] });
    expect(placeLabels(p).map((l) => l.id).slice(0, 2)).toEqual([0, 1]);
  });

  it('moves the name of the open word to the other side when that lets its set be named', () => {
    const p = world([[0.5, 0.5, 0.1], [0.52, 0.505, 0.2]], { sets: [[0, 1]], pinned: [0] });
    expect(placeLabels(p).map((l) => [l.id, l.side])).toEqual([[0, -1], [1, 1]]);
  });

  it('gives no name to a word that is silent, even if it had one', () => {
    const p = world([[0.3, 0.3, 0.1], [0.7, 0.7, 0.2]], { silent: (i) => i === 1, current: new Map([[1, { id: 1, side: 1, major: false }]]) });
    expect(placeLabels(p).map((l) => l.id)).toEqual([0]);
  });

  it('does not reshuffle names after a small pan', () => {
    const r = random(11);
    const pts = Array.from({ length: 3000 }, () => [r(), r(), r()] as [number, number, number]);
    const first = placeLabels(world(pts));
    const current = new Map<number, Placed>(first.map((p) => [p.id, p]));
    const second = new Set(
      placeLabels(world(pts, { current, view: { x: 0.503, y: 0.5, k: 1000, width: 1000, height: 1000 } })).map((p) => p.id),
    );
    const stayed = first.filter((p) => second.has(p.id)).length;
    expect(stayed / first.length).toBeGreaterThan(0.95);
  });

  it('sets one leading name in a neighbourhood, and prefers a word typical of the place', () => {
    const pts: [number, number, number][] = [[0.5, 0.5, 0.1], [0.55, 0.56, 0.2], [0.45, 0.45, 0.15]];
    expect(placeLabels(world(pts)).filter((l) => l.major).map((l) => l.id)).toContain(0);
    expect(placeLabels(world([[0.5, 0.5, 0.1], [0.502, 0.501, 0.15]], { bonus: (id) => (id === 1 ? 0.1 : 0) }))[0].id).toBe(1);
  });

  it('names only words near the dial', () => {
    expect(placeLabels(world([[0.5, 0.5, 0.95]]))).toHaveLength(0);
    expect(placeLabels(world([[0.5, 0.5, 0.95]], { dial: 0.9 }))).toHaveLength(1);
  });

  it('puts the name on the left when the right side is taken', () => {
    const placed = placeLabels(world([[0.5, 0.5, 0.1]], { blocked: [{ x0: 510, y0: 480, x1: 600, y1: 520 }] }));
    expect(placed).toEqual([{ id: 0, side: -1, major: true }]);
  });
});

describe('the dial', () => {
  it('lights the words it is tuned to', () => {
    expect(emphasis(0.4, 0.4)).toBe(1);
    expect(emphasis(0.9, 0.4)).toBeLessThan(0.01);
  });
  it('gives each word less light where there are many', () => {
    expect(gain([100, 100, 90000, 90000], 0.9)).toBeLessThan(gain([100, 100, 90000, 90000], 0));
  });
  it('prefers the commoner word at equal distance', () => {
    expect(priority(0.4, 0.5)).toBeGreaterThan(priority(0.6, 0.5));
  });
});
