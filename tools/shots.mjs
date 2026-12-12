#!/usr/bin/env node
/* Mint Dungeon — screenshots for the itch.io page (v1.4.0).
   Usage: node tools/shots.mjs   → dist/shots/*.png
   Needs Playwright with Chromium, like tools/qa.mjs. Runs on a local server,
   blocks every request that leaves it (GA4 and AdSense never fire), and uses
   reduced motion so each picture is the settled screen. Pictures are plain
   game captures; no new art is drawn (roadmap §11). See docs/itch.md §5. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist', 'shots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
fs.mkdirSync(OUT, { recursive: true });

/* A returning player's save: a record, some vault gold and a few codex
   entries, so the start screen is not empty. No run in progress. */
const RETURNING = {
  v: 3, run: null, drun: null, sound: false, diff: 'normal', tut: true, bank: 640,
  best: { stage: 12, score: 4820, won: false, diff: 'normal' },
  meta: {}, daily: { day: '', tries: 0, best: 0, won: false },
  codex: { slime: { seen: 1, kills: 6 }, bat: { seen: 1, kills: 4 }, golem: { seen: 1, kills: 2 } }
};

const browser = await pw.chromium.launch();
const made = [];

async function page(width, height, save, scale = 2) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce', hasTouch: width < 600 });
  await ctx.route(url => !url.href.startsWith(base), r => r.abort());
  if (save) await ctx.addInitScript(s => { try { localStorage.setItem('monomint.dungeon.v1', s); } catch (e) { /* ignore */ } }, JSON.stringify(save));
  const p = await ctx.newPage();
  await p.goto(base + 'index.html?lang=en');
  await p.waitForFunction(() => window.__md && document.getElementById('playBtn'));
  return { ctx, p };
}
async function settle(p) {
  await p.waitForFunction(() => !document.getElementById('board').classList.contains('is-busy'));
  await p.waitForTimeout(120);
}
async function snap(p, name, opts = {}) {
  const file = path.join(OUT, name);
  await p.screenshot({ path: file, ...opts });
  made.push(path.relative(ROOT, file));
}
async function play(p) {
  await p.click('#playBtn');
  await p.waitForSelector('#battleScreen:not([hidden])');
  await settle(p);
}
/* jump to a stage and redraw (the language switch re-renders the screen) */
async function stage(p, n) {
  await p.evaluate(n => { window.MDCore.startStage(window.__md.run, n); window.MonoMintI18n.setLang('en'); }, n);
  await settle(p);
}
/* end the stage with the strike skill */
async function winStage(p) {
  await p.evaluate(() => { const r = window.__md.run; r.enemy.hp = 1; r.mp = 10; r.skillUsed = false; });
  await p.keyboard.press('1');
  await settle(p);
}

// 1. start screen, returning player (390 × 844, phone)
{
  const { ctx, p } = await page(390, 844, RETURNING);
  await snap(p, '01-start-390x844.png');
  await ctx.close();
}

// 2. first-run guide, step 1 (fresh save)
{
  const { ctx, p } = await page(390, 844, null);
  await play(p);
  await snap(p, '02-guide-390x844.png');
  await ctx.close();
}

// 3. a stroke in progress: the finger is still down on the suggested path
{
  const { ctx, p } = await page(390, 844, RETURNING);
  await play(p);
  const pts = await p.evaluate(() => {
    const path = window.MDCore.hintPath(window.__md.run);
    return path.map(i => { const r = document.getElementById('cell' + i).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  });
  await p.mouse.move(pts[0][0], pts[0][1]);
  await p.mouse.down();
  for (const [x, y] of pts.slice(1)) await p.mouse.move(x, y, { steps: 6 });
  await p.waitForTimeout(150);
  await snap(p, '03-stroke-390x844.png');
  await p.mouse.up();
  await ctx.close();
}

// 4. boss at stage 5 with its big hit announced
{
  const { ctx, p } = await page(390, 844, RETURNING);
  await play(p);
  await stage(p, 5);
  await snap(p, '04-boss-390x844.png');
  await ctx.close();
}

// 5. relic pick after stage 3
{
  const { ctx, p } = await page(390, 844, RETURNING);
  await play(p);
  await stage(p, 3);
  await winStage(p);
  await p.waitForSelector('#relicSheet:not([hidden])');
  await snap(p, '05-relic-390x844.png');
  await ctx.close();
}

// 6. desktop battle (1280 × 720) and a cover candidate cropped to 630:500
{
  const { ctx, p } = await page(1280, 720, RETURNING, 1);
  await play(p);
  await stage(p, 10);
  await snap(p, '06-desktop-1280x720.png');
  const box = await p.evaluate(() => {
    const top = document.querySelector('.enemy').getBoundingClientRect();
    const bot = document.querySelector('.board-wrap').getBoundingClientRect();
    const h = bot.bottom - top.top + 24, w = Math.round(h * 630 / 500);
    const cx = (bot.left + bot.right) / 2;
    return { x: Math.max(0, Math.round(cx - w / 2)), y: Math.max(0, Math.round(top.top - 12)), width: w, height: Math.round(h) };
  });
  await ctx.close();
  const big = await page(1280, 720, RETURNING, 2);
  await play(big.p);
  await stage(big.p, 10);
  await snap(big.p, 'cover-candidate-630x500@2x.png', { clip: box });
  await big.ctx.close();
}

// 7. a won run's result
{
  const { ctx, p } = await page(390, 844, RETURNING);
  await play(p);
  await stage(p, 20);
  await winStage(p);
  await p.waitForSelector('#resultSheet:not([hidden])');
  await snap(p, '07-result-390x844.png');
  await ctx.close();
}

await browser.close();
server.close();
console.log('shots:\n  ' + made.join('\n  '));
