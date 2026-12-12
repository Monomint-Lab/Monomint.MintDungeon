'use strict';
/* v1.4.0 — touch feel, first-run guide, itch.io page kit. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const C = require('../core.js');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

function connectedOneSymbol(run, p) {
  for (let k = 0; k < p.length; k++) {
    assert.equal(run.board[p[k]], run.board[p[0]], 'one symbol');
    assert.ok(!(run.locks[p[k]] > 0), 'no locked tile');
    if (k) assert.ok(C.adjacent(p[k - 1], p[k]), 'adjacent steps');
  }
  assert.equal(new Set(p).size, p.length, 'no tile twice');
}

test('hintPath suggests a valid 3-4 tile stroke of one symbol', () => {
  for (let s = 1; s <= 300; s++) {
    const run = C.newRun(s, {});
    const p = C.hintPath(run);
    assert.ok(p, 'seed ' + s);
    assert.ok(p.length >= 3 && p.length <= 4, 'length ' + p.length);
    assert.ok(C.preview(run, p), 'preview accepts it');
    connectedOneSymbol(run, p);
  }
});

test('hintPath can be limited to one symbol and skips locked tiles', () => {
  for (let s = 1; s <= 100; s++) {
    const run = C.newRun(s, {});
    const b = C.hintPath(run, 'b');
    if (b) { connectedOneSymbol(run, b); assert.equal(run.board[b[0]], 'b'); }
    const p = C.hintPath(run);
    run.locks[p[1]] = 2;
    const q = C.hintPath(run);
    if (q) { assert.ok(!q.includes(p[1])); connectedOneSymbol(run, q); }
  }
});

test('playing only the hint clears stage 1 (the screenshot script relies on it)', () => {
  for (let s = 1; s <= 100; s++) {
    const run = C.newRun(s, {});
    let turns = 0;
    while (run.phase === 'battle' && turns < 60) { C.playerMove(run, C.hintPath(run)); turns++; }
    assert.ok(run.phase === 'shop' || run.phase === 'relic', 'seed ' + s + ' ended in ' + run.phase);
  }
});

test('the guide and touch markup are in the page', () => {
  const html = read('index.html');
  for (const id of ['coach', 'coachStep', 'coachText', 'coachSkip', 'hintLine', 'firstLine']) assert.match(html, new RegExp('id="' + id + '"'), id);
  assert.match(html, /<div class="me-row">[\s\S]*?id="giveUpBtn"[\s\S]*?<\/div>/, 'give up sits in the chip row');
  assert.doesNotMatch(html, /battle-foot/);
  const css = read('style.css');
  assert.match(css, /\.coach-skip \{[^}]*min-height: 44px/);
  assert.match(css, /-webkit-touch-callout: none/);
  assert.match(css, /animation-delay: 0s !important/, 'reduced motion also drops delays');
  const js = read('game.js');
  assert.match(js, /getCoalescedEvents/);
  assert.match(js, /function buzz\(p\) \{\n\s+if \(!save\.sound\) return;/, 'vibration follows the sound button');
});

test('guide text exists in both languages with the same placeholders', () => {
  const src = read('i18n.js');
  const grab = (lang) => {
    const block = src.split(/\n  (?:ko|en): \{\n/)[lang === 'ko' ? 1 : 2];
    const out = {};
    for (const m of block.matchAll(/'(coach\.[^']+|start\.first|a11y\.sound(?:On|Off))': (['"])(.*?)\2,/g)) out[m[1]] = m[3];
    return out;
  };
  const ko = grab('ko'), en = grab('en');
  for (const k of ['coach.skip', 'coach.s1', 'coach.s2', 'coach.s3', 'start.first', 'a11y.soundOn', 'a11y.soundOff']) {
    assert.ok(ko[k], 'ko ' + k); assert.ok(en[k], 'en ' + k);
    const ph = s => (s.match(/\{\w+\}/g) || []).sort().join();
    assert.equal(ph(ko[k]), ph(en[k]), k);
  }
  assert.match(ko['a11y.soundOff'], /진동/);
  assert.match(en['a11y.soundOff'], /vibration/);
});

test('itch.io kit: page copy, shot list and screenshot script', () => {
  const doc = read('docs/itch.md');
  assert.match(doc, new RegExp('v' + C.VERSION.replace(/\./g, '\\.')));
  for (const h of ['How to play', 'Features', 'Controls', 'Your data', 'Credits']) assert.match(doc, new RegExp('\\*\\*' + h + '\\*\\*'), h);
  const shots = read('tools/shots.mjs');
  for (const m of doc.matchAll(/`((?:0\d-|cover-)[^`]+\.png)`/g)) assert.ok(shots.includes("'" + m[1] + "'"), 'shots.mjs makes ' + m[1]);
  assert.match(shots, /route\(url => !url\.href\.startsWith\(base\)/, 'shots never reach GA4 or AdSense');
  const check = spawnSync(process.execPath, ['--check', path.join(ROOT, 'tools/shots.mjs')]);
  assert.equal(check.status, 0, String(check.stderr));
  const tags = doc.match(/\| Tags \| ([^|]+)\|/)[1].split(',').map(s => s.trim());
  assert.ok(tags.length <= 10, 'itch.io takes 10 tags');
});
