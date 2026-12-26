import './style.css';
import { Arrival, REST } from './arrival';
import { ARRIVE, Camera } from './camera';
import { Card, pickNear } from './card';
import { type Entry, loadLexicon, loadEntry, loadForms, oneIn, zipfOf } from './data';
import { Dial } from './dial';
import { gain, skyFor } from './emphasis';
import { el, icon } from './dom';
import { apology } from './failure';
import { gestures } from './gestures';
import { fillInfo } from './info';
import { Ink } from './ink';
import { KEY, Kept, type Row, toCsv, toText } from './kept';
import { Points } from './points';
import { FONT } from './regions';
import { SearchIndex } from './search';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const PAPER: [number, number, number] = [9 / 255, 11 / 255, 16 / 255];

const TAKES = ['pointerdown', 'touchstart', 'wheel', 'keydown'];

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

async function start() {
  const lexicon = await loadLexicon();
  const points = new Points($<HTMLCanvasElement>('#points'), lexicon.gpu, lexicon.n, PAPER);
  const inkCanvas = $<HTMLCanvasElement>('#ink');
  const ink = new Ink(inkCanvas, lexicon);
  const cam = new Camera(boundsOf(lexicon.x, lexicon.y));
  const dial = new Dial($('#dial'), lexicon.meta);
  const index = new SearchIndex(lexicon.words);
  const core = middle(lexicon.x, lexicon.y, 60);
  const cardRoot = $('#card');
  const keptRoot = $('#kept');
  let storage: Storage | null = null;
  try {
    storage = localStorage;
  } catch {
    // Storage is blocked: kept words last until the page closes.
  }
  const kept = new Kept(storage);

  let entry: Entry | null = null;
  let request = 0;
  const arrival = new Arrival();
  let sky = 1;
  let before = 0;
  let pointer: { x: number; y: number } | null = null;

  const wake = () => {
    if (!request) request = requestAnimationFrame(frame);
  };

  const narrow = () => innerWidth <= 720;

  function layout() {
    cam.width = innerWidth;
    cam.height = innerHeight;
    ink.compact = narrow();
    document.body.classList.toggle('sheet', narrow() && !(cardRoot.hidden && keptRoot.hidden));
    const sheet = narrow() ? (cardRoot.hidden ? (keptRoot.hidden ? null : keptRoot) : cardRoot) : null;
    const sheetHeight = sheet ? sheet.offsetHeight : 0;
    document.body.style.setProperty('--sheet', `${sheetHeight}px`);
    cam.inset = narrow()
      ? { left: 0, right: 0, top: 56, bottom: sheetHeight + 118 }
      : { left: cardRoot.hidden ? 0 : 370, right: 0, top: 26, bottom: 84 };
    ink.covered = [$('#search'), $('#dial'), $('nav'), cardRoot, keptRoot]
      .filter((e) => e.offsetWidth && getComputedStyle(e).visibility !== 'hidden')
      .map((e) => {
        const b = e.getBoundingClientRect();
        return { x0: b.left - 8, y0: b.top - 8, x1: b.right + 8, y1: b.bottom + 8 };
      });
    // Names stay out of the dark strip behind the dial.
    ink.covered.push({ x0: 0, x1: innerWidth, y0: innerHeight - sheetHeight - 92, y1: innerHeight });
    ink.invalidate();
    wake();
  }

  function frame(now: number) {
    request = 0;
    if (arrival.busy) {
      const at = arrival.step(now);
      if (at !== undefined) {
        dial.set(at);
        const whole = cam.fitView();
        const k = whole.k * 2.4 ** arrival.close;
        // The place that stays still on the screen is the core itself, where the commonest words are.
        cam.jump({ x: core.x + (whole.x - core.x) * (whole.k / k), y: core.y + (whole.y - core.y) * (whole.k / k), k });
        relight();
        if (!arrival.running) ink.rename();
      }
      ink.front = arrival.front;
      // Everything is lit: the areas that were still dark get their names.
      if (!arrival.busy) ink.invalidate();
    }
    // Away from everyday words the rest of the map dims, so that the words in tune stand out.
    const dim = arrival.running ? 1 : skyFor(dial.value);
    sky += (dim - sky) * (1 - Math.exp(-Math.min(64, now - before) / 160));
    if (Math.abs(dim - sky) < 0.004) sky = dim;
    before = now;
    const moved = cam.step(now);
    if (pointer && !moved) {
      const id = ink.hit(pointer.x, pointer.y, cam, 11);
      if (id !== ink.hover) {
        ink.hover = id;
        inkCanvas.classList.toggle('pointing', id >= 0);
        ink.invalidate();
      }
      pointer = null;
    }
    const dpr = Math.min(devicePixelRatio || 1, narrow() ? 3 : 2);
    const zoom = Math.min(1, Math.max(0, Math.log2(cam.k / cam.fitView().k) / 6));
    points.draw(cam, dial.value, dpr, zoom, gain(lexicon.meta.histogram, dial.value), arrival.front, sky);
    const busy = ink.draw(cam, dial.value, dpr, now, moved);
    // Through wake(), which never asks twice: something above may have asked already.
    if (moved || busy || arrival.busy || sky !== dim || pointer) wake();
  }

  function near(): number[] {
    return entry ? pickNear(lexicon, entry.near, dial.value) : [];
  }

  function relight() {
    if (ink.selected >= 0) {
      ink.near = near();
      card.setNear(ink.near, dial.value);
    }
    ink.invalidate();
    wake();
  }

  async function select(id: number, fly: boolean) {
    const changed = id !== ink.selected;
    ink.selected = id;
    ink.hover = -1;
    if (changed) {
      entry = null;
      ink.near = [];
    }
    if (narrow()) keptRoot.hidden = true;
    card.show(id, entry, ink.near, dial.value);
    layout();
    const word = lexicon.words[id];
    const hash = '#' + encodeURIComponent(word);
    if (location.hash !== hash) history.pushState(null, '', hash);
    document.title = `${word}, Commonplace`;
    if (fly) {
      const k = Math.max(cam.k, ARRIVE);
      const to = cam.centred(lexicon.x[id], lexicon.y[id], Math.min(k, 40000));
      if (still.matches) cam.jump(to);
      else cam.flyTo(to, performance.now());
    }
    wake();
    try {
      const e = await loadEntry(lexicon, id);
      if (ink.selected !== id) return;
      entry = e;
      ink.near = near();
      card.show(id, entry, ink.near, dial.value);
    } catch {
      if (ink.selected === id) card.show(id, null, [], dial.value, true);
    }
    layout();
  }

  function deselect(push = true) {
    if (ink.selected < 0) return;
    ink.selected = -1;
    ink.near = [];
    entry = null;
    card.hide();
    document.title = 'Commonplace';
    if (push && location.hash) history.pushState(null, '', location.pathname + location.search);
    layout();
  }

  const card = new Card(cardRoot, lexicon, {
    go: (id) => select(id, true),
    keep: (word) => kept.toggle(word),
    isKept: (word) => kept.has(word),
    close: () => deselect(),
  });

  let formsReady = false;
  let formsFailed = false;
  let asking = false;
  function fromHash() {
    let word = '';
    try {
      word = decodeURIComponent(location.hash.slice(1)).trim();
    } catch {
      return;
    }
    // Until the forms are loaded only a word of the map can be followed; the page asks again then.
    const id = !word ? undefined : formsReady ? index.find(word) : lexicon.words.indexOf(word) < 0 ? undefined : index.exact(word);
    if (id !== undefined) select(id, true);
    else deselect(false);
  }

  // The dial
  dial.oninput = () => {
    arrival.stop();
    relight();
  };

  // A press, a key, a touch or the wheel ends the opening. A press stops it where it is; the others go to where it would have ended.
  function takeOver(e: Event) {
    if (e instanceof KeyboardEvent && ['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) return;
    for (const type of TAKES) removeEventListener(type, takeOver, true);
    if (!arrival.running) return;
    arrival.stop();
    if (e.type === 'pointerdown' || e.type === 'touchstart') {
      if (e.target === inkCanvas) hand.spend();
    } else {
      dial.set(REST);
      ink.rename();
      if (e.target !== inkCanvas) cam.flyTo(cam.fitView(), performance.now());
    }
    relight();
  }
  for (const type of TAKES) addEventListener(type, takeOver, { capture: true, passive: true });

  // The map
  const hand = gestures(inkCanvas, cam, {
    tap(sx, sy, touch) {
      const id = ink.hit(sx, sy, cam, touch ? 24 : 11);
      if (id >= 0) select(id, false);
      else deselect();
    },
    hover(sx, sy) {
      pointer = { x: sx, y: sy };
      wake();
    },
    leave() {
      pointer = null;
      ink.hover = -1;
      inkCanvas.classList.remove('pointing');
      ink.invalidate();
      wake();
    },
    moved: wake,
  });

  // Search
  const query = $<HTMLInputElement>('#query');
  const matches = $('#matches');
  let found: number[] = [];
  let at = 0;
  const POS = ['noun', 'verb', 'adjective', 'adverb', ''];

  function showMatches() {
    const q = query.value.trim();
    found = index.search(q);
    const name = index.isName(q);
    const word = index.find(q) !== undefined;
    // A name opens nothing by itself: the words below it are picked by hand.
    at = name && !word ? -1 : 0;
    const told = name ? [el('li', { className: 'none' }, word ? `${q} is also a name. Names are left out.` : `${q} is a name. Names are left out.`)] : [];
    matches.replaceChildren(
      ...(word ? [] : told),
      ...(found.length
        ? found.map((id, i) =>
            el(
              'li',
              { role: 'option', id: `match-${i}`, 'aria-selected': String(i === at), onpointerdown: (e: Event) => { e.preventDefault(); choose(id); } },
              el('b', {}, lexicon.words[id]),
              el('i', {}, POS[lexicon.flags[id] & 7]),
            ),
          )
        : name || !formsReady ? [] : [el('li', { className: 'none' }, index.isAbuse(q) ? 'Left out of this map' : 'Not on this map')]),
      ...(word ? told : []),
      ...(formsFailed && !word ? [el('li', { className: 'none' }, `${found.length ? 'Only the words on the map were searched.' : 'Not found among the words on the map.'} Word forms and names could not be loaded.`)] : []),
    );
    setOpen(q.length > 0 && matches.childElementCount > 0);
  }
  function setOpen(open: boolean) {
    matches.hidden = !open;
    query.setAttribute('aria-expanded', String(open));
    if (open && at >= 0 && found.length) query.setAttribute('aria-activedescendant', `match-${at}`);
    else query.removeAttribute('aria-activedescendant');
  }
  function choose(id: number) {
    query.value = '';
    setOpen(false);
    query.blur();
    select(id, true);
  }
  query.addEventListener('input', () => {
    if (formsFailed && !asking) askForms();
    showMatches();
  });
  query.addEventListener('focus', () => query.value && showMatches());
  query.addEventListener('blur', () => setOpen(false));
  query.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      query.value = '';
      setOpen(false);
      query.blur();
      e.stopPropagation();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && found.length) {
      e.preventDefault();
      at = e.key === 'ArrowDown' ? (at + 1) % found.length : at <= 0 ? found.length - 1 : at - 1;
      matches.querySelectorAll('[role=option]').forEach((li, i) => li.setAttribute('aria-selected', String(i === at)));
      query.setAttribute('aria-activedescendant', `match-${at}`);
    }
  });
  $('#search').addEventListener('submit', (e) => {
    e.preventDefault();
    if (at in found && query.value.trim()) choose(found[at]);
  });

  // Kept words
  const openKept = $('#open-kept');
  async function rows(): Promise<{ list: Row[]; lost: number }> {
    let lost = 0;
    const list = await Promise.all(
      kept.list.map(async (k) => {
        const id = index.exact(k.word);
        if (id === undefined) return { ...k, rarity: '' };
        return { ...k, entry: await loadEntry(lexicon, id).catch(() => void lost++), rarity: oneIn(zipfOf(lexicon.meta, lexicon.rarity[id])) };
      }),
    );
    return { list, lost };
  }
  async function save(kind: 'txt' | 'csv') {
    const { list, lost } = await rows();
    keptRoot.querySelector('.lost')?.remove();
    if (lost) keptRoot.append(el('p', { className: 'lost', role: 'alert' }, lost === 1 ? 'One definition could not be loaded and is not in the file.' : `${lost} definitions could not be loaded and are not in the file.`));
    layout();
    const text = kind === 'txt' ? toText(list) : toCsv(list);
    const url = URL.createObjectURL(new Blob([kind === 'csv' ? '\ufeff' + text : text], { type: kind === 'csv' ? 'text/csv' : 'text/plain' }));
    el('a', { href: url, download: `kept-words.${kind}` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function showKept() {
    const n = kept.list.length;
    openKept.hidden = n === 0;
    openKept.textContent = `${n} kept`;
    if (n === 0) keptRoot.hidden = true;
    ink.kept = new Set(kept.list.map((k) => index.exact(k.word)).filter((id) => id !== undefined));
    if (!keptRoot.hidden)
      keptRoot.replaceChildren(
        el('header', {}, el('h2', {}, 'Kept words'), el('div', { className: 'icons' }, el('button', { type: 'button', title: 'Close', 'aria-label': 'Close', onclick: () => toggleKept(false) }, icon('close')))),
        el(
          'ul',
          {},
          ...kept.list.map((k) =>
            el(
              'li',
              {},
              el('button', { type: 'button', onclick: () => { const id = index.exact(k.word); if (id !== undefined) select(id, true); } }, k.word),
              el('button', { type: 'button', title: 'Remove', 'aria-label': `Remove ${k.word}`, onclick: () => kept.toggle(k.word) }, icon('close')),
            ),
          ),
        ),
        el('footer', {}, el('button', { type: 'button', onclick: () => save('txt') }, 'Save as text'), el('button', { type: 'button', onclick: () => save('csv') }, 'Save as CSV')),
      );
    layout();
  }
  function toggleKept(open: boolean) {
    keptRoot.hidden = !open;
    if (open && narrow()) deselect();
    showKept();
  }
  kept.onchange = () => {
    showKept();
    card.mark();
  };
  // Another tab has changed the list.
  addEventListener('storage', (e) => {
    if (e.key !== KEY && e.key !== null) return;
    kept.reload();
    kept.onchange();
  });
  openKept.onclick = () => toggleKept(Boolean(keptRoot.hidden));

  // Info
  const info = $<HTMLDialogElement>('#info');
  $('#open-info').onclick = () => {
    if (!info.firstChild) fillInfo(info, lexicon.meta);
    info.showModal();
  };
  info.addEventListener('click', (e) => e.target === info && info.close());

  // Keys
  addEventListener('keydown', (e) => {
    if (info.open || e.metaKey || e.ctrlKey || e.altKey) return;
    const typing = document.activeElement === query;
    if (e.key === 'Escape') {
      if (!keptRoot.hidden) toggleKept(false);
      else deselect();
    } else if (typing || (e.target as HTMLElement).tagName === 'INPUT') return;
    else if (e.key === '+' || e.key === '=') cam.zoomBy(1.6, cam.width / 2, cam.height / 2);
    else if (e.key === '-') cam.zoomBy(1 / 1.6, cam.width / 2, cam.height / 2);
    else if (e.key === '0') still.matches ? cam.jump(cam.fitView()) : cam.flyTo(cam.fitView(), performance.now());
    else if (e.key in ARROWS) {
      e.preventDefault();
      const [dx, dy] = ARROWS[e.key];
      if (still.matches) cam.drag(-dx * 120, -dy * 120);
      else cam.glide(dx * 160, dy * 160);
    }
    else if (e.key === '[' || e.key === ']') {
      dial.set(dial.value + (e.key === ']' ? 0.02 : -0.02));
      dial.oninput(dial.value);
    } else if (e.key === '/') {
      e.preventDefault();
      query.focus();
    } else if (/^[a-z]$/i.test(e.key)) query.focus();
    wake();
  });

  addEventListener('resize', layout);
  addEventListener('popstate', fromHash);
  addEventListener('hashchange', fromHash);
  points.canvas.addEventListener('redraw', wake);
  inkCanvas.addEventListener('redraw', wake);
  // A font that does not arrive leaves the letters of another.
  Promise.allSettled([document.fonts.load(`16px ${FONT}`), document.fonts.load(`600 16px ${FONT}`), document.fonts.load(`italic 16px ${FONT}`)]).then(() => {
    ink.refit();
    wake();
  });

  layout();
  cam.jump(cam.fitView());
  showKept();
  dial.set(REST);
  if (location.hash.length > 1) fromHash();
  // A link to a word goes straight to it.
  if (still.matches || location.hash.length > 1) arrival.skip();
  else dial.set(0);
  document.documentElement.dataset.ready = 'true';
  if (import.meta.env.DEV || location.search.includes('probe')) Object.assign(window, { lexicon, cam, ink, dial, select, wake, index, arrival });

  // Irregular forms (went, mice) are only needed once someone types. If they do not arrive, typing asks again.
  function askForms(then = () => {}) {
    asking = true;
    loadForms().then(
      (forms) => {
        index.setForms(forms.forms, forms.names, forms.abuse);
        formsReady = true;
        formsFailed = false;
        then();
      },
      (e) => {
        formsFailed = true;
        console.warn('The irregular forms could not be loaded.', e);
      },
    ).then(() => {
      asking = false;
      if (document.activeElement === query && query.value) showMatches();
    });
  }
  // A link to a form or a contraction, such as #mice, could not be followed until now.
  askForms(() => ink.selected < 0 && location.hash.length > 1 && fromHash());
}

/** Where the commonest words are: the words come in order of use. */
function middle(x: Float32Array, y: Float32Array, n: number) {
  const mid = (a: Float32Array) => Float32Array.from(a.slice(0, n)).sort()[n >> 1];
  return { x: mid(x), y: mid(y) };
}

function boundsOf(x: Float32Array, y: Float32Array) {
  // The frame that holds all but the outermost words.
  const edge = (a: Float32Array) => {
    const s = Float32Array.from(a).sort();
    return [s[Math.floor(s.length * 0.004)], s[Math.floor(s.length * 0.996)]];
  };
  const [x0, x1] = edge(x);
  const [y0, y1] = edge(y);
  return { x0: x0 - 0.01, y0: y0 - 0.01, x1: x1 + 0.01, y1: y1 + 0.01 };
}

start().catch((e: unknown) => {
  document.body.classList.add('closed');
  document.body.append(el('p', { className: 'failed', role: 'alert' }, apology(e)));
  console.error(e);
});
