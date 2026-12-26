/** Everything lettered on the map: region names, word names, and the threads of a chosen word. */
import { type Lexicon, QUIET, TYPICAL } from './data';
import { type Camera, isClose } from './camera';
import { emphasis } from './emphasis';
import { type Box, CollisionGrid, GAP, type Placed, labelBox, placeLabels } from './labels';
import { FONT, type Lettering, alongArc, fits, letterBoxes, letteringFor } from './regions';
import { type Rgb, Sheet } from './sheet';

const PAPER: Rgb = [9 / 255, 11 / 255, 16 / 255];
const GOLD: Rgb = [240 / 255, 182 / 255, 90 / 255];
const CREAM: Rgb = [239 / 255, 230 / 255, 214 / 255];
const SAND: Rgb = [234 / 255, 215 / 255, 171 / 255];

interface Shown extends Placed {
  alpha: number;
  /** False once the name has lost its place and is fading out. */
  wanted: boolean;
  /** Type size on screen now, on its way to the size of its rank. */
  size: number;
}

interface ShownRegion {
  l: Lettering;
  alpha: number;
  wanted: boolean;
}

/** Space around a piece of text, for its dark edge and overhanging italics. */
const pad = (size: number, edge: number) => Math.ceil(size * 0.35 + edge);

export class Ink {
  /** Used only to measure text. */
  private c = document.createElement('canvas').getContext('2d')!;
  private sheet: Sheet;
  private widths = new Map<number, number>();
  private letters = new Map<string, number>();
  private shown = new Map<number, Shown>();
  private regions = new Map<number, ShownRegion>();
  private dpr = 1;
  private lastPlace = 0;
  private stale = true;
  private afresh = false;
  private last = 0;
  /** Screen areas covered by panels. */
  covered: Box[] = [];
  selected = -1;
  near: number[] = [];
  hover = -1;
  /** How far the light of the opening has come. A region gets its name when a good part of its words are lit. */
  front = 9;
  kept = new Set<number>();
  /** Labels are fewer and points smaller on a phone. */
  compact = false;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private lexicon: Lexicon,
  ) {
    this.sheet = new Sheet(canvas, PAPER);
  }

  /** Type size of a word: the foremost of its neighbourhood is set larger, as towns are on a map. */
  private size(id: number, major: boolean) {
    if (id === this.selected) return 20;
    return this.compact ? (major ? 17 : 14) : major ? 19 : 14.5;
  }

  /** Room between the point, with its ring if it has one, and the name. */
  private gap = (id: number) => (id === this.selected ? 12 : this.kept.has(id) ? 9 : GAP);

  /** Width at one pixel, scaled to the size asked for. */
  private measure = (id: number, major: boolean) => {
    const key = id === this.selected ? -id - 1 : id;
    let w = this.widths.get(key);
    if (w === undefined) {
      this.c.font = `${id === this.selected ? 600 : 400} 20px ${FONT}`;
      w = this.c.measureText(this.lexicon.words[id]).width / 20;
      this.widths.set(key, w);
    }
    return w * this.size(id, major);
  };

  private regionWidth = (text: string, size: number) => {
    let w = this.letters.get(text);
    if (w === undefined) {
      this.c.font = `italic 400 100px ${FONT}`;
      w = this.c.measureText(text).width;
      this.letters.set(text, w);
    }
    return (w * size) / 100;
  };

  /** Forget measured widths, once the typeface has arrived. */
  refit() {
    this.widths.clear();
    this.letters.clear();
    this.sheet.clear();
    this.stale = true;
  }

  /** Choose the names again as if none were on the screen. */
  rename() {
    this.afresh = this.stale = true;
  }

  invalidate() {
    this.stale = true;
  }

  private dawns = new Map<number, number>();

  /** The rarity that a third of the words around a region's name stay below. */
  private dawn(i: number): number {
    let at = this.dawns.get(i);
    if (at === undefined) {
      const { x, y, rarity, n, meta } = this.lexicon;
      const r = meta.regions[i];
      const around: number[] = [];
      for (let j = 0; j < n; j += 3) if (Math.abs(x[j] - r.x) < 0.09 && Math.abs(y[j] - r.y) < 0.06) around.push(rarity[j]);
      around.sort((a, b) => a - b);
      this.dawns.set(i, (at = around[Math.floor(around.length / 3)] ?? 0));
    }
    return at;
  }

  private place(cam: Camera, dial: number) {
    const { lexicon } = this;
    const grid = new CollisionGrid();
    const blocked: Box[] = [...this.covered];
    for (const b of this.covered) grid.add(b);
    if (this.selected >= 0) {
      const id = this.selected;
      grid.add(labelBox(cam.sx(lexicon.x[id]), cam.sy(lexicon.y[id]), this.measure(id, true), 14, this.shown.get(id)?.side ?? 1, this.gap(id)));
      // The other words of its set are named with it, so the names of regions make room for them.
      for (const mate of lexicon.meta.sets.find((s) => s.includes(id)) ?? [])
        if (mate !== id) for (const side of [1, -1] as const) grid.add(labelBox(cam.sx(lexicon.x[mate]), cam.sy(lexicon.y[mate]), this.measure(mate, false), 12, side, this.gap(mate)));
    }
    const wanted = new Set<number>();
    const closer = cam.k / cam.fitView().k;
    // On a phone the names stand closer, so each needs more air around it and at the edge of the screen.
    const [edge, above] = this.compact ? [18, 13] : [4, 8];
    lexicon.meta.regions.forEach((r, i) => {
      // From afar only the large regions speak, however far a small one is strewn.
      if (closer < [0, 1.3, 2.4][r.level]) return;
      if (this.front < 1 && (r.level > 0 || this.front < this.dawn(i))) return;
      const cx = cam.sx(r.x);
      const cy = cam.sy(r.y);
      if (cx < -200 || cy < -100 || cx > cam.width + 200 || cy > cam.height + 100) return;
      const l = letteringFor(r, cam.k, cam.width, this.regionWidth);
      if (!l) return;
      const widths = [...r.name].map((ch) => this.regionWidth(ch, l.size));
      const boxes = letterBoxes(alongArc(widths, l.track, r.angle, r.bend), cx, cy, l.size, widths);
      // A name that would be cut by the edge of the screen waits until there is room.
      if (boxes.some((b) => b.x0 < edge || b.x1 > cam.width - edge || b.y0 < 4 || b.y1 > cam.height - 4)) return;
      if (!fits(boxes, grid)) return;
      // Leave air around a region name, so that names of regions never crowd.
      for (const b of boxes) grid.add({ x0: b.x0 - 14, x1: b.x1 + 14, y0: b.y0 - above, y1: b.y1 + above });
      blocked.push(...boxes);
      wanted.add(i);
      const old = this.regions.get(i);
      if (old) {
        old.l = l;
        old.wanted = true;
      } else this.regions.set(i, { l, alpha: 0, wanted: true });
    });
    for (const [i, r] of this.regions) if (!wanted.has(i)) r.wanted = false;

    const pinned: number[] = [];
    if (this.selected >= 0) pinned.push(this.selected);
    if (this.hover >= 0) pinned.push(this.hover);
    const area = cam.width * cam.height;
    const zoomed = cam.k / cam.fitView().k;
    const close = isClose(cam.k, cam.fitView().k);
    // Words about sex, the body and violence are named only to a reader who has come close.
    const silent = (id: number) => !close && (lexicon.flags[id] & QUIET) > 0;
    pinned.push(...this.near.filter((id) => !silent(id)));
    const ease = Math.min(1, Math.log2(Math.max(1, zoomed)) / 4);
    // The last steps in bring the names closer together, until most words in tune have theirs.
    const deep = Math.min(1, Math.max(0, Math.log2(Math.max(1, zoomed)) - 4) / 2);
    const typical = 0.16 * (1 - ease) + 0.02;
    const placed = placeLabels({
      x: lexicon.x,
      y: lexicon.y,
      rarity: lexicon.rarity,
      dial,
      view: cam,
      measure: this.measure,
      lineHeight: (id, major) => this.size(id, major) * (1.7 - 0.4 * deep),
      gap: this.gap,
      bonus: (id) => (lexicon.flags[id] & TYPICAL ? typical : 0),
      silent,
      sets: lexicon.meta.sets,
      covered: this.covered,
      hover: this.hover,
      current: new Map(this.afresh ? [] : [...this.shown].filter(([, s]) => s.wanted)),
      pinned: [...new Set(pinned)],
      blocked,
      leads: zoomed > 2.2,
      cell: { w: 380 - 170 * ease - 90 * deep, h: 150 - 70 * ease - 45 * deep },
      limit: Math.round((area / 1.3e6) * (22 + 34 * ease + 90 * deep)) + pinned.length,
    });
    this.afresh = false;
    const now = new Set(placed.map((p) => p.id));
    for (const [id, s] of this.shown) if (!now.has(id)) s.wanted = false;
    for (const p of placed) {
      const s = this.shown.get(p.id);
      if (s) {
        s.side = p.side;
        s.major = p.major;
        s.wanted = true;
      } else this.shown.set(p.id, { ...p, alpha: 0, wanted: true, size: this.size(p.id, p.major) });
    }
  }

  /** Draw. Returns true while names are still fading in or out. */
  draw(cam: Camera, dial: number, dpr: number, now: number, moved: boolean): boolean {
    const dt = Math.min(64, now - (this.last || now));
    this.last = now;
    if (moved) this.stale = true;
    if (this.stale && now - this.lastPlace > 70) {
      this.place(cam, dial);
      this.lastPlace = now;
      this.stale = false;
    }
    this.dpr = dpr;
    const { sheet, lexicon } = this;
    sheet.begin(Math.round(cam.width * dpr), Math.round(cam.height * dpr));
    let busy = this.stale;
    const step = 1 - Math.exp(-dt / 90);
    const fade = (s: { alpha: number; wanted: boolean }) => {
      const to = s.wanted ? 1 : 0;
      s.alpha += (to - s.alpha) * step;
      if (Math.abs(to - s.alpha) < 0.02) s.alpha = to;
      else busy = true;
    };

    // Threads from the chosen word to its nearest words.
    if (this.selected >= 0 && this.near.length) {
      const x = cam.sx(lexicon.x[this.selected]);
      const y = cam.sy(lexicon.y[this.selected]);
      for (const id of this.near) this.thread(x, y, cam.sx(lexicon.x[id]), cam.sy(lexicon.y[id]), 0.34 + 0.3 * emphasis(lexicon.rarity[id], dial));
    }

    for (const [i, s] of this.regions) {
      fade(s);
      if (s.alpha === 0 && !s.wanted) this.regions.delete(i);
      else this.region(s, cam);
    }

    for (const id of this.kept) this.ring(id, cam, 4.5, 1.1, 0.85);
    if (this.selected >= 0) this.ring(this.selected, cam, 6.5, 1.5, 1);

    const near = new Set(this.near);
    const until = performance.now() + 4;
    for (const [id, s] of this.shown) {
      fade(s);
      if (s.alpha === 0 && !s.wanted) {
        this.shown.delete(id);
        continue;
      }
      const sx = cam.sx(lexicon.x[id]);
      const sy = cam.sy(lexicon.y[id]);
      if (sx < -260 || sx > cam.width + 260 || sy < -20 || sy > cam.height + 20) continue;
      const strong = id === this.selected || id === this.hover;
      const tuned = emphasis(lexicon.rarity[id], dial);
      const lit = strong ? 1 : near.has(id) ? 0.86 + 0.14 * tuned : s.major ? 0.7 + 0.3 * tuned : 0.68 + 0.3 * tuned;
      const size = this.size(id, s.major);
      s.size += (size - s.size) * step;
      if (Math.abs(size - s.size) < 0.05) s.size = size;
      else busy = true;
      const grow = s.size / size;
      const style = id === this.selected ? '600' : '400';
      if (!strong && performance.now() > until && !this.drawn(lexicon.words[id], style, size)) {
        // Many names can arrive at once. The rest are drawn in the next frames.
        s.alpha = 0;
        busy = true;
        continue;
      }
      const t = this.text(lexicon.words[id], style, size, 3);
      const wide = (t.w / dpr) * grow;
      const edge = pad(size, 3) * grow;
      const gap = this.gap(id);
      const left = s.side === 1 ? sx + gap - edge : sx - gap + edge - wide;
      // At rest names sit on whole pixels and are sharp; in motion they glide.
      const snap = moved ? (v: number) => v : Math.round;
      const [halfW, halfH] = [(t.w / 2) * grow, (t.h / 2) * grow];
      const x = snap(left * dpr) + halfW;
      const y = snap(sy * dpr - halfH) + halfH;
      sheet.put(t, x, y, halfW, 0, halfH, id === this.selected ? GOLD : CREAM, s.alpha * Math.min(1, lit), 0.86);
    }
    sheet.flush();
    return busy;
  }

  private key(text: string, style: string, size: number) {
    return `${text}|${style}|${size}|${this.dpr}`;
  }

  private drawn(text: string, style: string, size: number) {
    return this.sheet.has(this.key(text, style, size));
  }

  /** Text with a dark edge, `size` CSS pixels high, drawn at the screen's own resolution. */
  private text(text: string, style: string, size: number, edge: number) {
    const { dpr, sheet, c } = this;
    const font = `${style} ${size}px ${FONT}`;
    const key = this.key(text, style, size);
    c.font = font;
    const p = pad(size, edge);
    const w = sheet.has(key) ? 0 : c.measureText(text).width + p * 2;
    const h = size * 1.7 + 4;
    return sheet.stamp(key, w * dpr, h * dpr, (pen) => {
      pen.scale(dpr, dpr);
      pen.font = font;
      pen.textBaseline = 'middle';
      pen.lineJoin = 'round';
      pen.lineWidth = edge;
      pen.strokeStyle = '#0f0';
      pen.strokeText(text, p, h / 2);
      pen.fillStyle = '#f00';
      pen.fillText(text, p, h / 2);
    });
  }

  private thread(x0: number, y0: number, x1: number, y1: number, alpha: number) {
    const { dpr, sheet } = this;
    // A soft strip, stretched to the length of the thread.
    const s = sheet.stamp('thread', 8, 16, (pen) => {
      const g = pen.createLinearGradient(0, 0, 0, 16);
      g.addColorStop(0.1, 'rgba(255,0,0,0)');
      g.addColorStop(0.4, 'rgba(255,0,0,1)');
      g.addColorStop(0.6, 'rgba(255,0,0,1)');
      g.addColorStop(0.9, 'rgba(255,0,0,0)');
      pen.fillStyle = g;
      pen.fillRect(-1, 0, 10, 16);
    });
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (length < 0.5) return;
    sheet.put(s, ((x0 + x1) / 2) * dpr, ((y0 + y1) / 2) * dpr, ((x1 - x0) / 2) * dpr, ((y1 - y0) / 2) * dpr, 0.7 * dpr + 0.5, GOLD, alpha);
  }

  private ring(id: number, cam: Camera, r: number, width: number, alpha: number) {
    const { dpr, lexicon, sheet } = this;
    const side = Math.ceil((r + width + 1) * 2 * dpr);
    const s = sheet.stamp(`ring|${r}|${dpr}`, side, side, (pen) => {
      pen.lineWidth = width * dpr;
      pen.strokeStyle = '#f00';
      pen.beginPath();
      pen.arc(side / 2, side / 2, r * dpr, 0, Math.PI * 2);
      pen.stroke();
    });
    sheet.put(s, cam.sx(lexicon.x[id]) * dpr, cam.sy(lexicon.y[id]) * dpr, side / 2, 0, side / 2, GOLD, alpha);
  }

  private region(s: ShownRegion, cam: Camera) {
    const l = letteringFor(s.l.region, cam.k, cam.width, this.regionWidth) ?? s.l;
    const { region: r, size, track } = l;
    const letters = [...r.name];
    const widths = letters.map((ch) => this.regionWidth(ch, size));
    const at = alongArc(widths, track, r.angle, r.bend);
    const alpha = s.alpha * l.alpha * [1, 0.85, 0.72][r.level];
    const cx = cam.sx(r.x);
    const cy = cam.sy(r.y);
    // Letters are kept at a few sizes and scaled down to the one needed.
    const kept = [20, 32, 52].find((v) => v >= size) ?? 52;
    // The dark edges first, then the letters, so that no edge covers the letter before it.
    for (const edge of [true, false]) letters.forEach((ch, i) => {
      if (ch === ' ') return;
      const x = (cx + at[i].x) * this.dpr;
      const y = (cy + at[i].y) * this.dpr;
      const t = this.text(ch, 'italic 400', kept, kept * 0.34);
      const half = (t.w / 2) * (size / kept);
      this.sheet.put(t, x, y, Math.cos(at[i].turn) * half, Math.sin(at[i].turn) * half, (t.h / 2) * (size / kept), edge ? PAPER : SAND, alpha, edge ? 0.92 : 0);
    });
  }

  /** The word under a screen position: a name first, else the nearest point. */
  hit(sx: number, sy: number, cam: Camera, reach: number): number {
    for (const [id, s] of this.shown) {
      if (!s.wanted) continue;
      const b = labelBox(cam.sx(this.lexicon.x[id]), cam.sy(this.lexicon.y[id]), this.measure(id, s.major), this.size(id, s.major) * 0.65, s.side, this.gap(id));
      if (sx >= b.x0 && sx <= b.x1 && sy >= b.y0 && sy <= b.y1) return id;
    }
    const { x, y, n } = this.lexicon;
    const mx = cam.mapX(sx);
    const my = cam.mapY(sy);
    let best = (reach / cam.k) ** 2;
    let found = -1;
    for (let i = 0; i < n; i++) {
      const dx = x[i] - mx;
      const dy = y[i] - my;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        found = i;
      }
    }
    return found;
  }
}
