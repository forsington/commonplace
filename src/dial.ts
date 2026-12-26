/** The common-to-rare dial: a tuner scale whose ticks are the word counts. */
import { type Meta, oneIn, zipfOf } from './data';
import { emphasis } from './emphasis';

export class Dial {
  value = 0;
  oninput: (value: number) => void = () => {};
  private canvas: HTMLCanvasElement;
  private input: HTMLInputElement;
  private readout: HTMLOutputElement;
  private bars: number[];

  constructor(root: HTMLElement, private meta: Meta) {
    this.canvas = root.querySelector('canvas')!;
    this.input = root.querySelector('input')!;
    this.readout = root.querySelector('output')!;
    const top = Math.max(...meta.histogram);
    this.bars = meta.histogram.map((n) => Math.sqrt(n / top));
    this.input.addEventListener('input', () => {
      this.set(Number(this.input.value) / 1000);
      this.oninput(this.value);
    });
    for (const [type, on] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['blur', false]] as const)
      this.input.addEventListener(type, () => root.classList.toggle('turning', on));
    new ResizeObserver(() => this.draw()).observe(root);
  }

  set(value: number) {
    this.value = Math.min(1, Math.max(0, value));
    this.input.value = String(Math.round(this.value * 1000));
    const text = oneIn(zipfOf(this.meta, this.value));
    this.input.setAttribute('aria-valuetext', `words used about ${text}`);
    this.readout.textContent = text;
    this.draw();
  }

  /** Where the needle is, for a scale with this much padding at each end. */
  private at(v: number, width: number) {
    return 11 + v * (width - 22);
  }

  draw() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w) return;
    const dpr = Math.min(3, devicePixelRatio || 1);
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    const c = this.canvas.getContext('2d')!;
    c.scale(dpr, dpr);
    const n = this.bars.length;
    const step = w < 420 ? 2 : 1;
    for (let i = 0; i < n; i += step) {
      const v = i / (n - 1);
      const x = Math.round(this.at(v, w) * dpr) / dpr;
      const tall = 2 + this.bars[i] * (h - 8);
      c.fillStyle = `rgba(239,230,214,${0.2 + 0.75 * emphasis(v, this.value)})`;
      c.fillRect(x, h - tall, 1, tall);
    }
    const x = this.at(this.value, w);
    c.fillStyle = '#f0b65a';
    c.fillRect(x - 0.75, 0, 1.5, h);
    this.readout.style.setProperty('--x', `${x}px`);
  }
}
