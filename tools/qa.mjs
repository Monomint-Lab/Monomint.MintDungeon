#!/usr/bin/env node
/* Mint Dungeon — browser QA. Usage: node tools/qa.mjs
   Needs Playwright (global install is fine: NODE_PATH or the path below).
   Checks 390/320/1280 widths × KO/EN: console errors, horizontal scroll,
   tap targets ≥ 44px, one real drag stroke, a skill, the shop, guide.html. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await pw.chromium.launch();
let fails = 0;
const fail = (m) => { fails++; console.log('  FAIL ' + m); };

async function smallTargets(page) {
  return page.evaluate(() => {
    const out = [];
    document.querySelectorAll('button, a, [role=button], .board').forEach(e => {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (e.closest('[hidden]')) return;
      if (r.width < 44 || r.height < 44) out.push((e.id || e.className || e.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' "' + (e.textContent || '').trim().slice(0, 20) + '"');
    });
    return out;
  });
}
const hscroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/* find a straight same-symbol line of 3 the bot can drag */
async function findStroke(page) {
  return page.evaluate(() => {
    const r = window.__md.run, b = r.board;
    const ok = i => !(r.locks[i] > 0);
    for (let i = 0; i < 36; i++) {
      const row = Math.floor(i / 6), col = i % 6;
      if (col <= 3 && [i, i + 1, i + 2].every(ok) && b[i] === b[i + 1] && b[i] === b[i + 2]) return [i, i + 1, i + 2];
      if (row <= 3 && [i, i + 6, i + 12].every(ok) && b[i] === b[i + 6] && b[i] === b[i + 12]) return [i, i + 6, i + 12];
    }
    // L-shapes and bends: DFS for any 3-path
    const nb = i => { const o = [], rr = Math.floor(i / 6), cc = i % 6; if (rr) o.push(i - 6); if (rr < 5) o.push(i + 6); if (cc) o.push(i - 1); if (cc < 5) o.push(i + 1); return o; };
    for (let i = 0; i < 36; i++) for (const j of nb(i)) for (const k of nb(j)) if (k !== i && b[i] === b[j] && b[j] === b[k] && [i, j, k].every(ok)) return [i, j, k];
    return null;
  });
}

for (const lang of ['ko', 'en']) {
  for (const [w, h] of [[390, 844], [320, 640], [1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 600 });
    const page = await ctx.newPage();
    await page.route(/googletagmanager|googlesyndication|google-analytics|doubleclick/, r => r.abort());
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
    console.log(`${lang} ${w}x${h}`);
    await page.goto(base + '?lang=' + lang);
    await page.waitForTimeout(150);
    const title = await page.title();
    if (lang === 'en' && !/Mint Dungeon/.test(title)) fail('title not English: ' + title);
    if ((await hscroll(page)) > 0) fail('start: horizontal scroll');
    for (const s of await smallTargets(page)) fail('start target ' + s);

    await page.click('#playBtn');
    await page.waitForTimeout(100);
    if ((await hscroll(page)) > 0) fail('battle: horizontal scroll');
    for (const s of await smallTargets(page)) fail('battle target ' + s);

    // one real drag stroke
    const stroke = await findStroke(page);
    if (!stroke) fail('no stroke found');
    else {
      const pts = [];
      for (const i of stroke) { const bb = await page.locator('#cell' + i).boundingBox(); pts.push([bb.x + bb.width / 2, bb.y + bb.height / 2]); }
      const turns0 = await page.evaluate(() => window.__md.run.turns);
      await page.mouse.move(...pts[0]); await page.mouse.down();
      for (const p of pts.slice(1)) await page.mouse.move(p[0], p[1], { steps: 6 });
      const pv = await page.textContent('#preview');
      if (!/\d/.test(pv)) fail('preview did not show numbers: ' + pv);
      await page.mouse.up();
      await page.waitForTimeout(800);
      const turns1 = await page.evaluate(() => window.__md.run.turns);
      if (turns1 !== turns0 + 1) fail(`drag did not play a turn (${turns0} → ${turns1})`);
    }

    // keyboard: arrows + Enter build a stroke without errors
    await page.focus('#board');
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');

    // force the shop: kill the enemy with the core, then check the sheet
    await page.evaluate(() => { const r = window.__md.run; r.enemy.hp = 1; r.mp = 10; });
    await page.keyboard.press('1');
    await page.waitForTimeout(200);
    const shop = await page.isVisible('#clearSheet');
    if (!shop) fail('clear sheet did not open after a winning skill');
    else {
      if ((await hscroll(page)) > 0) fail('shop: horizontal scroll');
      for (const s of await smallTargets(page)) fail('shop target ' + s);
      await page.click('#restBtn');
      const st = await page.evaluate(() => window.__md.run.stage);
      if (st !== 2) fail('rest did not move to stage 2: ' + st);
    }
    // give up → result
    await page.click('#giveUpBtn'); await page.click('#giveUpBtn');
    await page.waitForTimeout(150);
    if (!(await page.isVisible('#resultSheet'))) fail('result did not open');
    else for (const s of await smallTargets(page)) fail('result target ' + s);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('monomint.dungeon.v1')));
    if (!saved || !saved.best || saved.run !== null) fail('save after run end is wrong');

    await page.goto(base + 'guide.html?lang=' + lang);
    await page.waitForTimeout(100);
    if ((await hscroll(page)) > 0) fail('guide: horizontal scroll');
    for (const s of await smallTargets(page)) fail('guide target ' + s);

    if (w === 390) await page.goto(base + '?lang=' + lang).then(() => page.click('#playBtn')).then(() => page.screenshot({ path: `/tmp/md-${lang}-${w}.png` }));
    if (errors.length) errors.forEach(e => fail('console: ' + e));
    await ctx.close();
  }
}
await browser.close();
server.close();
console.log(fails ? `QA: ${fails} failure(s)` : 'QA: all checks passed');
process.exit(fails ? 1 : 0);
