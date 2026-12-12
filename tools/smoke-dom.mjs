#!/usr/bin/env node
/* Mint Dungeon — DOM smoke test without a real browser (no layout).
   Usage: NODE_PATH=<dir with jsdom> node tools/smoke-dom.mjs
   Plays a turn by keyboard, opens the shop, ends a run, switches language,
   and loads guide.html — failing on any script error. Layout checks
   (scroll, 44px targets, drag) need tools/qa.mjs with a real browser. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { JSDOM, ResourceLoader, VirtualConsole } = require('jsdom');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const fail = m => { fails++; console.log('  FAIL ' + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

class Local extends ResourceLoader {
  fetch(url, opts) {
    const u = new URL(url);
    if (u.hostname !== 'localhost') return Promise.resolve(Buffer.from(''));
    const f = path.join(ROOT, decodeURIComponent(u.pathname));
    return Promise.resolve(fs.readFileSync(f));
  }
}

async function open(file, lang) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e.message || e)));
  vc.on('error', e => errors.push(String(e)));
  const dom = new JSDOM(fs.readFileSync(path.join(ROOT, file), 'utf8'), {
    url: `http://localhost/${file}?lang=${lang}`, runScripts: 'dangerously', resources: new Local(),
    pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
      w.HTMLElement.prototype.setPointerCapture = () => {};
    }
  });
  await new Promise(r => dom.window.addEventListener('load', r));
  await sleep(30);
  return { dom, w: dom.window, d: dom.window.document, errors };
}

function key(w, target, k) { target.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true })); }

for (const lang of ['ko', 'en']) {
  console.log('index.html ' + lang);
  const { w, d, errors } = await open('index.html', lang);
  if (lang === 'en' && !/Mint Dungeon/.test(d.title)) fail('title: ' + d.title);
  if (lang === 'ko' && !/민트 던전/.test(d.title)) fail('title: ' + d.title);
  d.getElementById('playBtn').click();
  await sleep(20);
  if (d.getElementById('battleScreen').hidden) fail('battle screen did not open');
  const run = w.__md.run;
  // find a stroke of 3
  const b = run.board, nb = i => { const o = [], r = Math.floor(i / 6), c = i % 6; if (r) o.push(i - 6); if (r < 5) o.push(i + 6); if (c) o.push(i - 1); if (c < 5) o.push(i + 1); return o; };
  let stroke = null;
  for (let i = 0; i < 36 && !stroke; i++) for (const j of nb(i)) for (const k of nb(j)) if (!stroke && k !== i && b[i] === b[j] && b[j] === b[k]) stroke = [i, j, k];
  if (!stroke) fail('no stroke on board');
  const board = d.getElementById('board');
  board.focus();
  let cur = 14;
  const goTo = t => {
    while (cur % 6 < t % 6) { key(w, board, 'ArrowRight'); cur++; }
    while (cur % 6 > t % 6) { key(w, board, 'ArrowLeft'); cur--; }
    while (cur < t) { key(w, board, 'ArrowDown'); cur += 6; }
    while (cur > t) { key(w, board, 'ArrowUp'); cur -= 6; }
  };
  for (const i of stroke) { goTo(i); key(w, board, 'Enter'); }
  if (!/\d/.test(d.getElementById('preview').textContent)) fail('preview shows no numbers: ' + d.getElementById('preview').textContent);
  key(w, board, 'Enter'); // fire on the last tile
  await sleep(50);
  if (w.__md.run.turns !== 1) fail('keyboard stroke did not play a turn');
  if (lang === 'en' && /[가-힣]/.test(d.getElementById('enemyName').textContent)) fail('enemy name not English');

  // win the stage with a skill → shop
  w.__md.run.enemy.hp = 1; w.__md.run.mp = 10; w.__md.run.skillUsed = false;
  key(w, d, '1');
  await sleep(50);
  if (d.getElementById('clearSheet').hidden) fail('clear sheet did not open');
  if (d.querySelectorAll('#offers .offer').length !== 3) fail('expected 3 offers');
  d.getElementById('restBtn').click();
  if (w.__md.run.stage !== 2) fail('rest did not go to stage 2');

  // switch language mid-run
  w.MonoMintI18n.setLang(lang === 'ko' ? 'en' : 'ko');
  await sleep(20);
  const nm = d.getElementById('enemyName').textContent;
  if (lang === 'ko' && nm !== 'Cave Bat') fail('language switch did not re-render: ' + nm);
  if (lang === 'en' && nm !== '동굴 박쥐') fail('language switch did not re-render: ' + nm);

  // resume from save
  const saved = JSON.parse(w.localStorage.getItem('monomint.dungeon.v1'));
  if (!saved.run || saved.run.stage !== 2) fail('save did not keep the run');

  // give up → result
  d.getElementById('giveUpBtn').click(); d.getElementById('giveUpBtn').click();
  await sleep(20);
  if (d.getElementById('resultSheet').hidden) fail('result did not open');
  const after = JSON.parse(w.localStorage.getItem('monomint.dungeon.v1'));
  if (after.run !== null || !after.best) fail('save after run end is wrong');
  d.getElementById('homeBtn').click();
  if (d.getElementById('startScreen').hidden) fail('home did not show start');
  errors.forEach(e => fail('script error: ' + e));
}

for (const lang of ['ko', 'en']) {
  console.log('guide.html ' + lang);
  const { d, errors } = await open('guide.html', lang);
  const banner = d.getElementById('enNotice');
  if (lang === 'en' && (!banner || banner.hidden)) fail('English banner missing');
  if (lang === 'ko' && banner && !banner.hidden) fail('English banner shown in Korean');
  if (d.querySelectorAll('main h2').length !== 7) fail('guide should have 7 H2');
  if (d.querySelectorAll('main table').length < 2) fail('guide should have 2+ tables');
  if (d.querySelectorAll('main details').length !== 8) fail('guide should have 8 FAQ');
  const chars = d.querySelector('main').textContent.replace(/\s+/g, '').length;
  if (chars < 2500) fail('guide text too short: ' + chars);
  const ld = JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent);
  const faq = ld['@graph'].find(x => x['@type'] === 'FAQPage');
  if (!faq || faq.mainEntity.length !== 8) fail('FAQPage JSON-LD should have 8 questions');
  errors.forEach(e => fail('script error: ' + e));
}
console.log(fails ? `smoke: ${fails} failure(s)` : 'smoke: all checks passed');
process.exit(fails ? 1 : 0);
