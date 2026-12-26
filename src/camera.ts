/** The view over the map: pan with inertia, zoom about a point, and flights. */

export interface View {
  /** Map position at the centre of the screen. */
  x: number;
  y: number;
  /** Screen pixels per map unit. */
  k: number;
}

/**
 * Smooth zoom-and-pan path of van Wijk and Nuij (2003): it backs away, crosses,
 * and comes down, at a constant apparent speed. Widths are in map units.
 */
export function flight(from: View, to: View, screen: number, rho = 1.3) {
  const w0 = screen / from.k;
  const w1 = screen / to.k;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const u1 = Math.hypot(dx, dy);
  const r2 = rho * rho;
  if (u1 < 1e-7) {
    const S = Math.abs(Math.log(w1 / w0)) / rho;
    const at = (t: number): View => ({ x: to.x, y: to.y, k: from.k * (to.k / from.k) ** t });
    return { length: S, at };
  }
  const b = (w: number, sign: number) => (w1 * w1 - w0 * w0 + sign * r2 * r2 * u1 * u1) / (2 * w * r2 * u1);
  const r = (v: number) => Math.log(Math.sqrt(v * v + 1) - v);
  const r0 = r(b(w0, 1));
  const r1 = r(b(w1, -1));
  const S = (r1 - r0) / rho;
  const at = (t: number): View => {
    if (t >= 1) return { ...to };
    const s = S * t;
    const u = ((w0 / r2) * (Math.cosh(r0) * Math.tanh(rho * s + r0) - Math.sinh(r0))) / u1;
    const w = (w0 * Math.cosh(r0)) / Math.cosh(rho * s + r0);
    return { x: from.x + dx * u, y: from.y + dy * u, k: screen / w };
  };
  return { length: S, at };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** The scale at which a search or a click arrives at a word. */
export const ARRIVE = 9000;

/** True once the reader has come closer than a search would take them, and 8 times closer than the opening view. */
export const isClose = (k: number, opening: number) => k >= opening * 8 && k >= ARRIVE * 1.5;

export class Camera {
  x = 0.5;
  y = 0.5;
  k = 800;
  width = 1;
  height = 1;
  /** Space covered by panels, so that "the middle" is the middle of what is visible. */
  inset = { left: 0, right: 0, top: 0, bottom: 0 };

  private vx = 0;
  private vy = 0;
  private kTarget = 0;
  private anchor: { sx: number; sy: number } | null = null;
  private path: { at: (t: number) => View; ms: number; start: number } | null = null;
  private last = 0;

  constructor(private readonly bounds = { x0: 0, y0: 0, x1: 1, y1: 1 }) {}

  get kMin() {
    return this.fitView().k * 0.7;
  }
  /** Closest view: a screen still holds a hundred words or two. */
  readonly kMax = 60000;

  fitView(): View {
    const w = this.width - this.inset.left - this.inset.right;
    const h = this.height - this.inset.top - this.inset.bottom;
    const bw = this.bounds.x1 - this.bounds.x0;
    const bh = this.bounds.y1 - this.bounds.y0;
    // Where the width decides, leave a little air at the sides for the outermost words.
    const k = Math.min((w * 0.91) / bw, h / bh);
    return this.centred((this.bounds.x0 + this.bounds.x1) / 2, (this.bounds.y0 + this.bounds.y1) / 2, k);
  }

  /** The view that puts a map position in the middle of the uncovered area. */
  centred(x: number, y: number, k: number): View {
    const ox = (this.inset.left - this.inset.right) / 2;
    const oy = (this.inset.top - this.inset.bottom) / 2;
    return { x: x - ox / k, y: y - oy / k, k };
  }

  jump(v: View) {
    this.stop();
    this.x = v.x;
    this.y = v.y;
    this.k = v.k;
  }

  stop() {
    this.vx = this.vy = 0;
    this.kTarget = 0;
    this.path = null;
  }

  flyTo(v: View, now: number) {
    this.stop();
    const f = flight({ x: this.x, y: this.y, k: this.k }, v, Math.min(this.width, this.height));
    this.path = { at: f.at, ms: Math.min(2600, Math.max(350, f.length * 420)), start: now };
  }

  sx(x: number) {
    return (x - this.x) * this.k + this.width / 2;
  }
  sy(y: number) {
    return (y - this.y) * this.k + this.height / 2;
  }
  mapX(sx: number) {
    return (sx - this.width / 2) / this.k + this.x;
  }
  mapY(sy: number) {
    return (sy - this.height / 2) / this.k + this.y;
  }

  drag(dx: number, dy: number) {
    this.path = null;
    this.x -= dx / this.k;
    this.y -= dy / this.k;
    this.clamp();
  }

  /** Let go with a speed in pixels per millisecond. */
  release(vx: number, vy: number) {
    this.vx = vx;
    this.vy = vy;
  }

  /** Glide by this many pixels, for the arrow keys. */
  glide(dx: number, dy: number) {
    this.path = null;
    this.vx = -dx / 260;
    this.vy = -dy / 260;
  }

  /** Eased zoom that keeps the point under the cursor still. */
  zoomBy(factor: number, sx: number, sy: number) {
    this.path = null;
    this.vx = this.vy = 0;
    this.kTarget = Math.min(this.kMax, Math.max(this.kMin, (this.kTarget || this.k) * factor));
    this.anchor = { sx, sy };
  }

  /** Immediate zoom, for a pinch. */
  pinch(factor: number, sx: number, sy: number) {
    this.path = null;
    this.kTarget = 0;
    this.setZoom(Math.min(this.kMax, Math.max(this.kMin, this.k * factor)), sx, sy);
  }

  private setZoom(k: number, sx: number, sy: number) {
    const mx = this.mapX(sx);
    const my = this.mapY(sy);
    this.k = k;
    this.x = mx - (sx - this.width / 2) / k;
    this.y = my - (sy - this.height / 2) / k;
    this.clamp();
  }

  private clamp() {
    this.x = Math.min(this.bounds.x1, Math.max(this.bounds.x0, this.x));
    this.y = Math.min(this.bounds.y1, Math.max(this.bounds.y0, this.y));
  }

  get flying() {
    return this.path !== null;
  }

  /** Advance to `now`. Returns true while the view is moving. */
  step(now: number): boolean {
    const dt = Math.min(64, now - (this.last || now));
    this.last = now;
    if (this.path) {
      const t = Math.min(1, Math.max(0, (now - this.path.start) / this.path.ms));
      const v = this.path.at(ease(t));
      this.x = v.x;
      this.y = v.y;
      this.k = v.k;
      if (t >= 1) this.path = null;
      return true;
    }
    let moving = false;
    if (this.kTarget && this.anchor) {
      const left = Math.log(this.kTarget / this.k);
      if (Math.abs(left) < 0.0005) {
        this.setZoom(this.kTarget, this.anchor.sx, this.anchor.sy);
        this.kTarget = 0;
      } else {
        this.setZoom(this.k * Math.exp(left * (1 - Math.exp(-dt / 70))), this.anchor.sx, this.anchor.sy);
      }
      moving = true;
    }
    if (this.vx || this.vy) {
      this.x -= (this.vx * dt) / this.k;
      this.y -= (this.vy * dt) / this.k;
      this.clamp();
      const decay = Math.exp(-dt / 260);
      this.vx *= decay;
      this.vy *= decay;
      if (Math.hypot(this.vx, this.vy) < 0.006) this.vx = this.vy = 0;
      moving = true;
    }
    return moving;
  }
}
