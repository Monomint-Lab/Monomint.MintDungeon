#!/usr/bin/env node
/* Mint Dungeon — DOM smoke test without a real browser (no layout).
   Usage: npm ci && node tools/smoke-dom.mjs  (jsdom pinned to 26 in package.json;
   jsdom 31.x has no ResourceLoader)
   Plays a turn by keyboard, opens the shop, picks a relic, ends a run,
   plays the daily dungeon, buys a permanent upgrade, opens the codex,
   picks a difficulty and plays stages 14, 15 and 20, upgrades v1 and v2 saves, switches language,
   walks the v1.4.0 first-run guide, swipes with fake tile rectangles, checks the v1.8.0 music, cancel
   gesture and hand layout with a fake AudioContext, and loads guide.html — failing on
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

async function open(file, lang, seed, query, setup) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e.message || e)));
  vc.on('error', e => errors.push(String(e)));
  const dom = new JSDOM(fs.readFileSync(path.join(ROOT, file), 'utf8'), {
    url: `http://localhost/${file}?lang=${lang}${query || ''}`, runScripts: 'dangerously', resources: new Local(),
    pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
      w.HTMLElement.prototype.setPointerCapture = () => {};
      if (seed) w.localStorage.setItem('monomint.dungeon.v1', JSON.stringify(seed));
      if (setup) setup(w);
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
  // keep the first stroke from ending the stage (a lucky crit board would skip the guide's step 2)
  run.enemy.hp = run.enemy.maxHp = 999;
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
  // v1.9.0 next goals: the vault line and the closest badge, no raw placeholders
  const goals = d.getElementById('resultGoals');
  const gl = [...d.querySelectorAll('#goalsList li')].map(x => x.textContent);
  if (goals.hidden || gl.length < 1) fail('result should show next goals');
  if (gl.some(x => /[{}]|undefined|NaN/.test(x))) fail('goal line has a raw placeholder: ' + gl.join(' | '));
  const g0 = w.__md.goals();
  if (g0.length !== gl.length) fail('goal count should match the core: ' + gl.length + ' vs ' + g0.length);
  if (d.getElementById('goalBtn').hidden !== !g0.some(g => g.kind === 'buy')) fail('vault button should show only when an upgrade is buyable');
  if (!d.getElementById('goalBtn').hidden) {
    d.getElementById('goalBtn').click(); await settle(w, 20);
    if (!d.getElementById('resultSheet').hidden || d.getElementById('metaSheet').hidden) fail('vault button should open the vault');
    if (d.getElementById('startScreen').hidden) fail('vault button should leave the start screen under the vault');
    d.getElementById('metaClose').click(); await settle(w, 10);
  } else d.getElementById('homeBtn').click();
  if (d.getElementById('startScreen').hidden) fail('home did not show start');

  // v2.0.0 heroes: three radios, pick persists and reaches the run
  const heroRow = d.getElementById('heroRow');
  const heroOpts = heroRow.querySelectorAll('[role="radio"][data-hero]');
  if (heroOpts.length !== 3) fail('expected 3 hero options: ' + heroOpts.length);
  if (heroRow.querySelector('[aria-checked="true"]').getAttribute('data-hero') !== 'knight') fail('default hero should be the knight');
  if ([...heroOpts].some(o => !o.querySelector('svg'))) fail('every hero needs its SVG art');
  heroRow.querySelector('[data-hero="rogue"]').click();
  if (w.__md.save.hero !== 'rogue') fail('clicking the rogue should pick it: ' + w.__md.save.hero);
  if (JSON.parse(w.localStorage.getItem('monomint.dungeon.v1')).hero !== 'rogue') fail('hero pick not saved');
  const hl = d.getElementById('heroLine').textContent;
  if (!hl || /[{}]|undefined|NaN/.test(hl) || !/1\.4/.test(hl)) fail('rogue line should mention ×1.4: ' + hl);
  heroRow.querySelector('[data-hero="rogue"]').focus();
  key(w, heroRow, 'ArrowRight');
  if (w.__md.save.hero !== 'sage') fail('ArrowRight should pick the sage: ' + w.__md.save.hero);
  key(w, heroRow, 'ArrowLeft');
  if (w.__md.save.hero !== 'rogue') fail('ArrowLeft should go back to the rogue: ' + w.__md.save.hero);
  d.getElementById('playBtn').click();
  await settle(w, 20);
  const hrun = w.__md.run;
  if (hrun.hero !== 'rogue') fail('new run should carry the rogue: ' + hrun.hero);
  if (d.getElementById('heroAva').getAttribute('data-hero') !== 'rogue' || !d.getElementById('heroAva').querySelector('svg')) fail('battle avatar should be the rogue art');
  // combo chip and fever frame
  hrun.combo = 2; hrun.fever = 0; hrun.enemy.hp = hrun.enemy.maxHp = 99999; hrun.hp = hrun.maxHp;
  w.MonoMintI18n.setLang(lang);   // re-render
  await settle(w, 10);
  const cc = d.getElementById('comboChip');
  if (!cc.classList.contains('is-on') || !/2/.test(cc.textContent) || /[{}]|undefined/.test(cc.textContent)) fail('combo chip should show 2: ' + cc.textContent);
  // v2.0.1: the rogue's ready blade shows a ring on the hero
  hrun.blade = 1; w.MonoMintI18n.setLang(lang); await settle(w, 10);
  if (!d.getElementById('heroAva').classList.contains('is-ready')) fail('a ready blade should ring the rogue');
  hrun.blade = 0; w.MonoMintI18n.setLang(lang); await settle(w, 10);
  if (d.getElementById('heroAva').classList.contains('is-ready')) fail('an empty blade should drop the ring');
  hrun.fever = 2;
  hrun.enemy.atk = 30;
  w.__md.commit(w.MDCore.hintPath(hrun));
  await settle(w, 60);
  if (hrun.fever !== 1) fail('a fever turn should be spent: ' + hrun.fever);
  if (!d.getElementById('boardWrap').classList.contains('is-fever') || !cc.classList.contains('is-fever')) fail('fever should light the board frame and the chip');
  if (/[{}]|undefined/.test(cc.textContent)) fail('fever chip has a raw placeholder: ' + cc.textContent);
  if (hrun.hp < hrun.maxHp && !d.getElementById('vignette').classList.contains('is-flash')) fail('taking damage should flash the vignette');
  /* v2.0.2: this smoke runs with reduced motion on (matchMedia stub), like an
     Android phone with "Remove animations": the hit must still show */
  if (!d.querySelector('#floats .float')) fail('reduced motion must still show the damage number');
  if (!/\bis-hit[23]?\b/.test(d.querySelector('.enemy').className)) fail('reduced motion must still flash the enemy on a hit');
  if (hrun.hp < hrun.maxHp && !d.querySelector('#mePops .me-pop')) fail('reduced motion must still pop the damage taken');
  if (hrun.hp < hrun.maxHp && !/is-knock/.test(d.getElementById('heroAva').className)) fail('reduced motion must still knock the hero (softly)');
  // low HP pulse
  hrun.hp = Math.max(1, Math.floor(hrun.maxHp * 0.2)); hrun.enemy.atk = 1;
  w.MonoMintI18n.setLang(lang);
  await settle(w, 10);
  if (!d.getElementById('battleScreen').classList.contains('is-low')) fail('low HP should mark the battle screen');
  if (w.__md.attackStyle('slime') !== 'charge' || w.__md.attackStyle('vine') !== 'shot' || w.__md.attackStyle('bat') !== 'slash') fail('attack style mapping is wrong');
  d.getElementById('giveUpBtn').click(); d.getElementById('giveUpBtn').click();
  await settle(w, 20);
  if ((w.__md.save.heroBest || {}).rogue !== 1) fail('the rogue best stage should be 1: ' + JSON.stringify(w.__md.save.heroBest));
  d.getElementById('homeBtn').click();
  heroRow.querySelector('[data-hero="knight"]').click();
  if (!/1/.test(heroRow.querySelector('[data-hero="rogue"] .hero-best').textContent)) fail('rogue card should show its best stage');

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
  console.log('v1.6.0 vault tabs, skill tree, daily rule, touch ' + lang);
  const ko = lang === 'ko';
  const { d, w, errors } = await open('index.html', lang, { v: 3, run: null, best: { stage: 3, score: 300, won: false }, sound: true, bank: 500 });
  const C = w.MDCore;
  const raw = id => { const tx = d.getElementById(id).textContent; if (/[{}]/.test(tx)) fail(id + ' has a raw placeholder: ' + tx); return tx; };
  // start screen: today's rule and the buyable badge
  const rule = C.dailyRule(w.__md.save.daily.day);
  if (!raw('dailyRule').includes(w.MonoMintI18n.t('rule.' + rule))) fail('daily rule line: ' + raw('dailyRule'));
  if (!(+d.getElementById('metaBtn').getAttribute('data-can') > 0)) fail('meta button should show buyable upgrades');
  // vault: tabs, then buy strike tier 1 and 2
  d.getElementById('metaBtn').click();
  await sleep(40);
  const tabs = d.querySelectorAll('[data-tab]');
  if (tabs.length !== 2 || tabs[0].getAttribute('aria-selected') !== 'true') fail('vault should open on the stats tab');
  if (d.querySelectorAll('#metaList .meta-row').length !== 6) fail('stats tab should list 6 upgrades');
  key(w, tabs[0], 'ArrowRight');
  await sleep(20);
  if (tabs[1].getAttribute('aria-selected') !== 'true' || d.activeElement !== tabs[1]) fail('arrow key should move to the tree tab');
  if (d.querySelectorAll('#metaList .tree-node').length !== 9) fail('tree tab should show 9 nodes');
  raw('metaList'); raw('metaHint');
  const strike = () => d.querySelectorAll('#metaList [data-tree="strike"]');
  if (strike()[1].disabled === false) fail('tier 2 must wait for tier 1');
  strike()[0].click();
  strike()[1].click();
  const sv = w.__md.save;
  if (sv.tree.strike !== 2 || sv.bank !== 500 - 60 - 120) fail('tree buy: ' + JSON.stringify(sv.tree) + ' bank ' + sv.bank);
  if (!strike()[0].classList.contains('is-own') || !strike()[1].classList.contains('is-own')) fail('owned nodes not marked');
  const ev = (w.dataLayer || []).map(a => Array.from(a)).filter(a => a[0] === 'event' && a[1] === 'tree_buy');
  if (ev.length !== 2) fail('tree_buy should be tracked twice');
  key(w, d, 'Escape');
  if (!d.getElementById('metaSheet').hidden) fail('Esc should close the vault');
  // a normal run uses the tree: strike costs 5, hint says ATK×7
  d.getElementById('playBtn').click();
  await settle(w, 20);
  const r = w.__md.run;
  if (r.tree.strike !== 2) fail('the run should carry the tree');
  const sb = d.querySelector('.skill[data-skill="strike"]');
  if (!/^5 MP$/.test(sb.querySelector('.skill-cost').textContent)) fail('strike should cost 5 MP: ' + sb.querySelector('.skill-cost').textContent);
  if (!raw('hintStrike').includes(String(r.atk * 7))) fail('strike hint should use ATK×7');
  if (sb.querySelector('.skill-tree').textContent.length !== 2) fail('skill button should show 2 tree marks');
  raw('hintCleanse');
  // not enough MP: the button stays pressable, explains and shakes
  r.mp = 0; w.MonoMintI18n.setLang(lang); await settle(w, 10);
  if (sb.getAttribute('aria-disabled') !== 'true') fail('strike should read as unavailable');
  sb.click();
  if (!(ko ? /MP/ : /MP/).test(raw('toast'))) fail('tapping an unavailable skill should explain: ' + raw('toast'));
  if (sb.classList.contains('is-nope')) fail('reduced motion (this harness) must not shake the skill');
  if (r.mp !== 0 || r.skillUsed) fail('an unavailable skill must not cast');
  // long press shows the skill with its tree effects and does not cast
  r.mp = 10; w.MonoMintI18n.setLang(lang); await settle(w, 10);
  sb.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
  await sleep(500);
  sb.dispatchEvent(new w.Event('pointerup', { bubbles: true }));
  sb.click();
  if (r.skillUsed) fail('a long press must not cast');
  if (!raw('toast').includes(w.MonoMintI18n.t('tree.strike.thrift.d'))) fail('long press tip should list tree effects: ' + raw('toast'));
  sb.click();
  await settle(w, 20);
  if (!r.skillUsed && r.phase === 'battle') fail('a normal tap should cast');
  d.getElementById('giveUpBtn').click(); d.getElementById('giveUpBtn').click();
  await settle(w, 20);
  d.getElementById('homeBtn').click();
  // daily: rule on the battle tag, streak after a win
  const day = w.__md.save.daily.day;
  const prev = new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) - 1);
  sv.streak = { n: 2, last: prev.getFullYear() + '-' + String(prev.getMonth() + 1).padStart(2, '0') + '-' + String(prev.getDate()).padStart(2, '0') };
  d.getElementById('dailyBtn').click();
  await settle(w, 20);
  const dr = w.__md.run;
  if (dr.mode !== 'daily' || dr.rule !== rule) fail('daily run should carry today\'s rule');
  if (Object.keys(dr.tree).length) fail('the daily run must ignore the tree');
  if (!raw('dailyTag').includes(w.MonoMintI18n.t('rule.' + rule))) fail('battle tag should name the rule: ' + raw('dailyTag'));
  C.startStage(dr, 5);
  dr.enemy.hp = 1; dr.mp = 10; dr.skillUsed = false;
  w.MonoMintI18n.setLang(lang); await settle(w, 10);
  key(w, d, '1');
  await settle(w, 40);
  if (!dr.result || !dr.result.won) fail('daily should be won');
  if (sv.streak.n !== 3 || sv.streak.last !== day) fail('streak should be 3: ' + JSON.stringify(sv.streak));
  if (!raw('resultDetail').includes(ko ? '연속 3일' : '3-day streak')) fail('result should show the streak: ' + raw('resultDetail'));
  if (!(w.dataLayer || []).some(a => a[0] === 'event' && a[1] === 'daily_streak' && a[2] && a[2].days === 3)) fail('daily_streak not tracked');
  // sheets close on a downward drag from the top edge (touch)
  d.getElementById('homeBtn').click();
  d.getElementById('codexBtn').click();
  await sleep(30);
  const panel = d.querySelector('#codexSheet .panel');
  const pe = (type, y) => { const e = new w.Event(type, { bubbles: true }); e.pointerType = 'touch'; e.clientY = y; panel.dispatchEvent(e); };
  pe('pointerdown', 10); pe('pointermove', 60); pe('pointerup', 60);
  if (d.getElementById('codexSheet').hidden) fail('a short drag should not close the sheet');
  pe('pointerdown', 10); pe('pointermove', 140); pe('pointerup', 140);
  if (!d.getElementById('codexSheet').hidden) fail('a long drag down should close the sheet');
  errors.forEach(e => fail('script error: ' + e));
}

{
  console.log('v1.6.0 older save keeps working');
  const { d, w, errors } = await open('index.html', 'ko', { v: 3, run: null, best: null, sound: true, bank: 10,
    tree: { strike: 7, bogus: 2 }, streak: { n: 'x', last: 'yesterday' } });
  const sv = w.__md.save;
  if (sv.tree.strike !== 3 || 'bogus' in sv.tree) fail('tree should be clamped: ' + JSON.stringify(sv.tree));
  if (sv.streak.n !== 0 || sv.streak.last !== '') fail('bad streak should reset: ' + JSON.stringify(sv.streak));
  if (d.getElementById('metaBtn').getAttribute('data-can') !== '') fail('10G buys nothing');
  errors.forEach(e => fail('script error: ' + e));
}

for (const lang of ['ko', 'en']) {
  console.log('v1.7.0 seed code, result card, practice ' + lang);
  const C = require(path.join(ROOT, 'core.js'));
  const code = C.seedCode(123456789);
  const { d, w, errors } = await open('index.html', lang, { v: 3, run: null, best: null, sound: false, bank: 0, tut: true }, '&code=' + code.toLowerCase());
  let copied = '';
  Object.defineProperty(w.navigator, 'clipboard', { configurable: true, value: { writeText: t => { copied = t; return Promise.resolve(); } } });
  const $ = id => d.getElementById(id);
  const type = v => { $('seedInput').value = v; $('seedInput').dispatchEvent(new w.Event('input', { bubbles: true })); };
  if ($('seedSheet').hidden) fail('?code= should open the seed sheet');
  if ($('seedGo').disabled) fail('a good code from the link should enable start');
  if (w.__md.run) fail('a link should not start a run by itself');
  type('ABCD-EFGH');
  if (!$('seedGo').disabled || !$('seedInfo').classList.contains('is-bad')) fail('a bad code should be refused');
  type(C.seedCode(0, '2099-01-01'));
  if (!$('seedGo').disabled) fail('a future daily code should be refused');
  type(code);
  $('seedGo').click(); await settle(w, 20);
  const run = w.__md.run;
  if (!run || run.seed !== 123456789 || run.mode !== 'normal') fail('seed run should start on the code seed');
  if (w.__md.save.run !== run) fail('seed run should be saved for resume');
  if (!$('seedSheet').hidden) fail('seed sheet should close on start');
  $('giveUpBtn').click(); $('giveUpBtn').click(); await settle(w, 20);
  if ($('resultSheet').hidden) fail('result should open after giving up');
  const svg = $('shareCard').querySelector('svg');
  if (!svg) fail('result card missing');
  else {
    if (!svg.textContent.includes(code)) fail('result card should show the seed code');
    if ([...svg.querySelectorAll('text')].some(x => /[{}]/.test(x.textContent))) fail('result card has a raw placeholder');
  }
  $('copyBtn').click(); await settle(w, 20);
  if (!copied.includes(code) || !copied.includes('?code=' + code)) fail('copied text should carry the code and link: ' + copied);
  $('shareBtn').click(); await settle(w, 20);   // no share sheet in jsdom: falls back to a copy
  if (!copied.includes(code)) fail('share should fall back to a copy');
  // practice: a past day's daily
  $('homeBtn').click(); await settle(w, 20);
  const tries = w.__md.save.daily.tries, bank = w.__md.save.bank;
  $('seedBtn').click(); await settle(w, 40);
  if ($('seedSheet').hidden) fail('seed button should open the sheet');
  type(C.seedCode(0, '2026-01-05'));
  if ($('seedGo').disabled) fail('a past daily code should be playable');
  key(w, $('seedInput'), 'Enter'); await settle(w, 20);
  const pr = w.__md.run;
  if (!pr || pr.mode !== 'daily' || !pr.practice || pr.day !== '2026-01-05') fail('past daily code should start a practice run');
  if (pr && pr.rule !== C.dailyRule('2026-01-05')) fail('practice should use that day\'s rule');
  if (w.__md.save.drun) fail('practice should not take the daily slot');
  if (w.__md.save.daily.tries !== tries) fail('practice should not use a daily try');
  if (!$('dailyTag').textContent.includes('2026-01-05')) fail('battle tag should name the practice day');
  $('giveUpBtn').click(); $('giveUpBtn').click(); await settle(w, 20);
  if (w.__md.save.bank !== bank) fail('practice should bank nothing');
  if (!$('resultGoals').hidden) fail('practice result should not show next goals');
  if ($('againBtn').disabled) fail('practice can always go again');
  const svg2 = $('shareCard').querySelector('svg');
  if (!svg2 || !svg2.textContent.includes(C.seedCode(0, '2026-01-05'))) fail('practice card should carry the daily code');
  $('againBtn').click(); await settle(w, 20);
  if (!w.__md.run.practice || w.__md.run === pr) fail('again should start the same practice afresh');
  errors.forEach(e => fail('script error: ' + e));
}
for (const lang of ['ko', 'en']) {
  console.log('v1.7.1 codex tabs, relic codex, 30-second tutorial ' + lang);
  const C = require(path.join(ROOT, 'core.js'));
  const { d, w, errors } = await open('index.html', lang, { v: 3, run: null, best: { stage: 4, score: 900, won: false }, sound: false, bank: 50, tut: true,
    codex: { slime: { seen: 1, kills: 3 }, keeper: { seen: 1, kills: 1 } }, relics: { purse: 2, bogus: 5, edge: -1 } });
  const $ = id => d.getElementById(id);
  const sv = w.__md.save;
  if (sv.relics.purse !== 2 || 'bogus' in sv.relics || 'edge' in sv.relics) fail('relic codex should load clean: ' + JSON.stringify(sv.relics));
  $('codexBtn').click(); await settle(w, 40);
  if ($('codexSheet').hidden) fail('codex should open');
  if ($('codexList').querySelectorAll('.codex-row').length !== C.ENEMIES.length - 1) fail('monster tab should list every monster');
  if (!$('codexList').querySelector('.is-boss .codex-tag')) fail('seen boss should carry a boss tag');
  const tabs = d.querySelectorAll('[data-ctab]');
  if (tabs.length !== 2 || tabs[0].getAttribute('aria-selected') !== 'true') fail('codex should open on the monster tab');
  key(w, tabs[0], 'ArrowRight'); await settle(w, 20);
  if (tabs[1].getAttribute('aria-selected') !== 'true') fail('arrow key should switch to relics');
  const rows = $('codexList').querySelectorAll('.codex-row');
  if (rows.length !== C.RELICS.length) fail('relic tab should list 12 relics');
  if ($('codexList').querySelectorAll('.codex-row:not(.is-unknown)').length !== 1) fail('one relic should be known');
  if ($('codexBar').getAttribute('aria-valuenow') !== String(Math.round(100 / C.RELICS.length))) fail('relic bar should show 1/12');
  if (/\{/.test($('codexSheet').textContent)) fail('codex has a raw placeholder');
  key(w, d, 'Escape'); await settle(w, 20);
  if (!$('codexSheet').hidden) fail('Escape should close the codex');
  // tutorial
  $('tutBtn').click(); await settle(w, 20);
  const r = w.__md.run;
  if (!r || !r.tutorial) fail('tutorial button should start the tutorial');
  if ($('coach').hidden || $('coachStep').textContent !== '1/3') fail('tutorial should show step 1/3');
  const p1 = C.hintPath(r, null);
  w.__md.commit(p1); await settle(w, 40);
  if ($('coachStep').textContent !== '2/3') fail('tutorial should move to 2/3');
  const p2 = C.hintPath(w.__md.run, 'b');
  if (!p2 || w.__md.run.board[p2[0]] !== 'b') fail('tutorial step 2 should have a shield stroke');
  else { w.__md.commit(p2); await settle(w, 40); }
  if ($('coachStep').textContent !== '3/3') fail('tutorial should move to 3/3');
  key(w, d, '1'); await settle(w, 60);
  if ($('tutSheet').hidden) fail('tutorial end sheet should open after the skill');
  if (!/\d/.test($('tutLine').textContent) || /\{/.test($('tutLine').textContent)) fail('tutorial end line: ' + $('tutLine').textContent);
  if (w.__md.run) fail('tutorial run should be dropped');
  if (w.__md.save.run || w.__md.save.bank !== 50) fail('tutorial should save no run and bank nothing');
  $('tutHome').click(); await settle(w, 20);
  if (!$('tutSheet').hidden || $('startScreen').hidden) fail('home should close the sheet');
  // skip mid-tutorial
  $('tutBtn').click(); await settle(w, 20);
  $('coachSkip').click(); await settle(w, 20);
  if (w.__md.run || $('startScreen').hidden) fail('skipping the tutorial should go home');
  errors.forEach(e => fail('script error: ' + e));
}
/* v1.8.0: a stand-in AudioContext, so the music can be heard to start and stop */
function fakeAudio(w) {
  const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), playbackRate: param(), Q: param(),
    threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(),
    start() {}, stop() {}, setPeriodicWave() {}, type: '' });
  w.AudioContext = function () {
    return { state: 'running', currentTime: 0, sampleRate: 44100, destination: node(), resume() { return Promise.resolve(); },
      createGain: node, createDynamicsCompressor: node, createBiquadFilter: node, createOscillator: node, createBufferSource: node,
      createPeriodicWave: () => ({}), createBuffer: (c, n) => { const d = new Float32Array(n); return { length: n, getChannelData: () => d }; } };
  };
}
/* v2.0.1: a phone-like AudioContext that starts suspended and only runs when
   resume() is called inside touchend/click (pointerdown is not enough) */
function lockedAudio(w) {
  fakeAudio(w);
  const Base = w.AudioContext;
  w.__gesture = false;
  w.AudioContext = function () {
    const ctx = Base();
    ctx.state = 'suspended';
    ctx.resume = () => { if (w.__gesture) ctx.state = 'running'; return Promise.resolve(); };
    w.__ctx = ctx;
    return ctx;
  };
}
{
  console.log('v2.0.1 first-touch audio unlock');
  const { d, w, errors } = await open('index.html', 'ko', { v: 3, run: null, best: null, sound: true, bank: 0, tut: true }, '', lockedAudio);
  const fire = (type, gesture) => { w.__gesture = gesture; d.body.dispatchEvent(new w.Event(type, { bubbles: true })); w.__gesture = false; };
  fire('pointerdown', false);
  await settle(w, 10);
  if (w.__md.audioUnlocked) fail('pointerdown alone must not count as unlocked');
  fire('touchend', true);
  await settle(w, 10);
  if (!w.__md.audioUnlocked || w.__ctx.state !== 'running') fail('touchend should unlock the audio');
  // iOS interruption: back to the tab with a stopped context arms it again
  w.__ctx.state = 'interrupted';
  Object.defineProperty(d, 'hidden', { configurable: true, get: () => false });
  d.dispatchEvent(new w.Event('visibilitychange'));
  if (w.__md.audioUnlocked) fail('an interrupted context should re-arm the unlock');
  fire('click', true);
  await settle(w, 10);
  if (!w.__md.audioUnlocked) fail('the next tap should unlock it again');
  // v2.0.2: a sound asked for while the context sleeps waits for resume(), then plays
  w.__ctx.state = 'suspended';
  let plays = 0; const mk = w.__ctx.createOscillator; w.__ctx.createOscillator = function () { plays++; return mk.apply(this, arguments); };
  w.__md.snd('coin');
  if (w.__md.heldSounds !== 1 || plays) fail('a sound in a sleeping context should wait: held ' + w.__md.heldSounds + ', played ' + plays);
  for (let k = 0; k < 6; k++) w.__md.snd('coin');
  if (w.__md.heldSounds > 4) fail('at most 4 sounds wait: ' + w.__md.heldSounds);
  w.__ctx.state = 'running';
  w.__md.snd('mana');   // a later call in a running context still plays
  await settle(w, 10);
  if (!plays) fail('waiting sounds should play once the context runs');
  // touchstart is listened to (iOS gesture)
  w.__ctx.state = 'interrupted';
  d.dispatchEvent(new w.Event('visibilitychange'));
  fire('touchstart', true);
  await settle(w, 10);
  if (!w.__md.audioUnlocked) fail('touchstart should unlock the audio too');
  errors.forEach(e => fail('script error: ' + e));
}
for (const lang of ['ko', 'en']) {
  console.log('v1.8.0 music, cancel gesture, hand layout ' + lang);
  const C = require(path.join(ROOT, 'core.js'));
  const { d, w, errors } = await open('index.html', lang, { v: 3, run: null, best: null, sound: true, bank: 0, tut: true }, '', fakeAudio);
  const $ = id => d.getElementById(id);
  if (d.querySelector('.hud-pill').textContent !== 'v' + C.VERSION) fail('version pill should read v' + C.VERSION);
  if ($('bgmBtn').getAttribute('aria-pressed') !== 'true') fail('music should be on by default');
  if (w.__md.song) fail('no music on the start screen');
  $('playBtn').click(); await settle(w, 30);
  if (w.__md.song !== 'dungeon') fail('battle should play the dungeon loop: ' + w.__md.song);
  $('bgmBtn').click(); await settle(w, 10);
  if (w.__md.song || w.__md.save.bgm !== false) fail('music button should stop the music and save it');
  if ($('bgmBtn').getAttribute('aria-pressed') !== 'false') fail('music button should show off');
  $('bgmBtn').click(); await settle(w, 10);
  if (w.__md.song !== 'dungeon') fail('music button should bring the loop back');
  $('soundBtn').click(); await settle(w, 10);
  if (w.__md.song || !$('bgmBtn').disabled) fail('sound off should stop the music and grey the music button');
  $('soundBtn').click(); await settle(w, 10);
  if (w.__md.song !== 'dungeon') fail('sound on should resume the music');
  // cancel: drag out of the board and let go
  const proto = w.Element.prototype, real = proto.getBoundingClientRect;
  proto.getBoundingClientRect = function () {
    if (this.classList && this.classList.contains('cell')) {
      const i = +this.getAttribute('data-i'), x = (i % 6) * 50, y = Math.floor(i / 6) * 50;
      return { left: x, top: y, width: 46, height: 46, right: x + 46, bottom: y + 46, x, y };
    }
    if (this.id === 'board') return { left: 0, top: 0, width: 296, height: 296, right: 296, bottom: 296, x: 0, y: 0 };
    return real.call(this);
  };
  const board = $('board'), r = w.__md.run;
  const ptr = (type, x, y) => board.dispatchEvent(new w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  r.board.splice(0, 4, 's', 's', 's', 'b'); r.board[6] = 'h'; r.board[7] = 'h'; r.board[8] = 'm';
  ptr('pointerdown', 23, 23); ptr('pointermove', 73, 23); ptr('pointermove', 123, 23);
  if (d.querySelectorAll('#board .in-path').length !== 3) fail('stroke of 3 before the cancel');
  ptr('pointermove', 123, 360);
  if (!board.classList.contains('is-cancel')) fail('dragging off the board should show the cancel state');
  if ($('preview').textContent !== w.MM_I18N[lang]['preview.cancel']) fail('preview should say let go to cancel: ' + $('preview').textContent);
  ptr('pointerup', 123, 360); await settle(w, 20);
  if (r.turns !== 0 || d.querySelectorAll('#board .in-path').length || board.classList.contains('is-cancel')) fail('letting go off the board should cancel the stroke');
  // coming back onto the board keeps the stroke
  ptr('pointerdown', 23, 23); ptr('pointermove', 73, 23); ptr('pointermove', 123, 23); ptr('pointermove', 123, 360); ptr('pointermove', 123, 23);
  if (board.classList.contains('is-cancel')) fail('back on the board should drop the cancel state');
  ptr('pointerup', 123, 23); await settle(w, 40);
  if (r.turns !== 1) fail('stroke after coming back should play');
  // v1.8.1 stroke power: 5 tiles thicken the trail, 8 turn it gold, each step pulses once
  for (let i = 0; i < 36; i++) { r.board[i] = 's'; r.locks[i] = 0; }
  const trail = $('trail'), s0 = w.__md.surges;
  w.__md.draw([0, 1, 2, 3]);
  if (trail.classList.contains('is-t2') || w.__md.surges !== s0) fail('4 tiles should not step up the trail');
  if (!$('preview').textContent.includes('1.15')) fail('preview should show the 4-tile length bonus: ' + $('preview').textContent);
  w.__md.draw([0, 1, 2, 3, 4]);
  if (!trail.classList.contains('is-t2') || !trail.classList.contains('is-surge') || w.__md.surges !== s0 + 1) fail('5 tiles should thicken the trail with one pulse');
  if (!$('preview').textContent.includes(w.MM_I18N[lang]['preview.mult'].replace('{n}', '1.30'))) fail('preview should show ×1.30: ' + $('preview').textContent);
  w.__md.draw([0, 1, 2, 3, 4, 5, 11, 10]);
  if (!trail.classList.contains('is-t3') || trail.classList.contains('is-t2') || w.__md.surges !== s0 + 3) fail('drawing 8 tiles should pulse at 5 and again at 8, ending gold');
  if (!$('preview').textContent.includes(w.MM_I18N[lang]['preview.multMax'].replace('{n}', '1.75'))) fail('preview should show the ×1.75 cap: ' + $('preview').textContent);
  w.__md.clear();
  if (trail.classList.contains('is-t3') || trail.classList.contains('is-surge')) fail('clearing the stroke should reset the trail');
  proto.getBoundingClientRect = real;
  // boss loop
  w.__md.run.enemy.boss = true; $('bgmBtn').click(); $('bgmBtn').click(); await settle(w, 10);
  if (w.__md.song !== 'boss') fail('a boss should play the boss loop: ' + w.__md.song);
  // tab hidden
  Object.defineProperty(d, 'hidden', { configurable: true, get: () => true });
  d.dispatchEvent(new w.Event('visibilitychange'));
  if (w.__md.song) fail('hidden tab should stop the music');
  Object.defineProperty(d, 'hidden', { configurable: true, get: () => false });
  d.dispatchEvent(new w.Event('visibilitychange'));
  if (w.__md.song !== 'boss') fail('visible tab should resume the music');
  // result stops it
  $('giveUpBtn').click(); $('giveUpBtn').click(); await settle(w, 30);
  if (w.__md.song) fail('the result should stop the music');
  $('homeBtn').click(); await settle(w, 20);
  // hand layout
  if ($('handBtn').getAttribute('aria-pressed') !== 'false' || d.body.classList.contains('hand-left')) fail('right hand by default');
  $('handBtn').click(); await settle(w, 10);
  if (!d.body.classList.contains('hand-left') || w.__md.save.hand !== 'left') fail('hand button should switch to left and save');
  if ($('handBtn').textContent !== w.MM_I18N[lang]['hand.left']) fail('hand button label: ' + $('handBtn').textContent);
  if (JSON.parse(w.localStorage.getItem('monomint.dungeon.v1')).hand !== 'left') fail('hand should persist');
  errors.forEach(e => fail('script error: ' + e));
}
/* v2.1.0: on a portal (?portal=itch, page = an itch.io referrer) the hub links
   go away and the share card points to the portal page; on our site nothing changes */
for (const [query, portal] of [['&portal=itch', true], ['', false]]) {
  console.log('index.html en portal=' + portal);
  const { w, d, errors } = await open('index.html', 'en', { v: 3, tut: true }, query, w => {
    if (portal) Object.defineProperty(w.document, 'referrer', { configurable: true, get: () => 'https://someone.itch.io/mint-dungeon' });
  });
  const $ = id => d.getElementById(id);
  if (w.__md.portal.id !== (portal ? 'itch' : 'web')) fail('portal id: ' + w.__md.portal.id);
  const off = [...d.querySelectorAll('[data-offsite]')];
  if (off.length !== 2) fail('two offsite bits expected: ' + off.length);
  if (off.some(e => e.hidden !== portal)) fail('hub links hidden should be ' + portal);
  const brand = d.querySelector('.hud-brand');
  if (brand.hasAttribute('href') === portal) fail('brand link should ' + (portal ? 'not ' : '') + 'be a link');
  if (d.body.getAttribute('data-portal') !== (portal ? 'itch' : 'web')) fail('body data-portal');
  if (!d.querySelector('a[href="guide.html"]') || d.querySelector('a[href="guide.html"]').hidden) fail('guide link should stay');
  $('playBtn').click(); await settle(w, 20);
  $('giveUpBtn').click(); $('giveUpBtn').click(); await settle(w, 40);
  if ($('resultSheet').hidden) fail('result sheet should open');
  const card = $('shareCard').innerHTML;
  const want = portal ? 'someone.itch.io/mint-dungeon' : 'monomint-lab.github.io/Monomint.MintDungeon';
  if (!card.includes(want)) fail('card host should be ' + want);
  if (!/Code [A-Z0-9]{4}-[A-Z0-9]{4}/.test(card)) fail('card keeps the seed code line');
  if (/[\uac00-\ud7a3]/.test(card)) fail('English card has Korean text');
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
