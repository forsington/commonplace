/** Mouse, trackpad, touch and pen on the map. */
import type { Camera } from './camera';

export interface GestureEvents {
  tap(sx: number, sy: number, touch: boolean): void;
  hover(sx: number, sy: number): void;
  leave(): void;
  moved(): void;
}

/** Longest time between the two halves of a double tap, in milliseconds. */
const DOUBLE = 260;

export function gestures(el: HTMLElement, cam: Camera, on: GestureEvents) {
  const pointers = new Map<number, { x: number; y: number }>();
  let trail: { x: number; y: number; t: number }[] = [];
  let start = { x: 0, y: 0, t: 0 };
  let dragged = false;
  let lastTap = { x: 0, y: 0, t: 0 };
  let waiting = 0;
  /** The next press picks no word, and then: this one does not. */
  let spend = false;
  let spent = false;

  const centre = () => {
    const p = [...pointers.values()];
    const x = p.reduce((a, b) => a + b.x, 0) / p.length;
    const y = p.reduce((a, b) => a + b.y, 0) / p.length;
    const spread = p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0;
    return { x, y, spread };
  };

  el.addEventListener('pointerdown', (e) => {
    const taken = spend;
    spend = false;
    if (e.button !== 0) return;
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cam.stop();
    if (pointers.size === 1) {
      dragged = false;
      spent = taken;
      start = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      trail = [{ ...start }];
    } else dragged = true;
    on.moved();
  });

  el.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType !== 'touch') on.hover(e.clientX, e.clientY);
      return;
    }
    const before = centre();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = centre();
    if (!dragged && Math.hypot(e.clientX - start.x, e.clientY - start.y) < (e.pointerType === 'touch' ? 9 : 4)) return;
    if (!dragged) {
      dragged = true;
      el.classList.add('grabbing');
      on.leave();
    }
    cam.drag(after.x - before.x, after.y - before.y);
    if (before.spread && after.spread) cam.pinch(after.spread / before.spread, after.x, after.y);
    trail.push({ x: after.x, y: after.y, t: e.timeStamp });
    while (trail.length > 2 && e.timeStamp - trail[0].t > 90) trail.shift();
    on.moved();
  });

  const up = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size) {
      // One finger of a pinch has left: carry on as a drag from where the other is.
      trail = [{ ...centre(), t: e.timeStamp }];
      return;
    }
    el.classList.remove('grabbing');
    if (e.type === 'pointercancel') return;
    if (dragged) {
      const a = trail[0];
      const b = trail[trail.length - 1];
      const dt = b.t - a.t;
      if (dt > 8 && e.timeStamp - b.t < 60) cam.release((b.x - a.x) / dt, (b.y - a.y) / dt);
    } else if (spent) {
      // It has done its work.
    } else if (e.pointerType !== 'touch') on.tap(e.clientX, e.clientY, false);
    else if (e.timeStamp - lastTap.t < DOUBLE && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
      clearTimeout(waiting);
      cam.zoomBy(2.4, e.clientX, e.clientY);
      lastTap.t = 0;
    } else {
      lastTap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      // A tap may open the card, which moves the dial up. Wait, in case this is the first half of a double tap.
      const { clientX, clientY } = e;
      clearTimeout(waiting);
      waiting = window.setTimeout(() => on.tap(clientX, clientY, true), DOUBLE);
    }
    on.moved();
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', () => pointers.size || on.leave());

  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const px = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1);
      // ctrlKey marks a trackpad pinch, whose steps are much smaller.
      const f = Math.exp(-Math.max(-260, Math.min(260, px)) * (e.ctrlKey ? 0.012 : 0.0026));
      cam.zoomBy(f, e.clientX, e.clientY);
      on.moved();
    },
    { passive: false },
  );
  // Safari on the Mac reports trackpad pinches as gesture events.
  let scale = 1;
  el.addEventListener('gesturestart', (e) => {
    e.preventDefault();
    scale = 1;
  });
  el.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    if (pointers.size) return;
    const g = e as Event & { scale: number; clientX: number; clientY: number };
    cam.pinch(g.scale / scale, g.clientX, g.clientY);
    scale = g.scale;
    on.moved();
  });
  return {
    /** The press that is about to arrive only stops what moves. It can still drag the map, but it picks no word. */
    spend: () => void (spend = true),
  };
}
