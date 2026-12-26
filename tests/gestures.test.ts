import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Camera } from '../src/camera';
import { gestures } from '../src/gestures';

/** As much of an element as the gestures use. */
class Pane extends EventTarget {
  classList = { add() {}, remove() {} };
  setPointerCapture() {}
  send(type: string, x: number, y: number, more = {}) {
    this.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, button: 0, pointerType: 'mouse', clientX: x, clientY: y }, more));
  }
  press(x: number, y: number, more = {}) {
    this.send('pointerdown', x, y, more);
    this.send('pointerup', x, y, more);
  }
}

describe('a press on the map', () => {
  let map: Pane;
  let cam: Camera;
  let tap: ReturnType<typeof vi.fn<(sx: number, sy: number, touch: boolean) => void>>;
  let hand: ReturnType<typeof gestures>;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    [map, cam, tap] = [new Pane(), new Camera(), vi.fn<(sx: number, sy: number, touch: boolean) => void>()];
    hand = gestures(map as unknown as HTMLElement, cam, { tap, hover() {}, leave() {}, moved() {} });
  });

  it('picks a word', () => {
    map.press(700, 450);
    expect(tap).toHaveBeenCalledTimes(1);
  });
  it.each(['mouse', 'touch'])('that ends the opening picks none, and the next one does: %s', (pointerType) => {
    hand.spend();
    map.press(700, 450, { pointerType });
    vi.runAllTimers();
    expect(tap).not.toHaveBeenCalled();
    const k = cam.k;
    map.press(700, 450, { pointerType });
    vi.runAllTimers();
    expect(tap).toHaveBeenCalledTimes(1);
    expect(cam.k).toBe(k);
  });
  it('that ends the opening can still drag the map', () => {
    hand.spend();
    const x = cam.x;
    map.send('pointerdown', 700, 450);
    map.send('pointermove', 600, 450);
    map.send('pointerup', 600, 450);
    expect(cam.x).toBeGreaterThan(x);
    expect(tap).not.toHaveBeenCalled();
  });
  it('with another button does not use up the next press', () => {
    hand.spend();
    map.press(700, 450, { button: 2 });
    map.press(700, 450);
    expect(tap).toHaveBeenCalledTimes(1);
  });
});
