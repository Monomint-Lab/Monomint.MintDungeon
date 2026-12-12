#!/usr/bin/env node
/* Mint Dungeon — DOM smoke test without a real browser (no layout).
   Usage: npm ci && node tools/smoke-dom.mjs  (jsdom pinned to 26 in package.json;
   jsdom 31.x has no ResourceLoader)
   Plays a turn by keyboard, opens the shop, picks a relic, ends a run,
   plays the daily dungeon, buys a permanent upgrade, opens the codex,
   picks a difficulty and plays stages 14, 15 and 20, upgrades v1 and v2 saves, switches language,
   walks the v1.4.0 first-run guide, swipes with fake tile rectangles, and loads guide.html — failing on
   any script error. Layout checks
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
/* Wait for the game's turn animation to finish (board loses .is-busy), then
   a short pause for focus timers. Fixed sleeps alone raced on slow CI runners. */
async function settle(w, ms) {
  const board = w.document.getElementById('board');
  for (let t = 0; board && board.classList.contains('is-busy') && t < 3000; t += 5) await sleep(5);
  await sleep(ms);
}

class Local extends ResourceLoader {
  fetch(url, opts) {
    const u = new URL(url);
    if (u.hostname !== 'localhost') return Promise.resolve(Buffer.from(''));
    const f = path.join(ROOT, decodeURIComponent(u.pathname));
    return Promise.resolve(fs.readFileSync(f));
  }
}

async function open(file, lang, seed) {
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
      if (seed) w.localStorage.setItem('monomint.dungeon.v1', JSON.stringify(seed));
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
  if (d.getElementById('firstLine').hidden) fail('first-run line should show on a fresh start');
  d.getElementById('playBtn').click();
  await settle(w, 20);
  if (d.getElementById('battleScreen').hidden) fail('battle screen did not open');
  const run = w.__md.run;
  // v1.4.0 first-run guide: step 1 with a glowing suggested stroke
  if (d.getElementById('coach').hidden) fail('guide should open on the first run');
  if (d.getElementById('coachStep').textContent !== '1/3') fail('guide should start at 1/3');
  if (d.querySelectorAll('#board .is-hint').length < 3) fail('guide should light 3+ tiles');
  if (/\{/.test(d.getElementById('coachText').textContent)) fail('guide text has a raw placeholder');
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
  await settle(w, 50);
  if (w.__md.run.turns !== 1) fail('keyboard stroke did not play a turn');
  if (d.getElementById('coachStep').textContent !== '2/3') fail('guide should move to 2/3 after a stroke');
  if (!d.getElementById('intent').classList.contains('is-coach')) fail('step 2 should point at the enemy intent');
  if (lang === 'en' && /[가-힣]/.test(d.getElementById('enemyName').textContent)) fail('enemy name not English');

  // win the stage with a skill → shop
  w.__md.run.enemy.hp = 1; w.__md.run.mp = 10; w.__md.run.skillUsed = false;
  key(w, d, '1');
  await settle(w, 50);
  if (d.getElementById('clearSheet').hidden) fail('clear sheet did not open');
  if (!d.getElementById('coach').hidden || w.__md.save.tut !== true) fail('clearing stage 1 should end the guide');
  if (d.querySelectorAll('#offers .offer').length !== 3) fail('expected 3 offers');
  d.getElementById('restBtn').click();
  if (w.__md.run.stage !== 2) fail('rest did not go to stage 2');

  // switch language mid-run
  w.MonoMintI18n.setLang(lang === 'ko' ? 'en' : 'ko');
  await settle(w, 20);
  const nm = d.getElementById('enemyName').textContent;
  if (lang === 'ko' && nm !== 'Cave Bat') fail('language switch did not re-render: ' + nm);
  if (lang === 'en' && nm !== '동굴 박쥐') fail('language switch did not re-render: ' + nm);

  // resume from save
  const saved = JSON.parse(w.localStorage.getItem('monomint.dungeon.v1'));
  if (!saved.run || saved.run.stage !== 2) fail('save did not keep the run');
  if (saved.v !== 3) fail('save should be v3');
  if (!saved.codex || !saved.codex.slime || saved.codex.slime.kills !== 1) fail('codex did not count the slime');

  // stage 3 clear → relic sheet → shop → stage 4 with a relic chip
  w.MDCore.startStage(w.__md.run, 3);
  w.__md.run.enemy.hp = 1; w.__md.run.mp = 10; w.__md.run.skillUsed = false;
  key(w, d, '1');
  await settle(w, 50);
  if (d.getElementById('relicSheet').hidden) fail('relic sheet did not open after stage 3');
  const relics = d.querySelectorAll('#relicOffers [data-relic]');
  if (relics.length !== 3) fail('expected 3 relic offers');
  const rid = relics[0].getAttribute('data-relic');
  relics[0].click();
  if (!d.getElementById('relicSheet').hidden || d.getElementById('clearSheet').hidden) fail('relic pick did not lead to the shop');
  d.getElementById('restBtn').click();
  if (w.__md.run.stage !== 4) fail('did not reach stage 4');
  if (d.getElementById('relicRow').hidden || !d.getElementById('relicRow').textContent.trim()) fail('relic row empty');
  if (w.__md.run.relics[0] !== rid) fail('relic not kept');

  // give up → result
  d.getElementById('giveUpBtn').click(); d.getElementById('giveUpBtn').click();
  await settle(w, 20);
  if (d.getElementById('resultSheet').hidden) fail('result did not open');
  const after = JSON.parse(w.localStorage.getItem('monomint.dungeon.v1'));
  if (after.run !== null || !after.best) fail('save after run end is wrong');
  if (!/\d/.test(d.getElementById('resultBank').textContent)) fail('result shows no banked gold');
  const banked = w.__md.save.bank;
  if (!(banked > 0)) fail('bank did not grow: ' + banked);
  d.getElementById('homeBtn').click();
  if (d.getElementById('startScreen').hidden) fail('home did not show start');

  // daily dungeon: 5 stages, try counted, separate best
  const dailyBtn = d.getElementById('dailyBtn');
  if (!/3/.test(dailyBtn.textContent)) fail('daily button should show 3 tries: ' + dailyBtn.textContent);
  dailyBtn.click();
  await settle(w, 20);
  if (d.getElementById('battleScreen').hidden) fail('daily did not open');
  if (d.getElementById('dailyTag').hidden) fail('daily tag hidden');
  if (!/\/5/.test(d.getElementById('stageTag').textContent)) fail('daily stage tag should be /5: ' + d.getElementById('stageTag').textContent);
  if (w.__md.run.atk !== 4) fail('daily must use base stats');
  d.getElementById('giveUpBtn').click(); d.getElementById('giveUpBtn').click();
  await settle(w, 20);
  if (!/2/.test(d.getElementById('againBtn').textContent)) fail('daily again should show 2 left: ' + d.getElementById('againBtn').textContent);
  const ds = JSON.parse(w.localStorage.getItem('monomint.dungeon.v1'));
  if (ds.daily.tries !== 1 || ds.drun !== null) fail('daily save wrong');
  d.getElementById('homeBtn').click();

  // permanent upgrade
  w.__md.save.bank = 100;
  d.getElementById('metaBtn').click();
  if (d.getElementById('metaSheet').hidden) fail('meta sheet did not open');
  if (d.querySelectorAll('#metaList [data-meta]').length !== 6) fail('expected 6 permanent upgrades');
  d.querySelector('#metaList [data-meta="atk"]').click();
  if (w.__md.save.meta.atk !== 1 || w.__md.save.bank !== 80) fail('meta buy wrong: ' + JSON.stringify([w.__md.save.meta, w.__md.save.bank]));
  key(w, d, 'Escape');
  if (!d.getElementById('metaSheet').hidden) fail('Esc did not close meta sheet');

  // codex
  d.getElementById('codexBtn').click();
  if (d.getElementById('codexSheet').hidden) fail('codex did not open');
  if (d.querySelectorAll('#codexList .codex-row').length !== w.MDCore.ENEMIES.length - 1) fail('codex should list every kind');
  if (d.querySelectorAll('#codexList .codex-row:not(.is-unknown)').length < 2) fail('codex should show seen enemies');
  d.getElementById('codexClose').click();

  // Phase 2b: difficulty picker (keyboard), 20 stages, new enemies
  const row = d.getElementById('diffRow');
  if (row.querySelectorAll('[role="radio"]').length !== 3) fail('expected 3 difficulty options');
  if (row.querySelector('[aria-checked="true"]').getAttribute('data-diff') !== 'normal') fail('default difficulty should be normal');
  row.querySelector('[data-diff="normal"]').focus();
  key(w, row, 'ArrowRight');
  if (w.__md.save.diff !== 'hard') fail('ArrowRight should pick hard: ' + w.__md.save.diff);
  if (d.activeElement.getAttribute('data-diff') !== 'hard') fail('focus should follow the pick');
  if (!/1\.5/.test(d.getElementById('diffLine').textContent)) fail('hard line should mention ×1.5: ' + d.getElementById('diffLine').textContent);
  d.getElementById('playBtn').click();
  await settle(w, 20);
  const hr = w.__md.run;
  if (hr.diff !== 'hard') fail('new run should be hard');
  if (!/\/20/.test(d.getElementById('stageTag').textContent)) fail('stage tag should be /20: ' + d.getElementById('stageTag').textContent);
  if (d.getElementById('diffTag').hidden) fail('difficulty tag hidden on a hard run');
  w.MDCore.startStage(hr, 14);
  hr.mp = 10; hr.skillUsed = false; hr.atk = 30; hr.hp = 80; hr.enemy.hp = 9999; hr.enemy.maxHp = 9999;
  key(w, d, '1');
  await settle(w, 30);
  if (hr.hp !== 72) fail('thornback should reflect 8: hp ' + hr.hp);
  if (!/8/.test(d.getElementById('toast').textContent)) fail('reflect toast missing: ' + d.getElementById('toast').textContent);
  d.getElementById('giveUpBtn').click(); d.getElementById('giveUpBtn').click();
  await settle(w, 20);
  d.getElementById('homeBtn').click();
  d.getElementById('playBtn').click();
  await settle(w, 20);
  const er = w.__md.run;
  w.MDCore.startStage(er, 11);
  w.MonoMintI18n.setLang(lang);   // re-renders the battle screen
  await settle(w, 20);
  const eliteName = d.getElementById('enemyName').textContent;
  if (!(lang === 'ko' ? /강화/.test(eliteName) : /Elite/.test(eliteName))) fail('stage 11 should show an elite: ' + eliteName);
  w.MDCore.startStage(er, 20);
  er.enemy.hp = 1; er.mp = 10; er.skillUsed = false;
  key(w, d, '1');
  await settle(w, 50);
  if (d.getElementById('resultSheet').hidden || !er.result || !er.result.won) fail('clearing stage 20 should win');
  if (!/(진한 민트|Strong mint)/.test(d.getElementById('resultDetail').textContent)) fail('result should name the difficulty: ' + d.getElementById('resultDetail').textContent);
  if (w.__md.save.best.diff !== 'hard') fail('best should keep the difficulty');
  d.getElementById('homeBtn').click();
  if (!/(진한 민트|Strong mint)/.test(d.getElementById('startBest').textContent)) fail('start best should name the difficulty');
  errors.forEach(e => fail('script error: ' + e));
}

{
  console.log('v1 save upgrade');
  const C = require(path.join(ROOT, 'core.js'));
  const old = C.newRun(99);
  old.v = 1; delete old.mode; delete old.lastStage; delete old.relics; delete old.goldPct; delete old.earned;
  const { d, w, errors } = await open('index.html', 'ko', { v: 1, run: old, best: { stage: 4, score: 500, won: false }, sound: true });
  if (!/스테이지 1/.test(d.getElementById('playBtn').textContent)) fail('v1 run not offered for resume');
  d.getElementById('playBtn').click();
  await settle(w, 20);
  if (!w.__md.run || w.__md.run.v !== 3 || w.__md.run.lastStage !== 20 || w.__md.run.diff !== 'normal') fail('v1 run not upgraded');
  if (w.__md.save.best.score !== 500) fail('v1 best lost');
  errors.forEach(e => fail('script error: ' + e));
}

{
  console.log('v1.4.0 guide skip and swipe');
  const C = require(path.join(ROOT, 'core.js'));
  // a player with a record (from before v1.4.0) never sees the guide
  {
    const { d, w, errors } = await open('index.html', 'ko', { v: 3, run: null, best: { stage: 3, score: 300, won: false }, sound: true });
    if (!d.getElementById('firstLine').hidden) fail('first-run line shown to a returning player');
    d.getElementById('playBtn').click();
    await settle(w, 20);
    if (!d.getElementById('coach').hidden) fail('guide shown to a returning player');
    errors.forEach(e => fail('script error: ' + e));
  }
  const { d, w, errors } = await open('index.html', 'en');
  d.getElementById('playBtn').click();
  await settle(w, 20);
  d.getElementById('coachSkip').click();
  if (!d.getElementById('coach').hidden) fail('skip did not hide the guide');
  if (d.querySelectorAll('#board .is-hint').length) fail('hint tiles left after skip');
  if (JSON.parse(w.localStorage.getItem('monomint.dungeon.v1')).tut !== true) fail('skip not saved');
  // fake layout: tile i at column*50, row*50, 46px wide
  const proto = w.Element.prototype, real = proto.getBoundingClientRect;
  proto.getBoundingClientRect = function () {
    if (this.classList && this.classList.contains('cell')) {
      const i = +this.getAttribute('data-i'), x = (i % 6) * 50, y = Math.floor(i / 6) * 50;
      return { left: x, top: y, width: 46, height: 46, right: x + 46, bottom: y + 46, x, y };
    }
    if (this.id === 'board') return { left: 0, top: 0, width: 296, height: 296, right: 296, bottom: 296, x: 0, y: 0 };
    return real.call(this);
  };
  const board = d.getElementById('board');
  const ptr = (type, i, dx = 0, dy = 0) => board.dispatchEvent(new w.MouseEvent(type, {
    bubbles: true, cancelable: true, clientX: (i % 6) * 50 + 23 + dx, clientY: Math.floor(i / 6) * 50 + 23 + dy }));
  const r = w.__md.run;
  // one fast swipe from tile 0 to tile 2 (no event over tile 1) still links 3
  r.board.splice(0, 4, 's', 's', 's', 'b'); r.board[6] = 'h'; r.board[7] = 'h'; r.board[8] = 'm';
  ptr('pointerdown', 0); ptr('pointermove', 2);
  if (d.querySelectorAll('#board .in-path').length !== 3) fail('fast swipe should fill in the middle tile: ' + d.querySelectorAll('#board .in-path').length);
  ptr('pointerup', 2);
  await settle(w, 30);
  if (r.turns !== 1) fail('fast swipe did not play a turn');
  // a diagonal cut across a corner takes the matching tile in between
  r.board.splice(0, 3, 'c', 'c', 'h'); r.board[6] = 'm'; r.board[7] = 'c'; r.board[8] = 'b';
  ptr('pointerdown', 0); ptr('pointermove', 7);
  const lit = [...d.querySelectorAll('#board .in-path')].map(e => +e.getAttribute('data-i')).sort((a, b) => a - b);
  if (lit.join() !== '0,1,7') fail('diagonal cut should go through tile 1: ' + lit.join());
  ptr('pointerup', 7);
  await settle(w, 30);
  if (r.turns !== 2) fail('diagonal swipe did not play a turn');
  proto.getBoundingClientRect = real;
  if (C.hintPath(r) === null && C.hasMove(r.board, r.locks)) fail('hintPath found nothing on a playable board');
  errors.forEach(e => fail('script error: ' + e));
}

for (const lang of ['ko', 'en']) {
  console.log('v1.5.0 bosses, achievements, sound ' + lang);
  const ko = lang === 'ko';
  const { d, w, errors } = await open('index.html', lang, { v: 3, run: null, best: { stage: 3, score: 300, won: false }, sound: true });
  const C = w.MDCore;
  if (!w.MDSfx || w.MDSfx.NAMES.length < 28) fail('sfx.js not loaded');
  if (!/\b0\/20\b/.test(d.getElementById('achBtn').textContent)) fail('achievements button should read 0/20: ' + d.getElementById('achBtn').textContent);
  d.getElementById('playBtn').click();
  await settle(w, 20);
  const r = w.__md.run;
  r.bosses = 'new';
  const rerender = async () => { w.MonoMintI18n.setLang(lang); await settle(w, 10); };
  const noBrace = (where) => { const tx = d.getElementById(where).textContent; if (/[{}]/.test(tx)) fail(where + ' has a raw placeholder: ' + tx); return tx; };
  // storm priest: bolt countdown, then the bolt turn
  C.startStage(r, 10);
  await rerender();
  if (!(ko ? /폭풍/ : /Storm/).test(d.getElementById('enemyName').textContent)) fail('stage 10 should be the storm priest');
  if (!(ko ? /번개까지/ : /Bolt in/).test(noBrace('traitLine'))) fail('storm trait line: ' + d.getElementById('traitLine').textContent);
  r.enemy.turn = 4;
  await rerender();
  if (!(ko ? /번개/ : /Bolt/).test(d.getElementById('intentKind').textContent)) fail('bolt intent label');
  if (!d.querySelector('.enemy').classList.contains('is-bolt')) fail('bolt turn should mark the enemy card');
  if (!/\d/.test(noBrace('traitLine'))) fail('bolt line should give the damage to break it');
  // mire mother: eggs show as eggs
  C.startStage(r, 5);
  r.locks[0] = 3;
  await rerender();
  const c0 = d.getElementById('cell0');
  if (!c0.classList.contains('is-egg') || !c0.querySelector('use[href="#ico-egg"]')) fail('a locked tile on the mire stage should be an egg');
  noBrace('traitLine');
  r.locks[0] = 0;
  // twin wardens: the red one rises after the first fall
  C.startStage(r, 15);
  await rerender();
  r.enemy.hp = 1; r.mp = 10; r.skillUsed = false;
  key(w, d, '1');
  await settle(w, 30);
  if (!r.enemy.p2 || r.phase !== 'battle') fail('the red warden should rise');
  if (!(ko ? /붉은/ : /Red/).test(d.getElementById('enemyName').textContent)) fail('red warden name: ' + d.getElementById('enemyName').textContent);
  if (!(ko ? /붉은/ : /red warden/).test(d.getElementById('toast').textContent)) fail('rise toast: ' + d.getElementById('toast').textContent);
  if (!d.querySelector('.enemy').classList.contains('is-p2')) fail('second phase class missing');
  if ((w.__md.save.stats.skills || 0) < 1) fail('skill count not kept');
  // a badge: GA4 event and the date in the save
  w.__md.save.stats.maxStroke = 8;
  const got = w.__md.checkAch(false);
  if (got.indexOf('stroke8') < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(w.__md.save.ach.stroke8 || '')) fail('stroke8 badge not earned: ' + got);
  const ev = (w.dataLayer || []).map(a => Array.from(a)).filter(a => a[0] === 'event' && a[1] === 'achievement_unlock');
  if (!ev.some(a => a[2] && a[2].id === 'stroke8')) fail('achievement_unlock not sent');
  if (w.__md.checkAch(false).length) fail('a badge must be earned once');
  d.getElementById('giveUpBtn').click(); d.getElementById('giveUpBtn').click();
  await settle(w, 20);
  d.getElementById('homeBtn').click();
  d.getElementById('achBtn').click();
  await sleep(40);
  if (d.getElementById('achSheet').hidden) fail('achievements sheet did not open');
  if (d.querySelectorAll('#achList .ach-row').length !== 20) fail('achievements should list 20');
  if (!d.querySelectorAll('#achList .ach-row.is-got').length) fail('earned badges should be marked');
  if (/[{}]/.test(d.getElementById('achList').textContent + d.getElementById('achCount').textContent)) fail('raw placeholder in achievements');
  if (d.activeElement !== d.getElementById('achClose')) fail('focus should go to the close button');
  key(w, d, 'Escape');
  if (!d.getElementById('achSheet').hidden) fail('Esc did not close achievements');
  if (d.activeElement !== d.getElementById('achBtn')) fail('focus should return to the achievements button');
  errors.forEach(e => fail('script error: ' + e));
}

{
  console.log('v1.5.0 achievements from an older save');
  const { d, w, errors } = await open('index.html', 'ko', { v: 3, run: null, best: { stage: 20, score: 9000, won: true, diff: 'normal' }, sound: true,
    bank: 0, meta: { atk: 10 }, codex: { slime: { seen: 1, kills: 3 }, keeper: { seen: 1, kills: 1 } } });
  const a = w.__md.save.ach;
  for (const id of ['first', 'boss', 'deep10', 'champion', 'maxed']) if (!a[id]) fail('older save should already have ' + id);
  if (a.hardwin || a.daily) fail('older save got a badge it did not earn');
  if (d.getElementById('toast').textContent) fail('seeded badges should not toast');
  if (!/5\/20/.test(d.getElementById('achBtn').textContent)) fail('button should read 5/20: ' + d.getElementById('achBtn').textContent);
  errors.forEach(e => fail('script error: ' + e));
}

for (const lang of ['ko', 'en']) {
  console.log('guide.html ' + lang);
  const { d, errors } = await open('guide.html', lang);
  const banner = d.getElementById('enNotice');
  if (lang === 'en' && (!banner || banner.hidden)) fail('English banner missing');
  if (lang === 'ko' && banner && !banner.hidden) fail('English banner shown in Korean');
  if (d.querySelectorAll('main h2').length !== 9) fail('guide should have 9 H2');
  if (d.querySelectorAll('main table').length < 5) fail('guide should have 5+ tables');
  if (d.querySelectorAll('main details').length !== 11) fail('guide should have 11 FAQ');
  const chars = d.querySelector('main').textContent.replace(/\s+/g, '').length;
  if (chars < 2500) fail('guide text too short: ' + chars);
  const ld = JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent);
  const faq = ld['@graph'].find(x => x['@type'] === 'FAQPage');
  if (!faq || faq.mainEntity.length !== 11) fail('FAQPage JSON-LD should have 11 questions');
  errors.forEach(e => fail('script error: ' + e));
}
console.log(fails ? `smoke: ${fails} failure(s)` : 'smoke: all checks passed');
process.exit(fails ? 1 : 0);
