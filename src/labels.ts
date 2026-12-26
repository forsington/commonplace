/** Choosing which words get their names on screen, as a map maker would. */
import { REACH, priority } from './emphasis';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Buckets of boxes for quick overlap tests. */
export class CollisionGrid {
  private cells = new Map<number, Box[]>();
  constructor(private readonly size = 64) {}

  private *keys(b: Box) {
    const s = this.size;
    for (let cy = Math.floor(b.y0 / s); cy <= Math.floor(b.y1 / s); cy++)
      for (let cx = Math.floor(b.x0 / s); cx <= Math.floor(b.x1 / s); cx++) yield (cy + 512) * 4096 + cx + 512;
  }

  hits(b: Box): boolean {
    for (const key of this.keys(b)) {
      const cell = this.cells.get(key);
      if (cell) for (const o of cell) if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) return true;
    }
    return false;
  }

  add(b: Box) {
    for (const key of this.keys(b)) {
      const cell = this.cells.get(key);
      if (cell) cell.push(b);
      else this.cells.set(key, [b]);
    }
  }

  remove(b: Box) {
    for (const key of this.keys(b)) {
      const cell = this.cells.get(key);
      if (cell) cell.splice(cell.indexOf(b), 1);
    }
  }
}

export interface Placed {
  id: number;
  /** Side of the point the name sits on: 1 right, -1 left. */
  side: 1 | -1;
  /** The foremost word of its neighbourhood, set larger than the rest. */
  major: boolean;
}

export interface PlaceInput {
  x: Float32Array;
  y: Float32Array;
  rarity: Float32Array;
  dial: number;
  /** View: map position at screen centre, pixels per map unit, screen size. */
  view: { x: number; y: number; k: number; width: number; height: number };
  /** Width of a word's name in pixels. */
  measure: (id: number, major: boolean) => number;
  /** Height of a word's name in pixels. */
  lineHeight: (id: number, major: boolean) => number;
  /** Space between a word's point and its name. */
  gap: (id: number) => number;
  /** Added to the order of words that are typical of their area. */
  bonus: (id: number) => number;
  /** Words that go without a name in this view. */
  silent: (id: number) => boolean;
  /** Words that are named together or not at all. */
  sets: readonly (readonly number[])[];
  /** Names on screen now. They keep their place unless something much better comes. */
  current: Map<number, Placed>;
  /** What lies over the map: the open card and the search. A word under it is not on the screen. */
  covered?: readonly Box[];
  /** The word under the pointer, named even if the rest of its set has no room. */
  hover?: number;
  /** Always placed, before all others. */
  pinned: readonly number[];
  /** Areas already taken (region names, panels). */
  blocked: readonly Box[];
  /** Whether neighbourhoods have a leading name. From afar the regions lead. */
  leads: boolean;
  /** Size of the sampling cell in pixels: larger means fewer names. */
  cell: { w: number; h: number };
  limit: number;
}

const STAY = 0.06;

/** Side of a neighbourhood that has one major name, in sampling cells. */
const BLOCK = 4;

/**
 * One pass over all words keeps the best few in each cell of a grid that is
 * fixed to the map (so panning does not reshuffle names), then a greedy pass
 * places them, best first, where they do not touch.
 */
export function placeLabels(p: PlaceInput): Placed[] {
  const { x, y, rarity, dial, view } = p;
  const n = x.length;
  // Cell sizes are powers of two in map units, so the grid changes only when the zoom doubles.
  const cw = 2 ** Math.round(Math.log2(p.cell.w / view.k));
  const ch = 2 ** Math.round(Math.log2(p.cell.h / view.k));
  const x0 = view.x - view.width / 2 / view.k;
  const y0 = view.y - view.height / 2 / view.k;
  const x1 = x0 + view.width / view.k;
  const y1 = y0 + view.height / view.k;
  // The grid covers whole neighbourhoods, so that a pan does not change which name leads one.
  const gx0 = Math.floor(x0 / cw / BLOCK) * BLOCK;
  const gy0 = Math.floor(y0 / ch / BLOCK) * BLOCK;
  const cols = Math.ceil((Math.floor(x1 / cw) + 1 - gx0) / BLOCK) * BLOCK;
  const rows = Math.ceil((Math.floor(y1 / ch) + 1 - gy0) / BLOCK) * BLOCK;
  const [ax0, ay0, ax1, ay1] = [gx0 * cw, gy0 * ch, (gx0 + cols) * cw, (gy0 + rows) * ch];
  const PER = 2;
  const best = new Int32Array(cols * rows * PER).fill(-1);
  const score = new Float32Array(cols * rows * PER).fill(-Infinity);

  for (let i = 0; i < n; i++) {
    const px = x[i];
    const py = y[i];
    if (px < ax0 || px >= ax1 || py < ay0 || py >= ay1) continue;
    if (Math.abs(rarity[i] - dial) > REACH || p.silent(i)) continue;
    const s = priority(rarity[i], dial) + p.bonus(i);
    const c = ((Math.floor(py / ch) - gy0) * cols + Math.floor(px / cw) - gx0) * PER;
    if (s > score[c]) {
      score[c + 1] = score[c];
      best[c + 1] = best[c];
      score[c] = s;
      best[c] = i;
    } else if (s > score[c + 1]) {
      score[c + 1] = s;
      best[c + 1] = i;
    }
  }

  const queue: { id: number; s: number }[] = [];
  const queued = new Set<number>(p.pinned);
  for (const id of p.current.keys()) {
    if (queued.has(id) || Math.abs(rarity[id] - dial) > REACH || p.silent(id)) continue;
    const s = priority(rarity[id], dial) + p.bonus(id) + STAY;
    const col = Math.floor(x[id] / cw) - gx0;
    const row = Math.floor(y[id] / ch) - gy0;
    // A name goes when the dial or the zoom has brought clearly better ones to its cell.
    if (col >= 0 && col < cols && row >= 0 && row < rows && s < score[(row * cols + col) * PER + 1]) continue;
    queued.add(id);
    queue.push({ id, s });
  }
  for (let c = 0; c < best.length; c++) {
    const id = best[c];
    if (id >= 0 && !queued.has(id)) {
      queued.add(id);
      queue.push({ id, s: score[c] });
    }
  }
  queue.sort((a, b) => b.s - a.s || rarity[a.id] - rarity[b.id] || a.id - b.id);

  const grid = new CollisionGrid();
  for (const b of p.blocked) grid.add(b);
  const placed: Placed[] = [];

  // The best name of each neighbourhood leads it, and is set larger.
  const led = new Set<number>();
  const tryPlace = (id: number, force: boolean) => {
    const block = Math.floor(y[id] / ch / BLOCK) * 65536 + Math.floor(x[id] / cw / BLOCK);
    const sx = (x[id] - view.x) * view.k + view.width / 2;
    const sy = (y[id] - view.y) * view.k + view.height / 2;
    if (sx < -40 || sy < -20 || sx > view.width + 40 || sy > view.height + 20) {
      led.add(block);
      return;
    }
    const lead = p.leads && !led.has(block);
    const w = p.measure(id, lead);
    const h = p.lineHeight(id, lead) / 2;
    const gap = p.gap(id);
    const first = p.current.get(id)?.side ?? 1;
    for (const side of [first, -first as 1 | -1]) {
      const b = labelBox(sx, sy, w, h, side, gap);
      if (!force && (b.x0 < 2 || b.x1 > view.width - 2 || b.y0 < -2)) continue;
      if (!grid.hits(b)) {
        grid.add(b);
        placed.push({ id, side, major: lead });
        if (lead) led.add(block);
        return;
      }
    }
    if (force) {
      grid.add(labelBox(sx, sy, w, h, first, gap));
      placed.push({ id, side: first, major: lead });
    }
  };

  // White and black, Christian and Jewish and the rest: all of a set that is on the screen is named, or none.
  const setOf = new Map<number, readonly number[]>();
  for (const s of p.sets) for (const id of s) setOf.set(id, s);
  const settled = new Set<readonly number[]>();
  const trySet = (set: readonly number[]) => {
    if (settled.has(set)) return;
    settled.add(set);
    placed.push(...(placeSet(p, grid, set) ?? []));
  };
  // The open word always has its name. If its set does not fit around it, the others go without.
  const [open, ...others] = p.pinned;
  if (open !== undefined) {
    const set = setOf.get(open);
    if (set) {
      settled.add(set);
      placed.push(...placeOpenSet(p, grid, open, set.filter((id) => id !== open)));
      if (p.leads) led.add(Math.floor(y[open] / ch / BLOCK) * 65536 + Math.floor(x[open] / cw / BLOCK));
    } else tryPlace(open, true);
    for (const id of others) {
      const its = setOf.get(id);
      if (!its || id === p.hover && !settled.has(its)) tryPlace(id, false);
      else trySet(its);
    }
  }
  for (const q of queue) {
    if (placed.length >= p.limit) break;
    const set = setOf.get(q.id);
    if (set) trySet(set);
    else tryPlace(q.id, false);
  }
  return placed;
}

const spot = (p: PlaceInput, id: number) =>
  [(p.x[id] - p.view.x) * p.view.k + p.view.width / 2, (p.y[id] - p.view.y) * p.view.k + p.view.height / 2] as const;
const sidesOf = (p: PlaceInput, id: number) => {
  const s = p.current.get(id)?.side ?? 1;
  return [s, -s] as (1 | -1)[];
};
const within = (p: PlaceInput, b: Box) => b.x0 >= 2 && b.x1 <= p.view.width - 2 && b.y0 >= -2;

/** Names for all of these words that can be seen, on whichever sides fit together; undefined, and nothing placed, if some name has no room. */
function placeSet(p: PlaceInput, grid: CollisionGrid, ids: readonly number[]): Placed[] | undefined {
  const { view } = p;
  // A word at the edge, or half under the open card, has no place for its name on the screen and is not asked for.
  const seen = ids.filter((id) => {
    const [sx, sy] = spot(p, id);
    if (sx < 0 || sy < 16 || sx > view.width || sy > view.height) return false;
    return sidesOf(p, id).some((s) => {
      const b = labelBox(sx, sy, p.measure(id, false), p.lineHeight(id, false) / 2, s, p.gap(id));
      return within(p, b) && !p.covered?.some((c) => b.x0 < c.x1 && b.x1 > c.x0 && b.y0 < c.y1 && b.y1 > c.y0);
    });
  });
  const names: Placed[] = [];
  const next = (n: number): boolean => {
    if (n === seen.length) return true;
    const id = seen[n];
    const [sx, sy] = spot(p, id);
    const gap = p.gap(id);
    const w = p.measure(id, false);
    const h = p.lineHeight(id, false) / 2;
    const choices = sidesOf(p, id).map((s) => ({ s, b: labelBox(sx, sy, w, h, s, gap) }));
    // If there is no room with air around it, a name may come as close as its letters allow, as man does above woman.
    choices.push(...choices.map(({ s, b }) => ({ s, b: { x0: s === 1 ? sx + gap : b.x0 + 4, x1: s === 1 ? b.x1 - 4 : sx - gap, y0: sy - h * 0.7, y1: sy + h * 0.7 } })));
    for (const { s, b } of choices) {
      if (!within(p, b) || grid.hits(b)) continue;
      grid.add(b);
      names.push({ id, side: s, major: false });
      if (next(n + 1)) return true;
      names.pop();
      grid.remove(b);
    }
    return false;
  };
  return next(0) ? names : undefined;
}

/**
 * Names the open word and the rest of its set. The open word takes the side that leaves room for the others:
 * father stands close by mother, so mother goes to the left.
 */
function placeOpenSet(p: PlaceInput, grid: CollisionGrid, open: number, mates: readonly number[]): Placed[] {
  const box = (side: 1 | -1, height = 1) => labelBox(...spot(p, open), p.measure(open, p.leads), (p.lineHeight(open, p.leads) / 2) * height, side, p.gap(open));
  const sides = sidesOf(p, open);
  // As close as the letters allow, if there is no other way: winter stands right above autumn.
  for (const [side, height] of [[sides[0], 1], [sides[1], 1], [sides[0], 0.7], [sides[1], 0.7]] as const) {
    const own = box(side, height);
    if (side !== sides[0] && (!within(p, own) || grid.hits(own))) continue;
    grid.add(own);
    const names = placeSet(p, grid, mates);
    if (names) return [{ id: open, side, major: p.leads }, ...names];
    grid.remove(own);
  }
  grid.add(box(sides[0]));
  return [{ id: open, side: sides[0], major: p.leads }];
}

/** Gap between a point and its name. */
export const GAP = 6;

export function labelBox(sx: number, sy: number, w: number, halfHeight: number, side: 1 | -1, gap = GAP): Box {
  return side === 1
    ? { x0: sx - 5, x1: sx + gap + w + 6, y0: sy - halfHeight, y1: sy + halfHeight }
    : { x0: sx - gap - w - 6, x1: sx + 5, y0: sy - halfHeight, y1: sy + halfHeight };
}
