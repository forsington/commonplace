import { describe, expect, it } from 'vitest';
import { ALL, Arrival, LENGTH, REST, opening } from '../src/arrival';
import { skyFor } from '../src/emphasis';

/** Runs the opening at 60 frames a second from `from` for `ms`, and returns the last place it gave the dial. */
const run = (a: Arrival, ms: number, from = 1000) => {
  let dial: number | undefined;
  for (let t = from; t <= from + ms; t += 1000 / 60) dial = a.step(t) ?? dial;
  return dial;
};

describe('the opening', () => {
  it('goes out from the commonest words to the rarest, and comes to rest among everyday words with everything lit', () => {
    const a = new Arrival();
    expect(opening(0)).toMatchObject({ dial: 0, close: 1 });
    let far = 0;
    for (let t = 0; t <= LENGTH; t += 10) far = Math.max(far, opening(t).dial);
    expect(far).toBeGreaterThan(0.85);
    expect(run(a, LENGTH + 100)).toBe(REST);
    expect([a.running, a.busy, a.front, a.close]).toEqual([false, false, ALL, 0]);
    expect(a.step(99999)).toBeUndefined();
  });
  it('has no jump, and the light never goes back', () => {
    for (let t = 0; t < LENGTH; t += 10) {
      const [p, q] = [opening(t), opening(t + 10)];
      expect(Math.abs(q.dial - p.dial)).toBeLessThan(0.01);
      expect(q.front).toBeGreaterThanOrEqual(p.front);
      expect(q.close).toBeLessThanOrEqual(p.close);
    }
    expect(opening(LENGTH - 1).dial).toBeCloseTo(REST, 4);
  });
  it('lets go of the dial the moment it is stopped, and lights the rest of the map', () => {
    const a = new Arrival();
    run(a, 2000);
    expect(a.front).toBeLessThan(0.6);
    a.stop();
    expect([a.running, a.step(3010)]).toEqual([false, undefined]);
    expect(run(a, 700, 3020)).toBeUndefined();
    expect([a.front, a.busy]).toEqual([ALL, false]);
  });
  it('waits while the tab is in the background', () => {
    const a = new Arrival();
    run(a, 500);
    const here = a.front;
    a.step(60_000);
    expect(a.running).toBe(true);
    expect(a.front - here).toBeLessThan(0.05);
  });
  it('is not shown at all when it is skipped', () => {
    const a = new Arrival();
    a.skip();
    expect([a.step(1), a.front, a.busy]).toEqual([undefined, ALL, false]);
  });
});

describe('the map around the words in tune', () => {
  it('is fully lit with the dial at rest, and dims towards the rare end', () => {
    expect(skyFor(REST)).toBe(1);
    expect(skyFor(0.8)).toBeCloseTo(0.4, 5);
  });
});
