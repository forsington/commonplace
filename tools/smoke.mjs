#!/usr/bin/env node
// Drives the running site in a real browser and checks the three moves.
//   npm run dev            (in one terminal)
// Edge and Chrome are the installed ones. Firefox and WebKit are Playwright's own builds:
//   npx playwright-core install firefox webkit
//   npm run smoke [-- --shots DIR] [--url URL] [--browser msedge|chrome|webkit|firefox]
import { mkdirSync } from 'node:fs';
import * as pw from 'playwright-core';

const opt = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const url = opt('url', 'http://localhost:5312/');
const shots = opt('shots', '');
const kind = opt('browser', 'msedge');
if (shots) mkdirSync(shots, { recursive: true });

if (!(await fetch(url).then((r) => r.ok, () => false))) {
  console.error(`Nothing answers at ${url}. Start the site first with "npm run dev", or give its address with --url.`);
  process.exit(2);
}

const exe = opt('exe', undefined);
const start = () =>
  kind === 'webkit' || kind === 'firefox'
    ? pw[kind].launch({ executablePath: exe })
    : pw.chromium.launch({ channel: kind, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const browser = await start().catch((e) => {
  console.error(`Could not start ${kind}: ${e.message.split('\n')[0]}\nChoose another with --browser, or run "npx playwright-core install firefox webkit".`);
  process.exit(2);
});

let failed = 0;
const problems = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failed++;
};
async function open(options, hash = '') {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.goto(url + '?probe' + hash);
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true', null, { timeout: 30000 });
  return page;
}
const shot = (page, name) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null);
const wait = (page, ms) => page.waitForTimeout(ms);
const moving = (page) => page.waitForFunction(() => !cam.flying, null, { timeout: 8000 });

const page = await open({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const paint = await page.evaluate(() => performance.now());
check('the map opens', true, `ready ${Math.round(paint)} ms after navigation`);
await page.waitForFunction(() => dial.value > 0.8, null, { timeout: 60000 }).catch(() => {});
check('on opening the dial runs out to the rarest words by itself', await page.evaluate(() => arrival.running && dial.value > 0.8));
await page.waitForFunction(() => !arrival.busy, null, { timeout: 60000 });
await wait(page, 900);
check('the dial has come to rest among everyday words', (await page.evaluate(() => dial.value)) === 0.1);
check('the whole map is in view, and all of it is lit', await page.evaluate(() => arrival.front > 1 && Math.abs(cam.k / cam.fitView().k - 1) < 1e-6));
await shot(page, 'overview');

const lit = () => {
  // How much light is on the map right now, read from the points canvas.
  points: {
    const c = document.querySelector('#points');
    const t = document.createElement('canvas');
    t.width = 240; t.height = 150;
    const g = t.getContext('2d');
    wake();
    return new Promise((r) => requestAnimationFrame(() => { g.drawImage(c, 0, 0, 240, 150); r(g.getImageData(0, 0, 240, 150).data.reduce((a, b, i) => a + (i % 4 < 3 ? b : 0), 0)); }));
  }
};
check('points are drawn', (await page.evaluate(lit)) > 500000);

for (const [typed, first] of [['went', 'go'], ["don't", 'do'], ['mother in law', 'mother-in-law'], ['uses', 'use'], ['Cell', 'cell']]) {
  await page.fill('#query', typed);
  check(`"${typed}" leads to ${first}`, (await page.textContent('#matches li b')) === first);
}
await page.fill('#query', 'London');
check('a name is explained', /London is a name/.test(await page.textContent('#matches')));
await page.fill('#query', 'John');
await page.press('#query', 'Enter');
check('a name opens no word', /John is a name/.test(await page.textContent('#matches')) && (await page.evaluate(() => location.hash)) === '');
await page.fill('#query', 'Canada');
check('a name comes before a word that looks like it', /^\s*Canada is a name[\s\S]*cañada/.test(await page.textContent('#matches')));
await page.fill('#query', 'gibbons');
check('a name and the word that it is a form of are both shown', /gibbons is a name[\s\S]*gibbon(?!s)/i.test(await page.textContent('#matches')));
await page.fill('#query', '');
await page.click('#query');
await page.keyboard.type('petrich');
check('type-ahead offers petrichor', (await page.textContent('#matches li b')) === 'petrichor');
await shot(page, 'search');
await page.keyboard.press('Enter');
await moving(page);
await page.waitForSelector('.senses li');
await wait(page, 700);
check('the card shows the word', (await page.textContent('#card h2')) === 'petrichor');
check('the link holds the word', (await page.evaluate(() => location.hash)) === '#petrichor');
check('the word is on screen', await page.evaluate(() => { const i = index.exact('petrichor'); const x = cam.sx(lexicon.x[i]); const y = cam.sy(lexicon.y[i]); return x > 370 && x < innerWidth && y > 0 && y < innerHeight; }));
check('nearest words are listed', (await page.locator('.near button').count()) === 12);
await shot(page, 'word');

const rarityOnScreen = () => page.evaluate(() => { const r = [...ink.shown.values()].filter((s) => s.wanted).map((s) => lexicon.rarity[s.id]); return r.reduce((a, b) => a + b, 0) / r.length; });
const before = await rarityOnScreen();
await page.locator('#dial input').fill('760');
await wait(page, 900);
const after = await rarityOnScreen();
check('the dial brings out rarer names', after > before + 0.2, `mean rarity ${before.toFixed(2)} to ${after.toFixed(2)}`);
await shot(page, 'rare');

const clicked = await page.textContent('.near button');
await page.click('.near button');
await moving(page);
check('a nearest word can be visited', (await page.textContent('#card h2')) === clicked, clicked);
await page.goBack();
await moving(page);
check('the back button returns', (await page.textContent('#card h2')) === 'petrichor');

await page.focus('#card button[title="Keep this word"]');
await page.keyboard.press('Enter');
check('the button follows, and keeps the focus', await page.evaluate(() => document.activeElement?.title === 'Stop keeping this word'));
await page.evaluate(() => document.activeElement.blur());
const x0 = await page.evaluate(() => cam.x);
await page.keyboard.press('ArrowRight');
await wait(page, 700);
check('arrow keys move the map', (await page.evaluate(() => cam.x)) > x0);
await page.click('#open-kept');
check('the word is kept', (await page.textContent('#kept li button')) === 'petrichor');
const [download] = await Promise.all([page.waitForEvent('download'), page.click('#kept footer button:last-child')]);
check('kept words can be saved', download.suggestedFilename() === 'kept-words.csv');
await shot(page, 'kept');
await page.reload();
await page.waitForSelector('#open-kept:not([hidden])');
check('kept words survive a reload', (await page.textContent('#open-kept')) === '1 kept');
await page.click('#open-info');
await wait(page, 200);
check('the sources are named', /Numberbatch[\s\S]*wordfreq[\s\S]*Ngrams/.test(await page.textContent('#info')));
await shot(page, 'info');
await page.keyboard.press('Escape');

for (const [link, word] of [['harder', 'hard'], ['cows', 'cow'], ['walked', 'walk'], ['states', 'state'], ['went', 'go']]) {
  await page.evaluate((h) => { location.hash = h; }, link);
  await page.waitForFunction((w) => document.querySelector('#card h2')?.textContent === w, word, { timeout: 8000 }).catch(() => {});
  check(`the link #${link} opens ${word}`, (await page.textContent('#card h2')) === word);
}
await page.evaluate(() => { location.hash = 'Canada'; });
await wait(page, 800);
check('the link #Canada opens no word', (await page.isHidden('#card h2')) || (await page.textContent('#card h2')) === 'go');
await page.evaluate(() => { location.hash = 'woman'; });
await moving(page);
await wait(page, 1200);
await shot(page, 'woman');
check('the other words of an open word\'s set are named', await page.evaluate(() => {
  const set = lexicon.meta.sets.find((s) => s.includes(index.exact('woman')));
  return set.every((i) => { const x = cam.sx(lexicon.x[i]); const y = cam.sy(lexicon.y[i]); return x < 60 || y < 60 || x > innerWidth - 60 || y > innerHeight - 150 || ink.shown.has(i); });
}));
await page.keyboard.press('Escape');

// Frame times while zooming and panning across the map.
const frames = await page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  const t = [];
  const start = performance.now();
  let last = start;
  cam.jump(cam.fitView());
  let leg = 0;
  await new Promise((done) => {
    const tick = (now) => {
      t.push(now - last);
      last = now;
      if (!cam.flying) {
        leg++;
        cam.flyTo({ x: 0.3 + 0.13 * (leg % 4), y: 0.35 + 0.1 * (leg % 3), k: leg % 2 ? 14000 : 1200 }, now);
        wake();
      }
      now - start < 6000 ? requestAnimationFrame(tick) : done();
    };
    requestAnimationFrame(tick);
  });
  t.sort((a, b) => a - b);
  return { n: t.length, median: t[t.length >> 1], p95: t[Math.floor(t.length * 0.95)], worst: t[t.length - 1] };
});
console.log(`     flying for 6 s: ${frames.n} frames, median ${frames.median.toFixed(1)} ms, 95th ${frames.p95.toFixed(1)} ms, worst ${frames.worst.toFixed(1)} ms`);
check('flights are smooth', frames.p95 < 25);
await page.context().close();

// Whatever the visitor does first ends the opening at once.
const desk = { viewport: { width: 1440, height: 900 } };
for (const [what, act] of [
  ['the wheel', async (p) => { await p.mouse.move(700, 300); await p.mouse.wheel(0, 40); }],
  ['a key', (p) => p.keyboard.press('/')],
]) {
  const p = await open(desk);
  await p.waitForFunction(() => dial.value > 0.3);
  await act(p);
  const now = await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r([arrival.running, dial.value]))));
  await wait(p, 900);
  const later = await p.evaluate(() => [arrival.busy, dial.value]);
  check(`${what} ends the opening`, !now[0] && now[1] === 0.1 && !later[0] && later[1] === 0.1);
  await p.context().close();
}
const press = await open(desk);
await press.waitForFunction(() => dial.value > 0.3);
await press.mouse.click(700, 450);
const at = () => press.evaluate(() => [arrival.running, dial.value, cam.x, cam.k, document.querySelector('#card').hidden].join());
const stopped = await at();
await wait(press, 900);
check('a press on the map stops the opening where it is, and opens no card', stopped.startsWith('false,0.') && stopped.endsWith(',true') && (await at()) === stopped, stopped);
const [px, py] = await press.evaluate(() => { const [id] = [...ink.shown].find(([, s]) => s.wanted && s.alpha === 1); return [cam.sx(lexicon.x[id]), cam.sy(lexicon.y[id])]; });
await press.mouse.click(px, py);
await wait(press, 600);
check('the next press opens a card', await press.evaluate(() => !document.querySelector('#card').hidden));
await press.context().close();
const hand = await open(desk);
await hand.waitForFunction(() => dial.value > 0.3);
await hand.click('#dial input', { position: { x: 400, y: 15 } });
const held = await hand.evaluate(() => dial.value);
await wait(hand, 900);
check('a hand on the dial keeps it', held > 0.4 && (await hand.evaluate(() => dial.value)) === held, held.toFixed(2));
await hand.context().close();
const calm = await open({ ...desk, reducedMotion: 'reduce' });
check('with reduced motion the map opens at rest', await calm.evaluate(() => !arrival.busy && dial.value === 0.1));
await calm.context().close();
const linked = await open(desk, '#petrichor');
check('a link to a word goes straight there', await linked.evaluate(() => !arrival.busy && document.querySelector('#card h2').textContent === 'petrichor'));
await linked.context().close();

const phone = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, ...(kind === 'firefox' ? {} : { isMobile: true }), hasTouch: true });
await phone.waitForFunction(() => !arrival.busy, null, { timeout: 60000 });
await wait(phone, 900);
await shot(phone, 'phone');
await phone.tap('#query');
await phone.keyboard.type('velleity');
await phone.keyboard.press('Enter');
await moving(phone);
await phone.waitForSelector('.senses li');
await wait(phone, 700);
check('phone: the word sits above the card', await phone.evaluate(() => { const i = index.exact('velleity'); return cam.sy(lexicon.y[i]) < document.querySelector('#dial').getBoundingClientRect().top; }));
check('phone: nothing spills sideways', await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await shot(phone, 'phone-word');

check('no errors in the console', problems.length === 0, problems.join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
