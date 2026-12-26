/**
 * The opening. The dial runs once by itself from the commonest words out to the
 * rarest, every word lights up as it passes and stays lit, and then the dial
 * comes back to rest among everyday words. A press or a touch stops it where it
 * is; a key or the wheel takes it to where it would have ended.
 */

/** Where the dial comes to rest: everyday words. */
export const REST = 0.1;

/** How far the light has to reach for every word to be lit. */
export const ALL = 1.1;

/** Past nearly every word: only 1 in 343 is rarer than this. */
const FAR = 0.88;

const HOLD = 250;
const OUT = 5400;
const TURN = 350;
const BACK = 1700;
/** Milliseconds from the first frame to rest. */
export const LENGTH = HOLD + OUT + TURN + BACK;
/** The light still missing when the opening is cut short comes on this fast. */
const FINISH = 500;

/** The words that are lit from the first frame on. */
const CORE = 0.09;

const smooth = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};

/**
 * The dial, how far out into the rare words the light has reached, and how close the view is to the everyday core
 * (1 at the start, 0 with the whole map in view), `ms` after the first frame.
 */
export function opening(ms: number): { dial: number; front: number; close: number } {
  const t = Math.min(1, Math.max(0, (ms - HOLD) / OUT));
  const out = (0.7 * smooth(t) + 0.3 * t) * FAR;
  const lit = Math.max(CORE, out + 0.04);
  const back = smooth((ms - HOLD - OUT - TURN) / BACK);
  return { dial: out + (REST - FAR) * back, front: t < 1 ? lit : Math.max(lit, ALL * smooth((ms - HOLD - OUT) / TURN)), close: 1 - smooth((ms - HOLD / 2) / (OUT * 0.9)) };
}

export class Arrival {
  front = 0;
  close = 1;
  /** While this is true the dial moves by itself. */
  running = true;
  private ms = 0;
  private last = 0;

  /** Everything lit and the dial at rest, with nothing shown on the way. */
  skip() {
    this.running = false;
    this.front = ALL;
    this.close = 0;
  }

  /** The visitor has taken over. */
  stop() {
    this.running = false;
  }

  /** One frame. Returns where the dial goes, or nothing once it is the visitor's. */
  step(now: number): number | undefined {
    // A slow frame or a tab in the background holds the opening up instead of cutting it.
    const dt = this.last ? Math.min(50, now - this.last) : 0;
    this.last = now;
    if (!this.running) {
      this.front = Math.min(ALL, this.front + (dt / FINISH) * ALL);
      return undefined;
    }
    this.ms += dt;
    const { dial, front, close } = opening(this.ms);
    this.front = front;
    this.close = close;
    if (this.ms < LENGTH) return dial;
    this.skip();
    return REST;
  }

  get busy() {
    return this.running || this.front < ALL;
  }
}
