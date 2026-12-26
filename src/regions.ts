/** Region names, lettered along a gentle arc through the region they name. */
import type { Region } from './data';
import type { Box, CollisionGrid } from './labels';

export interface Lettering {
  region: Region;
  size: number;
  /** Extra space between letters, in pixels. */
  track: number;
  alpha: number;
}

export const FONT = "'Source Serif 4 Variable', Georgia, serif";

/** 0 to 1: how visible a name is when its region is `px` wide on a screen `screen` wide. */
export function visibility(level: number, px: number, screen: number): number {
  const ramp = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  const small = screen < 720 ? 0.55 : 1;
  // With the whole map in a narrow window a large region is small, and its name is still lettered at full strength.
  const grown = level === 0 ? ramp(px, 14, 22) : ramp(px, [0, 190, 100][level] * small, [0, 260, 140][level] * small);
  // A name that no longer fits the screen fades out.
  const wide = Math.max(screen, 700);
  const gone = 1 - ramp(px, wide * [0.9, 0.75, 0.5][level], wide * [1.5, 1.2, 0.8][level]);
  return Math.min(grown, gone);
}

export function letteringFor(region: Region, k: number, screenW: number, measure: (text: string, size: number) => number): Lettering | null {
  const px = region.half * 2 * k;
  const alpha = visibility(region.level, px, screenW);
  if (alpha <= 0) return null;
  const [min, max, fill] = [[screenW < 720 ? 15 : 25, 50, 0.72], [16, 30, 0.5], [13.5, 20, 0.42]][region.level];
  const natural = measure(region.name, 100) / 100;
  const size = Math.min(max, Math.max(min, (px * fill) / (natural * 1.35)));
  const spare = (px * fill) / size - natural;
  const track = size * Math.min([0.34, 0.2, 0.1][region.level], Math.max(0.02, spare / Math.max(1, region.name.length)));
  return { region, size, track, alpha };
}

/** Position and direction of each letter along the arc, relative to the centre. */
export function alongArc(widths: number[], track: number, angle: number, bend: number) {
  const total = widths.reduce((a, b) => a + b, 0) + track * (widths.length - 1);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  let u = -total / 2;
  return widths.map((w) => {
    const m = u + w / 2;
    u += w + track;
    const t = total ? m / (total / 2) : 0;
    const v = (bend * (t * t - 0.4) * total) / 2;
    return { x: m * c - v * s, y: m * s + v * c, turn: angle + Math.atan(2 * bend * t) };
  });
}

export function letterBoxes(at: { x: number; y: number }[], cx: number, cy: number, size: number, widths: number[]): Box[] {
  return at.map((p, i) => ({
    x0: cx + p.x - widths[i] / 2 - 3,
    x1: cx + p.x + widths[i] / 2 + 3,
    y0: cy + p.y - size * 0.55,
    y1: cy + p.y + size * 0.55,
  }));
}

export function fits(boxes: Box[], grid: CollisionGrid): boolean {
  return !boxes.some((b) => grid.hits(b));
}
