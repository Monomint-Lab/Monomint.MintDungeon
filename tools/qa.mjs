#!/usr/bin/env node
/* Mint Dungeon — browser QA. Usage: node tools/qa.mjs
   Needs Playwright (global install is fine: NODE_PATH or the path below).
   Checks 390/320/1280 widths × KO/EN: console errors, horizontal scroll,
   tap targets ≥ 44px, one real drag stroke, a skill, the shop, guide.html.
   v1.8.0: at 320 and 390 also the result card, seed sheet, codex tabs,
   vault tabs, tutorial, music and hand buttons, and a drag-off cancel.
   CI runs it in the "qa" job (Playwright + Chromium). */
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
      if (e.tagName === 'A' && e.closest('p, li, td, dd, figcaption')) return;   // links inside running text (WCAG 2.5.8 inline exception)
      if (r.width < 43.5 || r.height < 43.5)   // sub-pixel layout can give 43.98 for a 44px box
        out.push((e.id || e.className || e.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' "' + (e.textContent || '').trim().slice(0, 20) + '"');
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
    // give up → result (a covered button is a layout bug: report what covers it)
    const cover = await page.evaluate(() => {
      const b = document.getElementById('giveUpBtn').getBoundingClientRect();
      const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      if (!top || top.closest('#giveUpBtn')) return '';
      const box = e => { const r = e.getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); };
      const t = top.closest('.cell') || top;
      return (t.id || t.className) + ' [' + box(t) + '] ' + getComputedStyle(t).transform + ' ' + getComputedStyle(t).animationName +
        ' over giveUp [' + box(document.getElementById('giveUpBtn')) + '] board [' + box(document.getElementById('board')) + '] scrollY ' + Math.round(scrollY);
    });
    if (cover) fail('give-up button is covered: ' + cover);
    await page.dispatchEvent('#giveUpBtn', 'click'); await page.dispatchEvent('#giveUpBtn', 'click');
    await page.waitForTimeout(150);
    if (!(await page.isVisible('#resultSheet'))) fail('result did not open');
    else for (const s of await smallTargets(page)) fail('result target ' + s);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('monomint.dungeon.v1')));
    if (!saved || !saved.best || saved.run !== null) fail('save after run end is wrong');

    if (w <= 390) {
      // v1.7.0 result card fits the phone
      const card = await page.locator('#shareCard svg').boundingBox();
      if (!card) fail('result card missing');
      else if (card.width > w) fail('result card wider than the screen: ' + Math.round(card.width));
      if ((await hscroll(page)) > 0) fail('result: horizontal scroll');
      await page.click('#homeBtn'); await page.waitForTimeout(120);
      // every start-screen sheet at this width
      const sheets = [
        ['#seedBtn', '#seedSheet', null],
        ['#codexBtn', '#codexSheet', '[data-ctab="relic"]'],
        ['#metaBtn', '#metaSheet', '[data-tab="tree"]'],
        ['#achBtn', '#achSheet', null]
      ];
      for (const [btn, sheet, tab] of sheets) {
        if (!(await page.isVisible(btn))) { fail(btn + ' not visible'); continue; }
        await page.click(btn); await page.waitForTimeout(150);
        if (!(await page.isVisible(sheet))) { fail(sheet + ' did not open'); continue; }
        if ((await hscroll(page)) > 0) fail(sheet + ': horizontal scroll');
        for (const s of await smallTargets(page)) fail(sheet + ' target ' + s);
        if (tab && await page.locator(sheet + ' ' + tab).count()) {
          await page.click(sheet + ' ' + tab); await page.waitForTimeout(100);
          if ((await hscroll(page)) > 0) fail(sheet + ' second tab: horizontal scroll');
          for (const s of await smallTargets(page)) fail(sheet + ' second tab target ' + s);
        }
        await page.keyboard.press('Escape'); await page.waitForTimeout(100);
        if (await page.isVisible(sheet)) fail(sheet + ' did not close on Escape');
      }
      // v1.8.0 left-hand layout keeps everything on screen
      await page.click('#handBtn'); await page.waitForTimeout(60);
      if (!(await page.evaluate(() => document.body.classList.contains('hand-left')))) fail('hand button did not switch to left');
      // v1.7.1 tutorial
      await page.click('#tutBtn'); await page.waitForTimeout(150);
      if (!(await page.isVisible('#coach'))) fail('tutorial coach did not show');
      if ((await hscroll(page)) > 0) fail('tutorial: horizontal scroll');
      for (const s of await smallTargets(page)) fail('tutorial target ' + s);
      // v1.8.0 drag off the board cancels the stroke
      const st2 = await findStroke(page);
      if (st2) {
        const a = await page.locator('#cell' + st2[0]).boundingBox(), b2 = await page.locator('#cell' + st2[1]).boundingBox();
        const bd = await page.locator('#board').boundingBox();
        const t0 = await page.evaluate(() => window.__md.run.turns);
        await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
        await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2, { steps: 4 });
        await page.mouse.move(bd.x + bd.width / 2, bd.y + bd.height + 80, { steps: 6 });
        if (!(await page.evaluate(() => document.getElementById('board').classList.contains('is-cancel')))) fail('drag off the board should show cancel');
        await page.mouse.up(); await page.waitForTimeout(300);
        const t1 = await page.evaluate(() => window.__md.run.turns);
        if (t1 !== t0) fail('drag off the board should not play a turn');
      }
      // v1.8.0 music button sits in the HUD and is big enough (checked by smallTargets above)
      const song = await page.evaluate(() => window.__md.song);
      if (song !== 'dungeon') fail('tutorial battle should play the dungeon loop: ' + song);
      await page.click('#coachSkip'); await page.waitForTimeout(100);
      if (await page.evaluate(() => window.__md.song)) fail('music should stop at home');
      await page.click('#handBtn');
    }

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
